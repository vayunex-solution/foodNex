#!/usr/bin/env node
'use strict';

/**
 * FoodNex Super Admin Panel & License Server
 * Supports MySQL (cPanel) when MYSQL_HOST is configured, or local JSON storage for dev/testing.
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
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = Number.parseInt(process.env.PORT || '3020', 10);
const JWT_SECRET = process.env.JWT_SECRET || 'vayunex-cafenex-super-admin-secret-change-me';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'yashkr4748@gmail.com').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Vayunex@2026';
const DATA_FILE = path.resolve(process.env.SUPER_ADMIN_DATA || path.join(__dirname, 'data', 'db.json'));

app.use(express.json({ limit: '1mb' }));
app.use('/api/public', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

// ── Storage Abstraction (MySQL on cPanel, JSON fallback locally) ───────────────

let mysqlPool = null;
const useMySQL = Boolean(process.env.MYSQL_HOST && process.env.MYSQL_DATABASE);

async function initStorage() {
  if (useMySQL) {
    const mysql = require('mysql2/promise');
    mysqlPool = mysql.createPool({
      host: process.env.MYSQL_HOST,
      port: Number.parseInt(process.env.MYSQL_PORT || '3306', 10),
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE,
      waitForConnections: true,
      connectionLimit: 10,
    });
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    for (const stmt of schemaSql.split(';').map((s) => s.trim()).filter(Boolean)) {
      await mysqlPool.query(stmt);
    }
    const [rows] = await mysqlPool.query('SELECT id FROM super_admins WHERE email = ?', [ADMIN_EMAIL]);
    if (rows.length === 0) {
      await mysqlPool.query(
        'INSERT INTO super_admins (email, password_hash, name) VALUES (?, ?, ?)',
        [ADMIN_EMAIL, bcrypt.hashSync(ADMIN_PASSWORD, 10), 'Vayunex Super Admin'],
      );
    }
    console.log('[SuperAdmin] Connected to MySQL:', process.env.MYSQL_DATABASE);
  } else {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    if (!fs.existsSync(DATA_FILE)) {
      fs.writeFileSync(
        DATA_FILE,
        JSON.stringify(
          {
            admins: [
              {
                id: 1,
                email: ADMIN_EMAIL,
                password_hash: bcrypt.hashSync(ADMIN_PASSWORD, 10),
                name: 'Vayunex Super Admin',
              },
            ],
            cafes: [],
          },
          null,
          2,
        ),
        'utf8',
      );
    }
    console.log('[SuperAdmin] Using local JSON storage:', DATA_FILE);
  }
}

function readLocalDb() {
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function writeLocalDb(db) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), 'utf8');
}

async function findAdminByEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM super_admins WHERE email = ? LIMIT 1', [normalized]);
    return rows[0] || null;
  }
  const db = readLocalDb();
  return db.admins.find((a) => a.email === normalized) || null;
}

async function listCafes() {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM cafe_licenses ORDER BY created_at DESC');
    return rows;
  }
  const db = readLocalDb();
  return [...db.cafes].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

async function findCafeByKey(licenseKey) {
  const clean = String(licenseKey || '').trim().toUpperCase();
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM cafe_licenses WHERE UPPER(license_key) = ? LIMIT 1', [clean]);
    return rows[0] || null;
  }
  const db = readLocalDb();
  return db.cafes.find((c) => String(c.license_key).toUpperCase() === clean) || null;
}

async function createCafe(record) {
  if (useMySQL) {
    await mysqlPool.query(
      `INSERT INTO cafe_licenses
       (id, cafe_name, owner_name, phone, city, plan, status, license_key, store_id, sync_secret, expires_at, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.cafe_name,
        record.owner_name,
        record.phone,
        record.city,
        record.plan,
        record.status,
        record.license_key,
        record.store_id,
        record.sync_secret,
        record.expires_at.slice(0, 19).replace('T', ' '),
        record.notes || null,
      ],
    );
    return record;
  }
  const db = readLocalDb();
  db.cafes.push(record);
  writeLocalDb(db);
  return record;
}

async function updateCafe(id, patch) {
  if (useMySQL) {
    const keys = Object.keys(patch);
    if (keys.length === 0) return null;
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    const vals = keys.map((k) =>
      (k === 'expires_at' || k === 'last_seen_at') && typeof patch[k] === 'string'
        ? patch[k].slice(0, 19).replace('T', ' ')
        : patch[k],
    );
    await mysqlPool.query(`UPDATE cafe_licenses SET ${sets} WHERE id = ?`, [...vals, id]);
    const [rows] = await mysqlPool.query('SELECT * FROM cafe_licenses WHERE id = ? LIMIT 1', [id]);
    return rows[0] || null;
  }
  const db = readLocalDb();
  const idx = db.cafes.findIndex((c) => c.id === id);
  if (idx === -1) return null;
  db.cafes[idx] = { ...db.cafes[idx], ...patch, updated_at: new Date().toISOString() };
  writeLocalDb(db);
  return db.cafes[idx];
}

async function deleteCafe(id) {
  if (useMySQL) {
    await mysqlPool.query('DELETE FROM cafe_licenses WHERE id = ?', [id]);
    return true;
  }
  const db = readLocalDb();
  db.cafes = db.cafes.filter((c) => c.id !== id);
  writeLocalDb(db);
  return true;
}

function generateLicenseKey() {
  const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CNX-${seg()}-${seg()}-${seg()}`;
}

function generateStoreId(cafeName) {
  const slug = String(cafeName || 'cafe')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${slug || 'cafe'}-${suffix}`;
}

function requireAdmin(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.admin = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session' });
  }
}

// ── Public Health & POS License Verification Endpoint ─────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'cafenex-super-admin', storage: useMySQL ? 'mysql' : 'json' });
});

app.post('/api/license/verify', async (req, res) => {
  try {
    const { license_key, app_version, orders_today, sales_today } = req.body || {};
    if (!license_key || typeof license_key !== 'string') {
      return res.status(400).json({ valid: false, status: 'invalid', message: 'License key is required' });
    }
    const cafe = await findCafeByKey(license_key);
    if (!cafe) {
      return res.status(404).json({ valid: false, status: 'invalid', message: 'License key not found' });
    }

    const nowDate = new Date();
    const expiresDate = new Date(cafe.expires_at);
    let effectiveStatus = cafe.status;
    if (effectiveStatus === 'active' && !Number.isNaN(expiresDate.getTime()) && expiresDate < nowDate) {
      effectiveStatus = 'expired';
      await updateCafe(cafe.id, { status: 'expired' });
    }

    await updateCafe(cafe.id, {
      last_seen_at: nowDate.toISOString(),
      ...(app_version ? { app_version: String(app_version).slice(0, 32) } : {}),
      ...(Number.isFinite(Number(orders_today)) ? { orders_today: Number(orders_today) } : {}),
      ...(Number.isFinite(Number(sales_today)) ? { sales_today: Number(sales_today) } : {}),
    });

    const valid = effectiveStatus === 'active';
    res.json({
      valid,
      status: effectiveStatus,
      cafe_name: cafe.cafe_name,
      plan: cafe.plan,
      expires_at: cafe.expires_at,
      store_id: cafe.store_id,
      sync_secret: cafe.sync_secret,
      message: valid
        ? 'License active'
        : effectiveStatus === 'suspended'
          ? 'License suspended by Vayunex Solution. Please contact support.'
          : 'License expired. Please renew your FoodNex subscription.',
    });
  } catch (err) {
    console.error('[SuperAdmin] verify error:', err);
    res.status(500).json({ valid: false, status: 'error', message: 'Internal server error' });
  }
});

// ── POS Cloud Registration & SMTP Email Verification ──────────────────────────

const POS_ACCOUNTS_FILE = path.resolve(path.dirname(DATA_FILE), 'pos-accounts.json');

function readPosAccounts() {
  try {
    if (!fs.existsSync(POS_ACCOUNTS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(POS_ACCOUNTS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePosAccounts(list) {
  fs.mkdirSync(path.dirname(POS_ACCOUNTS_FILE), { recursive: true });
  fs.writeFileSync(POS_ACCOUNTS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function getPosAccountFromReq(req) {
  const auth = String(req.headers['authorization'] || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const apiKey = String(req.headers['x-flo-api-key'] || req.headers['x-api-key'] || bearer || '').trim();
  if (!apiKey) return null;
  const accounts = readPosAccounts();
  return accounts.find((a) => a.api_key === apiKey) || null;
}

function createSmtpTransporter(hostOverride, portOverride, secureOverride) {
  const host = (hostOverride || process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!host || !user || !pass) return null;
  const nodemailer = require('nodemailer');
  const port = portOverride || Number.parseInt(process.env.SMTP_PORT || '465', 10);
  const secure =
    secureOverride !== undefined
      ? secureOverride
      : String(process.env.SMTP_SECURE || 'true').toLowerCase() !== 'false';
  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    tls: { rejectUnauthorized: false },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
}

async function sendMailWithFallback(mailOptions) {
  const primary = createSmtpTransporter();
  if (!primary) return { sent: false, reason: 'SMTP not configured' };
  try {
    await primary.sendMail(mailOptions);
    return { sent: true };
  } catch (err) {
    // On cPanel shared hosting, local loopback SMTP often succeeds if external hostname is blocked
    const fallback = createSmtpTransporter('127.0.0.1', 587, false);
    if (fallback) {
      try {
        await fallback.sendMail(mailOptions);
        return { sent: true, via: '127.0.0.1:587' };
      } catch (err2) {
        throw err2;
      }
    }
    throw err;
  }
}

app.post('/api/pos/register', (req, res) => {
  try {
    const posHash = String(req.headers['x-flo-pos-hash'] || '').trim();
    const store = (req.body && req.body.store) || {};
    const email = typeof store.email === 'string' ? store.email.trim().toLowerCase() : '';
    const storeName = typeof store.name === 'string' ? store.name.trim() : 'FoodNex Store';

    const accounts = readPosAccounts();
    let existing = posHash ? accounts.find((a) => a.pos_hash === posHash) : null;
    if (!existing && email) {
      existing = accounts.find((a) => a.email === email);
    }
    if (existing) {
      existing.store_name = storeName || existing.store_name;
      if (email && email !== existing.email) {
        existing.email = email;
        existing.verified = false;
      }
      existing.updated_at = new Date().toISOString();
      writePosAccounts(accounts);
      return res.json({
        ok: true,
        api_key: existing.api_key,
        pos_id: existing.pos_id,
        store_id: existing.store_id,
      });
    }

    const account = {
      api_key: `fnx_pos_${crypto.randomBytes(20).toString('hex')}`,
      pos_id: `pos_${crypto.randomBytes(6).toString('hex')}`,
      store_id: `store_${crypto.randomBytes(6).toString('hex')}`,
      pos_hash: posHash || crypto.randomBytes(12).toString('hex'),
      store_name: storeName,
      email,
      verified: false,
      verify_token: crypto.randomBytes(24).toString('hex'),
      verification_sent_at: null,
      product_updates: false,
      marketing: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    accounts.push(account);
    writePosAccounts(accounts);
    res.json({
      ok: true,
      api_key: account.api_key,
      pos_id: account.pos_id,
      store_id: account.store_id,
    });
  } catch (err) {
    console.error('[SuperAdmin] /api/pos/register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/pos/email/verification', async (req, res) => {
  try {
    const account = getPosAccountFromReq(req);
    if (!account) {
      return res.status(401).json({ error: 'Invalid POS API key' });
    }
    if (!account.email) {
      return res.status(400).json({ error: 'No contact email registered for this store' });
    }
    const transporter = createSmtpTransporter();
    if (!transporter) {
      return res.status(503).json({ error: 'SMTP is not configured on FoodNex Cloud server' });
    }

    const accounts = readPosAccounts();
    const target = accounts.find((a) => a.api_key === account.api_key);
    const verifyToken = crypto.randomBytes(24).toString('hex');
    const sentAt = new Date().toISOString();
    if (target) {
      target.verify_token = verifyToken;
      target.verification_sent_at = sentAt;
      if (typeof req.body?.product_updates === 'boolean') target.product_updates = req.body.product_updates;
      if (typeof req.body?.marketing === 'boolean') target.marketing = req.body.marketing;
      target.updated_at = sentAt;
      writePosAccounts(accounts);
    }

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const verifyUrl = `${baseUrl}/api/pos/email/verify?token=${encodeURIComponent(verifyToken)}`;
    const fromEmail = process.env.FROM_EMAIL || `VayuNex Solution <${process.env.SMTP_USER}>`;

    await transporter.sendMail({
      from: fromEmail,
      to: account.email,
      subject: `Verify your FoodNex POS email (${account.store_name})`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="color:#111D4A;margin-top:0;">FoodNex POS Email Verification</h2>
          <p>Hello <strong>${account.store_name}</strong>,</p>
          <p>Click the button below to verify your contact email address for FoodNex Cloud services, security notices, and password recovery:</p>
          <p style="margin:24px 0;">
            <a href="${verifyUrl}" style="background:#111D4A;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">
              Verify Email Address
            </a>
          </p>
          <p style="font-size:12px;color:#64748b;">Or copy this link: ${verifyUrl}</p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="font-size:11px;color:#94a3b8;">FoodNex Smart Restaurant OS · Vayunex Solution</p>
        </div>
      `,
    });

    res.json({
      verified: Boolean(target?.verified),
      verification_sent_at: sentAt,
    });
  } catch (err) {
    console.error('[SuperAdmin] verification email error:', err);
    res.status(502).json({ error: err && err.message ? err.message : 'Failed to send verification email' });
  }
});

app.get('/api/pos/email/verify', (req, res) => {
  const token = String(req.query.token || '').trim();
  const accounts = readPosAccounts();
  const target = token ? accounts.find((a) => a.verify_token === token) : null;
  if (!target) {
    return res
      .status(400)
      .send('<h2>Invalid or expired verification link.</h2><p>Please request a new verification email from FoodNex Settings.</p>');
  }
  target.verified = true;
  target.updated_at = new Date().toISOString();
  writePosAccounts(accounts);
  res.send(`
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:60px auto;text-align:center;padding:32px;border:1px solid #d1fae5;background:#ecfdf5;border-radius:16px;">
      <h2 style="color:#065f46;margin-top:0;">Email Verified!</h2>
      <p style="color:#047857;">Your contact email <strong>${target.email}</strong> for <strong>${target.store_name}</strong> is now verified.</p>
      <p style="font-size:13px;color:#065f46;">You can close this tab and return to FoodNex POS.</p>
    </div>
  `);
});

app.get('/api/pos/email/preferences', (req, res) => {
  const account = getPosAccountFromReq(req);
  if (!account) return res.status(401).json({ error: 'Invalid POS API key' });
  res.json({
    email: account.email,
    verified: Boolean(account.verified),
    product_updates: Boolean(account.product_updates),
    marketing: Boolean(account.marketing),
    verification_sent_at: account.verification_sent_at || null,
  });
});

app.put('/api/pos/email/preferences', (req, res) => {
  const account = getPosAccountFromReq(req);
  if (!account) return res.status(401).json({ error: 'Invalid POS API key' });
  const accounts = readPosAccounts();
  const target = accounts.find((a) => a.api_key === account.api_key);
  if (target) {
    if (typeof req.body?.product_updates === 'boolean') target.product_updates = req.body.product_updates;
    if (typeof req.body?.marketing === 'boolean') target.marketing = req.body.marketing;
    target.updated_at = new Date().toISOString();
    writePosAccounts(accounts);
  }
  res.json({
    email: target?.email || account.email,
    verified: Boolean(target?.verified),
    product_updates: Boolean(target?.product_updates),
    marketing: Boolean(target?.marketing),
    verification_sent_at: target?.verification_sent_at || null,
  });
});

// ── Public Website Demo Booking Endpoint ──────────────────────────────────────

const DEMO_LEADS_FILE = path.resolve(path.dirname(DATA_FILE), 'demo-leads.json');

app.post('/api/public/demo-request', async (req, res) => {
  try {
    const { name, business_name, phone, city = '', outlet_type = 'Restaurant', message = '' } =
      req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanBiz = typeof business_name === 'string' ? business_name.trim() : '';
    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
    if (!cleanName || !cleanBiz || !cleanPhone) {
      return res.status(400).json({ error: 'Name, restaurant/cafe name, and phone are required' });
    }

    const lead = {
      id: `lead_${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName,
      business_name: cleanBiz,
      phone: cleanPhone,
      city: String(city || '').trim(),
      outlet_type: String(outlet_type || 'Restaurant').trim(),
      message: String(message || '').trim(),
      created_at: new Date().toISOString(),
    };

    try {
      fs.mkdirSync(path.dirname(DEMO_LEADS_FILE), { recursive: true });
      const existing = fs.existsSync(DEMO_LEADS_FILE)
        ? JSON.parse(fs.readFileSync(DEMO_LEADS_FILE, 'utf8'))
        : [];
      const list = Array.isArray(existing) ? existing : [];
      list.unshift(lead);
      fs.writeFileSync(DEMO_LEADS_FILE, JSON.stringify(list, null, 2), 'utf8');
    } catch {
      // Non-fatal if file write fails
    }

    const notifyTo = process.env.DEMO_NOTIFY_EMAIL || 'yashkr4748@gmail.com';
    const fromEmail = process.env.FROM_EMAIL || `VayuNex Solution <${process.env.SMTP_USER}>`;
    let emailStatus = { sent: false, reason: 'not_attempted' };
    try {
      emailStatus = await sendMailWithFallback({
        from: fromEmail,
        to: notifyTo,
        subject: `New FoodNex Demo Request: ${cleanBiz} (${cleanPhone})`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:540px;margin:0 auto;padding:24px;border:1px solid #dbeafe;border-radius:12px;">
            <h2 style="color:#111D4A;margin-top:0;">New FoodNex POS Demo Request</h2>
            <table style="width:100%;border-collapse:collapse;font-size:14px;">
              <tr><td style="padding:8px 0;color:#64748b;"><strong>Contact Name:</strong></td><td style="padding:8px 0;color:#0f172a;">${cleanName}</td></tr>
              <tr><td style="padding:8px 0;color:#64748b;"><strong>Restaurant / Cafe:</strong></td><td style="padding:8px 0;color:#0f172a;">${cleanBiz}</td></tr>
              <tr><td style="padding:8px 0;color:#64748b;"><strong>Phone / WhatsApp:</strong></td><td style="padding:8px 0;color:#0f172a;">${cleanPhone}</td></tr>
              <tr><td style="padding:8px 0;color:#64748b;"><strong>City:</strong></td><td style="padding:8px 0;color:#0f172a;">${lead.city || '-'}</td></tr>
              <tr><td style="padding:8px 0;color:#64748b;"><strong>Outlet Type:</strong></td><td style="padding:8px 0;color:#0f172a;">${lead.outlet_type}</td></tr>
              <tr><td style="padding:8px 0;color:#64748b;"><strong>Notes:</strong></td><td style="padding:8px 0;color:#0f172a;">${lead.message || '-'}</td></tr>
            </table>
            <hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0;" />
            <p style="font-size:12px;color:#64748b;">Submitted from foodnex.vayunexsolution.com</p>
          </div>
        `,
      });
    } catch (mailErr) {
      console.error('[SuperAdmin] demo-request mail error:', mailErr);
      return res.status(502).json({
        error: `Saved lead, but SMTP email failed: ${mailErr && mailErr.message ? mailErr.message : 'unknown error'}`,
        id: lead.id,
      });
    }

    res.status(201).json({ ok: true, id: lead.id, email_sent: emailStatus.sent });
  } catch (err) {
    console.error('[SuperAdmin] demo-request error:', err);
    res.status(500).json({ error: 'Failed to submit demo request' });
  }
});

// ── Admin Auth & Management Endpoints ─────────────────────────────────────────

app.post('/api/admin/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const admin = await findAdminByEmail(email);
    if (!admin || !bcrypt.compareSync(String(password || ''), admin.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const token = jwt.sign({ id: admin.id, email: admin.email, name: admin.name }, JWT_SECRET, {
      expiresIn: '7d',
    });
    res.json({ token, admin: { email: admin.email, name: admin.name } });
  } catch (err) {
    console.error('[SuperAdmin] login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/admin/cafes', requireAdmin, async (_req, res) => {
  const cafes = await listCafes();
  const stats = {
    total: cafes.length,
    active: cafes.filter((c) => c.status === 'active').length,
    suspended: cafes.filter((c) => c.status === 'suspended').length,
    expired: cafes.filter((c) => c.status === 'expired').length,
    orders_today: cafes.reduce((acc, c) => acc + Number(c.orders_today || 0), 0),
    sales_today: cafes.reduce((acc, c) => acc + Number(c.sales_today || 0), 0),
  };
  res.json({ cafes, stats });
});

app.post('/api/admin/cafes', requireAdmin, async (req, res) => {
  try {
    const { cafe_name, owner_name, phone, city = '', plan = 'pro', valid_days = 365, notes = '' } = req.body || {};
    if (!cafe_name || !owner_name || !phone) {
      return res.status(400).json({ error: 'Cafe name, owner name, and phone are required' });
    }
    const days = Math.max(1, Number.parseInt(String(valid_days), 10) || 365);
    const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
    const record = {
      id: `cafe-${crypto.randomUUID().slice(0, 8)}`,
      cafe_name: String(cafe_name).trim(),
      owner_name: String(owner_name).trim(),
      phone: String(phone).trim(),
      city: String(city).trim(),
      plan: ['trial', 'pro', 'enterprise'].includes(plan) ? plan : 'pro',
      status: 'active',
      license_key: generateLicenseKey(),
      store_id: generateStoreId(cafe_name),
      sync_secret: crypto.randomBytes(12).toString('hex'),
      expires_at: expiresAt,
      app_version: null,
      orders_today: 0,
      sales_today: 0,
      last_seen_at: null,
      notes: String(notes || '').trim(),
      created_at: new Date().toISOString(),
    };
    await createCafe(record);
    res.status(201).json({ cafe: record });
  } catch (err) {
    console.error('[SuperAdmin] create cafe error:', err);
    res.status(500).json({ error: 'Failed to create cafe license' });
  }
});

app.patch('/api/admin/cafes/:id', requireAdmin, async (req, res) => {
  try {
    const { status, renew_days, plan, notes } = req.body || {};
    const patch = {};
    if (status && ['active', 'suspended', 'expired'].includes(status)) patch.status = status;
    if (plan && ['trial', 'pro', 'enterprise'].includes(plan)) patch.plan = plan;
    if (typeof notes === 'string') patch.notes = notes;
    if (renew_days) {
      const days = Math.max(1, Number.parseInt(String(renew_days), 10) || 30);
      patch.expires_at = new Date(Date.now() + days * 86_400_000).toISOString();
      patch.status = 'active';
    }
    const updated = await updateCafe(req.params.id, patch);
    if (!updated) return res.status(404).json({ error: 'Cafe not found' });
    res.json({ cafe: updated });
  } catch (err) {
    console.error('[SuperAdmin] update cafe error:', err);
    res.status(500).json({ error: 'Failed to update cafe' });
  }
});

app.delete('/api/admin/cafes/:id', requireAdmin, async (req, res) => {
  await deleteCafe(req.params.id);
  res.json({ ok: true });
});

// ── Embedded Super Admin Dashboard UI ─────────────────────────────────────────

const DASHBOARD_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="icon" href="/favicon.ico" />
  <title>FoodNex Super Admin | Vayunex Solution</title>
  <style>
    * { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, sans-serif; }
    body { margin: 0; background: #0b1120; color: #e2e8f0; }
    .topbar { background: #111d4a; padding: 14px 24px; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #1e293b; }
    .brand { font-weight: 700; font-size: 18px; color: #fff; }
    .brand span { font-size: 12px; color: #93c5fd; font-weight: 500; margin-left: 8px; }
    .wrap { max-width: 1200px; margin: 24px auto; padding: 0 20px; }
    .card { background: #111827; border: 1px solid #1f2937; border-radius: 14px; padding: 20px; margin-bottom: 20px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 14px; margin-bottom: 20px; }
    .kpi { background: #111827; border: 1px solid #1f2937; border-radius: 14px; padding: 16px; }
    .kpi-label { font-size: 12px; color: #94a3b8; }
    .kpi-val { font-size: 26px; font-weight: 800; margin-top: 6px; color: #fff; }
    input, select { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #fff; font-size: 14px; }
    button { cursor: pointer; border: 0; border-radius: 8px; padding: 9px 14px; font-weight: 600; font-size: 13px; }
    .btn-primary { background: #2563eb; color: #fff; }
    .btn-green { background: #059669; color: #fff; }
    .btn-amber { background: #d97706; color: #fff; }
    .btn-red { background: #dc2626; color: #fff; }
    .btn-ghost { background: #1e293b; color: #cbd5e1; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 10px 8px; text-align: left; border-bottom: 1px solid #1f2937; }
    th { color: #94a3b8; font-weight: 600; font-size: 12px; text-transform: uppercase; }
    .badge { padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; display: inline-block; }
    .b-active { background: #064e3b; color: #6ee7b7; }
    .b-suspended { background: #7f1d1d; color: #fca5a5; }
    .b-expired { background: #78350f; color: #fcd34d; }
    code { background: #0f172a; padding: 2px 6px; border-radius: 5px; font-size: 12px; color: #93c5fd; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="topbar">
    <div class="brand" style="display:flex;align-items:center;gap:10px;">
      <img src="/logo.png" alt="FoodNex" style="height:34px;width:34px;border-radius:8px;" />
      <div>FoodNex Super Admin <span>by Vayunex Solution</span></div>
    </div>
    <button id="logoutBtn" class="btn-ghost hidden" onclick="logout()">Logout</button>
  </div>

  <div class="wrap">
    <div id="loginBox" class="card" style="max-width:420px;margin:60px auto;">
      <img src="/brand-logo.png" alt="FoodNex" style="height:48px;width:auto;background:#fff;padding:6px 12px;border-radius:10px;margin-bottom:14px;" />
      <h2 style="margin-top:0">Super Admin Login</h2>
      <p style="font-size:13px;color:#94a3b8">Manage FoodNex client licenses, store IDs &amp; subscriptions.</p>
      <div style="display:grid;gap:12px;">
        <input id="loginEmail" type="email" value="yashkr4748@gmail.com" placeholder="Admin Email" />
        <input id="loginPass" type="password" placeholder="Password" />
        <button class="btn-primary" onclick="login()">Sign In</button>
        <div id="loginErr" style="color:#f87171;font-size:13px"></div>
      </div>
    </div>

    <div id="appBox" class="hidden">
      <div class="kpis" id="kpiRow"></div>

      <div class="card">
        <h3 style="margin-top:0">Add New Cafe / Client License</h3>
        <div class="grid">
          <input id="cName" placeholder="Cafe Name (e.g. Brew House)" />
          <input id="cOwner" placeholder="Owner Name" />
          <input id="cPhone" placeholder="Phone (+91...)" />
          <input id="cCity" placeholder="City" />
          <select id="cPlan">
            <option value="pro">Pro Hybrid</option>
            <option value="trial">Trial (14 days)</option>
            <option value="enterprise">Enterprise</option>
          </select>
          <input id="cDays" type="number" value="365" placeholder="Valid Days" />
        </div>
        <div style="margin-top:12px;display:flex;gap:10px;align-items:center;">
          <button class="btn-primary" onclick="addCafe()">Generate License Key</button>
          <span id="addMsg" style="font-size:13px;color:#34d399"></span>
        </div>
      </div>

      <div class="card" style="overflow-x:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0">Registered Cafes &amp; Licenses</h3>
          <button class="btn-ghost" onclick="loadCafes()">Refresh</button>
        </div>
        <table>
          <thead>
            <tr>
              <th>Cafe / Owner</th>
              <th>License Key</th>
              <th>Cloud Store ID</th>
              <th>Plan</th>
              <th>Status</th>
              <th>Expires</th>
              <th>Today</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="cafeRows"></tbody>
        </table>
      </div>
    </div>
  </div>

  <script>
    let token = localStorage.getItem('cnx_sa_token') || '';
    function showApp(yes) {
      document.getElementById('loginBox').classList.toggle('hidden', yes);
      document.getElementById('appBox').classList.toggle('hidden', !yes);
      document.getElementById('logoutBtn').classList.toggle('hidden', !yes);
    }
    async function api(url, opts = {}) {
      const res = await fetch(url, {
        ...opts,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) }
      });
      if (res.status === 401 && url !== '/api/admin/login') { logout(); throw new Error('Session expired'); }
      return res;
    }
    async function login() {
      const email = document.getElementById('loginEmail').value;
      const password = document.getElementById('loginPass').value;
      const res = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      const data = await res.json();
      if (!res.ok) { document.getElementById('loginErr').textContent = data.error || 'Login failed'; return; }
      token = data.token;
      localStorage.setItem('cnx_sa_token', token);
      showApp(true);
      loadCafes();
    }
    function logout() {
      token = '';
      localStorage.removeItem('cnx_sa_token');
      showApp(false);
    }
    async function loadCafes() {
      const res = await api('/api/admin/cafes');
      const { cafes, stats } = await res.json();
      document.getElementById('kpiRow').innerHTML = [
        ['Total Cafes', stats.total],
        ['Active Licenses', stats.active],
        ['Suspended', stats.suspended],
        ['Orders Today', stats.orders_today],
        ['Sales Today', '₹' + Number(stats.sales_today || 0).toFixed(0)],
      ].map(([l, v]) => '<div class="kpi"><div class="kpi-label">' + l + '</div><div class="kpi-val">' + v + '</div></div>').join('');

      document.getElementById('cafeRows').innerHTML = cafes.map(c => {
        const badgeClass = c.status === 'active' ? 'b-active' : c.status === 'suspended' ? 'b-suspended' : 'b-expired';
        return '<tr>' +
          '<td><strong>' + c.cafe_name + '</strong><br><span style="color:#94a3b8">' + c.owner_name + ' · ' + c.phone + '</span></td>' +
          '<td><code>' + c.license_key + '</code></td>' +
          '<td><code>' + c.store_id + '</code></td>' +
          '<td>' + String(c.plan).toUpperCase() + '</td>' +
          '<td><span class="badge ' + badgeClass + '">' + c.status.toUpperCase() + '</span></td>' +
          '<td>' + String(c.expires_at).slice(0, 10) + '</td>' +
          '<td>' + (c.orders_today || 0) + ' orders<br>₹' + Number(c.sales_today || 0).toFixed(0) + '</td>' +
          '<td style="display:flex;gap:6px;flex-wrap:wrap;">' +
            (c.status !== 'active'
              ? '<button class="btn-green" onclick="setStatus(\\'' + c.id + '\\', \\'active\\')">Activate</button>'
              : '<button class="btn-red" onclick="setStatus(\\'' + c.id + '\\', \\'suspended\\')">Suspend</button>') +
            '<button class="btn-amber" onclick="renew(\\'' + c.id + '\\', 30)">+30d</button>' +
          '</td>' +
        '</tr>';
      }).join('');
    }
    async function addCafe() {
      const body = {
        cafe_name: document.getElementById('cName').value,
        owner_name: document.getElementById('cOwner').value,
        phone: document.getElementById('cPhone').value,
        city: document.getElementById('cCity').value,
        plan: document.getElementById('cPlan').value,
        valid_days: document.getElementById('cDays').value,
      };
      const res = await api('/api/admin/cafes', { method: 'POST', body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) { alert(data.error || 'Error'); return; }
      document.getElementById('addMsg').textContent = 'Created! Key: ' + data.cafe.license_key;
      ['cName','cOwner','cPhone','cCity'].forEach(id => document.getElementById(id).value = '');
      loadCafes();
    }
    async function setStatus(id, status) {
      await api('/api/admin/cafes/' + id, { method: 'PATCH', body: JSON.stringify({ status }) });
      loadCafes();
    }
    async function renew(id, renew_days) {
      await api('/api/admin/cafes/' + id, { method: 'PATCH', body: JSON.stringify({ renew_days }) });
      loadCafes();
    }
    if (token) { showApp(true); loadCafes(); }
  </script>
</body>
</html>`;

app.get('/', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(DASHBOARD_HTML);
});

initStorage()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[FoodNex Super Admin] Running at http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('[SuperAdmin] Startup failed:', err);
    process.exit(1);
  });
