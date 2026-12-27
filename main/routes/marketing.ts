import { Router, Request, Response } from 'express';
import { requirePermission } from '../services/authorization';
import { getDatabase, getSettingValue } from '../db';
import { parsePhoneE164 } from '../lib/phone';
import { DEFAULT_LICENSE_SERVER_URL } from '../services/license-sync';
import * as whatsapp from '../services/whatsapp';

const router = Router();

const MAX_CAMPAIGN_BATCH = 50;
const MIN_DELAY_MS = 18_000;
const MAX_DELAY_MS = 42_000;
const BATCH_PAUSE_EVERY = 10;
const BATCH_PAUSE_MIN_MS = 60_000;
const BATCH_PAUSE_MAX_MS = 90_000;

interface CampaignState {
  id: string;
  status: 'running' | 'completed' | 'stopped' | 'error';
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  current_name: string | null;
  current_index: number;
  next_send_at: string | null;
  delay_mode: string;
  error: string | null;
  started_at: string;
  finished_at: string | null;
  recent_logs: Array<{ name: string; phone: string; status: 'sent' | 'failed' | 'skipped'; detail?: string; at: string }>;
}

let activeCampaign: CampaignState | null = null;
let stopRequested = false;

function randomBetween(minMs: number, maxMs: number): number {
  return Math.floor(minMs + Math.random() * (maxMs - minMs));
}

function sleepInterruptible(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const step = 500;
    let elapsed = 0;
    const timer = setInterval(() => {
      elapsed += step;
      if (stopRequested || elapsed >= ms) {
        clearInterval(timer);
        resolve();
      }
    }, step);
  });
}

function renderPersonalizedMessage(template: string, guestName: string): string {
  const safeName = guestName && guestName.trim() ? guestName.trim() : 'Guest';
  return template.replace(/\{\{\s*name\s*\}\}/gi, safeName).trim();
}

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

router.get(
  '/whatsapp-campaign/status',
  requirePermission('whatsapp.use'),
  (_req: Request, res: Response) => {
    res.json({ campaign: activeCampaign });
  },
);

router.post(
  '/whatsapp-campaign/stop',
  requirePermission('whatsapp.use'),
  (_req: Request, res: Response) => {
    if (!activeCampaign || activeCampaign.status !== 'running') {
      return res.json({ ok: true, campaign: activeCampaign });
    }
    stopRequested = true;
    activeCampaign.status = 'stopped';
    activeCampaign.next_send_at = null;
    activeCampaign.finished_at = new Date().toISOString();
    return res.json({ ok: true, campaign: activeCampaign });
  },
);

router.post(
  '/whatsapp-campaign/start',
  requirePermission('whatsapp.use'),
  async (req: Request, res: Response) => {
    if (activeCampaign && activeCampaign.status === 'running') {
      return res.status(409).json({
        error: 'A WhatsApp campaign is already running in the background.',
        campaign: activeCampaign,
      });
    }

    const waStatus = whatsapp.getStatus();
    if (waStatus.state !== 'connected') {
      return res.status(400).json({
        error: 'WhatsApp is not connected. Please connect WhatsApp first.',
      });
    }

    const rawIds = Array.isArray(req.body?.customer_ids) ? req.body.customer_ids : [];
    const messageTemplate = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!messageTemplate) {
      return res.status(400).json({ error: 'Campaign message cannot be empty.' });
    }
    if (rawIds.length === 0) {
      return res.status(400).json({ error: 'Select at least 1 opted-in guest.' });
    }

    const uniqueIds = Array.from(new Set(rawIds.map((id: unknown) => String(id).trim()).filter(Boolean))).slice(
      0,
      MAX_CAMPAIGN_BATCH,
    );

    const db = getDatabase();
    const placeholders = uniqueIds.map(() => '?').join(',');
    const targets = db
      .prepare(
        `SELECT id, name, phone
         FROM customers
         WHERE id IN (${placeholders})
           AND COALESCE(is_active, 1) = 1
           AND COALESCE(whatsapp_opt_in, 0) = 1
           AND phone IS NOT NULL
           AND TRIM(phone) != ''`,
      )
      .all(...uniqueIds) as Array<{ id: string; name: string; phone: string }>;

    if (targets.length === 0) {
      return res.status(400).json({
        error: 'No eligible WhatsApp opted-in contacts with valid phone numbers found in selection.',
      });
    }

    const defaultCountry = String(
      getSettingValue('country') ||
        getSettingValue('tenant_country') ||
        getSettingValue('country_code') ||
        'IN',
    ).toUpperCase();
    const userId = (req as { user?: { userId?: string } }).user?.userId ?? null;

    stopRequested = false;
    const campaign: CampaignState = {
      id: `cmp_${Date.now()}`,
      status: 'running',
      total: targets.length,
      sent: 0,
      failed: 0,
      skipped: 0,
      current_name: targets[0]?.name || null,
      current_index: 0,
      next_send_at: new Date().toISOString(),
      delay_mode: 'Human-Like (18-42s + 10-msg break)',
      error: null,
      started_at: new Date().toISOString(),
      finished_at: null,
      recent_logs: [],
    };
    activeCampaign = campaign;

    void (async () => {
      try {
        for (let i = 0; i < targets.length; i++) {
          if (stopRequested) break;

          const target = targets[i];
          campaign.current_index = i + 1;
          campaign.current_name = target.name || target.phone;

          const currentWa = whatsapp.getStatus();
          if (currentWa.state !== 'connected') {
            campaign.status = 'error';
            campaign.error = 'WhatsApp disconnected mid-campaign. Paused for number safety.';
            break;
          }

          const parsed = parsePhoneE164(target.phone, defaultCountry);
          if (!parsed) {
            campaign.skipped += 1;
            campaign.recent_logs.unshift({
              name: target.name || 'Guest',
              phone: target.phone,
              status: 'skipped',
              detail: 'Invalid phone format',
              at: new Date().toISOString(),
            });
            campaign.recent_logs = campaign.recent_logs.slice(0, 50);
            continue;
          }

          const body = renderPersonalizedMessage(messageTemplate, target.name);
          const result = await whatsapp.sendMessage({
            phoneE164: parsed.e164,
            body,
            billId: null,
            customerId: target.id,
            kind: 'auto_followup',
            userId,
          });

          if (result.ok) {
            campaign.sent += 1;
            campaign.recent_logs.unshift({
              name: target.name || 'Guest',
              phone: parsed.e164,
              status: 'sent',
              at: new Date().toISOString(),
            });
          } else {
            campaign.failed += 1;
            const errText =
              result.error && result.reason && result.error !== result.reason
                ? `${result.error} (${result.reason})`
                : result.error || result.reason || 'Send failed';
            campaign.recent_logs.unshift({
              name: target.name || 'Guest',
              phone: parsed.e164,
              status: 'failed',
              detail: errText,
              at: new Date().toISOString(),
            });
          }
          campaign.recent_logs = campaign.recent_logs.slice(0, 50);

          if (stopRequested || i === targets.length - 1) break;

          const isBatchBreak = (i + 1) % BATCH_PAUSE_EVERY === 0;
          const waitMs = isBatchBreak
            ? randomBetween(BATCH_PAUSE_MIN_MS, BATCH_PAUSE_MAX_MS)
            : randomBetween(MIN_DELAY_MS, MAX_DELAY_MS);

          campaign.next_send_at = new Date(Date.now() + waitMs).toISOString();
          await sleepInterruptible(waitMs);
        }

        if (campaign.status === 'running') {
          campaign.status = stopRequested ? 'stopped' : 'completed';
        }
      } catch (err) {
        campaign.status = 'error';
        campaign.error = err instanceof Error ? err.message : 'Unexpected campaign error';
      } finally {
        campaign.next_send_at = null;
        campaign.finished_at = new Date().toISOString();
        if (campaign.failed > 0 || campaign.error) {
          const licenseServerUrl = String(
            getSettingValue('license_server_url') || DEFAULT_LICENSE_SERVER_URL,
          )
            .trim()
            .replace(/\/+$/, '');
          if (licenseServerUrl) {
            const failureSummary: Record<string, number> = {};
            for (const log of campaign.recent_logs) {
              if (log.status === 'failed' || log.status === 'skipped') {
                const key = log.detail || 'Unknown reason';
                failureSummary[key] = (failureSummary[key] || 0) + 1;
              }
            }
            void fetch(`${licenseServerUrl}/api/reports/whatsapp-campaign`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                store_name: String(getSettingValue('business_name') || 'FoodNex Store'),
                campaign_id: campaign.id,
                status: campaign.status,
                whatsapp_state: whatsapp.getStatus().state,
                whatsapp_last_error: whatsapp.getStatus().lastError || campaign.error || null,
                total: campaign.total,
                sent: campaign.sent,
                failed: campaign.failed,
                skipped: campaign.skipped,
                failure_summary: failureSummary,
              }),
              signal: AbortSignal.timeout(5000),
            }).catch(() => {});
          }
        }
      }
    })();

    return res.status(202).json({ ok: true, campaign });
  },
);

router.post(
  '/whatsapp-campaign/report',
  requirePermission('whatsapp.use'),
  async (_req: Request, res: Response) => {
    if (!activeCampaign) {
      return res.status(404).json({ error: 'No recent campaign report found.' });
    }
    const storeName = String(getSettingValue('business_name') || 'FoodNex Store');
    const licenseServerUrl = String(
      getSettingValue('license_server_url') || DEFAULT_LICENSE_SERVER_URL,
    )
      .trim()
      .replace(/\/+$/, '');
    const waStatus = whatsapp.getStatus();
    const failureCounts: Record<string, number> = {};
    for (const log of activeCampaign.recent_logs) {
      if (log.status === 'failed' || log.status === 'skipped') {
        const key = log.detail || 'Unknown reason';
        failureCounts[key] = (failureCounts[key] || 0) + 1;
      }
    }
    const report = {
      store_name: storeName,
      campaign_id: activeCampaign.id,
      status: activeCampaign.status,
      whatsapp_state: waStatus.state,
      whatsapp_last_error: waStatus.lastError || null,
      total: activeCampaign.total,
      sent: activeCampaign.sent,
      failed: activeCampaign.failed,
      skipped: activeCampaign.skipped,
      failure_summary: failureCounts,
      started_at: activeCampaign.started_at,
      finished_at: activeCampaign.finished_at,
      logs: activeCampaign.recent_logs,
    };

    let sentToAdmin = false;
    if (licenseServerUrl) {
      try {
        const resp = await fetch(`${licenseServerUrl}/api/reports/whatsapp-campaign`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(report),
          signal: AbortSignal.timeout(5000),
        });
        sentToAdmin = resp.ok;
      } catch {
        sentToAdmin = false;
      }
    }

    return res.json({ ok: true, sent_to_admin: sentToAdmin, report });
  },
);

router.post(
  '/whatsapp-send',
  requirePermission('whatsapp.use'),
  async (_req: Request, res: Response) => {
    return res.status(403).json({
      error:
        'Instant bulk blasts are disabled. Use the Human-Like Safe Campaign runner (/marketing/whatsapp-campaign/start) instead.',
    });
  },
);

export const marketingRoutes = router;
