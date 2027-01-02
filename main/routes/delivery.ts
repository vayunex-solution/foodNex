import { Router, Request, Response } from 'express';
import { randomInt, randomUUID, scryptSync, timingSafeEqual } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { getDatabase, getSettingValue, now, upsertSettings } from '../db';
import { requirePermission } from '../services/authorization';
import { asyncHandler } from '../middleware/async-handler';
import { resolveContainedPath } from '../lib/path-containment';
import { recordKhataUdhaar } from './khata';
import { DEFAULT_LICENSE_SERVER_URL } from '../services/license-sync';
import { notifyKdsUpdate, notifyOrderUpdated } from '../services/kds';

const router = Router();

const MAX_KYC_BYTES = 5 * 1024 * 1024;
const ALLOWED_DOC_TYPES = new Set(['aadhaar', 'pan', 'dl', 'rc', 'selfie', 'other']);
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

function getPrivateKycDir(): string {
  const dbPath = getDatabase().name;
  const baseDir = dbPath && dbPath !== ':memory:' ? path.dirname(dbPath) : process.cwd();
  const dir = path.resolve(baseDir, 'private_kyc');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function hashRiderPin(pin: string): string {
  const salt = randomUUID().replace(/-/g, '').slice(0, 16);
  const derived = scryptSync(String(pin), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyRiderPin(pin: string, stored: string): boolean {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = scryptSync(String(pin), salt, 32);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

function detectMagicMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.subarray(0, 4).toString('ascii') === '%PDF') return 'application/pdf';
  return null;
}

function generateDeliveryOtp(): string {
  return String(randomInt(1000, 10000));
}

export function logRiderActivity(
  db: ReturnType<typeof getDatabase>,
  input: {
    riderId: string;
    orderId?: string | number | null;
    orderNumber?: string | null;
    eventType: string;
    amount?: number | null;
    paymentMode?: string | null;
    note?: string | null;
  },
): void {
  try {
    db.prepare(
      `INSERT INTO rider_activity_logs (
        id, rider_id, order_id, order_number, event_type, amount, payment_mode, note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      `rlog_${randomUUID().replace(/-/g, '').slice(0, 14)}`,
      input.riderId,
      input.orderId != null ? String(input.orderId) : null,
      input.orderNumber ? String(input.orderNumber).slice(0, 40) : null,
      String(input.eventType).slice(0, 40),
      input.amount != null && Number.isFinite(Number(input.amount)) ? Number(input.amount) : null,
      input.paymentMode ? String(input.paymentMode).slice(0, 24) : null,
      input.note ? String(input.note).slice(0, 240) : null,
      now(),
    );
  } catch {
    // Logging must never block primary operation
  }
}

/**
 * Triggered when KDS transitions a delivery order to 'preparing' or 'ready'.
 * Marks the order as 'broadcasting' if no rider has accepted it yet.
 */
export function maybeBroadcastDeliveryOrder(orderId: string, itemOrOrderStatus: string): boolean {
  if (itemOrOrderStatus !== 'preparing' && itemOrOrderStatus !== 'ready') return false;
  if (getSettingValue('delivery_auto_broadcast_kds') === 'false') return false;

  const db = getDatabase();
  const order = db
    .prepare(
      `SELECT id, type, status, delivery_status, delivery_rider_id, delivery_otp
       FROM orders WHERE id = ?`,
    )
    .get(orderId) as
    | {
        id: string;
        type: string;
        status: string;
        delivery_status: string | null;
        delivery_rider_id: string | null;
        delivery_otp: string | null;
      }
    | undefined;

  if (!order || order.type !== 'delivery') return false;
  if (order.status === 'cancelled' || order.status === 'completed') return false;
  if (order.delivery_rider_id || order.delivery_status) return false;

  const otp = order.delivery_otp || generateDeliveryOtp();
  const res = db
    .prepare(
      `UPDATE orders
       SET delivery_status = 'broadcasting',
           delivery_otp = COALESCE(delivery_otp, ?),
           updated_at = ?
       WHERE id = ? AND delivery_rider_id IS NULL AND delivery_status IS NULL`,
    )
    .run(otp, now(), orderId);

  if (res.changes > 0) {
    void syncDeliveryCloudOnce().catch(() => {});
    return true;
  }
  return false;
}

/** Atomically assigns an unassigned delivery order to a rider (zero-duplicacy lock). */
export function atomicAcceptDeliveryOrder(
  orderId: string,
  riderId: string,
): { ok: true; order: any } | { ok: false; status: number; error: string } {
  const db = getDatabase();
  const rider = db
    .prepare('SELECT id, name, is_active, kyc_status FROM riders WHERE id = ?')
    .get(riderId) as { id: string; name: string; is_active: number; kyc_status: string } | undefined;

  if (!rider || !rider.is_active) {
    return { ok: false, status: 403, error: 'Rider account inactive' };
  }
  if (rider.kyc_status !== 'approved') {
    return { ok: false, status: 403, error: 'Rider KYC is not approved yet' };
  }

  const run = db.transaction(() => {
    const existing = db
      .prepare('SELECT id, delivery_rider_id, delivery_status, delivery_otp FROM orders WHERE id = ?')
      .get(orderId) as
      | {
          id: string;
          delivery_rider_id: string | null;
          delivery_status: string | null;
          delivery_otp: string | null;
        }
      | undefined;

    if (!existing) {
      return { ok: false as const, status: 404, error: 'Order not found' };
    }
    if (existing.delivery_rider_id && existing.delivery_rider_id !== riderId) {
      const holder = db
        .prepare('SELECT name FROM riders WHERE id = ?')
        .get(existing.delivery_rider_id) as { name: string } | undefined;
      return {
        ok: false as const,
        status: 409,
        error: `Already accepted by ${holder?.name || 'another rider'}`,
      };
    }

    const timestamp = now();
    const otp = existing.delivery_otp || generateDeliveryOtp();
    const upd = db
      .prepare(
        `UPDATE orders
         SET delivery_rider_id = ?,
             delivery_status = 'assigned',
             delivery_otp = COALESCE(delivery_otp, ?),
             delivery_accepted_at = COALESCE(delivery_accepted_at, ?),
             updated_at = ?
         WHERE id = ? AND (delivery_rider_id IS NULL OR delivery_rider_id = ?)`,
      )
      .run(riderId, otp, timestamp, timestamp, orderId, riderId);

    if (upd.changes === 0) {
      return { ok: false as const, status: 409, error: 'Already accepted by another rider' };
    }

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as { order_number?: string; total?: number } | undefined;
    logRiderActivity(db, {
      riderId,
      orderId,
      orderNumber: updated?.order_number || null,
      eventType: 'accepted',
      amount: updated?.total ?? null,
      note: 'Order accepted by rider',
    });
    return { ok: true as const, order: updated };
  });

  return run();
}

let syncInFlight: Promise<void> | null = null;
let deliverySyncTimer: ReturnType<typeof setInterval> | null = null;

export function startDeliveryCloudSyncLoop(): void {
  if (deliverySyncTimer) return;
  deliverySyncTimer = setInterval(() => {
    void syncDeliveryCloudOnce().catch(() => {});
  }, 8000);
  if (typeof deliverySyncTimer.unref === 'function') deliverySyncTimer.unref();
}

export function stopDeliveryCloudSyncLoop(): void {
  if (deliverySyncTimer) {
    clearInterval(deliverySyncTimer);
    deliverySyncTimer = null;
  }
}

/** Bidirectional sync between local FoodNex POS and cPanel Delivery Relay (`foodnex-delivery`). */
export async function syncDeliveryCloudOnce(): Promise<{ synced: boolean; reason?: string }> {
  const portalUrl = (getSettingValue('delivery_portal_url') || '').trim().replace(/\/+$/, '');
  const storeId = (getSettingValue('qr_cloud_store_id') || '').trim();
  const syncSecret = (getSettingValue('qr_cloud_sync_secret') || '').trim();

  if (!portalUrl || !storeId || !syncSecret) {
    return { synced: false, reason: 'missing_cloud_config' };
  }

  if (syncInFlight) {
    await syncInFlight;
    return { synced: true };
  }

  const doSync = async () => {
    const db = getDatabase();
    if (getSettingValue('delivery_auto_broadcast_kds') !== 'false') {
      db.prepare(
        `UPDATE orders
         SET delivery_status = 'broadcasting',
             delivery_otp = COALESCE(delivery_otp, printf('%04d', abs(random()) % 9000 + 1000)),
             updated_at = ?
         WHERE type = 'delivery'
           AND status IN ('preparing', 'ready')
           AND delivery_status IS NULL
           AND delivery_rider_id IS NULL`,
      ).run(now());
    }
    const riders = db
      .prepare(
        `SELECT id, name, phone, pin_hash, vehicle_type, vehicle_number, upi_id,
                is_on_duty, is_active, kyc_status, token_version, updated_at
         FROM riders`,
      )
      .all();

    const orders = db
      .prepare(
        `SELECT o.id, o.order_number, o.type AS order_type, o.status, o.total,
                o.customer_id, COALESCE(o.delivery_note, o.special_instructions) AS notes,
                o.delivery_status, o.delivery_rider_id, o.delivery_otp,
                o.delivery_payment_mode, o.delivery_notes, o.created_at,
                c.name AS customer_name, c.phone AS customer_phone,
                COALESCE(o.delivery_address, c.address) AS customer_address
         FROM orders o
         LEFT JOIN customers c ON c.id = o.customer_id
         WHERE o.type = 'delivery'
           AND o.status NOT IN ('cancelled')
           AND (
             o.delivery_status IN ('broadcasting', 'assigned', 'picked_up', 'out_for_delivery')
             OR (o.delivery_status = 'delivered' AND datetime(o.delivery_delivered_at) >= datetime('now', '-7 days'))
           )
         ORDER BY o.created_at DESC
         LIMIT 150`,
      )
      .all();

    const riderLogs = db
      .prepare(
        `SELECT id, rider_id, order_id, order_number, event_type, amount, payment_mode, note, created_at
         FROM rider_activity_logs
         ORDER BY created_at DESC, rowid DESC
         LIMIT 150`,
      )
      .all();

    const payload = {
      store_id: storeId,
      store_name: getSettingValue('business_name') || 'FoodNex',
      upi_vpa: getSettingValue('upi_vpa') || '',
      upi_payee_name: getSettingValue('upi_payee_name') || getSettingValue('business_name') || 'FoodNex',
      require_otp: getSettingValue('delivery_require_otp') !== 'false',
      require_pod_photo: getSettingValue('delivery_require_pod_photo') === 'true',
      allow_rider_khata: getSettingValue('delivery_allow_rider_khata') !== 'false',
      riders,
      orders,
      rider_logs: riderLogs,
    };

    const res = await fetch(`${portalUrl}/api/relay/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sync-secret': syncSecret,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return;
    const data = (await res.json()) as {
      rider_events?: Array<{
        event_id: string;
        type: 'accept' | 'status' | 'complete' | 'duty';
        order_id?: string;
        rider_id: string;
        status?: string;
        payment_mode?: 'cash' | 'upi' | 'khata' | 'prepaid';
        otp?: string;
        note?: string;
        is_on_duty?: boolean;
      }>;
      kyc_uploads?: Array<{
        id: string;
        rider_id: string;
        doc_type: string;
        original_name: string;
        mime_type: string;
        base64_data: string;
      }>;
      delivered_orders?: Array<{
        id: string;
        delivery_rider_id?: string | null;
        delivery_payment_mode?: string | null;
      }>;
    };

    if (Array.isArray(data.kyc_uploads) && data.kyc_uploads.length > 0) {
      const kycBase = getPrivateKycDir();
      for (const up of data.kyc_uploads) {
        if (!ALLOWED_DOC_TYPES.has(up.doc_type)) continue;
        const buf = Buffer.from(String(up.base64_data || ''), 'base64');
        const detected = detectMagicMime(buf);
        if (!detected || buf.length === 0 || buf.length > MAX_KYC_BYTES) continue;
        const ext = ALLOWED_MIME_EXT[detected] || '.bin';
        const riderDir = resolveContainedPath(kycBase, up.rider_id.replace(/[^a-zA-Z0-9_-]/g, '_'));
        if (!riderDir) continue;
        fs.mkdirSync(riderDir, { recursive: true });
        const fileName = `${up.doc_type}-${up.id}${ext}`;
        const fullPath = resolveContainedPath(riderDir, fileName);
        if (!fullPath) continue;
        fs.writeFileSync(fullPath, buf);

        db.prepare(
          `INSERT OR IGNORE INTO rider_documents (
            id, rider_id, doc_type, file_path, original_name, mime_type, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
        ).run(
          up.id,
          up.rider_id,
          up.doc_type,
          fullPath,
          String(up.original_name || fileName).slice(0, 120),
          detected,
          now(),
        );
      }
    }

    if (Array.isArray(data.rider_events)) {
      for (const ev of data.rider_events) {
        if (ev.type === 'duty') {
          db.prepare('UPDATE riders SET is_on_duty = ?, last_seen_at = ?, updated_at = ? WHERE id = ?').run(
            ev.is_on_duty ? 1 : 0,
            now(),
            now(),
            ev.rider_id,
          );
          logRiderActivity(db, {
            riderId: ev.rider_id,
            eventType: ev.is_on_duty ? 'duty_on' : 'duty_off',
            note: ev.is_on_duty ? 'Went On Duty' : 'Went Off Duty',
          });
        } else if (ev.type === 'accept' && ev.order_id) {
          atomicAcceptDeliveryOrder(ev.order_id, ev.rider_id);
        } else if (ev.type === 'status' && ev.order_id && ev.status) {
          const ts = now();
          if (ev.status === 'picked_up') {
            db.prepare(
              `UPDATE orders
               SET delivery_status = 'picked_up',
                   delivery_picked_up_at = COALESCE(delivery_picked_up_at, ?),
                   updated_at = ?
               WHERE id = ? AND delivery_rider_id = ?`,
            ).run(ts, ts, ev.order_id, ev.rider_id);
            logRiderActivity(db, {
              riderId: ev.rider_id,
              orderId: ev.order_id,
              eventType: 'picked_up',
              note: 'Order picked up from kitchen',
            });
          } else if (ev.status === 'out_for_delivery') {
            db.prepare(
              `UPDATE orders
               SET delivery_status = 'out_for_delivery', updated_at = ?
               WHERE id = ? AND delivery_rider_id = ?`,
            ).run(ts, ev.order_id, ev.rider_id);
            logRiderActivity(db, {
              riderId: ev.rider_id,
              orderId: ev.order_id,
              eventType: 'out_for_delivery',
              note: 'Out for delivery',
            });
          }
        } else if (ev.type === 'complete' && ev.order_id) {
          const ord = db
            .prepare(
              'SELECT id, order_number, customer_id, special_instructions, table_id, total, delivery_rider_id, delivery_status FROM orders WHERE id = ?',
            )
            .get(ev.order_id) as
            | {
                id: string;
                order_number: string;
                customer_id: string | null;
                special_instructions: string | null;
                table_id: string | null;
                total: number;
                delivery_rider_id: string | null;
                delivery_status: string | null;
              }
            | undefined;
          if (!ord || ord.delivery_rider_id !== ev.rider_id || ord.delivery_status === 'delivered') {
            continue;
          }
          const mode = ev.payment_mode || 'cash';
          const ts = now();
          if (mode === 'khata') {
            let resolvedCustomerId = ord.customer_id;
            if (!resolvedCustomerId) {
              const guestMatch = String(ord.special_instructions || '').match(/QR Guest:\s*([^|]+)/i);
              const guestName = (guestMatch?.[1] || 'Delivery Customer').trim().slice(0, 120);
              const existingCust = guestName && guestName !== 'Delivery Customer'
                ? (db
                    .prepare('SELECT id FROM customers WHERE is_active = 1 AND LOWER(name) = LOWER(?) LIMIT 1')
                    .get(guestName) as { id: string } | undefined)
                : undefined;
              if (existingCust) {
                resolvedCustomerId = existingCust.id;
              } else {
                resolvedCustomerId = `cust_${randomUUID()}`;
                db.prepare(
                  `INSERT INTO customers (id, name, is_active, created_at, updated_at)
                   VALUES (?, ?, 1, ?, ?)`,
                ).run(resolvedCustomerId, guestName || 'Delivery Customer', ts, ts);
              }
              db.prepare('UPDATE orders SET customer_id = ?, updated_at = ? WHERE id = ?').run(
                resolvedCustomerId,
                ts,
                ord.id,
              );
            }
            if (resolvedCustomerId) {
              try {
                recordKhataUdhaar(db, {
                  customerId: resolvedCustomerId,
                  orderId: ord.id,
                  amount: ord.total,
                  source: 'rider',
                  note: ev.note || `Delivery #${ord.order_number} marked Khata (Pay Later) by rider`,
                  actorId: ev.rider_id,
                  overrideLimit: true,
                });
              } catch {
                // If Khata blocked, still record delivery with note so POS can resolve
              }
            }
          }
          db.prepare(
            `UPDATE orders
             SET delivery_status = 'delivered',
                 delivery_payment_mode = ?,
                 delivery_delivered_at = ?,
                 delivery_notes = COALESCE(?, delivery_notes),
                 status = 'completed',
                 updated_at = ?
             WHERE id = ? AND delivery_rider_id = ?`,
          ).run(mode, ts, ev.note || null, ts, ord.id, ev.rider_id);
          db.prepare(
            `UPDATE order_items
             SET status = 'served', updated_at = ?
             WHERE order_id = ? AND status IN ('pending', 'preparing', 'ready')`,
          ).run(ts, ord.id);
          notifyKdsUpdate();
          notifyOrderUpdated();
          if (ord.table_id) {
            const remaining = db
              .prepare(
                "SELECT COUNT(*) AS cnt FROM orders WHERE table_id = ? AND status NOT IN ('completed', 'cancelled')",
              )
              .get(ord.table_id) as { cnt: number };
            if (remaining.cnt === 0) {
              db.prepare(
                "UPDATE tables SET status = 'available', updated_at = ? WHERE id = ?",
              ).run(ts, ord.table_id);
            }
          }
          logRiderActivity(db, {
            riderId: ev.rider_id,
            orderId: ord.id,
            orderNumber: ord.order_number,
            eventType: 'delivered',
            amount: ord.total,
            paymentMode: mode,
            note: ev.note || `Delivered (${mode.toUpperCase()})`,
          });
        }
      }
    }

    // Reconcile any orders marked delivered on cloud relay whose event was previously drained
    if (Array.isArray(data.delivered_orders)) {
      const ts = now();
      for (const dOrd of data.delivered_orders) {
        if (!dOrd?.id) continue;
        const upd = db
          .prepare(
            `UPDATE orders
             SET delivery_status = 'delivered',
                 delivery_rider_id = COALESCE(delivery_rider_id, ?),
                 delivery_payment_mode = COALESCE(delivery_payment_mode, ?),
                 delivery_delivered_at = COALESCE(delivery_delivered_at, ?),
                 status = 'completed',
                 updated_at = ?
             WHERE id = ? AND COALESCE(delivery_status, '') != 'delivered'`,
          )
          .run(dOrd.delivery_rider_id || null, dOrd.delivery_payment_mode || 'cash', ts, ts, dOrd.id);
        if (upd.changes > 0) {
          db.prepare(
            `UPDATE order_items SET status = 'served', updated_at = ?
             WHERE order_id = ? AND status IN ('pending', 'preparing', 'ready')`,
          ).run(ts, dOrd.id);
          notifyKdsUpdate();
          notifyOrderUpdated();
        }
      }
    }

    // Reconcile orders already completed in POS/Orders so Delivery Board stays in sync
    db.prepare(
      `UPDATE orders
       SET delivery_status = 'delivered',
           delivery_delivered_at = COALESCE(delivery_delivered_at, updated_at),
           delivery_payment_mode = COALESCE(delivery_payment_mode, expected_payment_method, 'cash')
       WHERE type = 'delivery' AND status = 'completed' AND COALESCE(delivery_status, '') != 'delivered'`,
    ).run();

    // Best-effort telemetry summary to Super Admin panel (offline-safe)
    try {
      const superAdminBase = (getSettingValue('license_server_url') || DEFAULT_LICENSE_SERVER_URL)
        .trim()
        .replace(/\/+$/, '');
      if (superAdminBase) {
        const riderStats = db
          .prepare(
            `SELECT
              COUNT(*) AS total_riders,
              COUNT(CASE WHEN is_active = 1 AND is_on_duty = 1 THEN 1 END) AS on_duty_riders,
              COUNT(CASE WHEN kyc_status = 'pending' THEN 1 END) AS pending_kyc_riders
             FROM riders`,
          )
          .get() as { total_riders: number; on_duty_riders: number; pending_kyc_riders: number };

        const orderStats = db
          .prepare(
            `SELECT
              COUNT(CASE WHEN delivery_status IN ('broadcasting','assigned','picked_up','out_for_delivery') THEN 1 END) AS active_delivery_orders,
              COUNT(CASE WHEN delivery_status = 'delivered' AND date(delivery_delivered_at) = date('now') THEN 1 END) AS delivered_today,
              COALESCE(SUM(CASE WHEN delivery_status = 'delivered' AND delivery_payment_mode = 'cash' AND delivery_cod_settled = 0 THEN total ELSE 0 END), 0) AS unsettled_cod_cash
             FROM orders WHERE type = 'delivery'`,
          )
          .get() as { active_delivery_orders: number; delivered_today: number; unsettled_cod_cash: number };

        const khataStats = db
          .prepare(
            `SELECT
              COALESCE(SUM(CASE WHEN current_balance > 0 THEN current_balance ELSE 0 END), 0) AS khata_total_receivable,
              COUNT(CASE WHEN current_balance > 0 THEN 1 END) AS khata_pending_accounts
             FROM khata_accounts`,
          )
          .get() as { khata_total_receivable: number; khata_pending_accounts: number };

        await fetch(`${superAdminBase}/api/reports/delivery-khata-summary`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            store_id: storeId,
            store_name: getSettingValue('business_name') || 'FoodNex',
            license_key: getSettingValue('license_key') || null,
            ...riderStats,
            ...orderStats,
            ...khataStats,
          }),
          signal: AbortSignal.timeout(5000),
        }).catch(() => {});
      }
    } catch {
      // Non-critical telemetry
    }
  };

  syncInFlight = doSync().finally(() => {
    syncInFlight = null;
  });
  await syncInFlight;
  return { synced: true };
}

router.get(
  '/overview',
  requirePermission('orders.read'),
  asyncHandler(async (_req: Request, res: Response) => {
    const db = getDatabase();
    const riders = db
      .prepare(
        `SELECT r.id, r.name, r.phone, r.vehicle_type, r.vehicle_number, r.upi_id,
                r.is_on_duty, r.is_active, r.kyc_status, r.kyc_notes, r.last_seen_at, r.created_at,
                (SELECT COUNT(*) FROM rider_documents d WHERE d.rider_id = r.id AND d.status = 'pending') AS pending_docs,
                (SELECT COALESCE(SUM(o.total), 0)
                 FROM orders o
                 WHERE o.delivery_rider_id = r.id
                   AND o.delivery_status = 'delivered'
                   AND o.delivery_payment_mode = 'cash'
                   AND o.delivery_cod_settled = 0) AS unsettled_cod_cash,
                (SELECT COUNT(*)
                 FROM orders o
                 WHERE o.delivery_rider_id = r.id
                   AND o.delivery_status IN ('assigned','picked_up','out_for_delivery')) AS active_orders
         FROM riders r
         ORDER BY r.is_active DESC, r.is_on_duty DESC, r.name ASC`,
      )
      .all();

    const orders = db
      .prepare(
        `SELECT o.id, o.order_number, o.status, o.total, o.created_at,
                o.delivery_status, o.delivery_rider_id, o.delivery_otp, o.delivery_payment_mode,
                o.delivery_cod_settled, o.delivery_accepted_at, o.delivery_delivered_at, o.delivery_notes,
                c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone,
                COALESCE(o.delivery_address, c.address) AS customer_address,
                r.name AS rider_name, r.phone AS rider_phone
         FROM orders o
         LEFT JOIN customers c ON c.id = o.customer_id
         LEFT JOIN riders r ON r.id = o.delivery_rider_id
         WHERE o.type = 'delivery' AND o.status != 'cancelled'
         ORDER BY o.created_at DESC
         LIMIT 100`,
      )
      .all();

    const logs = db
      .prepare(
        `SELECT l.*, r.name AS rider_name, r.phone AS rider_phone
         FROM rider_activity_logs l
         LEFT JOIN riders r ON r.id = l.rider_id
         ORDER BY l.created_at DESC, l.rowid DESC
         LIMIT 200`,
      )
      .all();

    res.json({ riders, orders, logs });
  }),
);

router.post(
  '/riders',
  requirePermission('staff.operational.manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const { name, phone, pin, vehicle_type, vehicle_number, upi_id } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanPhone = String(phone || '').trim();
    const cleanPin = String(pin || '').trim();

    if (!cleanName || cleanPhone.length < 10 || !/^\d{4,6}$/.test(cleanPin)) {
      return res
        .status(400)
        .json({ error: 'Name, valid 10-digit phone, and 4-6 digit numeric PIN are required' });
    }

    const digits = cleanPhone.replace(/\D/g, '').slice(-10);
    const id = `rid_${randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const ts = now();

    try {
      db.prepare(
        `INSERT INTO riders (
          id, name, phone, phone_digits, pin_hash, vehicle_type, vehicle_number, upi_id,
          is_on_duty, is_active, kyc_status, token_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 'pending', 1, ?, ?)`,
      ).run(
        id,
        cleanName.slice(0, 80),
        cleanPhone.slice(0, 20),
        digits,
        hashRiderPin(cleanPin),
        String(vehicle_type || 'bike').slice(0, 24),
        vehicle_number ? String(vehicle_number).trim().slice(0, 32) : null,
        upi_id ? String(upi_id).trim().slice(0, 80) : null,
        ts,
        ts,
      );
      void syncDeliveryCloudOnce().catch(() => {});
      res.status(201).json({ ok: true, id });
    } catch (err: any) {
      if (String(err?.message || '').includes('UNIQUE')) {
        return res.status(409).json({ error: 'A rider with this phone number already exists' });
      }
      throw err;
    }
  }),
);

router.patch(
  '/riders/:id',
  requirePermission('staff.operational.manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const riderId = String(req.params.id || '').trim();
    const existing = db.prepare('SELECT id FROM riders WHERE id = ?').get(riderId);
    if (!existing) return res.status(404).json({ error: 'Rider not found' });

    const { is_active, is_on_duty, kyc_status, kyc_notes, pin, vehicle_number, upi_id } = req.body || {};
    const updates: string[] = ['updated_at = ?'];
    const params: unknown[] = [now()];

    if (is_active !== undefined) {
      updates.push('is_active = ?');
      params.push(is_active ? 1 : 0);
      if (!is_active) {
        updates.push('token_version = token_version + 1', 'is_on_duty = 0');
      }
    }
    if (is_on_duty !== undefined) {
      updates.push('is_on_duty = ?');
      params.push(is_on_duty ? 1 : 0);
    }
    if (kyc_status !== undefined && ['pending', 'approved', 'rejected'].includes(kyc_status)) {
      updates.push('kyc_status = ?');
      params.push(kyc_status);
    }
    if (kyc_notes !== undefined) {
      updates.push('kyc_notes = ?');
      params.push(kyc_notes ? String(kyc_notes).slice(0, 300) : null);
    }
    if (pin !== undefined) {
      const cleanPin = String(pin).trim();
      if (!/^\d{4,6}$/.test(cleanPin)) {
        return res.status(400).json({ error: 'PIN must be 4-6 digits' });
      }
      updates.push('pin_hash = ?', 'token_version = token_version + 1');
      params.push(hashRiderPin(cleanPin));
    }
    if (vehicle_number !== undefined) {
      updates.push('vehicle_number = ?');
      params.push(vehicle_number ? String(vehicle_number).slice(0, 32) : null);
    }
    if (upi_id !== undefined) {
      updates.push('upi_id = ?');
      params.push(upi_id ? String(upi_id).slice(0, 80) : null);
    }

    params.push(riderId);
    db.prepare(`UPDATE riders SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    void syncDeliveryCloudOnce().catch(() => {});
    res.json({ ok: true });
  }),
);

router.get(
  '/riders/:id/documents',
  requirePermission('staff.view'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const riderId = String(req.params.id || '').trim();
    const docs = db
      .prepare(
        `SELECT id, rider_id, doc_type, original_name, mime_type, status, reviewer_note, reviewed_by, reviewed_at, created_at
         FROM rider_documents
         WHERE rider_id = ?
         ORDER BY created_at DESC`,
      )
      .all(riderId);
    res.json({ documents: docs });
  }),
);

router.post(
  '/riders/:id/documents',
  requirePermission('staff.operational.manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const riderId = String(req.params.id || '').trim();
    const rider = db.prepare('SELECT id FROM riders WHERE id = ?').get(riderId);
    if (!rider) return res.status(404).json({ error: 'Rider not found' });

    const { doc_type, original_name, base64_data } = req.body || {};
    if (!ALLOWED_DOC_TYPES.has(String(doc_type))) {
      return res.status(400).json({ error: 'Invalid document type' });
    }
    const cleanB64 = String(base64_data || '').replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.length === 0 || buf.length > MAX_KYC_BYTES) {
      return res.status(400).json({ error: 'File must be between 1 byte and 5 MB' });
    }
    const detectedMime = detectMagicMime(buf);
    if (!detectedMime) {
      return res.status(400).json({ error: 'Only JPG, PNG, WEBP, or PDF files are allowed' });
    }

    const docId = `doc_${randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const ext = ALLOWED_MIME_EXT[detectedMime] || '.bin';
    const riderDir = resolveContainedPath(getPrivateKycDir(), riderId.replace(/[^a-zA-Z0-9_-]/g, '_'));
    if (!riderDir) return res.status(400).json({ error: 'Invalid rider path' });
    fs.mkdirSync(riderDir, { recursive: true });
    const fullPath = resolveContainedPath(riderDir, `${doc_type}-${docId}${ext}`);
    if (!fullPath) return res.status(400).json({ error: 'Invalid document path' });
    fs.writeFileSync(fullPath, buf);

    db.prepare(
      `INSERT INTO rider_documents (
        id, rider_id, doc_type, file_path, original_name, mime_type, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(
      docId,
      riderId,
      doc_type,
      fullPath,
      String(original_name || `${doc_type}${ext}`).slice(0, 120),
      detectedMime,
      now(),
    );

    res.status(201).json({ ok: true, id: docId });
  }),
);

router.get(
  '/documents/:docId/file',
  requirePermission('staff.view'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const docId = String(req.params.docId || '').trim();
    const doc = db
      .prepare('SELECT file_path, mime_type, original_name FROM rider_documents WHERE id = ?')
      .get(docId) as { file_path: string; mime_type: string | null; original_name: string | null } | undefined;

    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const safeBase = getPrivateKycDir();
    const resolved = path.resolve(doc.file_path);
    if (!resolved.startsWith(safeBase + path.sep) || !fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Document file missing' });
    }
    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${doc.original_name || 'kyc-doc'}"`);
    res.sendFile(resolved);
  }),
);

router.patch(
  '/documents/:docId',
  requirePermission('staff.operational.manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const docId = String(req.params.docId || '').trim();
    const { status, reviewer_note } = req.body || {};
    if (!['approved', 'rejected', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    const doc = db.prepare('SELECT id, rider_id FROM rider_documents WHERE id = ?').get(docId) as
      | { id: string; rider_id: string }
      | undefined;
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    const userId = (req as Request & { user?: { userId?: string } }).user?.userId || null;
    db.prepare(
      `UPDATE rider_documents
       SET status = ?, reviewer_note = ?, reviewed_by = ?, reviewed_at = ?
       WHERE id = ?`,
    ).run(status, reviewer_note ? String(reviewer_note).slice(0, 240) : null, userId, now(), docId);

    if (status === 'approved') {
      db.prepare("UPDATE riders SET kyc_status = 'approved', updated_at = ? WHERE id = ?").run(
        now(),
        doc.rider_id,
      );
    } else if (status === 'rejected') {
      db.prepare("UPDATE riders SET kyc_status = 'rejected', updated_at = ? WHERE id = ?").run(
        now(),
        doc.rider_id,
      );
    }
    void syncDeliveryCloudOnce().catch(() => {});
    res.json({ ok: true });
  }),
);

router.post(
  '/orders/:orderId/broadcast',
  requirePermission('orders.read'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const orderId = String(req.params.orderId || '').trim();
    const otp = generateDeliveryOtp();
    const upd = db
      .prepare(
        `UPDATE orders
         SET delivery_status = 'broadcasting',
             delivery_rider_id = NULL,
             delivery_otp = COALESCE(delivery_otp, ?),
             updated_at = ?
         WHERE id = ? AND type = 'delivery'`,
      )
      .run(otp, now(), orderId);
    if (upd.changes === 0) return res.status(404).json({ error: 'Delivery order not found' });
    void syncDeliveryCloudOnce().catch(() => {});
    res.json({ ok: true });
  }),
);

router.post(
  '/orders/:orderId/assign',
  requirePermission('orders.read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orderId = String(req.params.orderId || '').trim();
    const riderId = String(req.body?.rider_id || '').trim();
    if (!riderId) return res.status(400).json({ error: 'rider_id is required' });
    const result = atomicAcceptDeliveryOrder(orderId, riderId);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    void syncDeliveryCloudOnce().catch(() => {});
    res.json({ ok: true, order: result.order });
  }),
);

router.post(
  '/riders/:id/settle-cod',
  requirePermission('orders.read'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const riderId = String(req.params.id || '').trim();
    const userId = (req as Request & { user?: { userId?: string } }).user?.userId || null;

    const unsettled = db
      .prepare(
        `SELECT id, total FROM orders
         WHERE delivery_rider_id = ?
           AND delivery_status = 'delivered'
           AND delivery_payment_mode = 'cash'
           AND delivery_cod_settled = 0`,
      )
      .all(riderId) as Array<{ id: string; total: number }>;

    if (unsettled.length === 0) {
      return res.status(400).json({ error: 'No unsettled COD cash for this rider' });
    }

    const totalAmount = Math.round(unsettled.reduce((s, o) => s + Number(o.total || 0), 0) * 100) / 100;
    const orderIds = unsettled.map((o) => o.id);
    const settlementId = `cod_${randomUUID().replace(/-/g, '').slice(0, 14)}`;

    db.transaction(() => {
      db.prepare(
        `INSERT INTO rider_cod_settlements (id, rider_id, amount, order_ids_json, note, settled_by_user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        settlementId,
        riderId,
        totalAmount,
        JSON.stringify(orderIds),
        req.body?.note ? String(req.body.note).slice(0, 240) : 'Shift COD settlement',
        userId,
        now(),
      );

      db.prepare(
        `UPDATE orders SET delivery_cod_settled = 1, updated_at = ?
         WHERE delivery_rider_id = ? AND delivery_status = 'delivered'
           AND delivery_payment_mode = 'cash' AND delivery_cod_settled = 0`,
      ).run(now(), riderId);

      logRiderActivity(db, {
        riderId,
        eventType: 'cod_settled',
        amount: totalAmount,
        paymentMode: 'cash',
        note: `Settled ${orderIds.length} COD order(s) at counter`,
      });
    })();

    res.json({ ok: true, settlement_id: settlementId, settled_amount: totalAmount, orders_count: orderIds.length });
  }),
);

router.get(
  '/settings',
  requirePermission('settings.view'),
  asyncHandler(async (_req: Request, res: Response) => {
    res.json({
      delivery_portal_url:
        getSettingValue('delivery_portal_url') || 'https://foodnex-delivery.vayunexsolution.com',
      delivery_auto_broadcast_kds: getSettingValue('delivery_auto_broadcast_kds') !== 'false',
      delivery_require_otp: getSettingValue('delivery_require_otp') !== 'false',
      delivery_require_pod_photo: getSettingValue('delivery_require_pod_photo') === 'true',
      delivery_allow_rider_khata: getSettingValue('delivery_allow_rider_khata') !== 'false',
      delivery_kyc_provider: getSettingValue('delivery_kyc_provider') || 'manual',
      delivery_kyc_api_key_set: Boolean(getSettingValue('delivery_kyc_api_key')),
    });
  }),
);

router.put(
  '/settings',
  requirePermission('settings.manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.body || {};
    const updates: Record<string, string> = {};
    if (body.delivery_portal_url !== undefined) {
      updates.delivery_portal_url = String(body.delivery_portal_url).trim();
    }
    if (body.delivery_auto_broadcast_kds !== undefined) {
      updates.delivery_auto_broadcast_kds = body.delivery_auto_broadcast_kds ? 'true' : 'false';
    }
    if (body.delivery_require_otp !== undefined) {
      updates.delivery_require_otp = body.delivery_require_otp ? 'true' : 'false';
    }
    if (body.delivery_require_pod_photo !== undefined) {
      updates.delivery_require_pod_photo = body.delivery_require_pod_photo ? 'true' : 'false';
    }
    if (body.delivery_allow_rider_khata !== undefined) {
      updates.delivery_allow_rider_khata = body.delivery_allow_rider_khata ? 'true' : 'false';
    }
    if (body.delivery_kyc_provider !== undefined) {
      updates.delivery_kyc_provider = String(body.delivery_kyc_provider).trim() || 'manual';
    }
    if (body.delivery_kyc_api_key !== undefined && String(body.delivery_kyc_api_key).trim()) {
      updates.delivery_kyc_api_key = String(body.delivery_kyc_api_key).trim();
    }
    if (Object.keys(updates).length > 0) upsertSettings(updates);
    res.json({ ok: true });
  }),
);

router.post(
  '/sync',
  requirePermission('orders.read'),
  asyncHandler(async (_req: Request, res: Response) => {
    const result = await syncDeliveryCloudOnce();
    res.json(result);
  }),
);

export { router as deliveryRoutes };
