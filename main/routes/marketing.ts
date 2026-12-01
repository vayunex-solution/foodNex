import { Router, Request, Response } from 'express';
import { requirePermission } from '../services/authorization';
import { getDatabase, getSettingValue } from '../db';
import { parsePhoneE164 } from '../lib/phone';
import * as whatsapp from '../services/whatsapp';

const router = Router();

interface AudienceRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  whatsapp_opt_in: number;
  qr_guest_source: string | null;
  order_count: number;
  total_spent: number;
  last_order_at: string | null;
  created_at: string;
  updated_at: string;
}

router.get(
  '/audience',
  requirePermission('customers.view'),
  (_req: Request, res: Response) => {
    const db = getDatabase();
    const contacts = db
      .prepare(
        `SELECT
           c.id,
           c.name,
           c.phone,
           c.email,
           COALESCE(c.whatsapp_opt_in, 0) AS whatsapp_opt_in,
           c.qr_guest_source,
           COUNT(o.id) AS order_count,
           COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total ELSE 0 END), 0) AS total_spent,
           MAX(o.created_at) AS last_order_at,
           c.created_at,
           c.updated_at
         FROM customers c
         LEFT JOIN orders o ON o.customer_id = c.id
         WHERE COALESCE(c.is_active, 1) = 1 AND c.id IS NOT NULL
         GROUP BY c.id
         ORDER BY c.updated_at DESC, c.rowid DESC
         LIMIT 500`,
      )
      .all() as AudienceRow[];

    const summary = {
      total: contacts.length,
      whatsapp_opted_in: contacts.filter((c) => Number(c.whatsapp_opt_in) === 1 && Boolean(c.phone)).length,
      with_email: contacts.filter((c) => Boolean(c.email && c.email.trim())).length,
      qr_guests: contacts.filter((c) => c.qr_guest_source === 'qr_menu').length,
    };

    res.json({ contacts, summary });
  },
);

router.post(
  '/whatsapp-send',
  requirePermission('whatsapp.use'),
  async (req: Request, res: Response) => {
    const body = (req.body || {}) as { customer_ids?: unknown[]; message?: string };
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const ids = Array.isArray(body.customer_ids)
      ? Array.from(new Set(body.customer_ids.map((id) => String(id || '').trim()).filter(Boolean)))
      : [];

    if (!message) {
      return res.status(400).json({ error: 'Campaign message is required' });
    }
    if (ids.length === 0 || ids.length > 100) {
      return res.status(400).json({ error: 'Select between 1 and 100 opted-in contacts' });
    }

    const status = whatsapp.getStatus();
    if (status.state !== 'connected') {
      return res.status(400).json({
        error: 'WhatsApp is not connected. Connect WhatsApp first or export CSV.',
      });
    }

    const db = getDatabase();
    const country = getSettingValue('country') || getSettingValue('tenant_country') || 'IN';
    const placeholders = ids.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT id, name, phone, COALESCE(whatsapp_opt_in, 0) AS whatsapp_opt_in
         FROM customers
         WHERE id IN (${placeholders}) AND phone IS NOT NULL AND TRIM(phone) != ''`,
      )
      .all(...ids) as Array<{ id: string; name: string; phone: string; whatsapp_opt_in: number }>;

    const userId = (req as { user?: { userId?: string } }).user?.userId ?? null;
    let sent = 0;
    let failed = 0;

    for (const row of rows) {
      if (Number(row.whatsapp_opt_in) !== 1) {
        failed++;
        continue;
      }
      const parsedPhone = parsePhoneE164(row.phone, country);
      if (!parsedPhone) {
        failed++;
        continue;
      }
      const personalized = message.replace(/\{\{name\}\}/gi, row.name || 'Guest');
      const result = await whatsapp.sendMessage({
        phoneE164: parsedPhone.e164,
        body: personalized,
        billId: null,
        customerId: row.id,
        kind: 'manual_reply',
        userId,
      });
      if (result.ok) sent++;
      else failed++;
    }

    res.json({ ok: true, sent, failed });
  },
);

export const marketingRoutes = router;
