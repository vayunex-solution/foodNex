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
const STORE_SYNC_SECRETS = (() => {
  try {
    const raw = (process.env.STORE_SYNC_SECRETS || '').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
})();
const PUBLIC_DIR = path.join(__dirname, 'public');

fs.mkdirSync(DATA_DIR, { recursive: true });
app.use(express.json({ limit: '5mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
  next();
});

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
  const storeId = safeStoreId(req.body?.store_id || req.query?.store_id);
  const storeExpected = STORE_SYNC_SECRETS && typeof STORE_SYNC_SECRETS[storeId] === 'string'
    ? STORE_SYNC_SECRETS[storeId].trim()
    : '';
  const expected = storeExpected || SYNC_SECRET;
  if (!expected) {
    if (process.env.NODE_ENV === 'production') {
      res.status(401).json({ error: 'Sync secret not configured' });
      return false;
    }
    return true;
  }
  const header = String(req.headers['x-cafenex-sync-secret'] || '').trim();
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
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

app.get('/api/qr-cloud/waiter-calls', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const storeId = safeStoreId(req.query.store);
  const callsPath = path.join(storeDir(storeId), 'pending-waiter-calls.json');
  const calls = readJson(callsPath, []);
  res.json({ ok: true, store_id: storeId, calls });
});

app.post('/api/qr-cloud/waiter-calls/ack', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const { store_id, call_ids } = req.body || {};
  const storeId = safeStoreId(store_id);
  const callsPath = path.join(storeDir(storeId), 'pending-waiter-calls.json');
  const existing = readJson(callsPath, []);
  const ackSet = new Set(Array.isArray(call_ids) ? call_ids.map(String) : []);
  const remaining = existing.filter((c) => !ackSet.has(String(c.id)));
  writeJson(callsPath, remaining);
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

app.get('/api/qr-cloud/waiter-calls', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const storeId = safeStoreId(req.query.store);
  const callsPath = path.join(storeDir(storeId), 'pending-waiter-calls.json');
  const calls = readJson(callsPath, []);
  res.json({ ok: true, store_id: storeId, calls });
});

app.post('/api/qr-cloud/waiter-calls/ack', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const { store_id, call_ids } = req.body || {};
  const storeId = safeStoreId(store_id);
  const callsPath = path.join(storeDir(storeId), 'pending-waiter-calls.json');
  const existing = readJson(callsPath, []);
  const ackSet = new Set(Array.isArray(call_ids) ? call_ids.map(String) : []);
  const remaining = existing.filter((c) => !ackSet.has(String(c.id)));
  writeJson(callsPath, remaining);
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

  const reqDeviceId = typeof req.query.device_id === 'string' ? req.query.device_id.trim() : '';
  const deviceActive =
    reqDeviceId && snapshot.active_orders_by_device && snapshot.active_orders_by_device[reqDeviceId];
  let activeOrder =
    deviceActive && String(deviceActive.table_id) === String(table.id) ? deviceActive : null;
  if (!activeOrder && reqDeviceId) {
    const pendingList = readJson(path.join(storeDir(storeId), 'pending-orders.json'), []);
    const myPending = Array.isArray(pendingList)
      ? pendingList.find(
          (o) =>
            o &&
            String(o.device_id || '') === reqDeviceId &&
            String(o.table_id || '') === String(table.id),
        )
      : null;
    if (myPending && myPending.preview_order) {
      activeOrder = myPending.preview_order;
    }
  }
  const deviceRecent =
    !activeOrder &&
    reqDeviceId &&
    snapshot.recent_orders_by_device &&
    snapshot.recent_orders_by_device[reqDeviceId];
  const recentOrder =
    deviceRecent && String(deviceRecent.table_id) === String(table.id) ? deviceRecent : null;
  const deviceHistory =
    (reqDeviceId &&
      snapshot.order_history_by_device &&
      Array.isArray(snapshot.order_history_by_device[reqDeviceId]) &&
      snapshot.order_history_by_device[reqDeviceId]) ||
    [];
  const guestPhone = typeof req.query.guest_phone === 'string' ? req.query.guest_phone.trim() : '';
  const guestEmail =
    typeof req.query.guest_email === 'string' ? req.query.guest_email.trim().toLowerCase() : '';
  const guestMap = snapshot.order_history_by_guest || {};
  const guestOrders = [
    ...(guestPhone && Array.isArray(guestMap[guestPhone]) ? guestMap[guestPhone] : []),
    ...(guestEmail && Array.isArray(guestMap[guestEmail]) ? guestMap[guestEmail] : []),
  ];
  const seenIds = new Set();
  const orderHistory = [...guestOrders, ...deviceHistory].filter((o) => {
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
      require_table_pin:
        table.location_type === 'delivery'
          ? Boolean(snapshot.store?.require_delivery_pin)
          : table.location_type === 'room'
            ? Boolean(snapshot.store?.require_room_pin)
            : table.location_type === 'office'
              ? Boolean(snapshot.store?.require_office_pin)
              : Boolean(snapshot.store?.require_table_pin),
      device_blocked: isDeviceBlocked,
    },
    table: {
      id: table.id,
      number: table.number,
      location_type:
        table.location_type === 'room' ||
        table.location_type === 'office' ||
        table.location_type === 'delivery'
          ? table.location_type
          : 'table',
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
  const reqDeviceId = typeof req.query.device_id === 'string' ? req.query.device_id.trim() : '';
  const deviceActive =
    reqDeviceId && snapshot.active_orders_by_device && snapshot.active_orders_by_device[reqDeviceId];
  let activeOrder =
    deviceActive && String(deviceActive.table_id) === String(table.id) ? deviceActive : null;
  if (!activeOrder && reqDeviceId) {
    const pendingList = readJson(path.join(storeDir(storeId), 'pending-orders.json'), []);
    const myPending = Array.isArray(pendingList)
      ? pendingList.find(
          (o) =>
            o &&
            String(o.device_id || '') === reqDeviceId &&
            String(o.table_id || '') === String(table.id),
        )
      : null;
    if (myPending && myPending.preview_order) {
      activeOrder = myPending.preview_order;
    }
  }
  const deviceRecent =
    !activeOrder &&
    reqDeviceId &&
    snapshot.recent_orders_by_device &&
    snapshot.recent_orders_by_device[reqDeviceId];
  const recentOrder =
    deviceRecent && String(deviceRecent.table_id) === String(table.id) ? deviceRecent : null;
  const deviceHistory =
    (reqDeviceId &&
      snapshot.order_history_by_device &&
      Array.isArray(snapshot.order_history_by_device[reqDeviceId]) &&
      snapshot.order_history_by_device[reqDeviceId]) ||
    [];
  const guestPhone = typeof req.query.guest_phone === 'string' ? req.query.guest_phone.trim() : '';
  const guestEmail =
    typeof req.query.guest_email === 'string' ? req.query.guest_email.trim().toLowerCase() : '';
  const guestMap = snapshot.order_history_by_guest || {};
  const guestOrders = [
    ...(guestPhone && Array.isArray(guestMap[guestPhone]) ? guestMap[guestPhone] : []),
    ...(guestEmail && Array.isArray(guestMap[guestEmail]) ? guestMap[guestEmail] : []),
  ];
  const seenIds = new Set();
  const orderHistory = [...guestOrders, ...deviceHistory].filter((o) => {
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
  const isLocPinRequired =
    table.location_type === 'delivery'
      ? Boolean(snapshot.store?.require_delivery_pin)
      : table.location_type === 'room'
        ? Boolean(snapshot.store?.require_room_pin)
        : table.location_type === 'office'
          ? Boolean(snapshot.store?.require_office_pin)
          : Boolean(snapshot.store?.require_table_pin);
  if (isLocPinRequired) {
    const expectedPin = String(table.qr_pin || '').trim();
    if (expectedPin && tablePin !== expectedPin) {
      const locLabel =
        table.location_type === 'delivery'
          ? 'Delivery QR'
          : table.location_type === 'room'
            ? 'Room Standee'
            : table.location_type === 'office'
              ? 'Office Standee'
              : 'Dine-In Table';
      return res.status(403).json({
        error: `Invalid or missing ${locLabel} PIN. Please check the QR standee or ask staff.`,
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
  const deviceHistory =
    (deviceId &&
      snapshot &&
      snapshot.order_history_by_device &&
      Array.isArray(snapshot.order_history_by_device[deviceId]) &&
      snapshot.order_history_by_device[deviceId]) ||
    [];
  const guestOrders = [
    ...(phone && Array.isArray(guestMap[phone]) ? guestMap[phone] : []),
    ...(email && Array.isArray(guestMap[email]) ? guestMap[email] : []),
  ];
  const seenIds = new Set();
  const orderHistory = [...guestOrders, ...deviceHistory].filter((o) => {
    const key = String(o.id);
    if (seenIds.has(key)) return false;
    seenIds.add(key);
    return true;
  });

  res.json({ ok: true, guest: guestRecord, order_history: orderHistory });
});

app.post('/api/public/qr-order/:token/call-waiter', (req, res) => {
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

  const callsPath = path.join(dir, 'pending-waiter-calls.json');
  const pendingCalls = readJson(callsPath, []);
  const nowMs = Date.now();
  const recent = pendingCalls.find(
    (c) => String(c.table_id) === String(table.id) && nowMs - new Date(c.created_at).getTime() < 60000,
  );
  if (recent) {
    return res.json({ ok: true, call: recent, deduplicated: true });
  }
  const callRecord = {
    id: `wc-${crypto.randomUUID()}`,
    qr_token: String(req.params.token),
    table_id: table.id,
    table_number: table.number,
    location_type: table.location_type === 'room' ? 'room' : 'table',
    reason,
    guest_name: guestName,
    device_id: deviceId || undefined,
    created_at: new Date().toISOString(),
  };
  pendingCalls.push(callRecord);
  writeJson(callsPath, pendingCalls);
  res.status(201).json({ ok: true, call: callRecord });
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

const MOBILE_OWNER_HTML = "<!doctype html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no\" />\n  <meta name=\"theme-color\" content=\"#2563EB\" />\n  <meta name=\"mobile-web-app-capable\" content=\"yes\" />\n  <meta name=\"apple-mobile-web-app-capable\" content=\"yes\" />\n  <title>FoodNex Mobile · Vayunex Solution</title>\n  <link rel=\"icon\" href=\"/favicon.ico\" />\n  <link rel=\"preconnect\" href=\"https://fonts.googleapis.com\" />\n  <link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin />\n  <link href=\"https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap\" rel=\"stylesheet\" />\n  <style>\n    :root {\n      --bg: #F8FAFC;\n      --card: #FFFFFF;\n      --muted-bg: #F1F5F9;\n      --border: #E2E8F0;\n      --text: #0F172A;\n      --muted: #64748B;\n      --blue: #2563EB;\n      --blue-hover: #1D4ED8;\n      --green-bg: #ECFDF5;\n      --green-bd: #A7F3D0;\n      --green-tx: #059669;\n      --blue-bg: #EFF6FF;\n      --blue-bd: #BFDBFE;\n      --blue-tx: #2563EB;\n      --amber-bg: #FFFBEB;\n      --amber-bd: #FDE68A;\n      --amber-tx: #D97706;\n      --purple-bg: #F5F3FF;\n      --purple-bd: #DDD6FE;\n      --purple-tx: #7C3AED;\n      --red-bg: #FEF2F2;\n      --red-tx: #DC2626;\n      --shadow: 0 1px 3px rgba(15, 23, 42, 0.05), 0 4px 14px rgba(15, 23, 42, 0.03);\n    }\n    html.dark {\n      --bg: #0B1120;\n      --card: #111827;\n      --muted-bg: #1E293B;\n      --border: #1F2937;\n      --text: #F8FAFC;\n      --muted: #94A3B8;\n      --green-bg: rgba(16, 185, 129, 0.12);\n      --green-bd: rgba(16, 185, 129, 0.28);\n      --green-tx: #34D399;\n      --blue-bg: rgba(37, 99, 235, 0.14);\n      --blue-bd: rgba(59, 130, 246, 0.30);\n      --blue-tx: #60A5FA;\n      --amber-bg: rgba(245, 158, 11, 0.13);\n      --amber-bd: rgba(245, 158, 11, 0.28);\n      --amber-tx: #FBBF24;\n      --purple-bg: rgba(139, 92, 246, 0.14);\n      --purple-bd: rgba(139, 92, 246, 0.30);\n      --purple-tx: #A78BFA;\n      --red-bg: rgba(239, 68, 68, 0.15);\n      --red-tx: #FCA5A5;\n      --shadow: 0 2px 10px rgba(0, 0, 0, 0.35);\n    }\n    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }\n    body {\n      margin: 0;\n      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;\n      background: var(--bg);\n      color: var(--text);\n      min-height: 100vh;\n    }\n    .hidden { display: none !important; }\n\n    /* Lock Screen */\n    .lock-wrap {\n      min-height: 100vh;\n      display: flex;\n      align-items: center;\n      justify-content: center;\n      padding: 20px;\n      background: radial-gradient(circle at top, rgba(37, 99, 235, 0.08), transparent 55%), var(--bg);\n    }\n    .lock-card {\n      width: 100%;\n      max-width: 390px;\n      background: var(--card);\n      border: 1px solid var(--border);\n      border-radius: 22px;\n      padding: 30px 24px;\n      box-shadow: 0 18px 45px rgba(15, 23, 42, 0.09);\n      text-align: center;\n    }\n    .brand-logo {\n      width: 54px;\n      height: 54px;\n      border-radius: 14px;\n      object-fit: contain;\n      background: #fff;\n      padding: 5px;\n      border: 1px solid var(--border);\n      margin: 0 auto 12px;\n      display: block;\n    }\n    .lock-title { font-size: 20px; font-weight: 800; margin: 0; letter-spacing: -0.02em; }\n    .lock-sub { font-size: 12.5px; color: var(--muted); margin: 4px 0 20px; font-weight: 500; }\n    .pw-wrap { position: relative; margin-bottom: 12px; }\n    .pw-input {\n      width: 100%;\n      padding: 12px 42px 12px 14px;\n      border-radius: 12px;\n      border: 1px solid var(--border);\n      background: var(--muted-bg);\n      color: var(--text);\n      font-family: inherit;\n      font-size: 15px;\n      font-weight: 600;\n      outline: none;\n      transition: border-color 0.15s, box-shadow 0.15s;\n    }\n    .pw-input:focus { border-color: var(--blue); box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14); background: var(--card); }\n    .eye-btn {\n      position: absolute; right: 10px; top: 50%; transform: translateY(-50%);\n      background: transparent; border: 0; color: var(--muted); cursor: pointer;\n      padding: 4px 6px; font-size: 12px; font-weight: 700; width: auto;\n    }\n    .btn-primary {\n      width: 100%;\n      padding: 12px 16px;\n      border-radius: 12px;\n      border: 0;\n      background: var(--blue);\n      color: #fff;\n      font-family: inherit;\n      font-size: 14.5px;\n      font-weight: 700;\n      cursor: pointer;\n      transition: background 0.15s;\n    }\n    .btn-primary:hover { background: var(--blue-hover); }\n    .btn-primary:disabled { opacity: 0.65; cursor: not-allowed; }\n    .err-box {\n      margin-top: 12px;\n      padding: 9px 12px;\n      border-radius: 10px;\n      background: var(--red-bg);\n      color: var(--red-tx);\n      font-size: 12.5px;\n      font-weight: 600;\n    }\n\n    /* App Shell */\n    .app-header {\n      position: sticky;\n      top: 0;\n      z-index: 30;\n      background: var(--card);\n      border-bottom: 1px solid var(--border);\n      padding: 12px 16px;\n    }\n    .header-inner {\n      max-width: 680px;\n      margin: 0 auto;\n      display: flex;\n      align-items: center;\n      justify-content: space-between;\n      gap: 10px;\n    }\n    .brand-row { display: flex; align-items: center; gap: 10px; min-width: 0; }\n    .hdr-logo { width: 34px; height: 34px; border-radius: 9px; object-fit: contain; background: #fff; border: 1px solid var(--border); padding: 2px; flex-shrink: 0; }\n    .store-title { font-size: 15.5px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\n    .store-sub { font-size: 11px; color: var(--muted); font-weight: 500; }\n    .hdr-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }\n    .live-pill {\n      display: inline-flex; align-items: center; gap: 5px;\n      background: var(--green-bg); color: var(--green-tx); border: 1px solid var(--green-bd);\n      padding: 4px 9px; border-radius: 999px; font-size: 11px; font-weight: 700;\n    }\n    .live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--green-tx); animation: pulse 1.8s infinite; }\n    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }\n    .icon-btn {\n      height: 32px; padding: 0 10px; border-radius: 9px; border: 1px solid var(--border);\n      background: var(--card); color: var(--text); font-family: inherit; font-size: 12px; font-weight: 600;\n      cursor: pointer; display: inline-flex; align-items: center; gap: 4px;\n    }\n    .icon-btn:hover { background: var(--muted-bg); }\n\n    .container { max-width: 680px; margin: 0 auto; padding: 16px 16px 86px; }\n\n    /* KPI Grid (Matching FoodNex Desktop Pastel Cards) */\n    .kpi-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }\n    .kpi-card {\n      border-radius: 16px;\n      padding: 15px;\n      border: 1px solid var(--border);\n      box-shadow: var(--shadow);\n      display: flex;\n      flex-direction: column;\n      justify-content: space-between;\n      min-height: 102px;\n    }\n    .kpi-green { background: var(--green-bg); border-color: var(--green-bd); }\n    .kpi-blue { background: var(--blue-bg); border-color: var(--blue-bd); }\n    .kpi-purple { background: var(--purple-bg); border-color: var(--purple-bd); }\n    .kpi-amber { background: var(--amber-bg); border-color: var(--amber-bd); }\n    .kpi-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }\n    .kpi-label { font-size: 12px; font-weight: 700; color: var(--muted); }\n    .kpi-icon {\n      width: 28px; height: 28px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;\n      font-size: 14px; background: rgba(255,255,255,0.65);\n    }\n    html.dark .kpi-icon { background: rgba(15,23,42,0.45); }\n    .kpi-val { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; margin-top: 8px; }\n    .kpi-foot { font-size: 11px; color: var(--muted); margin-top: 3px; font-weight: 600; }\n\n    /* Section Cards */\n    .panel {\n      background: var(--card);\n      border: 1px solid var(--border);\n      border-radius: 16px;\n      padding: 16px;\n      margin-bottom: 14px;\n      box-shadow: var(--shadow);\n    }\n    .panel-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }\n    .panel-title { font-size: 13.5px; font-weight: 800; color: var(--text); }\n    .panel-sub { font-size: 11.5px; color: var(--muted); font-weight: 600; }\n    .row {\n      display: flex; align-items: center; justify-content: space-between; gap: 10px;\n      padding: 10px 0; border-bottom: 1px solid var(--border); font-size: 13.5px;\n    }\n    .row:last-child { border-bottom: 0; padding-bottom: 0; }\n    .row-main { min-width: 0; }\n    .row-title { font-weight: 700; color: var(--text); }\n    .row-meta { font-size: 11.5px; color: var(--muted); margin-top: 2px; }\n    .row-amt { font-weight: 800; font-size: 14px; white-space: nowrap; }\n    .pill {\n      display: inline-block; font-size: 10.5px; font-weight: 700; padding: 2px 8px;\n      border-radius: 999px; text-transform: uppercase; letter-spacing: 0.03em;\n    }\n    .p-pending { background: var(--amber-bg); color: var(--amber-tx); border: 1px solid var(--amber-bd); }\n    .p-completed { background: var(--green-bg); color: var(--green-tx); border: 1px solid var(--green-bd); }\n    .p-cancelled { background: var(--red-bg); color: var(--red-tx); }\n    .p-running { background: var(--blue-bg); color: var(--blue-tx); border: 1px solid var(--blue-bd); }\n    .empty { font-size: 13px; color: var(--muted); padding: 8px 0; }\n\n    /* Bottom Navigation */\n    .bottom-nav {\n      position: fixed; bottom: 0; left: 0; right: 0; z-index: 30;\n      background: var(--card); border-top: 1px solid var(--border);\n      display: flex; justify-content: center; padding: 6px 12px;\n    }\n    .bottom-nav-inner {\n      width: 100%; max-width: 680px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;\n    }\n    .tab-btn {\n      border: 0; background: transparent; color: var(--muted); font-family: inherit;\n      padding: 8px 6px; border-radius: 10px; font-size: 12px; font-weight: 700; cursor: pointer;\n      display: flex; flex-direction: column; align-items: center; gap: 3px;\n    }\n    .tab-btn.active { background: var(--blue-bg); color: var(--blue-tx); }\n  </style>\n</head>\n<body>\n  <!-- Lock Screen -->\n  <div id=\"lockScreen\" class=\"lock-wrap\">\n    <div class=\"lock-card\">\n      <img src=\"/logo.png\" alt=\"FoodNex\" class=\"brand-logo\" onerror=\"this.style.display='none'\" />\n      <h1 class=\"lock-title\">FoodNex Mobile</h1>\n      <p class=\"lock-sub\">Live Owner Dashboard · Powered by Vayunex Solution</p>\n      <form id=\"loginForm\">\n        <div class=\"pw-wrap\">\n          <input id=\"pwInput\" class=\"pw-input\" type=\"password\" placeholder=\"Enter Mobile Access Password\" autocomplete=\"current-password\" required />\n          <button id=\"eyeBtn\" type=\"button\" class=\"eye-btn\">Show</button>\n        </div>\n        <button id=\"loginBtn\" class=\"btn-primary\" type=\"submit\">Unlock Live Dashboard</button>\n      </form>\n      <div id=\"loginErr\" class=\"err-box hidden\"></div>\n    </div>\n  </div>\n\n  <!-- Dashboard Screen -->\n  <div id=\"dashScreen\" class=\"hidden\">\n    <header class=\"app-header\">\n      <div class=\"header-inner\">\n        <div class=\"brand-row\">\n          <img src=\"/logo.png\" alt=\"FoodNex\" class=\"hdr-logo\" onerror=\"this.style.display='none'\" />\n          <div style=\"min-width:0;\">\n            <div id=\"storeName\" class=\"store-title\">FoodNex Store</div>\n            <div id=\"updatedAt\" class=\"store-sub\">Syncing live...</div>\n          </div>\n        </div>\n        <div class=\"hdr-actions\">\n          <span class=\"live-pill\"><span class=\"live-dot\"></span> LIVE</span>\n          <button id=\"refreshBtn\" class=\"icon-btn\" type=\"button\" title=\"Refresh now\">&#x21bb;</button>\n          <button id=\"themeBtn\" class=\"icon-btn\" type=\"button\" title=\"Toggle Dark/Light\">Theme</button>\n          <button id=\"lockBtn\" class=\"icon-btn\" type=\"button\">Lock</button>\n        </div>\n      </div>\n    </header>\n\n    <main class=\"container\">\n      <!-- Tab: Overview -->\n      <section id=\"tabOverview\">\n        <div class=\"kpi-grid\">\n          <div class=\"kpi-card kpi-green\">\n            <div class=\"kpi-top\">\n              <span class=\"kpi-label\">Today's Sales</span>\n              <span class=\"kpi-icon\">&#x20B9;</span>\n            </div>\n            <div id=\"kSales\" class=\"kpi-val\" style=\"color:var(--green-tx);\">₹0</div>\n            <div class=\"kpi-foot\">Gross today</div>\n          </div>\n          <div class=\"kpi-card kpi-blue\">\n            <div class=\"kpi-top\">\n              <span class=\"kpi-label\">Today's Orders</span>\n              <span class=\"kpi-icon\">&#x1F9FE;</span>\n            </div>\n            <div id=\"kOrders\" class=\"kpi-val\" style=\"color:var(--blue-tx);\">0</div>\n            <div id=\"kCompletedFoot\" class=\"kpi-foot\">0 completed</div>\n          </div>\n          <div class=\"kpi-card kpi-purple\">\n            <div class=\"kpi-top\">\n              <span class=\"kpi-label\">Running Orders</span>\n              <span class=\"kpi-icon\">&#x1F373;</span>\n            </div>\n            <div id=\"kRunning\" class=\"kpi-val\" style=\"color:var(--purple-tx);\">0</div>\n            <div class=\"kpi-foot\">Active in kitchen</div>\n          </div>\n          <div class=\"kpi-card kpi-amber\">\n            <div class=\"kpi-top\">\n              <span class=\"kpi-label\">Pending Approval</span>\n              <span class=\"kpi-icon\">&#x23F3;</span>\n            </div>\n            <div id=\"kPending\" class=\"kpi-val\" style=\"color:var(--amber-tx);\">0</div>\n            <div class=\"kpi-foot\">Waiting confirmation</div>\n          </div>\n        </div>\n\n        <div class=\"panel\">\n          <div class=\"panel-head\">\n            <span class=\"panel-title\">Payment Breakdown</span>\n            <span class=\"panel-sub\">Paid Bills Today</span>\n          </div>\n          <div id=\"paymentRows\"><div class=\"empty\">No paid bills yet today.</div></div>\n        </div>\n\n        <div class=\"panel\">\n          <div class=\"panel-head\">\n            <span class=\"panel-title\">Top Selling Items</span>\n            <span class=\"panel-sub\">Today</span>\n          </div>\n          <div id=\"topRows\"><div class=\"empty\">No items sold yet today.</div></div>\n        </div>\n      </section>\n\n      <!-- Tab: Tables -->\n      <section id=\"tabTables\" class=\"hidden\">\n        <div class=\"panel\">\n          <div class=\"panel-head\">\n            <span class=\"panel-title\">Occupied Tables &amp; Rooms</span>\n            <span id=\"tableCountSub\" class=\"panel-sub\">0 active</span>\n          </div>\n          <div id=\"tableRows\"><div class=\"empty\">All tables currently free.</div></div>\n        </div>\n      </section>\n\n      <!-- Tab: Orders -->\n      <section id=\"tabOrders\" class=\"hidden\">\n        <div class=\"panel\">\n          <div class=\"panel-head\">\n            <span class=\"panel-title\">Recent Orders</span>\n            <span class=\"panel-sub\">Latest 15 today</span>\n          </div>\n          <div id=\"orderRows\"><div class=\"empty\">No orders yet today.</div></div>\n        </div>\n      </section>\n    </main>\n\n    <nav class=\"bottom-nav\">\n      <div class=\"bottom-nav-inner\">\n        <button class=\"tab-btn active\" data-tab=\"Overview\" type=\"button\">\n          <span>&#x1F4CA;</span><span>Dashboard</span>\n        </button>\n        <button class=\"tab-btn\" data-tab=\"Tables\" type=\"button\">\n          <span>&#x1FA91;</span><span>Tables</span>\n        </button>\n        <button class=\"tab-btn\" data-tab=\"Orders\" type=\"button\">\n          <span>&#x1F4CB;</span><span>Orders</span>\n        </button>\n      </div>\n    </nav>\n  </div>\n\n  <script>\n    const params = new URLSearchParams(window.location.search);\n    const storeId = params.get('store') || 'default';\n    const accessKey = params.get('k') || '';\n    const tokenKey = 'foodnex_mobile_token_' + storeId;\n    const themeKey = 'foodnex_mobile_theme';\n    let sessionToken = localStorage.getItem(tokenKey) || '';\n    let pollTimer = null;\n\n    if (localStorage.getItem(themeKey) === 'dark') {\n      document.documentElement.classList.add('dark');\n    }\n\n    const $ = (id) => document.getElementById(id);\n\n    $('eyeBtn').addEventListener('click', () => {\n      const inp = $('pwInput');\n      const isPw = inp.type === 'password';\n      inp.type = isPw ? 'text' : 'password';\n      $('eyeBtn').textContent = isPw ? 'Hide' : 'Show';\n    });\n\n    $('themeBtn').addEventListener('click', () => {\n      const isDark = document.documentElement.classList.toggle('dark');\n      localStorage.setItem(themeKey, isDark ? 'dark' : 'light');\n    });\n\n    document.querySelectorAll('.tab-btn').forEach((btn) => {\n      btn.addEventListener('click', () => {\n        const target = btn.getAttribute('data-tab');\n        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));\n        btn.classList.add('active');\n        ['Overview', 'Tables', 'Orders'].forEach((name) => {\n          $('tab' + name).classList.toggle('hidden', name !== target);\n        });\n      });\n    });\n\n    function showLock(msg) {\n      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }\n      $('dashScreen').classList.add('hidden');\n      $('lockScreen').classList.remove('hidden');\n      if (msg) {\n        $('loginErr').textContent = msg;\n        $('loginErr').classList.remove('hidden');\n      }\n    }\n\n    function renderSummary(s) {\n      if (!s) return;\n      const cur = s.currency_symbol || '₹';\n      $('storeName').textContent = s.store_name || 'FoodNex Store';\n      $('updatedAt').textContent = s.updated_at\n        ? 'Updated ' + new Date(s.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })\n        : 'Live · FoodNex';\n      $('kSales').textContent = cur + Number(s.today_sales || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });\n      $('kOrders').textContent = String(s.today_orders || 0);\n      $('kCompletedFoot').textContent = Number(s.completed_today || 0) + ' completed';\n      $('kRunning').textContent = String(s.running_orders || 0);\n      $('kPending').textContent = String(s.pending_orders || 0);\n\n      const pay = Array.isArray(s.payment_breakdown) ? s.payment_breakdown : [];\n      $('paymentRows').innerHTML = pay.length\n        ? pay.map((p) => '<div class=\"row\"><span class=\"row-title\" style=\"text-transform:uppercase;\">' + p.method + '</span><span class=\"row-amt\">' + cur + Number(p.amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + '</span></div>').join('')\n        : '<div class=\"empty\">No paid bills yet today.</div>';\n\n      const tops = Array.isArray(s.top_items) ? s.top_items : [];\n      $('topRows').innerHTML = tops.length\n        ? tops.map((i) => '<div class=\"row\"><div class=\"row-main\"><div class=\"row-title\">' + i.name + '</div><div class=\"row-meta\">Qty sold: ' + i.qty + '</div></div><span class=\"row-amt\">' + cur + Number(i.revenue || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + '</span></div>').join('')\n        : '<div class=\"empty\">No items sold yet today.</div>';\n\n      const tbls = Array.isArray(s.occupied_tables) ? s.occupied_tables : [];\n      $('tableCountSub').textContent = tbls.length + ' occupied';\n      $('tableRows').innerHTML = tbls.length\n        ? tbls.map((t) => '<div class=\"row\"><div class=\"row-main\"><div class=\"row-title\">' + t.table_number + ' <span class=\"pill p-running\">' + t.status + '</span></div><div class=\"row-meta\">' + t.order_number + '</div></div><span class=\"row-amt\">' + cur + Number(t.total || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + '</span></div>').join('')\n        : '<div class=\"empty\">All tables currently free.</div>';\n\n      const ords = Array.isArray(s.recent_orders) ? s.recent_orders : [];\n      $('orderRows').innerHTML = ords.length\n        ? ords.map((o) => {\n            const cls = o.status === 'completed' ? 'p-completed' : o.status === 'cancelled' ? 'p-cancelled' : o.status === 'preparing' || o.status === 'ready' ? 'p-running' : 'p-pending';\n            const meta = [o.table_number, o.type ? String(o.type).replace('_', ' ') : '', o.order_source === 'qr_order' ? 'QR Order' : ''].filter(Boolean).join(' · ');\n            return '<div class=\"row\"><div class=\"row-main\"><div class=\"row-title\">' + o.order_number + ' <span class=\"pill ' + cls + '\">' + o.status + '</span></div><div class=\"row-meta\">' + meta + '</div></div><span class=\"row-amt\">' + cur + Number(o.total || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + '</span></div>';\n          }).join('')\n        : '<div class=\"empty\">No orders yet today.</div>';\n    }\n\n    async function fetchSummary() {\n      if (!sessionToken) return;\n      try {\n        const res = await fetch('/api/public/mobile-owner/summary?store=' + encodeURIComponent(storeId) + '&k=' + encodeURIComponent(accessKey), {\n          headers: { 'x-mobile-token': sessionToken },\n          cache: 'no-store',\n        });\n        if (res.status === 401 || res.status === 403) {\n          localStorage.removeItem(tokenKey);\n          sessionToken = '';\n          showLock('Session expired or unauthorized link.');\n          return;\n        }\n        const data = await res.json();\n        if (data && data.summary) renderSummary(data.summary);\n      } catch {\n        // retry on next interval\n      }\n    }\n\n    function openDashboard(summary) {\n      $('lockScreen').classList.add('hidden');\n      $('dashScreen').classList.remove('hidden');\n      $('loginErr').classList.add('hidden');\n      if (summary) renderSummary(summary);\n      if (pollTimer) clearInterval(pollTimer);\n      pollTimer = setInterval(fetchSummary, 10000);\n    }\n\n    $('refreshBtn').addEventListener('click', () => {\n      void fetchSummary();\n    });\n\n    $('loginForm').addEventListener('submit', async (e) => {\n      e.preventDefault();\n      $('loginBtn').disabled = true;\n      $('loginErr').classList.add('hidden');\n      try {\n        const res = await fetch('/api/public/mobile-owner/login?store=' + encodeURIComponent(storeId), {\n          method: 'POST',\n          headers: { 'Content-Type': 'application/json' },\n          body: JSON.stringify({ password: $('pwInput').value, access_key: accessKey }),\n        });\n        const data = await res.json();\n        if (!res.ok) {\n          $('loginErr').textContent = data.error || 'Invalid password';\n          $('loginErr').classList.remove('hidden');\n          return;\n        }\n        sessionToken = data.token;\n        localStorage.setItem(tokenKey, sessionToken);\n        $('pwInput').value = '';\n        openDashboard(data.summary);\n      } catch {\n        $('loginErr').textContent = 'Connection failed. Try again.';\n        $('loginErr').classList.remove('hidden');\n      } finally {\n        $('loginBtn').disabled = false;\n      }\n    });\n\n    $('lockBtn').addEventListener('click', () => {\n      localStorage.removeItem(tokenKey);\n      sessionToken = '';\n      showLock('');\n    });\n\n    if (sessionToken) {\n      fetchSummary().then(() => { if (sessionToken) openDashboard(null); });\n    }\n  </script>\n</body>\n</html>\n";
