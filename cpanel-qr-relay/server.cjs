#!/usr/bin/env node
'use strict';

/**
 * FoodNex Live Cloud QR Menu & Table Ordering Relay (for cPanel Node.js Hosting)
 * Lets guests scan table QR codes on 4G/5G without needing the cafe's local Wi-Fi.
 *
 * Startup file in cPanel: server.cjs
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Load .env if present (useful on cPanel File Manager deployments)
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq > 0) {
        const k = trimmed.slice(0, eq).trim();
        const v = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
        if (!process.env[k]) process.env[k] = v;
      }
    }
  }
} catch {}

const express = require('express');
const QRCode = require('qrcode');

const app = express();
const PORT = Number.parseInt(process.env.PORT || '3005', 10);
const DATA_DIR = path.resolve(process.env.QR_RELAY_DATA_DIR || path.join(__dirname, 'data'));
const SYNC_SECRET = (process.env.QR_CLOUD_SYNC_SECRET || '').trim();
const PUBLIC_DIR = path.join(__dirname, 'public');

fs.mkdirSync(DATA_DIR, { recursive: true });
app.use(express.json({ limit: '5mb' }));

function safeStoreId(raw) {
  const clean = String(raw || 'default')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return clean || 'default';
}

function storeDir(storeId) {
  const dir = path.join(DATA_DIR, safeStoreId(storeId));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function verifySyncSecret(req, res) {
  if (!SYNC_SECRET) return true;
  const header = String(req.headers['x-cafenex-sync-secret'] || '').trim();
  if (header !== SYNC_SECRET) {
    res.status(401).json({ error: 'Invalid sync secret' });
    return false;
  }
  return true;
}

function findTableByToken(snapshot, token) {
  if (!snapshot || !Array.isArray(snapshot.tables)) return null;
  const clean = String(token || '').trim();
  return snapshot.tables.find((t) => String(t.qr_token || '') === clean) || null;
}

// ── 1. POS Sync Endpoints (called by FoodNex desktop/server) ──────────────────

app.post('/api/qr-cloud/sync', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const payload = req.body || {};
  const storeId = safeStoreId(payload.store_id);
  const dir = storeDir(storeId);
  writeJson(path.join(dir, 'snapshot.json'), payload);
  res.json({ ok: true, store_id: storeId, synced_at: new Date().toISOString() });
});

app.get('/api/qr-cloud/orders', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const storeId = safeStoreId(req.query.store);
  const ordersPath = path.join(storeDir(storeId), 'pending-orders.json');
  const orders = readJson(ordersPath, []);
  res.json({ ok: true, store_id: storeId, orders });
});

app.post('/api/qr-cloud/orders/ack', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const { store_id, order_ids } = req.body || {};
  const storeId = safeStoreId(store_id);
  const ordersPath = path.join(storeDir(storeId), 'pending-orders.json');
  const existing = readJson(ordersPath, []);
  const ackSet = new Set(Array.isArray(order_ids) ? order_ids.map(String) : []);
  const remaining = existing.filter((o) => !ackSet.has(String(o.id)));
  writeJson(ordersPath, remaining);
  res.json({ ok: true, remaining: remaining.length });
});

app.get('/api/qr-cloud/guests', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const storeId = safeStoreId(req.query.store);
  const guestsPath = path.join(storeDir(storeId), 'pending-guests.json');
  const guests = readJson(guestsPath, []);
  res.json({ ok: true, store_id: storeId, guests });
});

app.post('/api/qr-cloud/guests/ack', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const { store_id, guest_ids } = req.body || {};
  const storeId = safeStoreId(store_id);
  const guestsPath = path.join(storeDir(storeId), 'pending-guests.json');
  const existing = readJson(guestsPath, []);
  const ackSet = new Set(Array.isArray(guest_ids) ? guest_ids.map(String) : []);
  const remaining = existing.filter((g) => !ackSet.has(String(g.id)));
  writeJson(guestsPath, remaining);
  res.json({ ok: true, remaining: remaining.length });
});

// ── 2. Public Guest Endpoints (called by /qr-order/ page on mobile data) ──────

app.get('/api/public/qr-order/:token', async (req, res) => {
  const storeId = safeStoreId(req.query.store);
  const snapshot = readJson(path.join(storeDir(storeId), 'snapshot.json'), null);
  if (!snapshot) {
    return res.status(404).json({ error: 'Restaurant menu has not been synced yet.' });
  }
  if (snapshot.store?.qr_ordering_enabled === false) {
    return res.status(403).json({ error: 'QR table self-ordering is currently disabled.' });
  }
  const table = findTableByToken(snapshot, req.params.token);
  if (!table) {
    return res.status(404).json({ error: 'Invalid or expired table QR code.' });
  }

  let activeOrder =
    (snapshot.active_orders_by_table && snapshot.active_orders_by_table[String(table.id)]) || null;
  const recentOrder = activeOrder
    ? null
    : (snapshot.recent_orders_by_table && snapshot.recent_orders_by_table[String(table.id)]) || null;
  const tableHistory =
    (snapshot.order_history_by_table && snapshot.order_history_by_table[String(table.id)]) || [];
  const guestPhone = typeof req.query.guest_phone === 'string' ? req.query.guest_phone.trim() : '';
  const guestEmail =
    typeof req.query.guest_email === 'string' ? req.query.guest_email.trim().toLowerCase() : '';
  const guestMap = snapshot.order_history_by_guest || {};
  const guestOrders = [
    ...(guestPhone && Array.isArray(guestMap[guestPhone]) ? guestMap[guestPhone] : []),
    ...(guestEmail && Array.isArray(guestMap[guestEmail]) ? guestMap[guestEmail] : []),
  ];
  const seenIds = new Set();
  const orderHistory = [...guestOrders, ...tableHistory].filter((o) => {
    const key = String(o.id);
    if (seenIds.has(key)) return false;
    seenIds.add(key);
    return true;
  });

  // Generate UPI QR if active order exists and store has UPI VPA
  if (activeOrder && Number(activeOrder.total) > 0 && snapshot.store?.upi_vpa) {
    const upiUri = `upi://pay?pa=${encodeURIComponent(snapshot.store.upi_vpa)}&pn=${encodeURIComponent(
      snapshot.store.upi_payee_name || snapshot.store.name || 'FoodNex',
    )}&am=${Number(activeOrder.total).toFixed(2)}&cu=${encodeURIComponent(
      snapshot.store.currency || 'INR',
    )}&tn=${encodeURIComponent(`Order ${activeOrder.order_number || ''}`)}`;
    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      errorCorrectionLevel: 'M',
      width: 240,
      margin: 1,
    });
    activeOrder = { ...activeOrder, upi_uri: upiUri, upi_qr_data_url: qrDataUrl };
  }

  const isRoom = table.location_type === 'room';
  const markupByCat = new Map(
    (snapshot.categories || []).map((c) => [String(c.id), isRoom ? Number(c.room_price_markup || 0) : 0]),
  );
  const productsWithMarkup = (snapshot.products || []).map((p) => {
    const extra = markupByCat.get(String(p.category_id || '')) || 0;
    if (!extra) return p;
    return {
      ...p,
      price: Number(p.price || 0) + extra,
      variants: Array.isArray(p.variants)
        ? p.variants.map((v) => ({ ...v, price: Number(v.price || 0) + extra }))
        : [],
    };
  });

  const reqDeviceId = typeof req.query.device_id === 'string' ? req.query.device_id.trim() : '';
  const blockedList = Array.isArray(snapshot.store?.blocked_devices)
    ? snapshot.store.blocked_devices
    : [];
  const isDeviceBlocked = Boolean(reqDeviceId && blockedList.includes(reqDeviceId));

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    store: {
      business_name: snapshot.store?.name || 'FoodNex',
      currency: snapshot.store?.currency || 'INR',
      currency_symbol: snapshot.store?.currency_symbol || '₹',
      taxes_enabled: false,
      upi_enabled: Boolean(snapshot.store?.upi_vpa),
      upi_vpa: snapshot.store?.upi_vpa || null,
      upi_payee_name: snapshot.store?.upi_payee_name || null,
      google_client_id: snapshot.store?.google_client_id || process.env.GOOGLE_CLIENT_ID || null,
      require_table_pin: Boolean(snapshot.store?.require_table_pin),
      device_blocked: isDeviceBlocked,
    },
    table: {
      id: table.id,
      number: table.number,
      location_type: table.location_type === 'room' ? 'room' : 'table',
      capacity: table.capacity || 4,
      status: table.status || 'available',
    },
    categories: snapshot.categories || [],
    products: productsWithMarkup,
    active_order: activeOrder,
    recent_order: recentOrder,
    order_history: orderHistory,
  });
});

app.get('/api/public/qr-order/:token/status', (req, res) => {
  const storeId = safeStoreId(req.query.store);
  const snapshot = readJson(path.join(storeDir(storeId), 'snapshot.json'), null);
  const table = findTableByToken(snapshot, req.params.token);
  if (!table) {
    return res.status(404).json({ error: 'Invalid or expired table QR code.' });
  }
  const activeOrder =
    (snapshot.active_orders_by_table && snapshot.active_orders_by_table[String(table.id)]) || null;
  const recentOrder = activeOrder
    ? null
    : (snapshot.recent_orders_by_table && snapshot.recent_orders_by_table[String(table.id)]) || null;
  const tableHistory =
    (snapshot.order_history_by_table && snapshot.order_history_by_table[String(table.id)]) || [];
  const guestPhone = typeof req.query.guest_phone === 'string' ? req.query.guest_phone.trim() : '';
  const guestEmail =
    typeof req.query.guest_email === 'string' ? req.query.guest_email.trim().toLowerCase() : '';
  const guestMap = snapshot.order_history_by_guest || {};
  const guestOrders = [
    ...(guestPhone && Array.isArray(guestMap[guestPhone]) ? guestMap[guestPhone] : []),
    ...(guestEmail && Array.isArray(guestMap[guestEmail]) ? guestMap[guestEmail] : []),
  ];
  const seenIds = new Set();
  const orderHistory = [...guestOrders, ...tableHistory].filter((o) => {
    const key = String(o.id);
    if (seenIds.has(key)) return false;
    seenIds.add(key);
    return true;
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    table: { id: table.id, number: table.number, status: table.status || 'available' },
    active_order: activeOrder,
    recent_order: recentOrder,
    order_history: orderHistory,
  });
});

app.post('/api/public/qr-order/:token/orders', (req, res) => {
  const storeId = safeStoreId(req.query.store);
  const dir = storeDir(storeId);
  const snapshot = readJson(path.join(dir, 'snapshot.json'), null);
  const table = findTableByToken(snapshot, req.params.token);
  if (!table) {
    return res.status(404).json({ error: 'Invalid or expired table QR code.' });
  }

  const body = req.body || {};
  const deviceId = typeof body.device_id === 'string' ? body.device_id.trim().slice(0, 128) : '';
  const tablePin = typeof body.table_pin === 'string' ? body.table_pin.trim().slice(0, 12) : '';
  const blockedList = Array.isArray(snapshot.store?.blocked_devices)
    ? snapshot.store.blocked_devices
    : [];
  if (deviceId && blockedList.includes(deviceId)) {
    return res.status(403).json({
      error: 'This device has been blocked from placing QR orders by the restaurant.',
    });
  }
  if (snapshot.store?.require_table_pin) {
    const expectedPin = String(table.qr_pin || '').trim();
    if (expectedPin && tablePin !== expectedPin) {
      return res.status(403).json({
        error: 'Invalid or missing Dine-In Table PIN. Please ask staff for today’s PIN.',
      });
    }
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return res.status(400).json({ error: 'Order must include at least 1 item.' });
  }

  const ordersPath = path.join(dir, 'pending-orders.json');
  const pending = readJson(ordersPath, []);
  const maxPending = Math.max(1, Number(snapshot.store?.max_pending_per_device) || 3);
  if (deviceId && pending.filter((o) => o.device_id === deviceId).length >= maxPending) {
    return res.status(429).json({
      error: 'Too many pending orders from this device. Please wait for staff to confirm your current order.',
    });
  }
  const idempotencyKey =
    typeof body.idempotency_key === 'string' && body.idempotency_key.trim()
      ? body.idempotency_key.trim()
      : crypto.randomUUID();

  const existing = pending.find((o) => o.idempotency_key === idempotencyKey);
  if (existing) {
    return res.json({ order: existing.preview_order });
  }

  const productsById = new Map((snapshot.products || []).map((p) => [String(p.id), p]));
  let subtotal = 0;
  const previewItems = body.items.map((item) => {
    const prod = productsById.get(String(item.product_id));
    const qty = Math.max(1, Number(item.quantity) || 1);
    const unitPrice = prod ? Number(prod.price) || 0 : 0;
    const total = unitPrice * qty;
    subtotal += total;
    return {
      id: crypto.randomUUID(),
      product_id: item.product_id,
      product_name: prod ? prod.name : 'Item',
      quantity: qty,
      unit_price: unitPrice,
      total,
      status: 'pending',
    };
  });

  const orderId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const previewOrder = {
    id: orderId,
    order_number: `QR-${String(Date.now()).slice(-4)}`,
    status: 'pending',
    subtotal,
    tax_amount: 0,
    total: subtotal,
    created_at: createdAt,
    items: previewItems,
  };

  pending.push({
    id: orderId,
    qr_token: String(req.params.token),
    table_id: table.id,
    items: body.items,
    guest_name: body.guest_name,
    guest_phone: body.guest_phone,
    guest_email: body.guest_email,
    whatsapp_opt_in: Boolean(body.whatsapp_opt_in),
    notes: body.notes,
    device_id: deviceId || undefined,
    table_pin: tablePin || undefined,
    idempotency_key: idempotencyKey,
    preview_order: previewOrder,
    created_at: new Date().toISOString(),
  });
  writeJson(ordersPath, pending);

  res.status(201).json({ order: previewOrder });
});

app.post('/api/public/qr-order/:token/guest', (req, res) => {
  const storeId = safeStoreId(req.query.store);
  const dir = storeDir(storeId);
  const snapshot = readJson(path.join(dir, 'snapshot.json'), null);
  const table = findTableByToken(snapshot, req.params.token);
  if (!table) {
    return res.status(404).json({ error: 'Invalid or expired table QR code.' });
  }
  const body = req.body || {};
  const deviceId = typeof body.device_id === 'string' ? body.device_id.trim().slice(0, 128) : '';
  const blockedList = Array.isArray(snapshot.store?.blocked_devices)
    ? snapshot.store.blocked_devices
    : [];
  if (deviceId && blockedList.includes(deviceId)) {
    return res.status(403).json({
      error: 'This device has been blocked from placing QR orders by the restaurant.',
    });
  }
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 30) : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';
  const whatsappOptIn = Boolean(body.whatsapp_opt_in);
  if (!name || (!phone && !email)) {
    return res.status(400).json({ error: 'Guest name and phone or email are required.' });
  }

  const guestsPath = path.join(dir, 'pending-guests.json');
  const pendingGuests = readJson(guestsPath, []);
  const guestRecord = {
    id: crypto.randomUUID(),
    qr_token: String(req.params.token),
    name,
    phone,
    email,
    whatsapp_opt_in: whatsappOptIn,
    created_at: new Date().toISOString(),
  };
  pendingGuests.push(guestRecord);
  writeJson(guestsPath, pendingGuests);

  const guestMap = (snapshot && snapshot.order_history_by_guest) || {};
  const tableHistory =
    (snapshot && snapshot.order_history_by_table && snapshot.order_history_by_table[String(table.id)]) || [];
  const guestOrders = [
    ...(phone && Array.isArray(guestMap[phone]) ? guestMap[phone] : []),
    ...(email && Array.isArray(guestMap[email]) ? guestMap[email] : []),
  ];
  const seenIds = new Set();
  const orderHistory = [...guestOrders, ...tableHistory].filter((o) => {
    const key = String(o.id);
    if (seenIds.has(key)) return false;
    seenIds.add(key);
    return true;
  });

  res.json({ ok: true, guest: guestRecord, order_history: orderHistory });
});

function safeEqualStr(aVal, bVal) {
  const a = Buffer.from(String(aVal || ''), 'utf8');
  const b = Buffer.from(String(bVal || ''), 'utf8');
  if (!a.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const mobileLoginAttempts = new Map();
const mobileSessions = new Map();
const MOBILE_MAX_ATTEMPTS = 5;
const MOBILE_LOCKOUT_MS = 15 * 60 * 1000;
const MOBILE_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function getClientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.ip || 'unknown';
}

app.post('/api/public/mobile-owner/login', (req, res) => {
  const storeId = safeStoreId(req.query.store || req.body?.store);
  const ipKey = `${getClientIp(req)}:${storeId}`;
  const nowMs = Date.now();
  const attemptState = mobileLoginAttempts.get(ipKey);
  if (attemptState && attemptState.lockedUntil > nowMs) {
    const mins = Math.ceil((attemptState.lockedUntil - nowMs) / 60000);
    return res.status(429).json({
      error: `Too many wrong password attempts. Locked for ${mins} minute(s).`,
    });
  }

  const dir = storeDir(storeId);
  const snapshot = readJson(path.join(dir, 'snapshot.json'), null);
  const mo = snapshot && snapshot.mobile_owner;
  if (!mo || !mo.enabled || !mo.password_hash || !mo.salt) {
    return res.status(403).json({
      error: 'Mobile Owner Dashboard is not enabled or password not set in FoodNex Settings.',
    });
  }
  const providedKey = String(req.query.k || req.body?.access_key || '').trim();
  if (mo.access_key && !safeEqualStr(providedKey, mo.access_key)) {
    return res.status(403).json({
      error: 'Unauthorized access link. Please scan the latest QR code from FoodNex Settings.',
    });
  }
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!password) {
    return res.status(400).json({ error: 'Password is required.' });
  }
  const providedHash = crypto.scryptSync(password, String(mo.salt), 32).toString('hex');
  if (!safeEqualStr(providedHash, mo.password_hash)) {
    const cur = attemptState && attemptState.lockedUntil <= nowMs ? attemptState : { count: 0, lockedUntil: 0 };
    const nextCount = cur.count + 1;
    const lockedUntil = nextCount >= MOBILE_MAX_ATTEMPTS ? nowMs + MOBILE_LOCKOUT_MS : 0;
    mobileLoginAttempts.set(ipKey, { count: nextCount, lockedUntil });
    const left = Math.max(0, MOBILE_MAX_ATTEMPTS - nextCount);
    return res.status(lockedUntil ? 429 : 401).json({
      error: lockedUntil
        ? 'Too many wrong attempts. Locked for 15 minutes.'
        : `Incorrect password. ${left} attempt(s) remaining.`,
    });
  }
  mobileLoginAttempts.delete(ipKey);
  const token = crypto.randomBytes(32).toString('hex');
  mobileSessions.set(token, {
    storeId,
    hashVersion: `${mo.password_hash}:${mo.access_key || ''}`,
    expiresAt: nowMs + MOBILE_SESSION_TTL_MS,
  });
  res.json({ ok: true, token, summary: mo.summary || null });
});

app.get('/api/public/mobile-owner/summary', (req, res) => {
  const storeId = safeStoreId(req.query.store);
  const dir = storeDir(storeId);
  const snapshot = readJson(path.join(dir, 'snapshot.json'), null);
  const mo = snapshot && snapshot.mobile_owner;
  if (!mo || !mo.enabled || !mo.password_hash) {
    return res.status(403).json({ error: 'Mobile Owner Dashboard is disabled.' });
  }
  const providedKey = String(req.query.k || '').trim();
  if (mo.access_key && !safeEqualStr(providedKey, mo.access_key)) {
    return res.status(403).json({ error: 'Unauthorized access link.' });
  }
  const token = String(req.headers['x-mobile-token'] || req.query.token || '').trim();
  const sess = token ? mobileSessions.get(token) : null;
  const expectedVer = `${mo.password_hash}:${mo.access_key || ''}`;
  if (!sess || sess.storeId !== storeId || sess.hashVersion !== expectedVer || sess.expiresAt < Date.now()) {
    if (token) mobileSessions.delete(token);
    return res.status(401).json({ error: 'Session expired. Please enter password again.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, summary: mo.summary || null });
});

app.get(['/mobile', '/mobile/'], (_req, res) => {
  const p = path.join(__dirname, 'mobile-owner.html');
  if (fs.existsSync(p)) return res.sendFile(p);
  res.type('html').send(MOBILE_OWNER_HTML);
});

// ── 3. Serve Static Frontend (`public/`) ──────────────────────────────────────
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
  app.get('/qr-order', (_req, res) => {
    const p = path.join(PUBLIC_DIR, 'qr-order', 'index.html');
    if (fs.existsSync(p)) return res.sendFile(p);
    res.status(404).send('qr-order page not found in public/');
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'cafenex-qr-cloud-relay' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[FoodNex QR Relay] Listening on port ${PORT}`);
});

const MOBILE_OWNER_HTML = "<!doctype html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0, maximum-scale=1.0\" />\n  <meta name=\"theme-color\" content=\"#0F172A\" />\n  <meta name=\"apple-mobile-web-app-capable\" content=\"yes\" />\n  <title>FoodNex Mobile — Live Owner Dashboard</title>\n  <style>\n    :root { --bg: #0B1120; --card: #111827; --border: #1F2937; --text: #F8FAFC; --muted: #94A3B8; --blue: #2563EB; --green: #10B981; --amber: #F59E0B; --red: #EF4444; }\n    * { box-sizing: border-box; }\n    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: var(--bg); color: var(--text); min-height: 100vh; }\n    .wrap { max-width: 520px; margin: 0 auto; padding: 16px; }\n    .lock-wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }\n    .card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 16px; margin-bottom: 14px; }\n    .lock-card { width: 100%; max-width: 380px; padding: 26px; text-align: center; }\n    h1 { font-size: 20px; margin: 0 0 6px; }\n    .sub { color: var(--muted); font-size: 13px; margin: 0 0 18px; }\n    input { width: 100%; padding: 12px 14px; border-radius: 12px; border: 1px solid #334155; background: #0F172A; color: #fff; font-size: 15px; outline: none; margin-bottom: 12px; }\n    input:focus { border-color: var(--blue); }\n    button { width: 100%; padding: 12px; border-radius: 12px; border: 0; background: var(--blue); color: #fff; font-size: 15px; font-weight: 700; cursor: pointer; }\n    button:disabled { opacity: 0.6; cursor: not-allowed; }\n    .err { color: #FCA5A5; font-size: 13px; margin-top: 8px; }\n    .topbar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }\n    .badge { display: inline-flex; align-items: center; gap: 6px; background: rgba(16,185,129,0.15); color: #34D399; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }\n    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--green); }\n    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px; }\n    .kpi { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 14px; }\n    .kpi-label { font-size: 11.5px; color: var(--muted); font-weight: 600; }\n    .kpi-val { font-size: 22px; font-weight: 800; margin-top: 4px; }\n    .sec-title { font-size: 13px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; margin: 0 0 10px; }\n    .row { display: flex; align-items: center; justify-content: space-between; padding: 9px 0; border-bottom: 1px solid var(--border); font-size: 13.5px; }\n    .row:last-child { border-bottom: 0; padding-bottom: 0; }\n    .pill { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; text-transform: uppercase; }\n    .p-pending { background: rgba(245,158,11,0.18); color: #FBBF24; }\n    .p-completed { background: rgba(16,185,129,0.18); color: #34D399; }\n    .p-cancelled { background: rgba(239,68,68,0.18); color: #FCA5A5; }\n    .btn-ghost { width: auto; padding: 6px 11px; font-size: 12px; background: #1E293B; color: #CBD5E1; border-radius: 8px; }\n    .hidden { display: none !important; }\n  </style>\n</head>\n<body>\n  <div id=\"lockScreen\" class=\"lock-wrap\">\n    <div class=\"card lock-card\">\n      <div style=\"font-size:32px;margin-bottom:8px;\">📱</div>\n      <h1>FoodNex Mobile</h1>\n      <p class=\"sub\">Live Store Sales &amp; Orders · Vayunex Solution</p>\n      <form id=\"loginForm\">\n        <input id=\"pwInput\" type=\"password\" placeholder=\"Enter Mobile Access Password\" autocomplete=\"current-password\" required />\n        <button id=\"loginBtn\" type=\"submit\">Unlock Live Dashboard</button>\n      </form>\n      <div id=\"loginErr\" class=\"err hidden\"></div>\n    </div>\n  </div>\n\n  <div id=\"dashScreen\" class=\"wrap hidden\">\n    <div class=\"topbar\">\n      <div>\n        <div id=\"storeName\" style=\"font-size:18px;font-weight:800;\">FoodNex Store</div>\n        <div id=\"updatedAt\" style=\"font-size:11px;color:var(--muted);\">Syncing live...</div>\n      </div>\n      <div style=\"display:flex;align-items:center;gap:8px;\">\n        <span class=\"badge\"><span class=\"dot\"></span> LIVE</span>\n        <button id=\"lockBtn\" class=\"btn-ghost\" type=\"button\">Lock</button>\n      </div>\n    </div>\n\n    <div class=\"grid\">\n      <div class=\"kpi\">\n        <div class=\"kpi-label\">Today's Sales</div>\n        <div id=\"kSales\" class=\"kpi-val\" style=\"color:#34D399;\">₹0</div>\n      </div>\n      <div class=\"kpi\">\n        <div class=\"kpi-label\">Today's Orders</div>\n        <div id=\"kOrders\" class=\"kpi-val\">0</div>\n      </div>\n      <div class=\"kpi\">\n        <div class=\"kpi-label\">Running / Kitchen</div>\n        <div id=\"kRunning\" class=\"kpi-val\" style=\"color:#60A5FA;\">0</div>\n      </div>\n      <div class=\"kpi\">\n        <div class=\"kpi-label\">Pending Approval</div>\n        <div id=\"kPending\" class=\"kpi-val\" style=\"color:#FBBF24;\">0</div>\n      </div>\n    </div>\n\n    <div class=\"card\">\n      <div class=\"sec-title\">Payment Breakdown (Today)</div>\n      <div id=\"paymentRows\"><div class=\"sub\" style=\"margin:0;\">No paid bills yet today.</div></div>\n    </div>\n\n    <div class=\"card\">\n      <div class=\"sec-title\">Occupied Tables</div>\n      <div id=\"tableRows\"><div class=\"sub\" style=\"margin:0;\">All tables currently free.</div></div>\n    </div>\n\n    <div class=\"card\">\n      <div class=\"sec-title\">Top Selling Items Today</div>\n      <div id=\"topRows\"><div class=\"sub\" style=\"margin:0;\">No items sold yet today.</div></div>\n    </div>\n\n    <div class=\"card\">\n      <div class=\"sec-title\">Recent Orders</div>\n      <div id=\"orderRows\"><div class=\"sub\" style=\"margin:0;\">No orders yet today.</div></div>\n    </div>\n\n    <div style=\"text-align:center;color:var(--muted);font-size:11px;padding:8px 0 20px;\">\n      Tip: Tap browser menu &rarr; <strong>Add to Home Screen</strong> to use like a native app.\n    </div>\n  </div>\n\n  <script>\n    const params = new URLSearchParams(window.location.search);\n    const storeId = params.get('store') || 'default';\n    const accessKey = params.get('k') || '';\n    const tokenKey = 'foodnex_mobile_token_' + storeId;\n    let sessionToken = localStorage.getItem(tokenKey) || '';\n    let pollTimer = null;\n\n    const $ = (id) => document.getElementById(id);\n\n    function showLock(msg) {\n      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }\n      $('dashScreen').classList.add('hidden');\n      $('lockScreen').classList.remove('hidden');\n      if (msg) {\n        $('loginErr').textContent = msg;\n        $('loginErr').classList.remove('hidden');\n      }\n    }\n\n    function renderSummary(s) {\n      if (!s) return;\n      const cur = s.currency_symbol || '₹';\n      $('storeName').textContent = s.store_name || 'FoodNex Store';\n      $('updatedAt').textContent = s.updated_at ? 'Updated: ' + new Date(s.updated_at).toLocaleTimeString() : 'Live';\n      $('kSales').textContent = cur + Number(s.today_sales || 0).toFixed(0);\n      $('kOrders').textContent = String(s.today_orders || 0);\n      $('kRunning').textContent = String(s.running_orders || 0);\n      $('kPending').textContent = String(s.pending_orders || 0);\n\n      const pay = Array.isArray(s.payment_breakdown) ? s.payment_breakdown : [];\n      $('paymentRows').innerHTML = pay.length\n        ? pay.map(p => '<div class=\"row\"><span style=\"text-transform:uppercase;font-weight:600;\">' + p.method + '</span><strong>' + cur + Number(p.amount || 0).toFixed(0) + '</strong></div>').join('')\n        : '<div class=\"sub\" style=\"margin:0;\">No paid bills yet today.</div>';\n\n      const tbls = Array.isArray(s.occupied_tables) ? s.occupied_tables : [];\n      $('tableRows').innerHTML = tbls.length\n        ? tbls.map(t => '<div class=\"row\"><div><strong>' + t.table_number + '</strong> <span style=\"color:var(--muted);font-size:12px;\">· ' + t.order_number + '</span></div><strong>' + cur + Number(t.total || 0).toFixed(0) + '</strong></div>').join('')\n        : '<div class=\"sub\" style=\"margin:0;\">All tables currently free.</div>';\n\n      const tops = Array.isArray(s.top_items) ? s.top_items : [];\n      $('topRows').innerHTML = tops.length\n        ? tops.map(i => '<div class=\"row\"><span>' + i.name + ' <span style=\"color:var(--muted);\">×' + i.qty + '</span></span><strong>' + cur + Number(i.revenue || 0).toFixed(0) + '</strong></div>').join('')\n        : '<div class=\"sub\" style=\"margin:0;\">No items sold yet today.</div>';\n\n      const ords = Array.isArray(s.recent_orders) ? s.recent_orders : [];\n      $('orderRows').innerHTML = ords.length\n        ? ords.map(o => {\n            const cls = o.status === 'completed' ? 'p-completed' : o.status === 'cancelled' ? 'p-cancelled' : 'p-pending';\n            return '<div class=\"row\"><div><strong>' + o.order_number + '</strong>' + (o.table_number ? ' <span style=\"color:var(--muted);font-size:12px;\">(' + o.table_number + ')</span>' : '') + ' <span class=\"pill ' + cls + '\">' + o.status + '</span></div><strong>' + cur + Number(o.total || 0).toFixed(0) + '</strong></div>';\n          }).join('')\n        : '<div class=\"sub\" style=\"margin:0;\">No orders yet today.</div>';\n    }\n\n    async function fetchSummary() {\n      if (!sessionToken) return;\n      try {\n        const res = await fetch('/api/public/mobile-owner/summary?store=' + encodeURIComponent(storeId) + '&k=' + encodeURIComponent(accessKey), {\n          headers: { 'x-mobile-token': sessionToken },\n          cache: 'no-store',\n        });\n        if (res.status === 401 || res.status === 403) {\n          localStorage.removeItem(tokenKey);\n          sessionToken = '';\n          showLock('Session expired or password changed.');\n          return;\n        }\n        const data = await res.json();\n        if (data && data.summary) renderSummary(data.summary);\n      } catch {\n        // retry on next tick\n      }\n    }\n\n    function openDashboard(summary) {\n      $('lockScreen').classList.add('hidden');\n      $('dashScreen').classList.remove('hidden');\n      $('loginErr').classList.add('hidden');\n      if (summary) renderSummary(summary);\n      if (pollTimer) clearInterval(pollTimer);\n      pollTimer = setInterval(fetchSummary, 10000);\n    }\n\n    $('loginForm').addEventListener('submit', async (e) => {\n      e.preventDefault();\n      $('loginBtn').disabled = true;\n      $('loginErr').classList.add('hidden');\n      try {\n        const res = await fetch('/api/public/mobile-owner/login?store=' + encodeURIComponent(storeId), {\n          method: 'POST',\n          headers: { 'Content-Type': 'application/json' },\n          body: JSON.stringify({ password: $('pwInput').value, access_key: accessKey }),\n        });\n        const data = await res.json();\n        if (!res.ok) {\n          $('loginErr').textContent = data.error || 'Invalid password';\n          $('loginErr').classList.remove('hidden');\n          return;\n        }\n        sessionToken = data.token;\n        localStorage.setItem(tokenKey, sessionToken);\n        $('pwInput').value = '';\n        openDashboard(data.summary);\n      } catch {\n        $('loginErr').textContent = 'Connection failed. Try again.';\n        $('loginErr').classList.remove('hidden');\n      } finally {\n        $('loginBtn').disabled = false;\n      }\n    });\n\n    $('lockBtn').addEventListener('click', () => {\n      localStorage.removeItem(tokenKey);\n      sessionToken = '';\n      showLock('');\n    });\n\n    if (sessionToken) {\n      fetchSummary().then(() => { if (sessionToken) openDashboard(null); });\n    }\n  </script>\n</body>\n</html>\n";
