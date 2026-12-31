import { randomBytes, scryptSync } from 'crypto';
import { getDatabase, getSettingValue } from '../db';
import { getLocalIP, getServerPort } from '../server-state';
import { getCurrencySymbol } from '../countries';
import { getTenantCurrency } from './refund';
import { getUpiSettings } from './active-upi';
import { autoCancelExpiredPendingQrOrders } from '../routes/qr-order';

const SYNC_INTERVAL_MS = 5_000;
const REQUEST_TIMEOUT_MS = 8_000;

let syncTimer: ReturnType<typeof setInterval> | null = null;
let syncInFlight = false;

export interface QrCloudConfig {
  baseUrl: string;
  storeId: string;
  syncSecret: string;
}

export const DEFAULT_QR_PUBLIC_BASE_URL = 'https://foodnex-menu.vayunexsolution.com';

/** Read and normalize cPanel / cloud QR relay settings. */
export function getQrCloudConfig(): QrCloudConfig {
  const rawUrl = (getSettingValue('qr_public_base_url') || DEFAULT_QR_PUBLIC_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  const storeId = (getSettingValue('qr_cloud_store_id') || '').trim() || 'default';
  const syncSecret = (getSettingValue('qr_cloud_sync_secret') || 'royal-food-live-2026').trim();
  const baseUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
  return { baseUrl, storeId, syncSecret };
}

/** Build either the live cPanel Cloud QR URL or the local LAN URL for a table token. */
export function buildTableQrUrls(qrToken: string): {
  qrUrl: string;
  localQrUrl: string;
  isCloudQr: boolean;
} {
  const port = getServerPort() || 3001;
  const ip = getLocalIP() || 'localhost';
  const localQrUrl = `http://${ip}:${port}/qr-order/?t=${encodeURIComponent(qrToken)}`;
  const { baseUrl, storeId } = getQrCloudConfig();
  if (baseUrl) {
    const qrUrl = `${baseUrl}/qr-order/?t=${encodeURIComponent(qrToken)}&store=${encodeURIComponent(storeId)}`;
    return { qrUrl, localQrUrl, isCloudQr: true };
  }
  return { qrUrl: localQrUrl, localQrUrl, isCloudQr: false };
}

function getOrCreateMobileSecret(key: string, byteLen: number): string {
  const existing = (getSettingValue(key) || '').trim();
  if (existing) return existing;
  const generated = randomBytes(byteLen).toString('hex');
  getDatabase()
    .prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    .run(key, generated);
  return generated;
}

/** Build the live Mobile Owner Dashboard URL (domain-based PWA with secret key + home password). */
export function buildMobileOwnerUrl(): {
  mobileUrl: string;
  isCloudUrl: boolean;
  storeId: string;
} {
  const { baseUrl, storeId } = getQrCloudConfig();
  const accessKey = getOrCreateMobileSecret('mobile_owner_access_key', 12);
  if (baseUrl) {
    return {
      mobileUrl: `${baseUrl}/mobile/?store=${encodeURIComponent(storeId)}&k=${encodeURIComponent(accessKey)}`,
      isCloudUrl: true,
      storeId,
    };
  }
  const port = getServerPort() || 3001;
  const ip = getLocalIP() || 'localhost';
  return {
    mobileUrl: `http://${ip}:${port}/mobile/?store=${encodeURIComponent(storeId)}&k=${encodeURIComponent(accessKey)}`,
    isCloudUrl: false,
    storeId,
  };
}

function buildMobileOwnerSnapshot(
  db: ReturnType<typeof getDatabase>,
  businessName: string,
  currencySymbol: string,
) {
  const enabled = getSettingValue('mobile_owner_enabled') === 'true';
  const rawPassword = (getSettingValue('mobile_owner_password') || '').trim();
  if (!enabled || !rawPassword) {
    return { enabled: false };
  }
  const salt = getOrCreateMobileSecret('mobile_owner_salt', 16);
  const accessKey = getOrCreateMobileSecret('mobile_owner_access_key', 12);
  const passwordHash = scryptSync(rawPassword, salt, 32).toString('hex');

  const todaySalesRow = db
    .prepare(
      `SELECT COUNT(*) AS order_count, COALESCE(SUM(total), 0) AS total_sales
       FROM orders
       WHERE date(created_at, 'localtime') = date('now', 'localtime')
         AND status != 'cancelled'`,
    )
    .get() as { order_count: number; total_sales: number } | undefined;

  const activeCountsRow = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status IN ('pending', 'preparing', 'ready') THEN 1 ELSE 0 END) AS running_orders,
         SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_orders,
         SUM(CASE WHEN status = 'completed' AND date(created_at, 'localtime') = date('now', 'localtime') THEN 1 ELSE 0 END) AS completed_today
       FROM orders`,
    )
    .get() as { running_orders: number; pending_orders: number; completed_today: number } | undefined;

  const billRows = db
    .prepare(
      `SELECT payment_details, total
       FROM bills
       WHERE payment_status = 'paid' AND date(created_at, 'localtime') = date('now', 'localtime')`,
    )
    .all() as Array<{ payment_details?: string | null; total: number }>;

  const paymentTotals = new Map<string, number>();
  for (const b of billRows) {
    let handled = false;
    if (b.payment_details) {
      try {
        const parsed = JSON.parse(b.payment_details);
        if (Array.isArray(parsed) && parsed.length > 0) {
          for (const line of parsed) {
            const m = String(line?.method || line?.name || 'other').toLowerCase();
            const amt = Number(line?.amount || 0);
            if (amt > 0) {
              paymentTotals.set(m, (paymentTotals.get(m) || 0) + amt);
              handled = true;
            }
          }
        }
      } catch {
        // ignore invalid JSON
      }
    }
    if (!handled && Number(b.total || 0) > 0) {
      paymentTotals.set('paid', (paymentTotals.get('paid') || 0) + Number(b.total || 0));
    }
  }
  const paymentRows = Array.from(paymentTotals.entries()).map(([method, amount]) => ({
    method,
    amount,
  }));

  const topItems = db
    .prepare(
      `SELECT oi.product_name AS name, COALESCE(SUM(oi.quantity), 0) AS qty, COALESCE(SUM(oi.total), 0) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE date(o.created_at, 'localtime') = date('now', 'localtime')
         AND o.status != 'cancelled'
         AND oi.status != 'cancelled'
       GROUP BY oi.product_name
       ORDER BY qty DESC, revenue DESC
       LIMIT 8`,
    )
    .all() as Array<{ name: string; qty: number; revenue: number }>;

  const occupiedTables = db
    .prepare(
      `SELECT t.number AS table_number, t.location_type, o.order_number, o.status, o.total
       FROM tables t
       JOIN orders o ON o.table_id = t.id
       WHERE t.is_active = 1 AND o.status NOT IN ('completed', 'cancelled')
       ORDER BY o.created_at DESC`,
    )
    .all() as Array<{
      table_number: string;
      location_type: string;
      order_number: string;
      status: string;
      total: number;
    }>;

  const recentOrders = db
    .prepare(
      `SELECT o.order_number, o.type, o.status, o.total, o.order_source, o.created_at, t.number AS table_number
       FROM orders o
       LEFT JOIN tables t ON t.id = o.table_id
       WHERE date(o.created_at, 'localtime') = date('now', 'localtime')
       ORDER BY o.id DESC
       LIMIT 15`,
    )
    .all() as Array<Record<string, unknown>>;

  return {
    enabled: true,
    salt,
    access_key: accessKey,
    password_hash: passwordHash,
    summary: {
      store_name: businessName,
      currency_symbol: currencySymbol,
      today_sales: Number(todaySalesRow?.total_sales || 0),
      today_orders: Number(todaySalesRow?.order_count || 0),
      running_orders: Number(activeCountsRow?.running_orders || 0),
      pending_orders: Number(activeCountsRow?.pending_orders || 0),
      completed_today: Number(activeCountsRow?.completed_today || 0),
      payment_breakdown: paymentRows,
      top_items: topItems,
      occupied_tables: occupiedTables,
      recent_orders: recentOrders,
      updated_at: new Date().toISOString(),
    },
  };
}

function buildCloudSnapshot(storeId: string) {
  const db = getDatabase();
  const businessName = getSettingValue('business_name') || 'FoodNex';
  const currency = getTenantCurrency();
  const currencySymbol = getCurrencySymbol(currency);
  const qrOrderingEnabled = getSettingValue('qr_ordering_enabled') !== 'false';
  const upi = getUpiSettings();

  const tables = db
    .prepare(
      `SELECT id, number, capacity, status, location_type, qr_token, qr_pin, qr_pin_rotated_at
       FROM tables
       WHERE is_active = 1 AND qr_token IS NOT NULL AND TRIM(qr_token) != ''
       ORDER BY number ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const pinRotation = (getSettingValue('qr_table_pin_rotation') || 'manual').trim();
  const standeePinRotation = (getSettingValue('qr_standee_pin_rotation') || 'fixed').trim();
  const pinEnabled = getSettingValue('qr_table_pin_enabled') === 'true';
  const roomPinEnabled = getSettingValue('qr_room_pin_enabled') === 'true';
  const officePinEnabled = getSettingValue('qr_office_pin_enabled') === 'true';
  const tablePeriodMs =
    pinRotation === 'daily'
      ? 24 * 60 * 60 * 1000
      : pinRotation === 'weekly'
        ? 7 * 24 * 60 * 60 * 1000
        : pinRotation === 'monthly'
          ? 30 * 24 * 60 * 60 * 1000
          : 0;
  const standeePeriodMs = standeePinRotation === 'monthly' ? 30 * 24 * 60 * 60 * 1000 : 0;
  let fixedPinTableIds = new Set<string>();
  try {
    const parsedFixed = JSON.parse(getSettingValue('qr_fixed_pin_table_ids') || '[]');
    if (Array.isArray(parsedFixed)) {
      fixedPinTableIds = new Set(parsedFixed.map((x) => String(x)));
    }
  } catch {
    fixedPinTableIds = new Set();
  }
  for (const t of tables) {
    const locType = String(t.location_type || 'table');
    const isStandee = locType === 'room' || locType === 'office';
    const isLocPinEnabled =
      locType === 'room' ? roomPinEnabled : locType === 'office' ? officePinEnabled : pinEnabled;
    const periodMs = isStandee ? standeePeriodMs : tablePeriodMs;
    const cur = String(t.qr_pin || '').trim();
    const rotAt = t.qr_pin_rotated_at ? Date.parse(String(t.qr_pin_rotated_at)) : 0;
    const isFixedPin = fixedPinTableIds.has(String(t.id));
    const dueForSchedule =
      !isFixedPin &&
      isLocPinEnabled &&
      periodMs > 0 &&
      (!Number.isFinite(rotAt) || Date.now() - rotAt >= periodMs);
    if (!cur || dueForSchedule) {
      const nextPin = String(Math.floor(1000 + Math.random() * 9000));
      const ts = new Date().toISOString();
      db.prepare('UPDATE tables SET qr_pin = ?, qr_pin_rotated_at = ? WHERE id = ?').run(
        nextPin,
        ts,
        t.id,
      );
      t.qr_pin = nextPin;
      t.qr_pin_rotated_at = ts;
    }
  }

  const categories = db
    .prepare(
      `SELECT id, name, sort_order, COALESCE(room_price_markup, 0) AS room_price_markup
       FROM categories
       WHERE is_active = 1
       ORDER BY sort_order ASC, name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const products = db
    .prepare(
      `SELECT id, name, description, price, category_id, image_url, is_active
       FROM products
       WHERE is_active = 1
       ORDER BY name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const variants = db
    .prepare(
      `SELECT id, product_id, name, price, is_active, sort_order
       FROM product_variants
       WHERE is_active = 1
       ORDER BY sort_order ASC, name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const variantsByProduct = new Map<string, Array<Record<string, unknown>>>();
  for (const v of variants) {
    const pid = String(v.product_id);
    const list = variantsByProduct.get(pid) || [];
    list.push(v);
    variantsByProduct.set(pid, list);
  }

  const productAddonRows = db
    .prepare(
      `SELECT agp.product_id, ag.id AS group_id, ag.name AS group_name, ag.is_required, ag.min_selection, ag.max_selection
       FROM addon_group_product agp
       JOIN addon_groups ag ON ag.id = agp.addon_group_id
       WHERE ag.is_active = 1`,
    )
    .all() as Array<Record<string, unknown>>;

  const categoryAddonRows = db
    .prepare(
      `SELECT cag.category_id, ag.id AS group_id, ag.name AS group_name, ag.is_required, ag.min_selection, ag.max_selection
       FROM category_addon_groups cag
       JOIN addon_groups ag ON ag.id = cag.addon_group_id
       WHERE ag.is_active = 1`,
    )
    .all() as Array<Record<string, unknown>>;

  const addons = db
    .prepare(
      `SELECT id, addon_group_id, name, price, is_active, sort_order
       FROM addons
       WHERE is_active = 1
       ORDER BY sort_order ASC, name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const addonsByGroup = new Map<string, Array<Record<string, unknown>>>();
  for (const a of addons) {
    const gid = String(a.addon_group_id);
    const list = addonsByGroup.get(gid) || [];
    list.push(a);
    addonsByGroup.set(gid, list);
  }

  const hydratedProducts = products.map((p) => {
    const pid = String(p.id);
    const cid = p.category_id ? String(p.category_id) : '';
    const seenGroups = new Map<string, Record<string, unknown>>();
    for (const row of [
      ...productAddonRows.filter((r) => String(r.product_id) === pid),
      ...categoryAddonRows.filter((r) => String(r.category_id) === cid),
    ]) {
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
    return {
      ...p,
      variants: variantsByProduct.get(pid) || [],
      addon_groups: Array.from(seenGroups.values()),
    };
  });

  // Include current active order, recent terminal order (cancelled/completed), and today's history per table
  const activeOrdersByTable: Record<string, unknown> = {};
  const recentOrdersByTable: Record<string, unknown> = {};
  const orderHistoryByTable: Record<string, unknown[]> = {};
  for (const t of tables) {
    const order = db
      .prepare(
        `SELECT o.id, o.order_number, o.type, o.status, o.subtotal, o.tax_amount, o.total, o.order_source,
                o.estimated_prep_minutes, o.accepted_at, o.delivery_otp, o.delivery_status, o.delivery_payment_mode,
                o.created_at, r.name AS rider_name, r.phone AS rider_phone
         FROM orders o
         LEFT JOIN riders r ON r.id = o.delivery_rider_id
         WHERE o.table_id = ? AND o.status NOT IN ('completed', 'cancelled')
         ORDER BY o.id DESC LIMIT 1`,
      )
      .get(t.id) as Record<string, unknown> | undefined;
    if (order) {
      const items = db
        .prepare(
          'SELECT id, product_id, product_name, quantity, unit_price, subtotal, total, status FROM order_items WHERE order_id = ? ORDER BY rowid ASC',
        )
        .all(order.id);
      activeOrdersByTable[String(t.id)] = { ...order, items };
    } else {
      const recent = db
        .prepare(
          `SELECT o.id, o.order_number, o.type, o.status, o.subtotal, o.tax_amount, o.total, o.order_source,
                  o.estimated_prep_minutes, o.accepted_at, o.delivery_status, o.delivery_payment_mode,
                  o.created_at, r.name AS rider_name, r.phone AS rider_phone
           FROM orders o
           LEFT JOIN riders r ON r.id = o.delivery_rider_id
           WHERE o.table_id = ?
             AND o.status IN ('completed', 'cancelled')
             AND o.created_at >= datetime('now', '-30 minutes')
           ORDER BY o.id DESC LIMIT 1`,
        )
        .get(t.id) as Record<string, unknown> | undefined;
      if (recent) {
        const items = db
          .prepare(
            'SELECT id, product_id, product_name, quantity, unit_price, subtotal, total, status FROM order_items WHERE order_id = ? ORDER BY rowid ASC',
          )
          .all(recent.id);
        recentOrdersByTable[String(t.id)] = { ...recent, items };
      }
    }

    const historyRows = db
      .prepare(
        `SELECT id, order_number, status, subtotal, tax_amount, total, order_source, estimated_prep_minutes, accepted_at, created_at
         FROM orders
         WHERE table_id = ? AND date(created_at) = date('now')
         ORDER BY id DESC LIMIT 10`,
      )
      .all(t.id) as Array<Record<string, unknown>>;
    orderHistoryByTable[String(t.id)] = historyRows.map((h) => ({
      ...h,
      items: db
        .prepare(
          'SELECT id, product_id, product_name, quantity, unit_price, subtotal, total, status FROM order_items WHERE order_id = ? ORDER BY rowid ASC',
        )
        .all(h.id),
    }));
  }

  const activeOrdersByDevice: Record<string, unknown> = {};
  const recentOrdersByDevice: Record<string, unknown> = {};
  const orderHistoryByDevice: Record<string, Array<Record<string, unknown>>> = {};
  const deviceOrders = db
    .prepare(
      `SELECT o.id, o.table_id, o.qr_device_id, o.order_number, o.type, o.status, o.subtotal, o.tax_amount, o.total,
              o.order_source, o.estimated_prep_minutes, o.accepted_at, o.delivery_otp, o.delivery_status,
              o.delivery_payment_mode, o.created_at, r.name AS rider_name, r.phone AS rider_phone
       FROM orders o
       LEFT JOIN riders r ON r.id = o.delivery_rider_id
       WHERE o.qr_device_id IS NOT NULL AND TRIM(o.qr_device_id) != ''
         AND o.created_at >= datetime('now', '-7 days')
       ORDER BY o.id DESC
       LIMIT 200`,
    )
    .all() as Array<Record<string, unknown>>;
  for (const row of deviceOrders) {
    const devId = String(row.qr_device_id || '').trim();
    if (!devId) continue;
    const items = db
      .prepare(
        'SELECT id, product_id, product_name, quantity, unit_price, subtotal, total, status FROM order_items WHERE order_id = ? ORDER BY rowid ASC',
      )
      .all(row.id);
    const entry = { ...row, items };
    const status = String(row.status || '');
    if (status !== 'completed' && status !== 'cancelled') {
      if (!activeOrdersByDevice[devId]) activeOrdersByDevice[devId] = entry;
    } else if (!recentOrdersByDevice[devId]) {
      const createdMs = row.created_at ? Date.parse(String(row.created_at)) : 0;
      if (Number.isFinite(createdMs) && Date.now() - createdMs <= 30 * 60 * 1000) {
        recentOrdersByDevice[devId] = entry;
      }
    }
    if (!orderHistoryByDevice[devId]) orderHistoryByDevice[devId] = [];
    if (orderHistoryByDevice[devId].length < 15) {
      orderHistoryByDevice[devId].push(entry);
    }
  }

  const orderHistoryByGuest: Record<string, Array<Record<string, unknown>>> = {};
  const recentGuestOrders = db
    .prepare(
      `SELECT o.id, o.order_number, o.status, o.subtotal, o.tax_amount, o.total, o.order_source,
              o.estimated_prep_minutes, o.accepted_at, o.created_at, c.phone, c.email
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE o.created_at >= datetime('now', '-30 days')
         AND (c.phone IS NOT NULL OR c.email IS NOT NULL)
       ORDER BY o.id DESC
       LIMIT 150`,
    )
    .all() as Array<Record<string, unknown>>;
  for (const row of recentGuestOrders) {
    const items = db
      .prepare(
        'SELECT id, product_id, product_name, quantity, unit_price, subtotal, total, status FROM order_items WHERE order_id = ? ORDER BY rowid ASC',
      )
      .all(row.id);
    const entry = {
      id: row.id,
      order_number: row.order_number,
      status: row.status,
      subtotal: row.subtotal,
      tax_amount: row.tax_amount,
      total: row.total,
      order_source: row.order_source,
      estimated_prep_minutes: row.estimated_prep_minutes,
      accepted_at: row.accepted_at,
      created_at: row.created_at,
      items,
    };
    const phoneKey = typeof row.phone === 'string' ? row.phone.trim() : '';
    const emailKey = typeof row.email === 'string' ? row.email.trim().toLowerCase() : '';
    if (phoneKey) {
      if (!orderHistoryByGuest[phoneKey]) orderHistoryByGuest[phoneKey] = [];
      if (orderHistoryByGuest[phoneKey].length < 15) orderHistoryByGuest[phoneKey].push(entry);
    }
    if (emailKey) {
      if (!orderHistoryByGuest[emailKey]) orderHistoryByGuest[emailKey] = [];
      if (orderHistoryByGuest[emailKey].length < 15) orderHistoryByGuest[emailKey].push(entry);
    }
  }

  let blockedDeviceIds: string[] = [];
  try {
    const rawBlocked = JSON.parse(getSettingValue('qr_blocked_devices') || '[]');
    if (Array.isArray(rawBlocked)) {
      blockedDeviceIds = rawBlocked
        .map((d) => (d && typeof d.device_id === 'string' ? d.device_id.trim() : ''))
        .filter(Boolean);
    }
  } catch {
    blockedDeviceIds = [];
  }
  if (getSettingValue('qr_table_pin_enabled') === 'true') {
    const schedule = (getSettingValue('qr_table_pin_rotation') || 'manual').trim();
    if (schedule === 'daily' || schedule === 'weekly' || schedule === 'monthly') {
      const rotatedAtRaw = (getSettingValue('qr_table_pin_rotated_at') || '').trim();
      const rotatedAtMs = rotatedAtRaw ? Date.parse(rotatedAtRaw) : 0;
      const periodMs =
        schedule === 'daily'
          ? 24 * 60 * 60 * 1000
          : schedule === 'weekly'
            ? 7 * 24 * 60 * 60 * 1000
            : 30 * 24 * 60 * 60 * 1000;
      const curPin = (getSettingValue('qr_table_pin') || '').trim();
      if (!curPin || !Number.isFinite(rotatedAtMs) || Date.now() - rotatedAtMs >= periodMs) {
        const nextPin = String(Math.floor(1000 + Math.random() * 9000));
        const ts = new Date().toISOString();
        getDatabase()
          .prepare(
            "INSERT INTO settings (key, value) VALUES ('qr_table_pin', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
          )
          .run(nextPin);
        getDatabase()
          .prepare(
            "INSERT INTO settings (key, value) VALUES ('qr_table_pin_rotated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
          )
          .run(ts);
      }
    }
  }
  const requireTablePin = getSettingValue('qr_table_pin_enabled') === 'true';
  const requireRoomPin = getSettingValue('qr_room_pin_enabled') === 'true';
  const requireOfficePin = getSettingValue('qr_office_pin_enabled') === 'true';
  const requireDeliveryPin = getSettingValue('qr_delivery_pin_enabled') === 'true';
  const maxPendingPerDevice = Math.max(
    1,
    Number.parseInt(getSettingValue('qr_max_pending_per_device') || '3', 10) || 3,
  );

  return {
    store_id: storeId,
    store: {
      name: businessName,
      currency,
      currency_symbol: currencySymbol,
      qr_ordering_enabled: qrOrderingEnabled,
      require_table_pin: requireTablePin,
      require_room_pin: requireRoomPin,
      require_office_pin: requireOfficePin,
      require_delivery_pin: requireDeliveryPin,
      blocked_devices: blockedDeviceIds,
      max_pending_per_device: maxPendingPerDevice,
      upi_vpa: upi.vpa || '',
      upi_payee_name: upi.payeeName || businessName,
      google_client_id: getSettingValue('qr_google_client_id') || process.env.GOOGLE_CLIENT_ID || '',
    },
    tables,
    categories,
    products: hydratedProducts,
    active_orders_by_table: activeOrdersByTable,
    recent_orders_by_table: recentOrdersByTable,
    order_history_by_table: orderHistoryByTable,
    active_orders_by_device: activeOrdersByDevice,
    recent_orders_by_device: recentOrdersByDevice,
    order_history_by_device: orderHistoryByDevice,
    order_history_by_guest: orderHistoryByGuest,
    mobile_owner: buildMobileOwnerSnapshot(db, businessName, currencySymbol),
    synced_at: new Date().toISOString(),
  };
}

/** Push menu, tables, and active order statuses to cPanel relay, and pull pending guest orders. */
export async function syncQrCloudOnce(): Promise<{
  ok: boolean;
  pushed?: boolean;
  pulledOrders?: number;
  error?: string;
}> {
  const { baseUrl, storeId, syncSecret } = getQrCloudConfig();
  if (!baseUrl) {
    return { ok: false, error: 'Live Cloud QR URL is not configured' };
  }
  if (syncInFlight) {
    return { ok: true, pushed: false, pulledOrders: 0 };
  }

  syncInFlight = true;
  try {
    try {
      autoCancelExpiredPendingQrOrders();
    } catch {
      // Ignore sweep errors
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'bypass-tunnel-reminder': 'true',
      ...(syncSecret ? { 'x-cafenex-sync-secret': syncSecret } : {}),
    };

    // 1. Pull pending cloud QR orders first so they enter local POS/KDS immediately
    let pulledOrders = 0;
    const localPort = getServerPort() || 3001;
    try {
      const pullRes = await fetch(
        `${baseUrl}/api/qr-cloud/orders?store=${encodeURIComponent(storeId)}`,
        { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      );
      if (pullRes.ok) {
        const pullData = (await pullRes.json()) as {
          orders?: Array<{
            id: string;
            qr_token: string;
            items: unknown[];
            guest_name?: string;
            guest_phone?: string;
            guest_email?: string;
            whatsapp_opt_in?: boolean;
            notes?: string;
            device_id?: string;
            table_pin?: string;
            idempotency_key?: string;
          }>;
        };
        const pending = Array.isArray(pullData.orders) ? pullData.orders : [];
        const ackIds: string[] = [];

        for (const cloudOrder of pending) {
          if (!cloudOrder.qr_token || !Array.isArray(cloudOrder.items)) continue;
          try {
            const localRes = await fetch(
              `http://127.0.0.1:${localPort}/api/public/qr-order/${encodeURIComponent(cloudOrder.qr_token)}/orders`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-qr-cloud-sync': syncSecret || 'local-relay',
                },
                body: JSON.stringify({
                  items: cloudOrder.items,
                  guest_name: cloudOrder.guest_name,
                  guest_phone: cloudOrder.guest_phone,
                  guest_email: cloudOrder.guest_email,
                  whatsapp_opt_in: cloudOrder.whatsapp_opt_in,
                  notes: cloudOrder.notes,
                  device_id: cloudOrder.device_id,
                  table_pin: cloudOrder.table_pin,
                  idempotency_key: cloudOrder.idempotency_key || `cloud-${cloudOrder.id}`,
                }),
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
              },
            );
            if (localRes.ok || localRes.status === 400) {
              // Ack valid orders (or permanently invalid payloads so they don't block the queue)
              ackIds.push(cloudOrder.id);
              if (localRes.ok) pulledOrders++;
            } else {
              console.error('[QrCloudSync] Local QR order forward failed:', localRes.status);
            }
          } catch {
            // Retry on next cycle
          }
        }

        if (ackIds.length > 0) {
          await fetch(`${baseUrl}/api/qr-cloud/orders/ack`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ store_id: storeId, order_ids: ackIds }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          }).catch(() => {});
        }
      }

      // 1b. Pull pending QR guest sign-ins & WhatsApp opt-ins
      const guestPullRes = await fetch(
        `${baseUrl}/api/qr-cloud/guests?store=${encodeURIComponent(storeId)}`,
        { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      );
      if (guestPullRes.ok) {
        const guestData = (await guestPullRes.json()) as {
          guests?: Array<{
            id: string;
            qr_token: string;
            name: string;
            phone?: string;
            email?: string;
            whatsapp_opt_in?: boolean;
          }>;
        };
        const pendingGuests = Array.isArray(guestData.guests) ? guestData.guests : [];
        const ackGuestIds: string[] = [];
        for (const g of pendingGuests) {
          if (!g.qr_token || !g.name) continue;
          try {
            const localRes = await fetch(
              `http://127.0.0.1:${localPort}/api/public/qr-order/${encodeURIComponent(g.qr_token)}/guest`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-qr-cloud-sync': syncSecret || 'local-relay',
                },
                body: JSON.stringify({
                  name: g.name,
                  phone: g.phone,
                  email: g.email,
                  whatsapp_opt_in: Boolean(g.whatsapp_opt_in),
                }),
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
              },
            );
            if (localRes.ok || localRes.status === 400) {
              ackGuestIds.push(g.id);
            }
          } catch {
            // Retry next cycle
          }
        }
        if (ackGuestIds.length > 0) {
          await fetch(`${baseUrl}/api/qr-cloud/guests/ack`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ store_id: storeId, guest_ids: ackGuestIds }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          }).catch(() => {});
        }
      }

      // 1c. Pull pending Call Waiter requests from 4G/5G cloud QR
      const callPullRes = await fetch(
        `${baseUrl}/api/qr-cloud/waiter-calls?store=${encodeURIComponent(storeId)}`,
        { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      );
      if (callPullRes.ok) {
        const callData = (await callPullRes.json()) as {
          calls?: Array<{
            id: string;
            qr_token: string;
            reason?: string;
            guest_name?: string;
            device_id?: string;
          }>;
        };
        const pendingCalls = Array.isArray(callData.calls) ? callData.calls : [];
        const ackCallIds: string[] = [];
        for (const wc of pendingCalls) {
          if (!wc.qr_token) continue;
          try {
            const localRes = await fetch(
              `http://127.0.0.1:${localPort}/api/public/qr-order/${encodeURIComponent(wc.qr_token)}/call-waiter`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-qr-cloud-sync': syncSecret || 'local-relay',
                },
                body: JSON.stringify({
                  reason: wc.reason,
                  guest_name: wc.guest_name,
                  device_id: wc.device_id,
                }),
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
              },
            );
            if (localRes.ok || localRes.status === 400 || localRes.status === 403) {
              ackCallIds.push(wc.id);
            }
          } catch {
            // Retry next cycle
          }
        }
        if (ackCallIds.length > 0) {
          await fetch(`${baseUrl}/api/qr-cloud/waiter-calls/ack`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ store_id: storeId, call_ids: ackCallIds }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          }).catch(() => {});
        }
      }
    } catch {
      // Offline or relay unreachable — keep local POS running without error
    }

    // 2. Push latest menu, tables & active order snapshot to cPanel
    const snapshot = buildCloudSnapshot(storeId);
    const pushRes = await fetch(`${baseUrl}/api/qr-cloud/sync`, {
      method: 'POST',
      headers,
      body: JSON.stringify(snapshot),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!pushRes.ok) {
      const text = await pushRes.text().catch(() => '');
      return {
        ok: false,
        pulledOrders,
        error: `Cloud relay returned ${pushRes.status}${text ? `: ${text.slice(0, 120)}` : ''}`,
      };
    }

    return { ok: true, pushed: true, pulledOrders };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error syncing to cloud relay',
    };
  } finally {
    syncInFlight = false;
  }
}

export function startQrCloudSyncLoop(): void {
  if (syncTimer) return;
  syncTimer = setInterval(() => {
    const { baseUrl } = getQrCloudConfig();
    if (baseUrl) {
      void syncQrCloudOnce();
    }
    void import('../routes/delivery')
      .then((m) => m.syncDeliveryCloudOnce())
      .catch(() => {});
  }, SYNC_INTERVAL_MS);
  if (typeof syncTimer.unref === 'function') syncTimer.unref();
}

export function stopQrCloudSyncLoop(): void {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
}
