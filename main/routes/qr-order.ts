import { randomUUID } from 'node:crypto';
import { Router, Request, Response } from 'express';
import expressRateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import { parsePhoneE164 } from '../lib/phone';
import {
  attachEffectiveAddons,
  generateOrderNumber,
  getDatabase,
  getSettingValue,
  insertOrderItemAddons,
  now,
  parseItemJson,
  parseRowJson,
  recordOrderAudit,
  withTxn,
} from '../db';
import { asyncHandler } from '../middleware/async-handler';
import {
  calculateDocumentTaxes,
  combineItemAndChargeTaxes,
  getConfiguredChargeTaxCategories,
} from '../services/tax';
import { getCurrencyFractionDigits, getCurrencyMinorUnitFactor, getCurrencySymbol } from '../countries';
import { getTenantCurrency } from '../services/refund';
import { buildAppliedCharges, serializeAppliedCharges } from '../services/charges';
import { resolveOrderItemVariant, variantUnitPrice } from '../services/product-variants';
import { applyRecipeSnapshot, buildRecipeSnapshot, extractOrderItemCostFromSnapshot } from '../services/recipes';
import { adjustProductStock, resolveInventoryDeduction } from '../services/inventory';
import { notifyKdsUpdate, notifyOrderUpdated, notifyQrOrderReceived, notifyWaiterCall } from '../services/kds';
import { cloudSync } from '../services/cloud-sync';
import { buildUpiUri } from '../../shared/upi';
import { getUpiSettings } from '../services/active-upi';
import { buildMobileOwnerUrl, syncQrCloudOnce } from '../services/qr-cloud-sync';
import { requireAuth } from '../server';
import { requirePermission } from '../services/authorization';

const router = Router();

const qrReadLimit = expressRateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
});

const qrWriteLimit = expressRateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

interface TableRow {
  id: string;
  number: string;
  capacity: number;
  status: string;
  location_type?: string;
  floor?: string | null;
  is_active: number;
  qr_token: string | null;
  qr_pin?: string | null;
  qr_pin_rotated_at?: string | null;
}

function findTableByToken(token: string): TableRow | null {
  const clean = token.trim();
  if (!clean || clean.length > 128) return null;
  const row = getDatabase()
    .prepare(
      'SELECT id, number, capacity, status, location_type, floor, is_active, qr_token, qr_pin, qr_pin_rotated_at FROM tables WHERE qr_token = ? AND is_active = 1',
    )
    .get(clean) as TableRow | undefined;
  return row ?? null;
}

function isQrOrderingEnabled(): boolean {
  return getSettingValue('qr_ordering_enabled') !== 'false';
}

export interface BlockedQrDevice {
  device_id: string;
  label?: string;
  reason?: string;
  blocked_at: string;
}

function getBlockedQrDevices(): BlockedQrDevice[] {
  const raw = getSettingValue('qr_blocked_devices');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((d) => d && typeof d.device_id === 'string' && d.device_id.trim())
      : [];
  } catch {
    return [];
  }
}

function isQrDeviceBlocked(deviceId: string): boolean {
  const clean = deviceId.trim();
  if (!clean) return false;
  return getBlockedQrDevices().some((d) => d.device_id === clean);
}

function isQrPinRequiredForLocation(locationType?: string | null): boolean {
  if (locationType === 'delivery') {
    return getSettingValue('qr_delivery_pin_enabled') === 'true';
  }
  if (locationType === 'room') {
    return getSettingValue('qr_room_pin_enabled') === 'true';
  }
  if (locationType === 'office') {
    return getSettingValue('qr_office_pin_enabled') === 'true';
  }
  return getSettingValue('qr_table_pin_enabled') === 'true';
}

function getPinLocationLabel(locationType?: string | null): string {
  if (locationType === 'room') return 'Room Standee';
  if (locationType === 'office') return 'Office Standee';
  return 'Dine-In Table';
}

function isQrTablePinValid(pin: string, table?: TableRow | null): boolean {
  const expected = (table?.qr_pin || getSettingValue('qr_table_pin') || '').trim();
  if (!expected) return true;
  return pin.trim() === expected;
}

export function generateRandomQrPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function rotateTableQrPin(tableId: string): string {
  const nextPin = generateRandomQrPin();
  const db = getDatabase();
  const ts = now();
  db.prepare(
    'UPDATE tables SET qr_pin = ?, qr_pin_rotated_at = ?, updated_at = ? WHERE id = ?',
  ).run(nextPin, ts, ts, tableId);
  return nextPin;
}

function isTablePinFixed(tableId: string): boolean {
  try {
    const parsed = JSON.parse(getSettingValue('qr_fixed_pin_table_ids') || '[]');
    return Array.isArray(parsed) && parsed.map(String).includes(String(tableId));
  } catch {
    return false;
  }
}

export function ensureTableQrPinFresh(table: TableRow): boolean {
  const currentPin = (table.qr_pin || '').trim();
  if (!currentPin) {
    table.qr_pin = rotateTableQrPin(table.id);
    table.qr_pin_rotated_at = now();
    return true;
  }
  if (isTablePinFixed(table.id)) return false;
  const isStandeeLocation = table.location_type === 'room' || table.location_type === 'office';
  if (!isQrPinRequiredForLocation(table.location_type)) return false;
  const schedule = isStandeeLocation
    ? (getSettingValue('qr_standee_pin_rotation') || 'fixed').trim()
    : (getSettingValue('qr_table_pin_rotation') || 'manual').trim();
  if (schedule !== 'daily' && schedule !== 'weekly' && schedule !== 'monthly') return false;
  const rotatedAtRaw = (table.qr_pin_rotated_at || '').trim();
  const rotatedAtMs = rotatedAtRaw ? Date.parse(rotatedAtRaw) : 0;
  const periodMs =
    schedule === 'daily'
      ? 24 * 60 * 60 * 1000
      : schedule === 'weekly'
        ? 7 * 24 * 60 * 60 * 1000
        : 30 * 24 * 60 * 60 * 1000;
  if (!Number.isFinite(rotatedAtMs) || Date.now() - rotatedAtMs >= periodMs) {
    table.qr_pin = rotateTableQrPin(table.id);
    table.qr_pin_rotated_at = now();
    return true;
  }
  return false;
}

function productRequiresKitchen(product: { requires_kitchen?: unknown }): boolean {
  return product.requires_kitchen === undefined || product.requires_kitchen === null
    ? true
    : Number(product.requires_kitchen) !== 0;
}

function loadActiveTableOrder(tableId: string, deviceId?: string) {
  const cleanDevice = typeof deviceId === 'string' ? deviceId.trim() : '';
  const db = getDatabase();
  const sql = cleanDevice
    ? `SELECT o.id, o.order_number, o.type, o.status, o.subtotal, o.tax_amount, o.total, o.order_source,
              o.estimated_prep_minutes, o.accepted_at, o.delivery_otp, o.delivery_status, o.delivery_payment_mode,
              o.created_at, r.name AS rider_name, r.phone AS rider_phone
       FROM orders o
       LEFT JOIN riders r ON r.id = o.delivery_rider_id
       WHERE o.table_id = ? AND o.qr_device_id = ? AND o.status NOT IN ('completed', 'cancelled')
       ORDER BY o.id DESC LIMIT 1`
    : `SELECT o.id, o.order_number, o.type, o.status, o.subtotal, o.tax_amount, o.total, o.order_source,
              o.estimated_prep_minutes, o.accepted_at, o.delivery_otp, o.delivery_status, o.delivery_payment_mode,
              o.created_at, r.name AS rider_name, r.phone AS rider_phone
       FROM orders o
       LEFT JOIN riders r ON r.id = o.delivery_rider_id
       WHERE o.table_id = ? AND o.qr_device_id IS NULL AND o.status NOT IN ('completed', 'cancelled')
       ORDER BY o.id DESC LIMIT 1`;
  const order = parseRowJson(
    (cleanDevice ? db.prepare(sql).get(tableId, cleanDevice) : db.prepare(sql).get(tableId)) as any,
  );
  if (!order) return null;
  const items = attachEffectiveAddons(
    db,
    db
      .prepare(
        'SELECT id, product_id, product_name, quantity, unit_price, subtotal, total, status FROM order_items WHERE order_id = ? ORDER BY rowid ASC',
      )
      .all(order.id)
      .map(parseItemJson) as any[],
  );
  return { ...order, items };
}

function loadRecentTerminalTableOrder(tableId: string, deviceId?: string) {
  const cleanDevice = typeof deviceId === 'string' ? deviceId.trim() : '';
  const db = getDatabase();
  const sql = cleanDevice
    ? `SELECT id, order_number, status, subtotal, tax_amount, total, order_source, estimated_prep_minutes, accepted_at, created_at
       FROM orders
       WHERE table_id = ?
         AND qr_device_id = ?
         AND status IN ('completed', 'cancelled')
         AND created_at >= datetime('now', '-30 minutes')
       ORDER BY id DESC LIMIT 1`
    : `SELECT id, order_number, status, subtotal, tax_amount, total, order_source, estimated_prep_minutes, accepted_at, created_at
       FROM orders
       WHERE table_id = ?
         AND qr_device_id IS NULL
         AND status IN ('completed', 'cancelled')
         AND created_at >= datetime('now', '-30 minutes')
       ORDER BY id DESC LIMIT 1`;
  const order = parseRowJson(
    (cleanDevice ? db.prepare(sql).get(tableId, cleanDevice) : db.prepare(sql).get(tableId)) as any,
  );
  if (!order) return null;
  const items = attachEffectiveAddons(
    db,
    db
      .prepare(
        'SELECT id, product_id, product_name, quantity, unit_price, subtotal, total, status FROM order_items WHERE order_id = ? ORDER BY rowid ASC',
      )
      .all(order.id)
      .map(parseItemJson) as any[],
  );
  return { ...order, items };
}

export function upsertQrGuest(
  db: ReturnType<typeof getDatabase>,
  input: { name?: string; phone?: string; email?: string; whatsappOptIn?: boolean },
): { id: string; name: string; phone: string | null; email: string | null; whatsapp_opt_in: number } | null {
  const cleanName = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
  const rawPhone = typeof input.phone === 'string' ? input.phone.trim().slice(0, 30) : '';
  const country = getSettingValue('country') || getSettingValue('tenant_country') || 'IN';
  const parsedPhone = rawPhone ? parsePhoneE164(rawPhone, country) : null;
  const cleanPhone = parsedPhone?.e164 || rawPhone;
  const countryCode = parsedPhone?.countryCode || country;
  const cleanEmail = typeof input.email === 'string' ? input.email.trim().toLowerCase().slice(0, 120) : '';
  if (!cleanPhone && !cleanEmail) return null;

  const optIn = input.whatsappOptIn ? 1 : 0;
  const ts = now();

  let existing:
    | { id: string; name: string; phone: string | null; email: string | null; whatsapp_opt_in: number }
    | undefined;
  const cleanDigits = cleanPhone.replace(/\D/g, '');
  if (cleanPhone) {
    existing = db
      .prepare(
        'SELECT id, name, phone, email, COALESCE(whatsapp_opt_in, 0) AS whatsapp_opt_in FROM customers WHERE id IS NOT NULL AND (phone = ? OR phone = ? OR (phone_digits IS NOT NULL AND phone_digits = ?)) LIMIT 1',
      )
      .get(cleanPhone, rawPhone, cleanDigits) as typeof existing;
  }
  if (!existing && cleanEmail) {
    existing = db
      .prepare(
        'SELECT id, name, phone, email, COALESCE(whatsapp_opt_in, 0) AS whatsapp_opt_in FROM customers WHERE id IS NOT NULL AND LOWER(email) = LOWER(?) LIMIT 1',
      )
      .get(cleanEmail) as typeof existing;
  }

  if (existing) {
    const nextName = cleanName && cleanName !== 'Table Guest' ? cleanName : existing.name;
    const nextPhone = cleanPhone || existing.phone;
    const nextEmail = cleanEmail || existing.email;
    const nextOptIn = input.whatsappOptIn !== undefined ? optIn : existing.whatsapp_opt_in;
    db.prepare(
      `UPDATE customers
       SET name = ?, phone = ?, country_code = COALESCE(country_code, ?), email = ?, whatsapp_opt_in = ?, qr_guest_source = COALESCE(qr_guest_source, 'qr_menu'), updated_at = ?
       WHERE id = ?`,
    ).run(nextName, nextPhone, countryCode, nextEmail, nextOptIn, ts, existing.id);
    return {
      id: existing.id,
      name: nextName,
      phone: nextPhone,
      email: nextEmail,
      whatsapp_opt_in: nextOptIn,
    };
  }

  const finalName = cleanName || 'QR Guest';
  const newId = `cust-${randomUUID()}`;
  db.prepare(
    `INSERT INTO customers (id, name, email, phone, country_code, whatsapp_opt_in, qr_guest_source, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'qr_menu', 1, ?, ?)`,
  ).run(newId, finalName, cleanEmail || null, cleanPhone || null, countryCode, optIn, ts, ts);
  return {
    id: newId,
    name: finalName,
    phone: cleanPhone || null,
    email: cleanEmail || null,
    whatsapp_opt_in: optIn,
  };
}

function loadTableOrderHistory(
  tableId: string,
  guestPhone?: string,
  guestEmail?: string,
  deviceId?: string,
) {
  const db = getDatabase();
  const cleanDevice = typeof deviceId === 'string' ? deviceId.trim() : '';
  const rawPhone = typeof guestPhone === 'string' ? guestPhone.trim() : '';
  const country = getSettingValue('country') || getSettingValue('tenant_country') || 'IN';
  const cleanPhone = (rawPhone ? parsePhoneE164(rawPhone, country)?.e164 : null) || rawPhone;
  const cleanEmail = typeof guestEmail === 'string' ? guestEmail.trim().toLowerCase() : '';
  const customerIds: string[] = [];
  if (cleanPhone) {
    const rows = db
      .prepare('SELECT id FROM customers WHERE id IS NOT NULL AND (phone = ? OR phone = ?)')
      .all(cleanPhone, rawPhone) as Array<{ id: string }>;
    for (const r of rows) customerIds.push(r.id);
  }
  if (cleanEmail) {
    const rows = db
      .prepare('SELECT id FROM customers WHERE id IS NOT NULL AND LOWER(email) = LOWER(?)')
      .all(cleanEmail) as Array<{ id: string }>;
    for (const r of rows) {
      if (!customerIds.includes(r.id)) customerIds.push(r.id);
    }
  }

  const conditions: string[] = [];
  const params: unknown[] = [];
  if (cleanDevice) {
    conditions.push('(table_id = ? AND qr_device_id = ?)');
    params.push(tableId, cleanDevice);
  }
  if (customerIds.length > 0) {
    conditions.push(`customer_id IN (${customerIds.map(() => '?').join(',')})`);
    params.push(...customerIds);
  }
  if (conditions.length === 0) return [];

  const orders = db
    .prepare(
      `SELECT id, order_number, status, subtotal, tax_amount, total, order_source, estimated_prep_minutes, accepted_at, created_at
       FROM orders
       WHERE ${conditions.join(' OR ')}
       ORDER BY id DESC LIMIT 20`,
    )
    .all(...params)
    .map(parseRowJson) as any[];
  return orders.map((order) => ({
    ...order,
    items: db
      .prepare(
        'SELECT id, product_id, product_name, quantity, unit_price, subtotal, total, status FROM order_items WHERE order_id = ? ORDER BY rowid ASC',
      )
      .all(order.id)
      .map(parseItemJson),
  }));
}

export const AUTO_CANCEL_TIMEOUT_REASON =
  'Auto-cancelled: 3-minute acceptance time limit exceeded';

/** Auto-cancel QR orders that were not accepted by the counter within 3 minutes. */
export function autoCancelExpiredPendingQrOrders(): number {
  const db = getDatabase();
  const pendingRows = db
    .prepare(
      `SELECT id, table_id, created_at FROM orders
       WHERE order_source IN ('qr_order', 'qr_cloud')
         AND status = 'pending'
         AND accepted_at IS NULL`,
    )
    .all() as Array<{ id: number; table_id: string | null; created_at: string }>;

  const cutoffMs = Date.now() - 180_000;
  const expired = pendingRows.filter((row) => {
    const raw = String(row.created_at || '').trim();
    if (!raw) return false;
    const hasZone = /Z$|[+-]\d{2}:?\d{2}$/i.test(raw);
    const iso = raw.includes('T') ? raw : raw.replace(' ', 'T');
    const ms = Date.parse(hasZone ? iso : `${iso}Z`);
    return Number.isFinite(ms) && ms <= cutoffMs;
  });

  if (expired.length === 0) return 0;

  const ts = now();
  const cancelOrder = db.prepare(
    `UPDATE orders
     SET status = 'cancelled',
         cancelled_at = ?,
         cancellation_reason = ?,
         updated_at = ?
     WHERE id = ? AND status = 'pending'`,
  );
  const cancelItems = db.prepare(
    `UPDATE order_items SET status = 'cancelled', updated_at = ? WHERE order_id = ? AND status != 'cancelled'`,
  );
  const countActiveForTable = db.prepare(
    `SELECT COUNT(*) AS cnt FROM orders WHERE table_id = ? AND status NOT IN ('completed', 'cancelled')`,
  );
  const freeTable = db.prepare(
    `UPDATE tables SET status = 'available', updated_at = ? WHERE id = ?`,
  );

  for (const row of expired) {
    cancelOrder.run(ts, AUTO_CANCEL_TIMEOUT_REASON, ts, row.id);
    cancelItems.run(ts, row.id);
    if (row.table_id) {
      const remaining = (countActiveForTable.get(row.table_id) as { cnt: number })?.cnt ?? 0;
      if (remaining === 0) freeTable.run(ts, row.table_id);
    }
  }
  notifyKdsUpdate();
  notifyOrderUpdated();
  return expired.length;
}

router.get(
  '/mobile-qr',
  requireAuth,
  asyncHandler(async (_req: Request, res: Response) => {
    const { mobileUrl, isCloudUrl, storeId } = buildMobileOwnerUrl();
    const qrDataUrl = await QRCode.toDataURL(mobileUrl, {
      errorCorrectionLevel: 'M',
      width: 240,
      margin: 1,
    });
    res.json({ mobileUrl, isCloudUrl, storeId, qrDataUrl });
  }),
);

router.get(
  '/waiter-calls',
  requireAuth,
  (_req: Request, res: Response) => {
    const calls = getDatabase()
      .prepare(
        `SELECT id, table_id, table_number, location_type, reason, guest_name, created_at
         FROM qr_waiter_calls
         WHERE status = 'pending'
         ORDER BY created_at DESC
         LIMIT 20`,
      )
      .all();
    res.json({ calls });
  },
);

router.post(
  '/waiter-calls/:id/resolve',
  requireAuth,
  (req: Request, res: Response) => {
    getDatabase()
      .prepare(
        "UPDATE qr_waiter_calls SET status = 'resolved', resolved_at = ? WHERE id = ?",
      )
      .run(now(), req.params.id);
    res.json({ ok: true });
  },
);

router.post('/:token/call-waiter', qrWriteLimit, (req: Request, res: Response) => {
  if (!isQrOrderingEnabled()) {
    return res.status(403).json({ error: 'QR table self-ordering is currently disabled' });
  }
  const table = findTableByToken(String(req.params.token || ''));
  if (!table) {
    return res.status(404).json({ error: 'Invalid or expired table QR code' });
  }
  const body = req.body || {};
  const deviceId = typeof body.device_id === 'string' ? body.device_id.trim().slice(0, 128) : '';
  if (deviceId && isQrDeviceBlocked(deviceId)) {
    return res.status(403).json({
      error: 'This device has been blocked from placing QR requests by the restaurant.',
    });
  }
  const reason =
    typeof body.reason === 'string' && body.reason.trim()
      ? body.reason.trim().slice(0, 120)
      : 'Need assistance';
  const guestName =
    typeof body.guest_name === 'string' && body.guest_name.trim()
      ? body.guest_name.trim().slice(0, 60)
      : 'Table Guest';

  const db = getDatabase();
  // Prevent duplicate spam within 60 seconds for the same table
  const recent = db
    .prepare(
      `SELECT id, table_id, table_number, location_type, reason, guest_name, created_at
       FROM qr_waiter_calls
       WHERE table_id = ? AND status = 'pending' AND created_at >= datetime('now', '-60 seconds')
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(table.id) as
    | {
        id: string;
        table_id: string;
        table_number: string;
        location_type: 'table' | 'room' | 'office';
        reason: string;
        guest_name: string;
        created_at: string;
      }
    | undefined;
  if (recent) {
    return res.json({ ok: true, call: recent, deduplicated: true });
  }

  const callId = `wc-${crypto.randomUUID()}`;
  const createdAt = now();
  const locType: 'table' | 'room' | 'office' =
    table.location_type === 'room'
      ? 'room'
      : table.location_type === 'office'
        ? 'office'
        : 'table';
  db.prepare(
    `INSERT INTO qr_waiter_calls (id, table_id, table_number, location_type, reason, guest_name, device_id, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
  ).run(callId, table.id, table.number, locType, reason, guestName, deviceId || null, createdAt);

  const callPayload = {
    id: callId,
    table_id: table.id,
    table_number: table.number,
    location_type: locType,
    reason,
    guest_name: guestName,
    created_at: createdAt,
  };
  notifyWaiterCall(callPayload);
  res.status(201).json({ ok: true, call: callPayload });
});

router.get('/:token', qrReadLimit, asyncHandler(async (req: Request, res: Response) => {
  if (!isQrOrderingEnabled()) {
    return res.status(403).json({ error: 'QR table self-ordering is currently disabled' });
  }
  const table = findTableByToken(String(req.params.token || ''));
  if (!table) {
    return res.status(404).json({ error: 'Invalid or expired table QR code' });
  }
  if (ensureTableQrPinFresh(table)) {
    void syncQrCloudOnce();
  }

  const db = getDatabase();
  const businessName = (getSettingValue('business_name') || 'Cafe').trim();
  const currency = getTenantCurrency() || 'INR';
  const currencySymbol = getCurrencySymbol(currency) || currency;

  const categories = db
    .prepare(
      `SELECT id, name, description, sort_order, color, icon, COALESCE(room_price_markup, 0) AS room_price_markup
       FROM categories
       WHERE is_active = 1 AND deleted_at IS NULL
       ORDER BY sort_order ASC, name ASC`,
    )
    .all() as Array<Record<string, any>>;
  const isRoom = table.location_type === 'room';
  const markupByCat = new Map<string, number>(
    categories.map((c) => [String(c.id), isRoom ? Number(c.room_price_markup || 0) : 0]),
  );

  const products = db
    .prepare(
      `SELECT id, category_id, name, description, price, image_url, sort_order, tags,
              track_inventory, stock_quantity, requires_kitchen
       FROM products
       WHERE is_active = 1 AND deleted_at IS NULL
       ORDER BY sort_order ASC, name ASC`,
    )
    .all() as Array<Record<string, any>>;

  const variants = db
    .prepare(
      `SELECT id, product_id, name, price, sort_order, is_active
       FROM product_variants
       WHERE is_active = 1
       ORDER BY sort_order ASC, name ASC`,
    )
    .all() as Array<Record<string, any>>;

  const variantsByProduct = new Map<string, Array<Record<string, any>>>();
  for (const v of variants) {
    const list = variantsByProduct.get(String(v.product_id)) || [];
    list.push(v);
    variantsByProduct.set(String(v.product_id), list);
  }

  const productAddonRows = db
    .prepare(
      `SELECT agp.product_id, ag.id AS group_id, ag.name AS group_name, ag.is_required, ag.min_selection, ag.max_selection
       FROM addon_group_product agp
       JOIN addon_groups ag ON ag.id = agp.addon_group_id
       WHERE ag.is_active = 1`,
    )
    .all() as Array<Record<string, any>>;

  const categoryAddonRows = db
    .prepare(
      `SELECT cag.category_id, ag.id AS group_id, ag.name AS group_name, ag.is_required, ag.min_selection, ag.max_selection
       FROM category_addon_groups cag
       JOIN addon_groups ag ON ag.id = cag.addon_group_id
       WHERE ag.is_active = 1`,
    )
    .all() as Array<Record<string, any>>;

  const addons = db
    .prepare(
      `SELECT id, addon_group_id, name, price, is_active, sort_order
       FROM addons
       WHERE is_active = 1
       ORDER BY sort_order ASC, name ASC`,
    )
    .all() as Array<Record<string, any>>;

  const addonsByGroup = new Map<string, Array<Record<string, any>>>();
  for (const a of addons) {
    const list = addonsByGroup.get(String(a.addon_group_id)) || [];
    list.push(a);
    addonsByGroup.set(String(a.addon_group_id), list);
  }

  const hydratedProducts = products.map((p) => {
    const pid = String(p.id);
    const cid = p.category_id ? String(p.category_id) : '';
    const seenGroups = new Map<string, any>();
    for (const row of [...productAddonRows.filter((r) => String(r.product_id) === pid), ...categoryAddonRows.filter((r) => String(r.category_id) === cid)]) {
      const gid = String(row.group_id);
      if (!seenGroups.has(gid)) {
        seenGroups.set(gid, {
          id: gid,
          name: row.group_name,
          is_required: Boolean(row.is_required),
          min_selection: Number(row.min_selection || 0),
          max_selection: Number(row.max_selection || 10),
          addons: addonsByGroup.get(gid) || [],
        });
      }
    }
    const roomExtra = markupByCat.get(cid) || 0;
    const prodVariants = (variantsByProduct.get(pid) || []).map((v) => ({
      ...v,
      price: Number(v.price || 0) + roomExtra,
    }));
    return {
      ...p,
      price: Number(p.price || 0) + roomExtra,
      variants: prodVariants,
      addon_groups: Array.from(seenGroups.values()),
    };
  });

  const reqDeviceId =
    typeof req.query.device_id === 'string' ? req.query.device_id.trim().slice(0, 128) : '';
  const activeOrder = loadActiveTableOrder(table.id, reqDeviceId);
  const upi = getUpiSettings();
  let upiQrDataUrl: string | null = null;
  let upiUri: string | null = null;
  if (activeOrder && activeOrder.total > 0 && upi.vpa) {
    upiUri = buildUpiUri({
      vpa: upi.vpa,
      payeeName: upi.payeeName,
      amount: Number(activeOrder.total),
      currency,
      orderNumber: activeOrder.order_number,
    });
    if (upiUri) {
      upiQrDataUrl = await QRCode.toDataURL(upiUri, {
        errorCorrectionLevel: 'M',
        width: 240,
        margin: 1,
      });
    }
  }

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    store: {
      business_name: businessName,
      currency,
      currency_symbol: currencySymbol,
      taxes_enabled: getSettingValue('taxes_enabled') === 'true',
      upi_enabled: Boolean(upi.vpa),
      upi_vpa: upi.vpa || null,
      upi_payee_name: upi.payeeName || null,
      google_client_id: getSettingValue('qr_google_client_id') || process.env.GOOGLE_CLIENT_ID || null,
      require_table_pin: isQrPinRequiredForLocation(table.location_type),
      device_blocked:
        typeof req.query.device_id === 'string' ? isQrDeviceBlocked(req.query.device_id) : false,
    },
    table: {
      id: table.id,
      number: table.number,
      location_type: table.location_type === 'room' ? 'room' : table.location_type === 'office' ? 'office' : 'table',
      capacity: table.capacity,
      status: table.status,
    },
    categories,
    products: hydratedProducts,
    active_order: activeOrder
      ? {
          ...activeOrder,
          upi_uri: upiUri,
          upi_qr_data_url: upiQrDataUrl,
        }
      : null,
    recent_order: activeOrder ? null : loadRecentTerminalTableOrder(table.id, reqDeviceId),
    order_history: loadTableOrderHistory(
      table.id,
      typeof req.query.guest_phone === 'string' ? req.query.guest_phone : undefined,
      typeof req.query.guest_email === 'string' ? req.query.guest_email : undefined,
      reqDeviceId,
    ),
  });
}));

router.get('/:token/status', qrReadLimit, (req: Request, res: Response) => {
  if (!isQrOrderingEnabled()) {
    return res.status(403).json({ error: 'QR table self-ordering is currently disabled' });
  }
  const table = findTableByToken(String(req.params.token || ''));
  if (!table) {
    return res.status(404).json({ error: 'Invalid or expired table QR code' });
  }
  if (ensureTableQrPinFresh(table)) {
    void syncQrCloudOnce();
  }
  res.setHeader('Cache-Control', 'no-store');
  const reqDeviceIdStatus =
    typeof req.query.device_id === 'string' ? req.query.device_id.trim().slice(0, 128) : '';
  const activeOrder = loadActiveTableOrder(table.id, reqDeviceIdStatus);
  res.json({
    table: { id: table.id, number: table.number, status: table.status },
    active_order: activeOrder,
    recent_order: activeOrder ? null : loadRecentTerminalTableOrder(table.id, reqDeviceIdStatus),
    order_history: loadTableOrderHistory(
      table.id,
      typeof req.query.guest_phone === 'string' ? req.query.guest_phone : undefined,
      typeof req.query.guest_email === 'string' ? req.query.guest_email : undefined,
      reqDeviceIdStatus,
    ),
  });
});

router.post('/:token/guest', qrWriteLimit, (req: Request, res: Response) => {
  if (!isQrOrderingEnabled()) {
    return res.status(403).json({ error: 'QR table self-ordering is currently disabled' });
  }
  const table = findTableByToken(String(req.params.token || ''));
  if (!table) {
    return res.status(404).json({ error: 'Invalid or expired table QR code' });
  }
  if (ensureTableQrPinFresh(table)) {
    void syncQrCloudOnce();
  }
  const body = req.body || {};
  const deviceId = typeof body.device_id === 'string' ? body.device_id.trim().slice(0, 128) : '';
  if (deviceId && isQrDeviceBlocked(deviceId)) {
    return res.status(403).json({
      error: 'This device has been blocked from placing QR orders by the restaurant.',
    });
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const whatsappOptIn = Boolean(body.whatsapp_opt_in);
  if (!name || (!phone && !email)) {
    return res.status(400).json({ error: 'Guest name and phone or email are required' });
  }
  const db = getDatabase();
  const guest = upsertQrGuest(db, { name, phone, email, whatsappOptIn });
  // Attach guest customer_id to any active unpaid QR order on this table if not yet linked
  if (guest) {
    db.prepare(
      `UPDATE orders
       SET customer_id = COALESCE(customer_id, ?)
       WHERE table_id = ?
         AND order_source = 'qr_order'
         AND status NOT IN ('completed', 'cancelled')
         AND NOT EXISTS (SELECT 1 FROM bills WHERE order_id = orders.id AND payment_status = 'paid')`,
    ).run(guest.id, table.id);
  }
  res.json({
    ok: true,
    guest,
    order_history: loadTableOrderHistory(table.id, phone, email, deviceId),
  });
});

router.post(
  '/:token/orders',
  qrWriteLimit,
  asyncHandler(async (req: Request, res: Response) => {
    if (!isQrOrderingEnabled()) {
      return res.status(403).json({ error: 'QR table self-ordering is currently disabled' });
    }
    const table = findTableByToken(String(req.params.token || ''));
    if (!table) {
      return res.status(404).json({ error: 'Invalid or expired table QR code' });
    }

    const body = req.body || {};
    const deviceId = typeof body.device_id === 'string' ? body.device_id.trim().slice(0, 128) : '';
    const tablePin = typeof body.table_pin === 'string' ? body.table_pin.trim().slice(0, 12) : '';
    if (deviceId && isQrDeviceBlocked(deviceId)) {
      return res.status(403).json({
        error: 'This device has been blocked from placing QR orders by the restaurant.',
      });
    }
    const isTrustedCloudForward =
      (req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1') &&
      typeof req.headers['x-qr-cloud-sync'] === 'string' &&
      req.headers['x-qr-cloud-sync'] ===
        ((getSettingValue('qr_cloud_sync_secret') || '').trim() || 'local-relay');

    if (!isTrustedCloudForward && ensureTableQrPinFresh(table)) {
      void syncQrCloudOnce();
    }
    if (
      !isTrustedCloudForward &&
      isQrPinRequiredForLocation(table.location_type) &&
      !isQrTablePinValid(tablePin, table)
    ) {
      return res.status(403).json({
        error: `Invalid or missing ${getPinLocationLabel(table.location_type)} PIN. Please check the QR standee or ask staff.`,
      });
    }

    const rawItems = body.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 50) {
      return res.status(400).json({ error: 'Order must include between 1 and 50 items' });
    }

    const guestName =
      typeof body.guest_name === 'string' && body.guest_name.trim()
        ? body.guest_name.trim().slice(0, 60)
        : 'Table Guest';
    const guestPhone =
      typeof body.guest_phone === 'string' && body.guest_phone.trim()
        ? body.guest_phone.trim().slice(0, 30)
        : '';
    const guestEmail =
      typeof body.guest_email === 'string' && body.guest_email.trim()
        ? body.guest_email.trim().toLowerCase().slice(0, 120)
        : '';
    const guestWhatsappOptIn = Boolean(body.whatsapp_opt_in);
    const notes =
      typeof body.notes === 'string' && body.notes.trim()
        ? body.notes.trim().slice(0, 250)
        : '';
    const idempotencyKey =
      typeof body.idempotency_key === 'string' && body.idempotency_key.trim()
        ? body.idempotency_key.trim().slice(0, 128)
        : null;

    const db = getDatabase();
    if (deviceId) {
      const maxPending = Math.max(
        1,
        Number.parseInt(getSettingValue('qr_max_pending_per_device') || '3', 10) || 3,
      );
      const pendingRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM orders
           WHERE qr_device_id = ? AND order_source = 'qr_order' AND status = 'pending'`,
        )
        .get(deviceId) as { cnt: number } | undefined;
      if ((pendingRow?.cnt ?? 0) >= maxPending) {
        return res.status(429).json({
          error:
            'Too many pending orders from this device. Please wait for staff to confirm your current order.',
        });
      }
    }
    if (idempotencyKey) {
      const cached = db
        .prepare(
          'SELECT response_json FROM qr_order_idempotency WHERE table_id = ? AND idempotency_key = ?',
        )
        .get(table.id, idempotencyKey) as { response_json: string } | undefined;
      if (cached) {
        return res.status(200).json(JSON.parse(cached.response_json));
      }
    }

    const ownerRow = db
      .prepare(
        "SELECT id FROM users WHERE is_active = 1 AND role IN ('owner', 'manager') ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END, created_at ASC LIMIT 1",
      )
      .get() as { id: string } | undefined;
    const attributionUserId = ownerRow?.id ?? 'qr-guest';

    const result = withTxn(() => {
      if (idempotencyKey) {
        const cached = db
          .prepare(
            'SELECT response_json FROM qr_order_idempotency WHERE table_id = ? AND idempotency_key = ?',
          )
          .get(table.id, idempotencyKey) as { response_json: string } | undefined;
        if (cached) {
          return {
            replay: true,
            payload: JSON.parse(cached.response_json) as Record<string, unknown>,
            orderId: null as number | null,
          };
        }
      }

      const settings: Record<string, string> = {};
      (db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>).forEach(
        (r) => {
          settings[r.key] = r.value;
        },
      );
      const currency = getTenantCurrency() || 'INR';
      const decimals = getCurrencyFractionDigits(currency);
      const minorFactor = getCurrencyMinorUnitFactor(currency);
      const tenantInfo = {
        country: settings.country || '',
        business_type: settings.business_type || 'restaurant',
        state_code: settings.state_code || '',
        currency,
        taxes_enabled: settings.taxes_enabled === 'true',
      };
      const chargeCategories = getConfiguredChargeTaxCategories(tenantInfo.country);

      const validatedItems: Array<{
        product: any;
        variant: any;
        quantity: number;
        unitPrice: number;
        addons: Array<{ id: string; name: string; price: number; quantity: number }>;
        itemSubtotal: number;
        specialInstructions: string | null;
      }> = [];

      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'object') {
          throw Object.assign(new Error('Invalid order item'), { statusCode: 400 });
        }
        const productId = String(raw.product_id || '').trim();
        const quantity = Number(raw.quantity);
        if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
          throw Object.assign(new Error('Each item requires a valid product_id and quantity (1-50)'), {
            statusCode: 400,
          });
        }
        const product = db
          .prepare('SELECT * FROM products WHERE id = ? AND is_active = 1 AND deleted_at IS NULL')
          .get(productId) as any;
        if (!product) {
          throw Object.assign(new Error(`Menu item ${productId} is unavailable`), { statusCode: 400 });
        }

        const variant = raw.variant_id
          ? resolveOrderItemVariant(db, product, { variant_id: String(raw.variant_id) }, false)
          : null;
        let roomExtra = 0;
        if (table.location_type === 'room' && product.category_id) {
          const catRow = db
            .prepare('SELECT COALESCE(room_price_markup, 0) AS room_price_markup FROM categories WHERE id = ?')
            .get(product.category_id) as { room_price_markup: number } | undefined;
          roomExtra = Number(catRow?.room_price_markup || 0);
        }
        const unitPrice =
          (variant ? variantUnitPrice(variant, false) : Number(product.price || 0)) + roomExtra;

        const resolvedAddons: Array<{ id: string; name: string; price: number; quantity: number }> = [];
        if (Array.isArray(raw.addon_ids)) {
          for (const rawAddonId of raw.addon_ids) {
            const addonRow = db
              .prepare('SELECT id, name, price FROM addons WHERE id = ? AND is_active = 1')
              .get(String(rawAddonId)) as { id: string; name: string; price: number } | undefined;
            if (!addonRow) {
              throw Object.assign(new Error(`Selected add-on ${rawAddonId} is unavailable`), {
                statusCode: 400,
              });
            }
            resolvedAddons.push({
              id: addonRow.id,
              name: addonRow.name,
              price: Number(addonRow.price || 0),
              quantity: 1,
            });
          }
        }

        const addonsPerUnit = resolvedAddons.reduce((sum, a) => sum + a.price * a.quantity, 0);
        const itemSubtotal = (unitPrice + addonsPerUnit) * quantity;

        validatedItems.push({
          product,
          variant,
          quantity,
          unitPrice,
          addons: resolvedAddons,
          itemSubtotal,
          specialInstructions:
            typeof raw.special_instructions === 'string' && raw.special_instructions.trim()
              ? raw.special_instructions.trim().slice(0, 200)
              : null,
        });
      }

      const itemsSubtotal = validatedItems.reduce((sum, v) => sum + v.itemSubtotal, 0);
      const resolvedCharges = buildAppliedCharges({
        currency,
        orderType: 'dine_in',
        subtotal: itemsSubtotal,
        discountAmount: 0,
      });
      const engineColumns = resolvedCharges.configured ? resolvedCharges.columns : null;
      const appliedServiceCharge = resolvedCharges.ownsServiceChargeColumn
        ? resolvedCharges.columns.service_charge
        : 0;
      const appliedPackagingCharge = resolvedCharges.ownsPackagingChargeColumn
        ? resolvedCharges.columns.packaging_charge
        : 0;
      const otherCharges = engineColumns ? engineColumns.other_charges : 0;
      const chargeContext = {
        packaging_charge: appliedPackagingCharge,
        delivery_charge: 0,
        service_charge: appliedServiceCharge,
        packaging_tax_category_id: chargeCategories.packaging?.categoryId || null,
        delivery_tax_category_id: chargeCategories.delivery?.categoryId || null,
        service_charge_tax_category_id: chargeCategories.service_charge?.categoryId || null,
      };

      const { itemResults: documentTaxResults, chargeTaxes } = calculateDocumentTaxes(tenantInfo, {
        items: validatedItems.map((v, idx) => ({
          lineId: `qr-line-${idx + 1}:${v.product.id}`,
          product: v.product,
          taxableAmount: v.itemSubtotal,
        })),
        chargeContext,
        customer: null,
      });

      const existingActive = deviceId
        ? (db
            .prepare(
              `SELECT id, order_number, status, subtotal, tax_amount, total, service_charge, packaging_charge
               FROM orders
               WHERE table_id = ?
                 AND qr_device_id = ?
                 AND status NOT IN ('completed', 'cancelled')
                 AND NOT EXISTS (SELECT 1 FROM bills WHERE order_id = orders.id AND payment_status = 'paid')
               ORDER BY id DESC LIMIT 1`,
            )
            .get(table.id, deviceId) as
            | {
                id: number;
                order_number: string;
                status: string;
                subtotal: number;
                tax_amount: number;
                total: number;
                service_charge: number;
                packaging_charge: number;
              }
            | undefined)
        : undefined;

      const isAppend = Boolean(existingActive);
      const orderNumber = existingActive ? existingActive.order_number : generateOrderNumber();
      const instructions = [`QR Guest: ${guestName}`, notes].filter(Boolean).join(' | ');
      const autoKds = getSettingValue('qr_ordering_auto_kds') !== 'false';
      const createdAt = now();

      let orderId: number;
      const hasNamedGuest = Boolean(guestName && guestName !== 'Walk-in Guest' && guestName !== 'Guest');
      const qrCustomer =
        guestPhone || guestEmail || hasNamedGuest
          ? upsertQrGuest(db, {
              name: guestName,
              phone: guestPhone,
              email: guestEmail,
              whatsappOptIn: body.whatsapp_opt_in !== undefined ? guestWhatsappOptIn : undefined,
            })
          : null;
      if (existingActive) {
        orderId = Number(existingActive.id);
        if (qrCustomer || deviceId) {
          db.prepare(
            'UPDATE orders SET customer_id = COALESCE(customer_id, ?), qr_device_id = COALESCE(qr_device_id, ?) WHERE id = ?',
          ).run(qrCustomer ? qrCustomer.id : null, deviceId || null, orderId);
        }
      } else {
        const isDeliveryQr = table.location_type === 'delivery';
        const deliveryAddr = isDeliveryQr
          ? String(req.body?.delivery_address || req.body?.guest_address || table.number || '').trim().slice(0, 240)
          : null;
        const deliveryOtp = isDeliveryQr
          ? String(Math.floor(1000 + Math.random() * 9000))
          : null;
        const orderInsert = db
          .prepare(
            `INSERT INTO orders (
              order_number, table_id, customer_id, user_id, type, delivery_address, delivery_otp, special_instructions,
              packaging_charge, delivery_charge, packaging_tax_category_id, delivery_tax_category_id,
              service_charge, service_charge_tax_category_id,
              release_status, checkout_stage, dispatch_policy, order_source, qr_device_id, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'paid', 'immediate', 'qr_order', ?, 'pending', ?, ?)`,
          )
          .run(
            orderNumber,
            table.id,
            qrCustomer ? qrCustomer.id : null,
            attributionUserId,
            isDeliveryQr ? 'delivery' : 'dine_in',
            deliveryAddr,
            deliveryOtp,
            instructions,
            appliedPackagingCharge,
            chargeContext.packaging_tax_category_id,
            chargeContext.delivery_tax_category_id,
            appliedServiceCharge,
            chargeContext.service_charge_tax_category_id,
            autoKds ? 'released' : 'scheduled',
            deviceId || null,
            createdAt,
            createdAt,
          );
        orderId = Number(orderInsert.lastInsertRowid);
      }

      const insertItem = db.prepare(
        `INSERT INTO order_items (
          order_id, product_id, variant_id, product_name, product_sku, unit_price, quantity,
          inventory_deducted_quantity, inventory_product_id, inventory_variant_id,
          subtotal, tax_amount, tax_breakdown, tax_snapshot, tax_type, discount_amount, total,
          variant_selection, modifier_selection, special_instructions, recipe_snapshot,
          ingredient_cost, ingredient_cost_known, status, created_at, updated_at, requires_kitchen
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      let subtotal = 0;
      let totalTax = 0;
      let exclusiveTax = 0;
      const allTaxBreakdowns: any[] = [];
      const allTaxSnapshots: (string | null)[] = [];

      for (let idx = 0; idx < validatedItems.length; idx++) {
        const v = validatedItems[idx];
        const taxResult = documentTaxResults[idx];
        totalTax += taxResult.tax_amount;
        if (taxResult.tax_type !== 'inclusive') {
          exclusiveTax += taxResult.tax_amount;
        }
        if (taxResult.tax_breakdown) allTaxBreakdowns.push(taxResult.tax_breakdown);
        const taxSnapshotJson = taxResult.tax_snapshot ? JSON.stringify(taxResult.tax_snapshot) : null;
        allTaxSnapshots.push(taxSnapshotJson);

        const itemTotal =
          v.itemSubtotal + (taxResult.tax_type === 'inclusive' ? 0 : taxResult.tax_amount);
        subtotal += v.itemSubtotal;

        const deduction = resolveInventoryDeduction(v.product, v.quantity, v.variant);
        const recipeSnapshot = buildRecipeSnapshot(
          db,
          v.product.id,
          v.quantity,
          v.variant?.recipe_multiplier ?? 1,
        );
        const { ingredientCost, ingredientCostKnown } =
          extractOrderItemCostFromSnapshot(recipeSnapshot);
        const needsKitchen = productRequiresKitchen(v.product);

        const itemInsert = insertItem.run(
          orderId,
          v.product.id,
          v.variant ? v.variant.id : null,
          v.product.name,
          v.product.sku,
          v.unitPrice,
          v.quantity,
          deduction ? deduction.deductedQuantity : 0,
          deduction ? deduction.productId : null,
          deduction?.variantId ?? null,
          v.itemSubtotal,
          taxResult.tax_amount,
          JSON.stringify(taxResult.tax_breakdown),
          taxSnapshotJson,
          taxResult.tax_type,
          itemTotal,
          v.variant ? JSON.stringify({ id: v.variant.id, name: v.variant.name }) : null,
          v.specialInstructions,
          recipeSnapshot ? JSON.stringify(recipeSnapshot) : null,
          ingredientCost,
          ingredientCostKnown,
          needsKitchen ? 'pending' : 'served',
          createdAt,
          createdAt,
          needsKitchen ? 1 : 0,
        );

        if (v.addons.length > 0) {
          insertOrderItemAddons(db, itemInsert.lastInsertRowid, v.addons, createdAt);
        }

        if (deduction) {
          adjustProductStock(db, {
            productId: deduction.productId,
            variantId: deduction.variantId ?? null,
            quantityDelta: -deduction.deductedQuantity,
            movementType: 'sale',
            referenceType: 'order_item',
            referenceId: String(itemInsert.lastInsertRowid),
            actorUserId: attributionUserId,
            createdAt,
          });
        }
        if (recipeSnapshot) {
          applyRecipeSnapshot(db, recipeSnapshot, {
            direction: 'deplete',
            actorUserId: attributionUserId,
            referenceId: String(itemInsert.lastInsertRowid),
            createdAt,
          });
        }
      }

      const taxRollup = combineItemAndChargeTaxes({
        itemTaxAmount: totalTax,
        itemExclusiveTaxAmount: exclusiveTax,
        itemBreakdowns: allTaxBreakdowns,
        itemSnapshots: allTaxSnapshots,
        itemTaxRatio: 1,
        chargeTaxes,
        minorFactor,
      });
      const total = Number(
        (
          subtotal +
          taxRollup.exclusiveTaxAmount +
          appliedPackagingCharge +
          appliedServiceCharge +
          otherCharges
        ).toFixed(decimals),
      );

      if (isAppend && existingActive) {
        const summed = db
          .prepare(
            `SELECT COALESCE(SUM(subtotal), 0) AS sub, COALESCE(SUM(tax_amount), 0) AS tax, COALESCE(SUM(total), 0) AS tot
             FROM order_items WHERE order_id = ? AND status != 'cancelled'`,
          )
          .get(orderId) as { sub: number; tax: number; tot: number };
        const combinedSubtotal = Number(Number(summed.sub).toFixed(decimals));
        const combinedTax = Number(Number(summed.tax).toFixed(decimals));
        const combinedTotal = Number(
          (
            Number(summed.tot) +
            Number(existingActive.packaging_charge || 0) +
            Number(existingActive.service_charge || 0)
          ).toFixed(decimals),
        );
        const nextStatus =
          existingActive.status === 'ready' || existingActive.status === 'served'
            ? 'preparing'
            : existingActive.status;
        db.prepare(
          `UPDATE orders SET subtotal = ?, tax_amount = ?, total = ?, status = ?, updated_at = ? WHERE id = ?`,
        ).run(combinedSubtotal, combinedTax, combinedTotal, nextStatus, now(), orderId);
      } else {
        db.prepare(
          `UPDATE orders
           SET subtotal = ?, tax_amount = ?, tax_breakdown = ?, tax_snapshot = ?, total = ?,
               service_charge = ?, packaging_charge = ?, charges_breakdown = ?, updated_at = ?
           WHERE id = ?`,
        ).run(
          subtotal,
          taxRollup.taxAmount,
          JSON.stringify(taxRollup.breakdowns),
          taxRollup.snapshotJson,
          total,
          appliedServiceCharge,
          appliedPackagingCharge,
          engineColumns ? serializeAppliedCharges(resolvedCharges.charges) : null,
          now(),
          orderId,
        );
      }

      if (table.location_type !== 'delivery') {
        db.prepare("UPDATE tables SET status = 'occupied', updated_at = ? WHERE id = ?").run(
          now(),
          table.id,
        );
      }

      recordOrderAudit(db, {
        orderId,
        actorUserId: attributionUserId,
        action: isAppend ? 'qr_order_appended' : 'qr_order_created',
        details: { table_id: table.id, table_number: table.number, guest_name: guestName },
      });

      const createdOrder = loadActiveTableOrder(table.id, deviceId);
      const responsePayload = { order: createdOrder };
      if (idempotencyKey) {
        db.prepare(
          'INSERT OR IGNORE INTO qr_order_idempotency (table_id, idempotency_key, response_json, created_at) VALUES (?, ?, ?, ?)',
        ).run(table.id, idempotencyKey, JSON.stringify(responsePayload), now());
      }
      return { replay: false, payload: responsePayload, orderId };
    });

    if (!result.replay && result.orderId) {
      if (getSettingValue('qr_ordering_auto_kds') !== 'false') {
        notifyKdsUpdate();
      } else {
        notifyOrderUpdated();
      }
      notifyQrOrderReceived({
        order_id: result.orderId,
        order_number: String(result.payload.order?.order_number || ''),
        table_number: table.number,
        location_type: table.location_type === 'room' ? 'room' : table.location_type === 'office' ? 'office' : 'table',
        floor: table.floor || null,
        item_count: Array.isArray(result.payload.order?.items) ? result.payload.order.items.length : 1,
        total: Number(result.payload.order?.total || 0),
      });
      cloudSync.recordOrderChanged(result.orderId, 'order.created');
      if (
        table.location_type !== 'room' &&
        table.location_type !== 'office' &&
        !isTablePinFixed(table.id) &&
        getSettingValue('qr_table_pin_enabled') === 'true' &&
        (getSettingValue('qr_table_pin_rotation') || '').trim() === 'per_order'
      ) {
        rotateTableQrPin(table.id);
        void syncQrCloudOnce();
      }
    }

    res.status(result.replay ? 200 : 201).json(result.payload);
  }),
);

router.post(
  '/sync-cloud',
  requireAuth,
  requirePermission('tables.manage'),
  asyncHandler(async (_req: Request, res: Response) => {
    const syncResult = await syncQrCloudOnce();
    if (!syncResult.ok) {
      return res.status(400).json(syncResult);
    }
    res.json(syncResult);
  }),
);

router.post(
  '/block-device',
  requireAuth,
  requirePermission('tables.manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.body || {};
    const deviceId = typeof body.device_id === 'string' ? body.device_id.trim().slice(0, 128) : '';
    if (!deviceId) {
      return res.status(400).json({ error: 'device_id is required' });
    }
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 80) : undefined;
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 160) : 'Blocked by staff';
    const current = getBlockedQrDevices();
    if (!current.some((d) => d.device_id === deviceId)) {
      current.push({
        device_id: deviceId,
        label,
        reason,
        blocked_at: now(),
      });
      getDatabase()
        .prepare(
          "INSERT INTO settings (key, value) VALUES ('qr_blocked_devices', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        )
        .run(JSON.stringify(current));
    }
    if (body.cancel_order_id) {
      getDatabase()
        .prepare(
          "UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ? AND status NOT IN ('completed', 'cancelled')",
        )
        .run(now(), body.cancel_order_id);
      notifyOrderUpdated();
    }
    void syncQrCloudOnce();
    res.json({ ok: true, blocked_devices: current });
  }),
);

router.post(
  '/unblock-device',
  requireAuth,
  requirePermission('tables.manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.body || {};
    const deviceId = typeof body.device_id === 'string' ? body.device_id.trim() : '';
    if (!deviceId) {
      return res.status(400).json({ error: 'device_id is required' });
    }
    const next = getBlockedQrDevices().filter((d) => d.device_id !== deviceId);
    getDatabase()
      .prepare(
        "INSERT INTO settings (key, value) VALUES ('qr_blocked_devices', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(JSON.stringify(next));
    void syncQrCloudOnce();
    res.json({ ok: true, blocked_devices: next });
  }),
);

export const qrOrderRoutes = router;
