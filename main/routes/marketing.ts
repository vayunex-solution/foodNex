import { Router, Request, Response } from 'express';
import { requirePermission } from '../services/authorization';
import { getDatabase } from '../db';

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
  async (_req: Request, res: Response) => {
    return res.status(403).json({
      error:
        'Bulk promotional WhatsApp blasts are disabled on unofficial WhatsApp Web to protect your business number from permanent ban. Use 1-to-1 WhatsApp Bills, Day-End Owner Summary, or Export CSV for Official WhatsApp Cloud API.',
    });
  },
);

export const marketingRoutes = router;
