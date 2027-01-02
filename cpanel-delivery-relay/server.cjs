#!/usr/bin/env node
'use strict';

/**
 * FoodNex Enterprise Delivery Rider PWA & Cloud Dispatch Relay
 * Designed for cPanel Node.js Hosting (https://foodnex-delivery.vayunexsolution.com)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');

// Load .env if present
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

const app = express();
const PORT = Number.parseInt(process.env.PORT || '3004', 10);
const DATA_DIR = path.resolve(process.env.DELIVERY_DATA_DIR || path.join(__dirname, 'data'));
const PRIVATE_KYC_DIR = path.resolve(process.env.DELIVERY_KYC_DIR || path.join(__dirname, 'private_kyc'));
const PUBLIC_DIR = path.join(__dirname, 'public');
const SYNC_SECRET = (process.env.QR_CLOUD_SYNC_SECRET || '').trim();
const STORE_SYNC_SECRETS = (() => {
  try {
    const raw = (process.env.STORE_SYNC_SECRETS || '').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
})();
const RAW_JWT_SECRET = (process.env.DELIVERY_JWT_SECRET || SYNC_SECRET || '').trim();
if (!RAW_JWT_SECRET && process.env.NODE_ENV === 'production') {
  console.error('[FATAL] DELIVERY_JWT_SECRET or QR_CLOUD_SYNC_SECRET must be set in production.');
  process.exit(1);
}
const JWT_SECRET = RAW_JWT_SECRET || crypto.randomBytes(32).toString('hex');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_KYC_DIR, { recursive: true });

app.use(express.json({ limit: '8mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
  next();
});

const sseClientsByStore = new Map(); // storeId -> Set<{ res, riderId }>
const sseTickets = new Map(); // ticket -> { decoded, expiresAt }
const LOCKOUT_FILE = path.join(DATA_DIR, 'login-failures.json');
const loginFailures = (() => {
  try {
    if (fs.existsSync(LOCKOUT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCKOUT_FILE, 'utf8'));
      return new Map(Object.entries(parsed || {}));
    }
  } catch {}
  return new Map();
})();

function persistLoginFailures() {
  try {
    const nowMs = Date.now();
    const obj = {};
    for (const [k, v] of loginFailures.entries()) {
      if (v && (v.lockedUntil > nowMs || v.count > 0)) obj[k] = v;
    }
    fs.writeFileSync(LOCKOUT_FILE, JSON.stringify(obj), 'utf8');
  } catch {}
}

function safeId(raw) {
  return String(raw || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'default';
}

function getStoreStatePath(storeId) {
  const dir = path.join(DATA_DIR, safeId(storeId));
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'state.json');
}

function readState(storeId) {
  const p = getStoreStatePath(storeId);
  try {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {}
  return {
    store_id: safeId(storeId),
    store_name: 'FoodNex',
    upi_vpa: '',
    upi_payee_name: 'FoodNex',
    require_otp: true,
    require_pod_photo: false,
    allow_rider_khata: true,
    riders: [],
    orders: [],
    rider_events: [],
    kyc_uploads: [],
    rider_logs: [],
    updated_at: new Date().toISOString(),
  };
}

function writeState(storeId, state) {
  state.updated_at = new Date().toISOString();
  fs.writeFileSync(getStoreStatePath(storeId), JSON.stringify(state, null, 2), 'utf8');
}

function verifySyncSecret(req, res, storeId) {
  const cleanId = safeId(storeId || req.body?.store_id || req.query?.store_id);
  const storeExpected = STORE_SYNC_SECRETS && typeof STORE_SYNC_SECRETS[cleanId] === 'string'
    ? STORE_SYNC_SECRETS[cleanId].trim()
    : '';
  const expected = storeExpected || SYNC_SECRET;
  if (!expected) {
    if (process.env.NODE_ENV === 'production') {
      res.status(401).json({ error: 'Sync secret not configured' });
      return false;
    }
    return true;
  }
  const incoming = String(req.headers['x-sync-secret'] || '').trim();
  const a = Buffer.from(incoming);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Unauthorized sync secret' });
    return false;
  }
  return true;
}

function verifyRiderPin(pin, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(String(pin), salt, 32);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function detectMagicMime(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  if (buf.subarray(0, 4).toString('ascii') === '%PDF') return 'application/pdf';
  return null;
}

function broadcastSse(storeId, eventName, payload) {
  const set = sseClientsByStore.get(safeId(storeId));
  if (!set) return;
  const line = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of set) {
    try {
      client.res.write(line);
    } catch {}
  }
}

function maskAddress(addr) {
  const s = String(addr || '').trim();
  if (!s) return 'Local Delivery Area';
  const parts = s.split(',');
  return parts.length > 1 ? parts.slice(-2).join(',').trim() : 'Nearby Delivery Zone';
}

function parseCookieToken(req, name) {
  const raw = String(req.headers.cookie || '');
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

function requireRiderAuth(req, res, next) {
  const ticket = String(req.query.ticket || '').trim();
  if (ticket) {
    const entry = sseTickets.get(ticket);
    sseTickets.delete(ticket);
    if (!entry || entry.expiresAt < Date.now()) {
      return res.status(401).json({ error: 'Invalid or expired SSE ticket' });
    }
    const state = readState(entry.decoded.store_id);
    const rider = (state.riders || []).find((r) => r.id === entry.decoded.rider_id);
    if (!rider || !rider.is_active) {
      return res.status(403).json({ error: 'Rider account inactive or suspended' });
    }
    if ((rider.token_version || 1) !== (entry.decoded.token_version || 1)) {
      return res.status(401).json({ error: 'Session expired. Please login again.' });
    }
    req.riderAuth = entry.decoded;
    req.riderRecord = rider;
    req.storeState = state;
    return next();
  }

  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : parseCookieToken(req, 'fn_rider_jwt') || String(req.query.token || '');
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const state = readState(decoded.store_id);
    const rider = (state.riders || []).find((r) => r.id === decoded.rider_id);
    if (!rider || !rider.is_active) {
      return res.status(403).json({ error: 'Rider account inactive or suspended' });
    }
    if ((rider.token_version || 1) !== (decoded.token_version || 1)) {
      return res.status(401).json({ error: 'Session expired. Please login again.' });
    }
    req.riderAuth = decoded;
    req.riderRecord = rider;
    req.storeState = state;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'foodnex-delivery-relay' });
});

// ── POS <-> Cloud Relay Sync ──────────────────────────────────────────────────
app.post('/api/relay/sync', (req, res) => {
  if (!verifySyncSecret(req, res)) return;
  const body = req.body || {};
  const storeId = safeId(body.store_id);
  const state = readState(storeId);

  const prevBroadcastIds = new Set(
    (state.orders || []).filter((o) => o.delivery_status === 'broadcasting').map((o) => o.id),
  );

  const outgoingEvents = state.rider_events || [];
  const outgoingKyc = state.kyc_uploads || [];

  state.store_id = storeId;
  state.store_name = body.store_name || state.store_name;
  state.upi_vpa = body.upi_vpa ?? state.upi_vpa;
  state.upi_payee_name = body.upi_payee_name || state.upi_payee_name;
  state.require_otp = body.require_otp !== undefined ? Boolean(body.require_otp) : state.require_otp;
  state.require_pod_photo =
    body.require_pod_photo !== undefined ? Boolean(body.require_pod_photo) : state.require_pod_photo;
  state.allow_rider_khata =
    body.allow_rider_khata !== undefined ? Boolean(body.allow_rider_khata) : state.allow_rider_khata;

  const stageRank = { broadcasting: 0, assigned: 1, picked_up: 2, out_for_delivery: 3, delivered: 4 };
  const prevOrdersById = new Map((state.orders || []).map((o) => [String(o.id), o]));

  if (Array.isArray(body.riders)) state.riders = body.riders;
  if (Array.isArray(body.orders)) {
    state.orders = body.orders.map((inc) => {
      const prev = prevOrdersById.get(String(inc.id));
      if (!prev) return inc;
      const prevRank = stageRank[prev.delivery_status] ?? -1;
      const incRank = stageRank[inc.delivery_status] ?? -1;
      if (prevRank > incRank) {
        return {
          ...inc,
          delivery_status: prev.delivery_status,
          delivery_rider_id: prev.delivery_rider_id || inc.delivery_rider_id,
          delivery_payment_mode: prev.delivery_payment_mode || inc.delivery_payment_mode,
        };
      }
      return inc;
    });
  }
  if (Array.isArray(body.rider_logs)) state.rider_logs = body.rider_logs;
  state.rider_events = [];
  state.kyc_uploads = [];
  writeState(storeId, state);

  const newBroadcasts = (state.orders || []).filter(
    (o) => o.delivery_status === 'broadcasting' && !prevBroadcastIds.has(o.id),
  );
  if (newBroadcasts.length > 0) {
    broadcastSse(storeId, 'new_broadcast', {
      count: newBroadcasts.length,
      orders: newBroadcasts.map((o) => ({
        id: o.id,
        order_number: o.order_number,
        total: o.total,
        area: maskAddress(o.customer_address),
      })),
    });
  } else {
    broadcastSse(storeId, 'state_updated', { ts: Date.now() });
  }

  const deliveredOrders = (state.orders || [])
    .filter((o) => o.delivery_status === 'delivered')
    .map((o) => ({
      id: o.id,
      delivery_rider_id: o.delivery_rider_id || null,
      delivery_payment_mode: o.delivery_payment_mode || null,
    }));

  res.json({
    ok: true,
    rider_events: outgoingEvents,
    kyc_uploads: outgoingKyc,
    delivered_orders: deliveredOrders,
  });
});

// ── Rider Auth ────────────────────────────────────────────────────────────────
app.post('/api/rider/login', (req, res) => {
  const storeId = safeId(req.body?.store_id);
  const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);
  const pin = String(req.body?.pin || '').trim();
  const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
  const lockKey = `${storeId}:${phone}`;
  const ipKey = `ip:${clientIp}`;

  const fail = loginFailures.get(lockKey);
  const ipFail = loginFailures.get(ipKey);
  if ((fail && fail.lockedUntil > Date.now()) || (ipFail && ipFail.lockedUntil > Date.now())) {
    return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
  }

  const state = readState(storeId);
  const rider = (state.riders || []).find(
    (r) => String(r.phone || '').replace(/\D/g, '').slice(-10) === phone && r.is_active,
  );

  if (!rider || !verifyRiderPin(pin, rider.pin_hash)) {
    const nextCount = (fail?.count || 0) + 1;
    const nextIpCount = (ipFail?.count || 0) + 1;
    loginFailures.set(lockKey, {
      count: nextCount,
      lockedUntil: nextCount >= 5 ? Date.now() + 15 * 60 * 1000 : 0,
    });
    loginFailures.set(ipKey, {
      count: nextIpCount,
      lockedUntil: nextIpCount >= 10 ? Date.now() + 15 * 60 * 1000 : 0,
    });
    if (nextCount === 5 && rider) {
      state.rider_logs = state.rider_logs || [];
      state.rider_logs.unshift({
        id: 'sec_' + Date.now(),
        rider_id: rider.id,
        order_id: '',
        order_number: 'SECURITY',
        event_type: 'security_alert',
        amount: 0,
        payment_mode: null,
        note: `5 failed login attempts from IP ${clientIp}`,
        created_at: new Date().toISOString(),
      });
      writeState(storeId, state);
    }
    persistLoginFailures();
    return res.status(401).json({ error: 'Invalid store ID, mobile number, or PIN' });
  }

  loginFailures.delete(lockKey);
  loginFailures.delete(ipKey);
  persistLoginFailures();
  const token = jwt.sign(
    {
      role: 'rider',
      store_id: storeId,
      rider_id: rider.id,
      token_version: rider.token_version || 1,
    },
    JWT_SECRET,
    { expiresIn: '24h' },
  );

  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  res.setHeader(
    'Set-Cookie',
    `fn_rider_jwt=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${isHttps ? '; Secure' : ''}`,
  );

  res.json({
    ok: true,
    token,
    rider: {
      id: rider.id,
      name: rider.name,
      phone: rider.phone,
      vehicle_type: rider.vehicle_type,
      vehicle_number: rider.vehicle_number,
      kyc_status: rider.kyc_status,
      is_on_duty: Boolean(rider.is_on_duty),
    },
    store_name: state.store_name,
  });
});

app.post('/api/rider/logout', (_req, res) => {
  res.setHeader('Set-Cookie', 'fn_rider_jwt=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.post('/api/rider/sse-ticket', requireRiderAuth, (req, res) => {
  const ticket = crypto.randomBytes(24).toString('hex');
  sseTickets.set(ticket, {
    decoded: req.riderAuth,
    expiresAt: Date.now() + 30 * 1000,
  });
  for (const [k, v] of sseTickets.entries()) {
    if (v.expiresAt < Date.now()) sseTickets.delete(k);
  }
  res.json({ ticket });
});

// ── SSE Real-Time Alert Stream ────────────────────────────────────────────────
app.get('/api/rider/events', requireRiderAuth, (req, res) => {
  const storeId = safeId(req.riderAuth.store_id);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  if (!sseClientsByStore.has(storeId)) sseClientsByStore.set(storeId, new Set());
  const entry = { res, riderId: req.riderRecord.id };
  sseClientsByStore.get(storeId).add(entry);
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  const keepalive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {}
  }, 25000);

  req.on('close', () => {
    clearInterval(keepalive);
    sseClientsByStore.get(storeId)?.delete(entry);
  });
});

// ── Rider Dashboard State ─────────────────────────────────────────────────────
app.get('/api/rider/dashboard', requireRiderAuth, (req, res) => {
  const state = req.storeState;
  const rider = req.riderRecord;

  const broadcasting =
    rider.kyc_status === 'approved' && rider.is_on_duty
      ? (state.orders || [])
          .filter((o) => o.delivery_status === 'broadcasting' && !o.delivery_rider_id)
          .map((o) => ({
            id: o.id,
            order_number: o.order_number,
            total: o.total,
            area: maskAddress(o.customer_address),
            created_at: o.created_at,
          }))
      : [];

  const myOrders = (state.orders || []).filter((o) => o.delivery_rider_id === rider.id);

  const codCashInHand = myOrders
    .filter((o) => o.delivery_status === 'delivered' && o.delivery_payment_mode === 'cash')
    .reduce((sum, o) => sum + Number(o.total || 0), 0);

  const myLogs = (state.rider_logs || []).filter((l) => String(l.rider_id) === String(rider.id));

  res.json({
    store_name: state.store_name,
    allow_rider_khata: Boolean(state.allow_rider_khata),
    require_otp: Boolean(state.require_otp),
    rider: {
      id: rider.id,
      name: rider.name,
      phone: rider.phone,
      kyc_status: rider.kyc_status,
      is_on_duty: Boolean(rider.is_on_duty),
      vehicle_type: rider.vehicle_type,
      vehicle_number: rider.vehicle_number,
    },
    broadcasting,
    my_orders: myOrders,
    my_logs: myLogs,
    cod_cash_today: Math.round(codCashInHand * 100) / 100,
  });
});

app.post('/api/rider/duty', requireRiderAuth, (req, res) => {
  const state = req.storeState;
  const rider = (state.riders || []).find((r) => r.id === req.riderRecord.id);
  if (!rider) return res.status(404).json({ error: 'Rider not found' });

  const onDuty = Boolean(req.body?.is_on_duty);
  rider.is_on_duty = onDuty ? 1 : 0;
  state.rider_events.push({
    event_id: crypto.randomUUID(),
    type: 'duty',
    rider_id: rider.id,
    is_on_duty: onDuty,
  });
  writeState(req.riderAuth.store_id, state);
  res.json({ ok: true, is_on_duty: onDuty });
});

// ── Private KYC Document Upload ───────────────────────────────────────────────
app.post('/api/rider/kyc', requireRiderAuth, (req, res) => {
  const { doc_type, original_name, base64_data } = req.body || {};
  const allowedDocs = new Set(['aadhaar', 'pan', 'dl', 'rc', 'selfie', 'other']);
  if (!allowedDocs.has(String(doc_type))) {
    return res.status(400).json({ error: 'Invalid document type' });
  }
  const cleanB64 = String(base64_data || '').replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(cleanB64, 'base64');
  const mime = detectMagicMime(buf);
  if (!mime || buf.length === 0 || buf.length > 5 * 1024 * 1024) {
    return res.status(400).json({ error: 'Upload a valid JPG, PNG, WEBP, or PDF under 5 MB' });
  }

  const docId = `doc_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const storeKycDir = path.resolve(PRIVATE_KYC_DIR, safeId(req.riderAuth.store_id), safeId(req.riderRecord.id));
  fs.mkdirSync(storeKycDir, { recursive: true });
  fs.writeFileSync(path.join(storeKycDir, `${doc_type}-${docId}`), buf);

  const state = req.storeState;
  state.kyc_uploads.push({
    id: docId,
    rider_id: req.riderRecord.id,
    doc_type,
    original_name: String(original_name || `${doc_type}.jpg`).slice(0, 120),
    mime_type: mime,
    base64_data: cleanB64,
  });
  writeState(req.riderAuth.store_id, state);
  res.status(201).json({ ok: true, id: docId, message: 'Document uploaded for Owner verification' });
});

// ── Atomic Accept Order (Zero Duplicacy) ──────────────────────────────────────
app.post('/api/rider/orders/:orderId/accept', requireRiderAuth, (req, res) => {
  const rider = req.riderRecord;
  if (rider.kyc_status !== 'approved') {
    return res.status(403).json({ error: 'Complete KYC approval before accepting orders' });
  }
  const state = req.storeState;
  const order = (state.orders || []).find((o) => String(o.id) === String(req.params.orderId));
  if (!order) return res.status(404).json({ error: 'Order not found' });

  if (order.delivery_rider_id && order.delivery_rider_id !== rider.id) {
    return res.status(409).json({ error: 'Already accepted by another rider' });
  }

  order.delivery_rider_id = rider.id;
  order.delivery_status = 'assigned';
  state.rider_events.push({
    event_id: crypto.randomUUID(),
    type: 'accept',
    order_id: order.id,
    rider_id: rider.id,
  });
  if (!Array.isArray(state.rider_logs)) state.rider_logs = [];
  state.rider_logs.unshift({
    id: 'loc_' + Date.now(),
    rider_id: rider.id,
    order_id: String(order.id),
    order_number: order.order_number,
    event_type: 'accepted',
    amount: order.total,
    note: 'Order accepted by rider',
    created_at: new Date().toISOString(),
  });
  writeState(req.riderAuth.store_id, state);
  broadcastSse(req.riderAuth.store_id, 'order_claimed', { order_id: order.id, rider_id: rider.id });
  res.json({ ok: true, order });
});

app.post('/api/rider/orders/:orderId/status', requireRiderAuth, (req, res) => {
  const status = String(req.body?.status || '');
  if (!['picked_up', 'out_for_delivery'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  const state = req.storeState;
  const order = (state.orders || []).find(
    (o) => String(o.id) === String(req.params.orderId) && String(o.delivery_rider_id) === String(req.riderRecord.id),
  );
  if (!order) return res.status(404).json({ error: 'Assigned order not found' });

  order.delivery_status = status;
  state.rider_events.push({
    event_id: crypto.randomUUID(),
    type: 'status',
    order_id: order.id,
    rider_id: req.riderRecord.id,
    status,
  });
  writeState(req.riderAuth.store_id, state);
  res.json({ ok: true });
});

app.get('/api/rider/orders/:orderId/upi-qr', requireRiderAuth, async (req, res) => {
  const state = req.storeState;
  const order = (state.orders || []).find(
    (o) => String(o.id) === String(req.params.orderId) && String(o.delivery_rider_id) === String(req.riderRecord.id),
  );
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!state.upi_vpa) return res.status(400).json({ error: 'Store UPI ID is not configured' });

  const upiUri = `upi://pay?pa=${encodeURIComponent(state.upi_vpa)}&pn=${encodeURIComponent(
    state.upi_payee_name || state.store_name || 'FoodNex',
  )}&am=${Number(order.total || 0).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Order #${order.order_number}`)}`;
  const qrDataUrl = await QRCode.toDataURL(upiUri, { width: 260, margin: 1 });
  res.json({ ok: true, upi_uri: upiUri, qr_data_url: qrDataUrl });
});

app.post('/api/rider/orders/:orderId/complete', requireRiderAuth, (req, res) => {
  const state = req.storeState;
  const order = (state.orders || []).find(
    (o) => String(o.id) === String(req.params.orderId) && String(o.delivery_rider_id) === String(req.riderRecord.id),
  );
  if (!order) return res.status(404).json({ error: 'Assigned order not found' });

  const { payment_mode, otp, note } = req.body || {};
  const mode = ['cash', 'upi', 'khata', 'prepaid'].includes(payment_mode) ? payment_mode : 'cash';
  if (mode === 'khata' && !state.allow_rider_khata) {
    return res.status(403).json({ error: 'Khata (Pay Later) is disabled for riders by store' });
  }
  if (state.require_otp && order.delivery_otp && String(otp || '').trim() !== String(order.delivery_otp)) {
    return res.status(400).json({ error: 'Invalid 4-digit Delivery OTP' });
  }

  order.delivery_status = 'delivered';
  order.delivery_payment_mode = mode;
  state.rider_events.push({
    event_id: crypto.randomUUID(),
    type: 'complete',
    order_id: order.id,
    rider_id: req.riderRecord.id,
    payment_mode: mode,
    otp: String(otp || ''),
    note: note ? String(note).slice(0, 200) : undefined,
  });
  if (!Array.isArray(state.rider_logs)) state.rider_logs = [];
  state.rider_logs.unshift({
    id: 'loc_' + Date.now(),
    rider_id: req.riderRecord.id,
    order_id: String(order.id),
    order_number: order.order_number,
    event_type: 'delivered',
    amount: order.total,
    payment_mode: mode,
    note: note ? String(note).slice(0, 200) : `Delivered (${mode.toUpperCase()})`,
    created_at: new Date().toISOString(),
  });
  writeState(req.riderAuth.store_id, state);
  res.json({ ok: true, payment_mode: mode });
});

app.get('/FoodNex-Rider.apk', (_req, res) => {
  const apkPath = path.join(PUBLIC_DIR, 'FoodNex-Rider.apk');
  if (!fs.existsSync(apkPath)) {
    return res.status(404).send('Rider APK not built yet');
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="FoodNex-Rider.apk"');
  res.sendFile(apkPath);
});

app.use(express.static(PUBLIC_DIR));
app.get('*', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`[FoodNex Delivery Relay] Running on :${PORT}`);
});
