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

function mobileOwnerSessionToken(passwordHash, storeId) {
  return crypto.createHash('sha256').update(`${passwordHash}:${storeId}:mobile-owner`).digest('hex');
}

app.post('/api/public/mobile-owner/login', (req, res) => {
  const storeId = safeStoreId(req.query.store || req.body?.store);
  const dir = storeDir(storeId);
  const snapshot = readJson(path.join(dir, 'snapshot.json'), null);
  const mo = snapshot && snapshot.mobile_owner;
  if (!mo || !mo.enabled || !mo.password_hash) {
    return res.status(403).json({
      error: 'Mobile Owner Dashboard is not enabled or password not set in FoodNex Settings.',
    });
  }
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!password) {
    return res.status(400).json({ error: 'Password is required.' });
  }
  const providedHash = crypto.createHash('sha256').update(password).digest('hex');
  const a = Buffer.from(providedHash, 'utf8');
  const b = Buffer.from(String(mo.password_hash), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Incorrect password.' });
  }
  const token = mobileOwnerSessionToken(mo.password_hash, storeId);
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
  const token = String(req.headers['x-mobile-token'] || req.query.token || '').trim();
  const expected = mobileOwnerSessionToken(mo.password_hash, storeId);
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (!token || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Session expired. Please enter password again.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, summary: mo.summary || null });
});

app.get(['/mobile', '/mobile/'], (_req, res) => {
  const p = path.join(__dirname, 'mobile-owner.html');
  if (fs.existsSync(p)) return res.sendFile(p);
  res.status(404).send('Mobile Owner Dashboard not found.');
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
