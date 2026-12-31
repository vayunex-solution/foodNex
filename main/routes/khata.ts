import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import QRCode from 'qrcode';
import { getDatabase, getSettingValue, now } from '../db';
import { requirePermission } from '../services/authorization';
import { asyncHandler } from '../middleware/async-handler';
import { sendMessage as sendWhatsAppMessage, getStatus as getWhatsAppStatus } from '../services/whatsapp';
import { DEFAULT_LICENSE_SERVER_URL } from '../services/license-sync';

function pushKhataSummaryToSuperAdmin(db: ReturnType<typeof getDatabase>): void {
  try {
    const superAdminBase = String(
      getSettingValue('license_server_url') ||
        process.env.FOODNEX_SUPER_ADMIN_URL ||
        DEFAULT_LICENSE_SERVER_URL ||
        '',
    )
      .trim()
      .replace(/\/+$/, '');
    if (!superAdminBase) return;
    const storeId = String(
      getSettingValue('qr_cloud_store_id') || getSettingValue('business_name') || 'default',
    ).trim();
    const khataStats = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN current_balance > 0 THEN current_balance ELSE 0 END), 0) AS khata_total_receivable,
          COUNT(CASE WHEN current_balance > 0 THEN 1 END) AS khata_pending_accounts
         FROM khata_accounts`,
      )
      .get() as { khata_total_receivable: number; khata_pending_accounts: number };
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

    void fetch(`${superAdminBase}/api/reports/delivery-khata-summary`, {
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
  } catch {
    // Non-critical telemetry
  }
}

const router = Router();

let khataColumnChecked = false;
function ensureKhataReminderColumn(db: ReturnType<typeof getDatabase>): void {
  if (khataColumnChecked) return;
  try {
    db.prepare('ALTER TABLE khata_accounts ADD COLUMN last_reminder_at TEXT').run();
  } catch {
    // Column already exists
  }
  khataColumnChecked = true;
}

function normalizePhoneE164(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return '+91' + digits;
  return digits.startsWith('+') ? digits : '+' + digits;
}

function buildKhataUpiSlip(
  db: ReturnType<typeof getDatabase>,
  customer: { id: string; name: string; phone: string | null },
  balance: number,
) {
  const upiVpa = (getSettingValue('upi_vpa') || getSettingValue('store_upi_id') || '').trim();
  const businessName = (getSettingValue('business_name') || 'FoodNex').trim();
  const payeeName = (getSettingValue('upi_payee_name') || businessName || 'FoodNex').trim();
  const amt = Math.max(0, roundMoney(balance));
  const upiLink = upiVpa
    ? `upi://pay?pa=${encodeURIComponent(upiVpa)}&pn=${encodeURIComponent(payeeName)}&am=${amt.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Khata-${customer.name}`)}`
    : '';
  const defaultMessage =
    `Namaste ${customer.name} ji,\n\n` +
    `*${businessName}* par aapka *₹${amt.toLocaleString('en-IN')}* Hisaab/Khata balance pending hai.\n` +
    (upiVpa
      ? `\nKripya upar diye gaye **UPI QR Code** ko scan karke ya UPI ID \`${upiVpa}\` par payment karein.\n`
      : '\nKripya jald hi counter ya rider ke paas payment jama karein.\n') +
    `\nDhanyavaad! 🙏`;
  return { upiVpa, businessName, payeeName, amt, upiLink, defaultMessage };
}

export type KhataSource = 'pos' | 'rider' | 'admin';

export interface RecordUdhaarInput {
  customerId: string;
  orderId?: string | null;
  amount: number;
  source?: KhataSource;
  note?: string | null;
  actorId?: string | null;
  overrideLimit?: boolean;
}

export interface RecordJamaInput {
  customerId: string;
  orderId?: string | null;
  amount: number;
  paymentMode: 'cash' | 'upi' | 'card';
  source?: KhataSource;
  note?: string | null;
  actorId?: string | null;
}

function roundMoney(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function ensureKhataAccountRow(db: ReturnType<typeof getDatabase>, customerId: string): void {
  const customer = db
    .prepare('SELECT id, is_active FROM customers WHERE id = ?')
    .get(customerId) as { id: string; is_active: number } | undefined;
  if (!customer || !customer.is_active) {
    throw Object.assign(new Error('Customer not found or inactive'), { statusCode: 404 });
  }
  const timestamp = now();
  db.prepare(
    `INSERT OR IGNORE INTO khata_accounts (
      customer_id, credit_limit, total_udhaar, total_paid, current_balance, is_blocked, updated_at
    ) VALUES (?, 0, 0, 0, 0, 0, ?)`,
  ).run(customerId, timestamp);
}

/** Atomically records a credit charge (Udhaar) into the append-only Khata ledger. */
export function recordKhataUdhaar(
  db: ReturnType<typeof getDatabase>,
  input: RecordUdhaarInput,
): { txId: string; currentBalance: number; creditLimit: number } {
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw Object.assign(new Error('Amount must be greater than 0'), { statusCode: 400 });
  }

  const run = db.transaction(() => {
    ensureKhataAccountRow(db, input.customerId);
    const acc = db
      .prepare('SELECT * FROM khata_accounts WHERE customer_id = ?')
      .get(input.customerId) as {
      customer_id: string;
      credit_limit: number;
      total_udhaar: number;
      total_paid: number;
      current_balance: number;
      is_blocked: number;
    };

    if (acc.is_blocked) {
      throw Object.assign(new Error('Customer Khata is blocked for credit orders'), {
        statusCode: 403,
      });
    }

    const nextBalance = roundMoney(acc.current_balance + amount);
    if (acc.credit_limit > 0 && nextBalance > acc.credit_limit && !input.overrideLimit) {
      throw Object.assign(
        new Error(
          `Credit limit exceeded (Limit: ${acc.credit_limit}, New Balance: ${nextBalance})`,
        ),
        { statusCode: 409 },
      );
    }

    const txId = `kh_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const timestamp = now();
    db.prepare(
      `INSERT INTO khata_transactions (
        id, customer_id, order_id, type, amount, payment_mode, source, note, actor_id, created_at
      ) VALUES (?, ?, ?, 'udhaar', ?, 'khata', ?, ?, ?, ?)`,
    ).run(
      txId,
      input.customerId,
      input.orderId || null,
      amount,
      input.source || 'pos',
      input.note ? String(input.note).slice(0, 240) : null,
      input.actorId || null,
      timestamp,
    );

    db.prepare(
      `UPDATE khata_accounts
       SET total_udhaar = ?, current_balance = ?, last_transaction_at = ?, updated_at = ?
       WHERE customer_id = ?`,
    ).run(roundMoney(acc.total_udhaar + amount), nextBalance, timestamp, timestamp, input.customerId);

    return { txId, currentBalance: nextBalance, creditLimit: acc.credit_limit };
  });

  return run();
}

/** Atomically records a payment collection (Jama) into the append-only Khata ledger. */
export function recordKhataJama(
  db: ReturnType<typeof getDatabase>,
  input: RecordJamaInput,
): { txId: string; currentBalance: number } {
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw Object.assign(new Error('Payment amount must be greater than 0'), { statusCode: 400 });
  }
  const allowedModes = new Set(['cash', 'upi', 'card']);
  if (!allowedModes.has(input.paymentMode)) {
    throw Object.assign(new Error('Invalid payment mode'), { statusCode: 400 });
  }

  const run = db.transaction(() => {
    ensureKhataAccountRow(db, input.customerId);
    const acc = db
      .prepare('SELECT * FROM khata_accounts WHERE customer_id = ?')
      .get(input.customerId) as {
      total_udhaar: number;
      total_paid: number;
      current_balance: number;
    };

    const nextPaid = roundMoney(acc.total_paid + amount);
    const nextBalance = roundMoney(acc.current_balance - amount);
    const txId = `kh_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const timestamp = now();

    db.prepare(
      `INSERT INTO khata_transactions (
        id, customer_id, order_id, type, amount, payment_mode, source, note, actor_id, created_at
      ) VALUES (?, ?, ?, 'jama', ?, ?, ?, ?, ?, ?)`,
    ).run(
      txId,
      input.customerId,
      input.orderId || null,
      amount,
      input.paymentMode,
      input.source || 'pos',
      input.note ? String(input.note).slice(0, 240) : null,
      input.actorId || null,
      timestamp,
    );

    db.prepare(
      `UPDATE khata_accounts
       SET total_paid = ?, current_balance = ?, last_transaction_at = ?, updated_at = ?
       WHERE customer_id = ?`,
    ).run(nextPaid, nextBalance, timestamp, timestamp, input.customerId);

    return { txId, currentBalance: nextBalance };
  });

  return run();
}

router.get(
  '/summary',
  requirePermission('customers.view'),
  asyncHandler(async (_req: Request, res: Response) => {
    const db = getDatabase();
    ensureKhataReminderColumn(db);
    const totals = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN current_balance > 0 THEN current_balance ELSE 0 END), 0) AS total_receivable,
          COALESCE(SUM(total_udhaar), 0) AS total_udhaar,
          COALESCE(SUM(total_paid), 0) AS total_paid,
          COUNT(CASE WHEN current_balance > 0 THEN 1 END) AS pending_accounts,
          COUNT(CASE WHEN credit_limit > 0 AND current_balance > credit_limit THEN 1 END) AS over_limit_accounts
         FROM khata_accounts`,
      )
      .get() as Record<string, number>;

    const todayRow = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN type = 'jama' THEN amount ELSE 0 END), 0) AS collected_today,
          COALESCE(SUM(CASE WHEN type = 'udhaar' THEN amount ELSE 0 END), 0) AS udhaar_today
         FROM khata_transactions
         WHERE date(created_at) = date('now')`,
      )
      .get() as { collected_today: number; udhaar_today: number };

    const channelRows = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN kt.type = 'udhaar' AND (kt.source = 'rider' OR COALESCE(o.type, '') = 'delivery' OR COALESCE(t.location_type, '') = 'delivery') THEN kt.amount ELSE 0 END), 0) AS delivery_udhaar,
          COALESCE(SUM(CASE WHEN kt.type = 'udhaar' AND NOT (kt.source = 'rider' OR COALESCE(o.type, '') = 'delivery' OR COALESCE(t.location_type, '') = 'delivery') AND COALESCE(o.order_source, '') = 'qr_order' THEN kt.amount ELSE 0 END), 0) AS qr_udhaar,
          COALESCE(SUM(CASE WHEN kt.type = 'udhaar' AND NOT (kt.source = 'rider' OR COALESCE(o.type, '') = 'delivery' OR COALESCE(t.location_type, '') = 'delivery') AND COALESCE(o.order_source, '') != 'qr_order' THEN kt.amount ELSE 0 END), 0) AS pos_udhaar,
          COUNT(DISTINCT CASE WHEN ka.current_balance > 0 AND (kt.source = 'rider' OR COALESCE(o.type, '') = 'delivery' OR COALESCE(t.location_type, '') = 'delivery') THEN kt.customer_id END) AS delivery_pending_accounts
         FROM khata_transactions kt
         LEFT JOIN khata_accounts ka ON ka.customer_id = kt.customer_id
         LEFT JOIN orders o ON o.id = kt.order_id
         LEFT JOIN tables t ON t.id = o.table_id`,
      )
      .get() as {
        delivery_udhaar: number;
        qr_udhaar: number;
        pos_udhaar: number;
        delivery_pending_accounts: number;
      };

    res.json({
      total_receivable: roundMoney(totals.total_receivable || 0),
      total_udhaar: roundMoney(totals.total_udhaar || 0),
      total_paid: roundMoney(totals.total_paid || 0),
      pending_accounts: totals.pending_accounts || 0,
      over_limit_accounts: totals.over_limit_accounts || 0,
      collected_today: roundMoney(todayRow?.collected_today || 0),
      udhaar_today: roundMoney(todayRow?.udhaar_today || 0),
      channel_breakdown: {
        delivery_udhaar: roundMoney(channelRows?.delivery_udhaar || 0),
        qr_udhaar: roundMoney(channelRows?.qr_udhaar || 0),
        pos_udhaar: roundMoney(channelRows?.pos_udhaar || 0),
        delivery_pending_accounts: channelRows?.delivery_pending_accounts || 0,
      },
    });
  }),
);

router.get(
  '/accounts',
  requirePermission('customers.view'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    ensureKhataReminderColumn(db);
    const q = String(req.query.q || '').trim().toLowerCase();
    const includeAll = req.query.all === '1' || req.query.all === 'true';
    const channel = String(req.query.channel || 'all').trim().toLowerCase();
    const statusFilter = String(req.query.status || 'all').trim().toLowerCase();
    const sortBy = String(req.query.sort || 'balance').trim().toLowerCase();

    const whereParts = ['c.is_active = 1'];
    const params: unknown[] = [];

    if (!includeAll) {
      whereParts.push('(ka.customer_id IS NOT NULL)');
    }
    if (q) {
      whereParts.push('(LOWER(c.name) LIKE ? OR LOWER(COALESCE(c.phone, \'\')) LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    const rows = db
      .prepare(
        `SELECT
          c.id AS customer_id,
          c.name,
          c.phone,
          c.address,
          COALESCE(ka.credit_limit, 0) AS credit_limit,
          COALESCE(ka.total_udhaar, 0) AS total_udhaar,
          COALESCE(ka.total_paid, 0) AS total_paid,
          COALESCE(ka.current_balance, 0) AS current_balance,
          COALESCE(ka.is_blocked, 0) AS is_blocked,
          ka.notes,
          ka.last_transaction_at,
          ka.last_reminder_at,
          COALESCE((
            SELECT SUM(kt.amount)
            FROM khata_transactions kt
            LEFT JOIN orders o ON o.id = kt.order_id
            LEFT JOIN tables t ON t.id = o.table_id
            WHERE kt.customer_id = c.id AND kt.type = 'udhaar'
              AND (kt.source = 'rider' OR COALESCE(o.type, '') = 'delivery' OR COALESCE(t.location_type, '') = 'delivery')
          ), 0) AS delivery_udhaar,
          COALESCE((
            SELECT SUM(kt.amount)
            FROM khata_transactions kt
            LEFT JOIN orders o ON o.id = kt.order_id
            LEFT JOIN tables t ON t.id = o.table_id
            WHERE kt.customer_id = c.id AND kt.type = 'udhaar'
              AND NOT (kt.source = 'rider' OR COALESCE(o.type, '') = 'delivery' OR COALESCE(t.location_type, '') = 'delivery')
              AND COALESCE(o.order_source, '') = 'qr_order'
          ), 0) AS qr_udhaar,
          COALESCE((
            SELECT SUM(kt.amount)
            FROM khata_transactions kt
            LEFT JOIN orders o ON o.id = kt.order_id
            LEFT JOIN tables t ON t.id = o.table_id
            WHERE kt.customer_id = c.id AND kt.type = 'udhaar'
              AND NOT (kt.source = 'rider' OR COALESCE(o.type, '') = 'delivery' OR COALESCE(t.location_type, '') = 'delivery')
              AND COALESCE(o.order_source, '') != 'qr_order'
          ), 0) AS pos_udhaar,
          COALESCE((SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.status != 'cancelled'), 0) AS total_orders,
          COALESCE((SELECT COUNT(*) FROM orders o LEFT JOIN tables t ON t.id = o.table_id WHERE o.customer_id = c.id AND o.status != 'cancelled' AND (o.type = 'delivery' OR t.location_type = 'delivery')), 0) AS delivery_orders,
          COALESCE((SELECT COUNT(*) FROM orders o LEFT JOIN tables t ON t.id = o.table_id WHERE o.customer_id = c.id AND o.status != 'cancelled' AND o.order_source = 'qr_order' AND COALESCE(t.location_type,'') != 'delivery' AND o.type != 'delivery'), 0) AS qr_orders,
          COALESCE((SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.status != 'cancelled' AND COALESCE(o.order_source,'') != 'qr_order' AND o.type != 'delivery'), 0) AS pos_orders
         FROM customers c
         ${includeAll ? 'LEFT JOIN' : 'INNER JOIN'} khata_accounts ka ON ka.customer_id = c.id
         WHERE ${whereParts.join(' AND ')}
         ORDER BY COALESCE(ka.current_balance, 0) DESC, c.name ASC
         LIMIT 250`,
      )
      .all(...params) as Array<Record<string, unknown>>;

    const filtered = rows.filter((r) => {
      if (channel === 'delivery' && Number(r.delivery_udhaar || 0) <= 0) return false;
      if (channel === 'qr' && Number(r.qr_udhaar || 0) <= 0) return false;
      if (channel === 'pos' && Number(r.pos_udhaar || 0) <= 0) return false;
      const bal = Number(r.current_balance || 0);
      const lim = Number(r.credit_limit || 0);
      if (statusFilter === 'pending' && bal <= 0) return false;
      if (statusFilter === 'over_limit' && !(lim > 0 && bal > lim)) return false;
      if (statusFilter === 'blocked' && !Number(r.is_blocked || 0)) return false;
      return true;
    });

    if (sortBy === 'recent') {
      filtered.sort((a, b) =>
        String(b.last_transaction_at || '').localeCompare(String(a.last_transaction_at || '')),
      );
    } else if (sortBy === 'name') {
      filtered.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    }

    res.json({ accounts: filtered });
  }),
);

router.get(
  '/accounts/:customerId',
  requirePermission('customers.view'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const customerId = String(req.params.customerId || '').trim();
    const customer = db
      .prepare('SELECT id, name, phone, address, is_active FROM customers WHERE id = ?')
      .get(customerId) as
      | { id: string; name: string; phone: string | null; address: string | null; is_active: number }
      | undefined;

    if (!customer || !customer.is_active) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const account = db
      .prepare('SELECT * FROM khata_accounts WHERE customer_id = ?')
      .get(customerId) || {
      customer_id: customerId,
      credit_limit: 0,
      total_udhaar: 0,
      total_paid: 0,
      current_balance: 0,
      is_blocked: 0,
      notes: null,
      last_transaction_at: null,
    };

    const transactions = db
      .prepare(
        `SELECT * FROM khata_transactions
         WHERE customer_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT 200`,
      )
      .all(customerId);

    const recentOrders = db
      .prepare(
        `SELECT
          o.id,
          o.order_number,
          o.type,
          o.order_source,
          o.total,
          o.status,
          o.delivery_status,
          o.delivery_payment_mode,
          o.delivery_address,
          o.delivery_notes,
          o.delivery_delivered_at,
          o.special_instructions,
          o.created_at,
          t.number AS location_name,
          t.location_type,
          r.name AS rider_name,
          COALESCE(o.delivery_payment_mode, o.expected_payment_method) AS resolved_payment_mode
         FROM orders o
         LEFT JOIN tables t ON t.id = o.table_id
         LEFT JOIN riders r ON r.id = o.delivery_rider_id
         WHERE o.customer_id = ? AND o.status != 'cancelled'
         ORDER BY o.created_at DESC
         LIMIT 30`,
      )
      .all(customerId) as Array<Record<string, unknown>>;

    const orderIds = recentOrders.map((o) => String(o.id)).filter(Boolean);
    const itemsByOrder = new Map<string, Array<{ product_name: string; quantity: number; total: number }>>();
    if (orderIds.length > 0) {
      const ph = orderIds.map(() => '?').join(',');
      const itemRows = db
        .prepare(
          `SELECT order_id, product_name, quantity, total
           FROM order_items
           WHERE order_id IN (${ph}) AND status NOT IN ('voided', 'void_adjustment', 'cancelled')`,
        )
        .all(...orderIds) as Array<{ order_id: string; product_name: string; quantity: number; total: number }>;
      for (const it of itemRows) {
        const oid = String(it.order_id);
        if (!itemsByOrder.has(oid)) itemsByOrder.set(oid, []);
        itemsByOrder.get(oid)!.push({
          product_name: it.product_name,
          quantity: Number(it.quantity || 1),
          total: roundMoney(Number(it.total || 0)),
        });
      }
    }

    const enrichedOrders = recentOrders.map((o) => {
      const items = itemsByOrder.get(String(o.id)) || [];
      const items_summary = items.map((i) => `${i.quantity}x ${i.product_name}`).join(', ');
      return { ...o, items, items_summary };
    });

    const directPayAgg = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN LOWER(COALESCE(o.delivery_payment_mode, o.expected_payment_method, '')) = 'cash' THEN o.total ELSE 0 END), 0) AS cash_paid,
          COALESCE(SUM(CASE WHEN LOWER(COALESCE(o.delivery_payment_mode, o.expected_payment_method, '')) = 'upi' THEN o.total ELSE 0 END), 0) AS upi_paid,
          COALESCE(SUM(CASE WHEN LOWER(COALESCE(o.delivery_payment_mode, o.expected_payment_method, '')) = 'card' THEN o.total ELSE 0 END), 0) AS card_paid
         FROM orders o
         WHERE o.customer_id = ? AND o.status = 'completed'`,
      )
      .get(customerId) as { cash_paid: number; upi_paid: number; card_paid: number };

    const jamaAgg = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN payment_mode = 'cash' THEN amount ELSE 0 END), 0) AS jama_cash,
          COALESCE(SUM(CASE WHEN payment_mode = 'upi' THEN amount ELSE 0 END), 0) AS jama_upi,
          COALESCE(SUM(CASE WHEN payment_mode = 'card' THEN amount ELSE 0 END), 0) AS jama_card
         FROM khata_transactions
         WHERE customer_id = ? AND type = 'jama'`,
      )
      .get(customerId) as { jama_cash: number; jama_upi: number; jama_card: number };

    const orderAgg = db
      .prepare(
        `SELECT
          COUNT(*) AS total_orders,
          COALESCE(SUM(o.total), 0) AS total_spent,
          COUNT(CASE WHEN o.type = 'delivery' OR t.location_type = 'delivery' THEN 1 END) AS delivery_orders,
          COUNT(CASE WHEN o.order_source = 'qr_order' AND COALESCE(t.location_type,'') != 'delivery' AND o.type != 'delivery' THEN 1 END) AS qr_orders,
          COUNT(CASE WHEN COALESCE(o.order_source,'') != 'qr_order' AND o.type != 'delivery' THEN 1 END) AS pos_orders,
          MAX(o.created_at) AS last_order_at
         FROM orders o
         LEFT JOIN tables t ON t.id = o.table_id
         WHERE o.customer_id = ? AND o.status != 'cancelled'`,
      )
      .get(customerId) as Record<string, unknown>;

    const rawBal = roundMoney(Number((account as { current_balance?: number }).current_balance || 0));
    res.json({
      customer,
      account,
      transactions,
      recent_orders: enrichedOrders,
      payment_summary: {
        cash_paid: roundMoney(Number(directPayAgg?.cash_paid || 0) + Number(jamaAgg?.jama_cash || 0)),
        upi_paid: roundMoney(Number(directPayAgg?.upi_paid || 0) + Number(jamaAgg?.jama_upi || 0)),
        card_paid: roundMoney(Number(directPayAgg?.card_paid || 0) + Number(jamaAgg?.jama_card || 0)),
        khata_settled: roundMoney(Number((account as { total_paid?: number }).total_paid || 0)),
        khata_pending: rawBal > 0 ? rawBal : 0,
        advance_balance: rawBal < 0 ? roundMoney(Math.abs(rawBal)) : 0,
      },
      profile_stats: {
        total_orders: Number(orderAgg?.total_orders || 0),
        total_spent: roundMoney(Number(orderAgg?.total_spent || 0)),
        delivery_orders: Number(orderAgg?.delivery_orders || 0),
        qr_orders: Number(orderAgg?.qr_orders || 0),
        pos_orders: Number(orderAgg?.pos_orders || 0),
        last_order_at: orderAgg?.last_order_at || null,
      },
      store_upi: {
        upi_vpa: getSettingValue('upi_vpa') || '',
        upi_payee_name: getSettingValue('upi_payee_name') || getSettingValue('business_name') || 'FoodNex',
        business_name: getSettingValue('business_name') || 'FoodNex',
      },
    });
  }),
);

router.post(
  '/udhaar',
  requirePermission('customers.edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const userId = (req as Request & { user?: { userId?: string } }).user?.userId || null;
    const { customer_id, order_id, amount, note, override_limit } = req.body || {};
    if (!customer_id) {
      return res.status(400).json({ error: 'customer_id is required' });
    }
    try {
      const result = recordKhataUdhaar(db, {
        customerId: String(customer_id),
        orderId: order_id ? String(order_id) : null,
        amount: Number(amount),
        source: 'pos',
        note: note ? String(note) : null,
        actorId: userId,
        overrideLimit: Boolean(override_limit),
      });
      pushKhataSummaryToSuperAdmin(db);
      res.status(201).json({ ok: true, ...result });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ error: err?.message || 'Failed to record udhaar' });
    }
  }),
);

router.post(
  '/jama',
  requirePermission('customers.edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const userId = (req as Request & { user?: { userId?: string } }).user?.userId || null;
    const { customer_id, order_id, amount, payment_mode, note } = req.body || {};
    if (!customer_id) {
      return res.status(400).json({ error: 'customer_id is required' });
    }
    try {
      const result = recordKhataJama(db, {
        customerId: String(customer_id),
        orderId: order_id ? String(order_id) : null,
        amount: Number(amount),
        paymentMode: (payment_mode || 'cash') as 'cash' | 'upi' | 'card',
        source: 'pos',
        note: note ? String(note) : null,
        actorId: userId,
      });
      pushKhataSummaryToSuperAdmin(db);
      res.status(201).json({ ok: true, ...result });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ error: err?.message || 'Failed to record payment' });
    }
  }),
);

router.patch(
  '/accounts/:customerId',
  requirePermission('customers.edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const customerId = String(req.params.customerId || '').trim();
    const { credit_limit, is_blocked, notes } = req.body || {};

    try {
      ensureKhataAccountRow(db, customerId);
    } catch (err: any) {
      return res.status(err?.statusCode || 404).json({ error: err?.message || 'Customer not found' });
    }

    const updates: string[] = ['updated_at = ?'];
    const params: unknown[] = [now()];

    if (credit_limit !== undefined) {
      const limitNum = roundMoney(Number(credit_limit));
      if (!Number.isFinite(limitNum) || limitNum < 0) {
        return res.status(400).json({ error: 'credit_limit must be 0 or greater' });
      }
      updates.push('credit_limit = ?');
      params.push(limitNum);
    }
    if (is_blocked !== undefined) {
      updates.push('is_blocked = ?');
      params.push(is_blocked ? 1 : 0);
    }
    if (notes !== undefined) {
      updates.push('notes = ?');
      params.push(notes ? String(notes).slice(0, 500) : null);
    }

    params.push(customerId);
    db.prepare(`UPDATE khata_accounts SET ${updates.join(', ')} WHERE customer_id = ?`).run(...params);
    const updated = db.prepare('SELECT * FROM khata_accounts WHERE customer_id = ?').get(customerId);
    res.json({ ok: true, account: updated });
  }),
);

router.get(
  '/accounts/:customerId/export',
  requirePermission('customers.view'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const customerId = String(req.params.customerId || '').trim();
    const customer = db
      .prepare('SELECT id, name, phone FROM customers WHERE id = ?')
      .get(customerId) as { id: string; name: string; phone: string | null } | undefined;
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    const rows = db
      .prepare(
        `SELECT created_at, type, amount, payment_mode, source, order_id, note
         FROM khata_transactions
         WHERE customer_id = ?
         ORDER BY created_at DESC, rowid DESC`,
      )
      .all(customerId) as Array<Record<string, unknown>>;

    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = ['Date', 'Type', 'Amount', 'Payment Mode', 'Source', 'Order ID', 'Note'].join(',');
    const lines = rows.map((r) =>
      [r.created_at, r.type, r.amount, r.payment_mode, r.source, r.order_id, r.note]
        .map(escapeCsv)
        .join(','),
    );
    const csv = [header, ...lines].join('\r\n');
    const safeFile = customer.name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'customer';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="khata-${safeFile}.csv"`);
    res.send(csv);
  }),
);

router.get(
  '/accounts/:customerId/qr-slip',
  requirePermission('customers.view'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    const customerId = String(req.params.customerId || '').trim();
    const customer = db
      .prepare('SELECT id, name, phone FROM customers WHERE id = ?')
      .get(customerId) as { id: string; name: string; phone: string | null } | undefined;
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    const account = db
      .prepare('SELECT current_balance FROM khata_accounts WHERE customer_id = ?')
      .get(customerId) as { current_balance: number } | undefined;
    const balance = Number(account?.current_balance || 0);
    const slip = buildKhataUpiSlip(db, customer, balance);
    const qrDataUrl = slip.upiLink
      ? await QRCode.toDataURL(slip.upiLink, { width: 380, margin: 2 })
      : '';
    res.json({
      customer_id: customer.id,
      customer_name: customer.name,
      customer_phone: customer.phone,
      pending_balance: slip.amt,
      upi_vpa: slip.upiVpa,
      store_name: slip.businessName,
      upi_link: slip.upiLink,
      qr_data_url: qrDataUrl,
      message_preview: slip.defaultMessage,
      whatsapp_connected: getWhatsAppStatus().state === 'connected',
    });
  }),
);

router.post(
  '/accounts/:customerId/send-reminder',
  requirePermission('customers.view'),
  asyncHandler(async (req: Request, res: Response) => {
    const db = getDatabase();
    ensureKhataReminderColumn(db);
    const customerId = String(req.params.customerId || '').trim();
    const customer = db
      .prepare('SELECT id, name, phone FROM customers WHERE id = ?')
      .get(customerId) as { id: string; name: string; phone: string | null } | undefined;
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    const phoneE164 = normalizePhoneE164(customer.phone);
    if (!phoneE164) {
      return res.status(400).json({ error: 'Customer phone number is missing' });
    }

    const account = db
      .prepare('SELECT current_balance FROM khata_accounts WHERE customer_id = ?')
      .get(customerId) as { current_balance: number } | undefined;
    const balance = Number(account?.current_balance || 0);
    if (balance <= 0) {
      return res.status(400).json({ error: 'No pending Udhaar balance for this customer' });
    }

    const waStatus = getWhatsAppStatus();
    if (waStatus.state !== 'connected') {
      return res.status(400).json({
        error: 'WhatsApp is not connected on this POS. Connect WhatsApp first or use wa.me fallback.',
      });
    }

    const slip = buildKhataUpiSlip(db, customer, balance);
    const customMsg = String(req.body?.message || '').trim();
    const bodyText = customMsg || slip.defaultMessage;
    const includeQr = req.body?.include_qr !== false;
    const imageBuffer =
      includeQr && slip.upiLink
        ? await QRCode.toBuffer(slip.upiLink, { width: 420, margin: 2 })
        : undefined;

    const userId = (req as Request & { user?: { userId?: string } }).user?.userId || null;
    const result = await sendWhatsAppMessage({
      phoneE164,
      body: bodyText,
      billId: null,
      customerId: customer.id,
      kind: 'manual_reply',
      userId,
      imageBuffer,
    });

    if (!result.ok) {
      return res.status(502).json({ error: result.error || 'Failed to send WhatsApp reminder' });
    }

    const ts = now();
    db.prepare('UPDATE khata_accounts SET last_reminder_at = ?, updated_at = ? WHERE customer_id = ?').run(
      ts,
      ts,
      customer.id,
    );

    res.json({
      ok: true,
      sent_with_qr: Boolean(imageBuffer),
      message_id: result.messageId || null,
      last_reminder_at: ts,
    });
  }),
);

export { router as khataRoutes };
