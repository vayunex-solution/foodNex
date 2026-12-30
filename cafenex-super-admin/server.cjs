#!/usr/bin/env node
'use strict';

/**
 * FoodNex Enterprise Super Admin Panel & License Server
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
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'yash00725';
const DATA_FILE = path.resolve(process.env.SUPER_ADMIN_DATA || path.join(__dirname, 'data', 'db.json'));

app.use(express.json({ limit: '2mb' }));
app.use('/api/public', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

const DEFAULT_PLANS = [
  {
    id: 'plan-trial',
    code: 'trial',
    name: '7-Day Free Trial (Plan-Matched)',
    monthly_price: 0,
    yearly_price: 0,
    max_terminals: 1,
    features: { qr_ordering: false, rooms: false, whatsapp: false, marketing: false, ai_menu: true, kds: true, inventory: true },
    is_active: 1,
  },
  {
    id: 'plan-starter',
    code: 'starter',
    name: 'Starter POS (Yearly)',
    monthly_price: 0,
    yearly_price: 4999,
    max_terminals: 1,
    features: { qr_ordering: false, rooms: false, whatsapp: false, marketing: false, ai_menu: true, kds: true, inventory: true },
    is_active: 1,
  },
  {
    id: 'plan-pro',
    code: 'pro',
    name: 'Pro Cafe + QR + WhatsApp (Yearly)',
    monthly_price: 0,
    yearly_price: 8999,
    max_terminals: 1,
    features: { qr_ordering: true, rooms: false, whatsapp: true, marketing: false, ai_menu: true, kds: true, inventory: true },
    is_active: 1,
  },
  {
    id: 'plan-enterprise',
    code: 'enterprise',
    name: 'Enterprise Hotel & Multi-Outlet (Yearly)',
    monthly_price: 0,
    yearly_price: 14999,
    max_terminals: 1,
    features: { qr_ordering: true, rooms: true, whatsapp: true, marketing: false, ai_menu: true, kds: true, inventory: true },
    is_active: 1,
  },
];

// ── Storage Abstraction (MySQL on cPanel, JSON fallback locally) ───────────────

let mysqlPool = null;
const useMySQL = Boolean(process.env.MYSQL_HOST && process.env.MYSQL_DATABASE);

function toMysqlDt(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function safeParseJson(str, fallback) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

async function ensureMysqlColumn(table, column, def) {
  const [cols] = await mysqlPool.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column]);
  if (cols.length === 0) {
    await mysqlPool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${def}`);
  }
}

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
    // Additive upgrades for pre-existing tables
    await ensureMysqlColumn('super_admins', 'role', "ENUM('founder','sales','support','finance') NOT NULL DEFAULT 'founder'");
    await ensureMysqlColumn('super_admins', 'is_active', 'TINYINT(1) NOT NULL DEFAULT 1');
    await ensureMysqlColumn('super_admins', 'last_login_at', 'DATETIME DEFAULT NULL');
    await ensureMysqlColumn('cafe_licenses', 'brand_name', "VARCHAR(120) DEFAULT ''");
    await ensureMysqlColumn('cafe_licenses', 'email', "VARCHAR(190) DEFAULT ''");
    await ensureMysqlColumn('cafe_licenses', 'gstin', "VARCHAR(32) DEFAULT ''");
    await ensureMysqlColumn('cafe_licenses', 'machine_id', 'VARCHAR(128) DEFAULT NULL');
    await ensureMysqlColumn('cafe_licenses', 'max_terminals', 'INT NOT NULL DEFAULT 1');
    await ensureMysqlColumn('cafe_licenses', 'monthly_price', 'DECIMAL(10,2) NOT NULL DEFAULT 999.00');
    await ensureMysqlColumn('cafe_licenses', 'features_json', 'TEXT DEFAULT NULL');
    await ensureMysqlColumn('cafe_licenses', 'suspend_reason', 'VARCHAR(255) DEFAULT NULL');

    const [rows] = await mysqlPool.query('SELECT id FROM super_admins WHERE email = ?', [ADMIN_EMAIL]);
    const adminHash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
    if (rows.length === 0) {
      await mysqlPool.query(
        'INSERT INTO super_admins (email, password_hash, name, role, is_active) VALUES (?, ?, ?, ?, 1)',
        [ADMIN_EMAIL, adminHash, 'Vayunex Super Admin', 'founder'],
      );
    } else {
      await mysqlPool.query(
        'UPDATE super_admins SET password_hash = ?, is_active = 1 WHERE email = ?',
        [adminHash, ADMIN_EMAIL],
      );
    }
    for (const p of DEFAULT_PLANS) {
      await mysqlPool.query(
        `INSERT IGNORE INTO saas_plans (id, code, name, monthly_price, yearly_price, max_terminals, features_json, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [p.id, p.code, p.name, p.monthly_price, p.yearly_price, p.max_terminals, JSON.stringify(p.features), p.is_active],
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
                role: 'founder',
                is_active: 1,
                created_at: new Date().toISOString(),
              },
            ],
            plans: DEFAULT_PLANS,
            cafes: [],
            leads: [],
            invoices: [],
            tickets: [],
            broadcasts: [],
            audit_logs: [],
            download_logs: [],
          },
          null,
          2,
        ),
        'utf8',
      );
    } else {
      const db = readLocalDb();
      let dirty = false;
      const founderIdx = Array.isArray(db.admins) ? db.admins.findIndex((a) => a.email === ADMIN_EMAIL) : -1;
      if (founderIdx !== -1 && !bcrypt.compareSync(ADMIN_PASSWORD, db.admins[founderIdx].password_hash)) {
        db.admins[founderIdx].password_hash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
        dirty = true;
      }
      if (!Array.isArray(db.plans) || db.plans.length === 0) { db.plans = DEFAULT_PLANS; dirty = true; }
      for (const k of ['cafes', 'leads', 'invoices', 'tickets', 'broadcasts', 'audit_logs', 'download_logs']) {
        if (!Array.isArray(db[k])) { db[k] = []; dirty = true; }
      }
      if (dirty) writeLocalDb(db);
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

async function logAudit(admin, action, targetType, targetId, details) {
  const entry = {
    id: `aud_${crypto.randomBytes(6).toString('hex')}`,
    admin_email: admin?.email || 'system',
    admin_role: admin?.role || 'founder',
    action,
    target_type: targetType,
    target_id: targetId ? String(targetId) : null,
    details: details ? (typeof details === 'string' ? details : JSON.stringify(details)) : null,
    created_at: new Date().toISOString(),
  };
  try {
    if (useMySQL) {
      await mysqlPool.query(
        'INSERT INTO admin_audit_logs (id, admin_email, admin_role, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [entry.id, entry.admin_email, entry.admin_role, entry.action, entry.target_type, entry.target_id, entry.details],
      );
    } else {
      const db = readLocalDb();
      db.audit_logs.unshift(entry);
      db.audit_logs = db.audit_logs.slice(0, 500);
      writeLocalDb(db);
    }
  } catch {}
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

async function listPlans() {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM saas_plans ORDER BY monthly_price ASC');
    return rows.map((r) => ({ ...r, features: safeParseJson(r.features_json, {}) }));
  }
  return readLocalDb().plans || DEFAULT_PLANS;
}

async function listCafes() {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM cafe_licenses ORDER BY created_at DESC');
    return rows;
  }
  const db = readLocalDb();
  return [...db.cafes].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

async function findCafeById(id) {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM cafe_licenses WHERE id = ? LIMIT 1', [id]);
    return rows[0] || null;
  }
  return readLocalDb().cafes.find((c) => c.id === id) || null;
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
       (id, cafe_name, brand_name, owner_name, phone, email, city, gstin, plan, status, license_key, store_id, sync_secret, max_terminals, monthly_price, features_json, expires_at, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.cafe_name,
        record.brand_name || '',
        record.owner_name,
        record.phone,
        record.email || '',
        record.city || '',
        record.gstin || '',
        record.plan,
        record.status,
        record.license_key,
        record.store_id,
        record.sync_secret,
        record.max_terminals || 1,
        record.monthly_price || 999,
        record.features_json || null,
        toMysqlDt(record.expires_at),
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
    const sets = keys.map((k) => `\`${k}\` = ?`).join(', ');
    const vals = keys.map((k) =>
      (k === 'expires_at' || k === 'last_seen_at') && typeof patch[k] === 'string'
        ? toMysqlDt(patch[k])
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

function requireRole(...roles) {
  return (req, res, next) => {
    const role = req.admin?.role || 'founder';
    if (role === 'founder' || roles.includes(role)) return next();
    return res.status(403).json({ error: `Role '${role}' does not have permission for this action` });
  };
}

// ── Public Health & POS License Verification Endpoint ─────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'cafenex-super-admin', storage: useMySQL ? 'mysql' : 'json' });
});

app.post('/api/license/verify', async (req, res) => {
  try {
    const { license_key, machine_id, app_version, orders_today, sales_today } = req.body || {};
    if (!license_key || typeof license_key !== 'string') {
      return res.status(400).json({ valid: false, status: 'invalid', message: 'License key is required' });
    }
    const cafe = await findCafeByKey(license_key);
    if (!cafe) {
      return res.status(404).json({ valid: false, status: 'invalid', message: 'License key not found' });
    }

    const cleanMachine = typeof machine_id === 'string' ? machine_id.trim().slice(0, 128) : '';
    if (cleanMachine && cafe.machine_id && cafe.machine_id !== cleanMachine) {
      return res.status(403).json({
        valid: false,
        status: 'device_mismatch',
        cafe_name: cafe.cafe_name,
        message: 'This license key is already bound to another PC. Ask Vayunex Support to reset Device ID.',
      });
    }

    const nowDate = new Date();
    const expiresDate = new Date(cafe.expires_at);
    let effectiveStatus = cafe.status;
    if (effectiveStatus === 'active' && !Number.isNaN(expiresDate.getTime()) && expiresDate < nowDate) {
      effectiveStatus = 'expired';
      await updateCafe(cafe.id, { status: 'expired' });
    }

    const telemetryPatch = {
      last_seen_at: nowDate.toISOString(),
      ...(cleanMachine && !cafe.machine_id ? { machine_id: cleanMachine } : {}),
      ...(app_version ? { app_version: String(app_version).slice(0, 32) } : {}),
      ...(Number.isFinite(Number(orders_today)) ? { orders_today: Number(orders_today) } : {}),
      ...(Number.isFinite(Number(sales_today)) ? { sales_today: Number(sales_today) } : {}),
    };
    await updateCafe(cafe.id, telemetryPatch);

    const plans = await listPlans();
    const planObj = plans.find((p) => p.code === cafe.plan) || plans[0];
    const features = safeParseJson(cafe.features_json, null) || planObj?.features || {};

    let broadcasts = [];
    if (useMySQL) {
      const [bRows] = await mysqlPool.query(
        'SELECT * FROM broadcast_announcements WHERE is_active = 1 ORDER BY created_at DESC LIMIT 5',
      );
      broadcasts = bRows;
    } else {
      broadcasts = (readLocalDb().broadcasts || []).filter((b) => b.is_active);
    }
    const activeNotice = broadcasts.find((b) => b.target_plan === 'all' || b.target_plan === cafe.plan) || null;

    const valid = effectiveStatus === 'active';
    res.json({
      valid,
      status: effectiveStatus,
      cafe_name: cafe.cafe_name,
      plan: cafe.plan,
      features,
      expires_at: cafe.expires_at,
      store_id: cafe.store_id,
      sync_secret: cafe.sync_secret,
      machine_bound: Boolean(cafe.machine_id || cleanMachine),
      announcement: activeNotice
        ? {
            id: activeNotice.id,
            title: activeNotice.title,
            message: activeNotice.message,
            severity: activeNotice.severity,
            latest_version: activeNotice.latest_version,
            force_update: Boolean(activeNotice.force_update),
          }
        : null,
      message: valid
        ? 'License active'
        : effectiveStatus === 'suspended'
          ? cafe.suspend_reason || 'License suspended by Vayunex Solution. Please contact support.'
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
    const fallback = createSmtpTransporter('127.0.0.1', 587, false);
    if (fallback) {
      await fallback.sendMail(mailOptions);
      return { sent: true, via: '127.0.0.1:587' };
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
    if (!existing && email) existing = accounts.find((a) => a.email === email);
    if (existing) {
      existing.store_name = storeName || existing.store_name;
      if (email && email !== existing.email) {
        existing.email = email;
        existing.verified = false;
      }
      existing.updated_at = new Date().toISOString();
      writePosAccounts(accounts);
      return res.json({ ok: true, api_key: existing.api_key, pos_id: existing.pos_id, store_id: existing.store_id });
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
    res.json({ ok: true, api_key: account.api_key, pos_id: account.pos_id, store_id: account.store_id });
  } catch (err) {
    console.error('[SuperAdmin] /api/pos/register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/pos/email/verification', async (req, res) => {
  try {
    const account = getPosAccountFromReq(req);
    if (!account) return res.status(401).json({ error: 'Invalid POS API key' });
    if (!account.email) return res.status(400).json({ error: 'No contact email registered for this store' });
    const transporter = createSmtpTransporter();
    if (!transporter) return res.status(503).json({ error: 'SMTP is not configured on FoodNex Cloud server' });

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
          <p>Click the button below to verify your contact email address for FoodNex Cloud services:</p>
          <p style="margin:24px 0;">
            <a href="${verifyUrl}" style="background:#111D4A;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">Verify Email Address</a>
          </p>
          <p style="font-size:12px;color:#64748b;">Or copy this link: ${verifyUrl}</p>
        </div>
      `,
    });

    res.json({ verified: Boolean(target?.verified), verification_sent_at: sentAt });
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
    return res.status(400).send('<h2>Invalid or expired verification link.</h2>');
  }
  target.verified = true;
  target.updated_at = new Date().toISOString();
  writePosAccounts(accounts);
  res.send(`<div style="font-family:Arial,sans-serif;max-width:480px;margin:60px auto;text-align:center;padding:32px;border:1px solid #d1fae5;background:#ecfdf5;border-radius:16px;"><h2 style="color:#065f46;">Email Verified!</h2><p>${target.email} is now verified.</p></div>`);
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

// ── Public Demo Booking & Support Ticket Endpoints ────────────────────────────

const DEMO_LEADS_FILE = path.resolve(path.dirname(DATA_FILE), 'demo-leads.json');

app.post('/api/public/demo-request', async (req, res) => {
  try {
    const { name, business_name, phone, city = '', outlet_type = 'Restaurant', message = '' } = req.body || {};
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
      stage: 'new',
      assigned_to: '',
      notes: '',
      converted_cafe_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (useMySQL) {
      await mysqlPool.query(
        `INSERT INTO demo_leads (id, name, business_name, phone, city, outlet_type, message, stage)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'new')`,
        [lead.id, lead.name, lead.business_name, lead.phone, lead.city, lead.outlet_type, lead.message],
      );
    } else {
      const db = readLocalDb();
      db.leads.unshift(lead);
      writeLocalDb(db);
    }
    try {
      fs.mkdirSync(path.dirname(DEMO_LEADS_FILE), { recursive: true });
      const existing = fs.existsSync(DEMO_LEADS_FILE) ? JSON.parse(fs.readFileSync(DEMO_LEADS_FILE, 'utf8')) : [];
      const list = Array.isArray(existing) ? existing : [];
      list.unshift(lead);
      fs.writeFileSync(DEMO_LEADS_FILE, JSON.stringify(list, null, 2), 'utf8');
    } catch {}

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
            <p><strong>Name:</strong> ${cleanName}<br/><strong>Outlet:</strong> ${cleanBiz}<br/><strong>Phone:</strong> ${cleanPhone}<br/><strong>City:</strong> ${lead.city || '-'}<br/><strong>Type:</strong> ${lead.outlet_type}<br/><strong>Notes:</strong> ${lead.message || '-'}</p>
          </div>
        `,
      });
    } catch (mailErr) {
      console.error('[SuperAdmin] demo-request mail error:', mailErr);
    }

    res.status(201).json({ ok: true, id: lead.id, email_sent: emailStatus.sent });
  } catch (err) {
    console.error('[SuperAdmin] demo-request error:', err);
    res.status(500).json({ error: 'Failed to submit demo request' });
  }
});

app.post('/api/public/support-ticket', async (req, res) => {
  try {
    const { license_key, cafe_name, subject, message, priority = 'medium', app_version = null } = req.body || {};
    if (!cafe_name || !subject || !message) {
      return res.status(400).json({ error: 'cafe_name, subject, and message are required' });
    }
    const cafe = license_key ? await findCafeByKey(license_key) : null;
    const ticket = {
      id: `tkt_${crypto.randomBytes(5).toString('hex')}`,
      cafe_id: cafe?.id || null,
      license_key: license_key ? String(license_key).trim() : null,
      cafe_name: String(cafe_name).trim().slice(0, 190),
      subject: String(subject).trim().slice(0, 255),
      message: String(message).trim(),
      priority: ['low', 'medium', 'high', 'urgent'].includes(priority) ? priority : 'medium',
      status: 'open',
      app_version: app_version ? String(app_version).slice(0, 32) : null,
      admin_reply: '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (useMySQL) {
      await mysqlPool.query(
        `INSERT INTO support_tickets (id, cafe_id, license_key, cafe_name, subject, message, priority, status, app_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
        [ticket.id, ticket.cafe_id, ticket.license_key, ticket.cafe_name, ticket.subject, ticket.message, ticket.priority, ticket.app_version],
      );
    } else {
      const db = readLocalDb();
      db.tickets.unshift(ticket);
      writeLocalDb(db);
    }
    res.status(201).json({ ok: true, ticket });
  } catch (err) {
    console.error('[SuperAdmin] support-ticket error:', err);
    res.status(500).json({ error: 'Failed to submit support ticket' });
  }
});

app.post('/api/public/download-track', async (req, res) => {
  try {
    const {
      name,
      email = '',
      phone,
      business_name = '',
      city = '',
      google_verified = false,
    } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
    const cleanPhone = typeof phone === 'string' ? phone.trim().slice(0, 40) : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase().slice(0, 190) : '';
    const cleanBiz = typeof business_name === 'string' ? business_name.trim().slice(0, 190) : '';
    const cleanCity = typeof city === 'string' ? city.trim().slice(0, 100) : '';
    if (!cleanName || !cleanPhone) {
      return res.status(400).json({ error: 'Name and WhatsApp/Phone number are required to download' });
    }

    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ipAddress = fwd || req.socket?.remoteAddress || '';
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 255);

    const dlRecord = {
      id: `dl_${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      business_name: cleanBiz,
      city: cleanCity,
      ip_address: ipAddress,
      user_agent: userAgent,
      google_verified: google_verified ? 1 : 0,
      created_at: new Date().toISOString(),
    };

    const lead = {
      id: `lead_${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName,
      business_name: cleanBiz || `${cleanName} (EXE Download)`,
      phone: cleanPhone,
      city: cleanCity,
      outlet_type: 'EXE Download',
      message: `Downloaded Windows .EXE | Email: ${cleanEmail || '-'} | IP: ${ipAddress || '-'}`,
      stage: 'new',
      assigned_to: '',
      notes: `Google Verified: ${google_verified ? 'Yes' : 'No'} | IP: ${ipAddress}`,
      converted_cafe_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (useMySQL) {
      await mysqlPool.query(
        `INSERT INTO download_logs (id, name, email, phone, business_name, city, ip_address, user_agent, google_verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [dlRecord.id, dlRecord.name, dlRecord.email, dlRecord.phone, dlRecord.business_name, dlRecord.city, dlRecord.ip_address, dlRecord.user_agent, dlRecord.google_verified],
      );
      await mysqlPool.query(
        `INSERT INTO demo_leads (id, name, business_name, phone, city, outlet_type, message, stage, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
        [lead.id, lead.name, lead.business_name, lead.phone, lead.city, lead.outlet_type, lead.message, lead.notes],
      );
    } else {
      const db = readLocalDb();
      db.download_logs.unshift(dlRecord);
      db.leads.unshift(lead);
      writeLocalDb(db);
    }

    const notifyTo = process.env.DEMO_NOTIFY_EMAIL || 'yashkr4748@gmail.com';
    const fromEmail = process.env.FROM_EMAIL || `VayuNex Solution <${process.env.SMTP_USER}>`;
    void sendMailWithFallback({
      from: fromEmail,
      to: notifyTo,
      subject: `FoodNex .EXE Downloaded: ${cleanBiz || cleanName} (${cleanPhone})`,
      html: `<div style="font-family:Arial,sans-serif;padding:20px;border:1px solid #dbeafe;border-radius:10px;"><h3 style="color:#111D4A;margin-top:0;">New FoodNex .EXE Download</h3><p><strong>Name:</strong> ${cleanName}<br/><strong>Email:</strong> ${cleanEmail || '-'}<br/><strong>Phone:</strong> ${cleanPhone}<br/><strong>Cafe:</strong> ${cleanBiz || '-'}<br/><strong>City:</strong> ${cleanCity || '-'}<br/><strong>IP:</strong> ${ipAddress || '-'}</p></div>`,
    }).catch(() => {});

    const latestRel = readLocalDb().app_release;
    res.status(201).json({
      ok: true,
      id: dlRecord.id,
      download_url:
        (latestRel && latestRel.download_url) ||
        'https://foodnex.vayunexsolution.com/download/',
    });
  } catch (err) {
    console.error('[SuperAdmin] download-track error:', err);
    res.status(500).json({ error: 'Failed to record download' });
  }
});

app.post('/api/public/trial/start', async (req, res) => {
  try {
    const {
      cafe_name,
      owner_name = 'Owner',
      phone = '',
      email = '',
      city = '',
      machine_id,
      app_version = null,
      plan: requestedPlan = 'starter',
      intended_plan,
    } = req.body || {};
    const cleanMachine = typeof machine_id === 'string' ? machine_id.trim().slice(0, 128) : '';
    if (!cafe_name || !cleanMachine) {
      return res.status(400).json({ error: 'cafe_name and machine_id are required' });
    }

    const cafes = await listCafes();
    const existingByMachine = cafes.find((c) => c.machine_id && c.machine_id === cleanMachine);
    if (existingByMachine) {
      const expired = new Date(existingByMachine.expires_at).getTime() < Date.now();
      return res.json({
        ok: true,
        reused: true,
        cafe: {
          license_key: existingByMachine.license_key,
          store_id: existingByMachine.store_id,
          sync_secret: existingByMachine.sync_secret,
          plan: existingByMachine.plan,
          status: expired ? 'expired' : existingByMachine.status,
          expires_at: existingByMachine.expires_at,
        },
      });
    }

    const plans = await listPlans();
    const rawIntended = String(intended_plan || requestedPlan || 'starter').trim().toLowerCase();
    const intendedCode = ['starter', 'pro', 'enterprise'].includes(rawIntended) ? rawIntended : 'starter';
    const targetPlan =
      plans.find((p) => p.code === intendedCode) ||
      plans.find((p) => p.code === 'starter') ||
      DEFAULT_PLANS[1];
    const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const record = {
      id: `cafe-${crypto.randomUUID().slice(0, 8)}`,
      cafe_name: String(cafe_name).trim().slice(0, 190),
      brand_name: '',
      owner_name: String(owner_name || 'Owner').trim().slice(0, 120),
      phone: String(phone || '').trim().slice(0, 40) || 'Not Provided',
      email: String(email || '').trim().slice(0, 190),
      city: String(city || '').trim().slice(0, 100),
      gstin: '',
      plan: 'trial',
      status: 'active',
      license_key: generateLicenseKey(),
      store_id: generateStoreId(cafe_name),
      sync_secret: crypto.randomBytes(12).toString('hex'),
      machine_id: cleanMachine,
      max_terminals: Number(targetPlan.max_terminals || 1),
      monthly_price: 0,
      features_json: JSON.stringify(targetPlan.features || {}),
      suspend_reason: null,
      expires_at: expiresAt,
      app_version: app_version ? String(app_version).slice(0, 32) : null,
      orders_today: 0,
      sales_today: 0,
      last_seen_at: new Date().toISOString(),
      notes: `Auto-started 7-day trial (${intendedCode} features)`,
      created_at: new Date().toISOString(),
    };
    await createCafe(record);
    await updateCafe(record.id, { machine_id: cleanMachine, last_seen_at: new Date().toISOString() });
    await logAudit({ email: 'pos-setup', role: 'system' }, 'trial.auto_start', 'cafe', record.id, { cafe_name: record.cafe_name, machine_id: cleanMachine });

    res.status(201).json({
      ok: true,
      reused: false,
      cafe: {
        license_key: record.license_key,
        store_id: record.store_id,
        sync_secret: record.sync_secret,
        plan: record.plan,
        status: record.status,
        expires_at: record.expires_at,
        features: trialPlan.features || {},
      },
    });
  } catch (err) {
    console.error('[SuperAdmin] trial/start error:', err);
    res.status(500).json({ error: 'Failed to start 7-day trial' });
  }
});

// ── Admin Auth & Overview ─────────────────────────────────────────────────────

app.post('/api/admin/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const admin = await findAdminByEmail(email);
    if (!admin || Number(admin.is_active ?? 1) === 0 || !bcrypt.compareSync(String(password || ''), admin.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const role = admin.role || 'founder';
    const token = jwt.sign({ id: admin.id, email: admin.email, name: admin.name, role }, JWT_SECRET, { expiresIn: '7d' });
    if (useMySQL) {
      await mysqlPool.query('UPDATE super_admins SET last_login_at = NOW() WHERE id = ?', [admin.id]).catch(() => {});
    }
    await logAudit({ email: admin.email, role }, 'admin.login', 'admin', admin.id, 'Logged into Super Admin');
    res.json({ token, admin: { email: admin.email, name: admin.name, role } });
  } catch (err) {
    console.error('[SuperAdmin] login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  const cafes = await listCafes();
  const plans = await listPlans();
  const planPriceMap = new Map(plans.map((p) => [p.code, Number(p.monthly_price || 0)]));
  const nowMs = Date.now();
  const sevenDaysMs = 7 * 86_400_000;
  const fifteenMinsMs = 15 * 60_000;

  let leads = [];
  let tickets = [];
  let invoices = [];
  if (useMySQL) {
    const [lRows] = await mysqlPool.query('SELECT * FROM demo_leads ORDER BY created_at DESC LIMIT 100');
    const [tRows] = await mysqlPool.query('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 100');
    const [iRows] = await mysqlPool.query('SELECT * FROM b2b_invoices ORDER BY created_at DESC LIMIT 100');
    leads = lRows;
    tickets = tRows;
    invoices = iRows;
  } else {
    const db = readLocalDb();
    leads = db.leads || [];
    tickets = db.tickets || [];
    invoices = db.invoices || [];
  }

  const activePaid = cafes.filter((c) => c.status === 'active' && c.plan !== 'trial');
  const mrr = activePaid.reduce((sum, c) => sum + Number(c.monthly_price ?? planPriceMap.get(c.plan) ?? 0), 0);
  const expiringSoon = cafes.filter((c) => {
    if (c.status !== 'active') return false;
    const exp = new Date(c.expires_at).getTime();
    return exp > nowMs && exp - nowMs <= sevenDaysMs;
  });
  const onlineNow = cafes.filter((c) => c.last_seen_at && nowMs - new Date(c.last_seen_at).getTime() <= fifteenMinsMs);

  res.json({
    overview: {
      total_cafes: cafes.length,
      active_cafes: cafes.filter((c) => c.status === 'active').length,
      trial_cafes: cafes.filter((c) => c.status === 'active' && c.plan === 'trial').length,
      suspended_cafes: cafes.filter((c) => c.status === 'suspended').length,
      expired_cafes: cafes.filter((c) => c.status === 'expired').length,
      mrr,
      arr: mrr * 12,
      total_billed: invoices.filter((i) => i.status === 'paid').reduce((s, i) => s + Number(i.total_amount || 0), 0),
      orders_today: cafes.reduce((acc, c) => acc + Number(c.orders_today || 0), 0),
      sales_today: cafes.reduce((acc, c) => acc + Number(c.sales_today || 0), 0),
      online_now: onlineNow.length,
      expiring_soon_count: expiringSoon.length,
      open_leads: leads.filter((l) => l.stage === 'new' || l.stage === 'demo_scheduled').length,
      open_tickets: tickets.filter((t) => t.status !== 'resolved').length,
      open_errors: (readLocalDb().error_logs || []).filter((l) => !l.resolved).length,
    },
    expiring_soon: expiringSoon.slice(0, 10),
    recent_leads: leads.slice(0, 6),
    open_tickets_list: tickets.filter((t) => t.status !== 'resolved').slice(0, 6),
  });
});

// ── Cafes, Hardware Reset & Multi-Outlet Management ───────────────────────────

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

app.post('/api/admin/cafes', requireAdmin, requireRole('founder', 'sales', 'finance'), async (req, res) => {
  try {
    const {
      cafe_name,
      brand_name = '',
      owner_name,
      phone,
      email = '',
      city = '',
      gstin = '',
      plan = 'pro',
      valid_days = 365,
      notes = '',
    } = req.body || {};
    if (!cafe_name || !owner_name || !phone) {
      return res.status(400).json({ error: 'Cafe name, owner name, and phone are required' });
    }
    const plans = await listPlans();
    const chosenPlan = plans.find((p) => p.code === plan) || plans.find((p) => p.code === 'pro') || DEFAULT_PLANS[2];
    const days = Math.max(1, Number.parseInt(String(valid_days), 10) || 365);
    const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
    const record = {
      id: `cafe-${crypto.randomUUID().slice(0, 8)}`,
      cafe_name: String(cafe_name).trim(),
      brand_name: String(brand_name || '').trim(),
      owner_name: String(owner_name).trim(),
      phone: String(phone).trim(),
      email: String(email || '').trim(),
      city: String(city).trim(),
      gstin: String(gstin || '').trim(),
      plan: chosenPlan.code,
      status: 'active',
      license_key: generateLicenseKey(),
      store_id: generateStoreId(cafe_name),
      sync_secret: crypto.randomBytes(12).toString('hex'),
      machine_id: null,
      max_terminals: chosenPlan.max_terminals || 1,
      monthly_price: Number(chosenPlan.monthly_price || 0),
      features_json: JSON.stringify(chosenPlan.features || {}),
      suspend_reason: null,
      expires_at: expiresAt,
      app_version: null,
      orders_today: 0,
      sales_today: 0,
      last_seen_at: null,
      notes: String(notes || '').trim(),
      created_at: new Date().toISOString(),
    };
    await createCafe(record);
    await logAudit(req.admin, 'cafe.create', 'cafe', record.id, { cafe_name: record.cafe_name, plan: record.plan, days });
    res.status(201).json({ cafe: record });
  } catch (err) {
    console.error('[SuperAdmin] create cafe error:', err);
    res.status(500).json({ error: 'Failed to create cafe license' });
  }
});

app.patch('/api/admin/cafes/:id', requireAdmin, requireRole('founder', 'sales', 'support', 'finance'), async (req, res) => {
  try {
    const { status, renew_days, plan, notes, suspend_reason, brand_name, monthly_price } = req.body || {};
    const patch = {};
    if (status && ['active', 'suspended', 'expired'].includes(status)) patch.status = status;
    if (typeof suspend_reason === 'string') patch.suspend_reason = suspend_reason.trim().slice(0, 255);
    if (typeof brand_name === 'string') patch.brand_name = brand_name.trim().slice(0, 120);
    if (monthly_price !== undefined && Number.isFinite(Number(monthly_price))) patch.monthly_price = Number(monthly_price);
    if (plan) {
      const plans = await listPlans();
      const p = plans.find((x) => x.code === plan);
      if (p) {
        patch.plan = p.code;
        patch.max_terminals = p.max_terminals;
        patch.monthly_price = Number(p.monthly_price);
        patch.features_json = JSON.stringify(p.features || {});
      }
    }
    if (typeof notes === 'string') patch.notes = notes;
    if (renew_days) {
      const existing = await findCafeById(req.params.id);
      const baseMs = existing && new Date(existing.expires_at).getTime() > Date.now()
        ? new Date(existing.expires_at).getTime()
        : Date.now();
      const days = Math.max(1, Number.parseInt(String(renew_days), 10) || 30);
      patch.expires_at = new Date(baseMs + days * 86_400_000).toISOString();
      patch.status = 'active';
    }
    const updated = await updateCafe(req.params.id, patch);
    if (!updated) return res.status(404).json({ error: 'Cafe not found' });
    await logAudit(req.admin, 'cafe.update', 'cafe', req.params.id, patch);
    res.json({ cafe: updated });
  } catch (err) {
    console.error('[SuperAdmin] update cafe error:', err);
    res.status(500).json({ error: 'Failed to update cafe' });
  }
});

app.post('/api/admin/cafes/:id/reset-device', requireAdmin, requireRole('founder', 'support'), async (req, res) => {
  const updated = await updateCafe(req.params.id, { machine_id: null });
  if (!updated) return res.status(404).json({ error: 'Cafe not found' });
  await logAudit(req.admin, 'cafe.reset_device', 'cafe', req.params.id, 'Cleared bound hardware machine_id');
  res.json({ ok: true, cafe: updated });
});

app.delete('/api/admin/cafes/:id', requireAdmin, requireRole('founder'), async (req, res) => {
  await deleteCafe(req.params.id);
  await logAudit(req.admin, 'cafe.delete', 'cafe', req.params.id, 'Deleted cafe license');
  res.json({ ok: true });
});

// ── SaaS Plans & Feature Gating ───────────────────────────────────────────────

app.get('/api/admin/plans', requireAdmin, async (_req, res) => {
  res.json({ plans: await listPlans() });
});

app.patch('/api/admin/plans/:id', requireAdmin, requireRole('founder', 'finance'), async (req, res) => {
  const { name, monthly_price, yearly_price, max_terminals, features } = req.body || {};
  if (useMySQL) {
    const sets = [];
    const vals = [];
    if (name) { sets.push('name = ?'); vals.push(String(name).trim()); }
    if (monthly_price !== undefined) { sets.push('monthly_price = ?'); vals.push(Number(monthly_price)); }
    if (yearly_price !== undefined) { sets.push('yearly_price = ?'); vals.push(Number(yearly_price)); }
    if (max_terminals !== undefined) { sets.push('max_terminals = ?'); vals.push(Number(max_terminals)); }
    if (features && typeof features === 'object') { sets.push('features_json = ?'); vals.push(JSON.stringify(features)); }
    if (sets.length > 0) {
      await mysqlPool.query(`UPDATE saas_plans SET ${sets.join(', ')} WHERE id = ?`, [...vals, req.params.id]);
    }
  } else {
    const db = readLocalDb();
    const idx = db.plans.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Plan not found' });
    db.plans[idx] = {
      ...db.plans[idx],
      ...(name ? { name: String(name).trim() } : {}),
      ...(monthly_price !== undefined ? { monthly_price: Number(monthly_price) } : {}),
      ...(yearly_price !== undefined ? { yearly_price: Number(yearly_price) } : {}),
      ...(max_terminals !== undefined ? { max_terminals: Number(max_terminals) } : {}),
      ...(features ? { features } : {}),
    };
    writeLocalDb(db);
  }
  await logAudit(req.admin, 'plan.update', 'plan', req.params.id, req.body);
  res.json({ ok: true, plans: await listPlans() });
});

// ── Demo Leads CRM & 1-Click Trial Provisioning ───────────────────────────────

app.get('/api/admin/leads', requireAdmin, async (_req, res) => {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM demo_leads ORDER BY created_at DESC');
    return res.json({ leads: rows });
  }
  res.json({ leads: readLocalDb().leads || [] });
});

app.patch('/api/admin/leads/:id', requireAdmin, requireRole('founder', 'sales'), async (req, res) => {
  const { stage, assigned_to, notes } = req.body || {};
  if (useMySQL) {
    const sets = [];
    const vals = [];
    if (stage && ['new', 'demo_scheduled', 'trial_active', 'converted', 'lost'].includes(stage)) { sets.push('stage = ?'); vals.push(stage); }
    if (typeof assigned_to === 'string') { sets.push('assigned_to = ?'); vals.push(assigned_to.trim()); }
    if (typeof notes === 'string') { sets.push('notes = ?'); vals.push(notes); }
    if (sets.length > 0) await mysqlPool.query(`UPDATE demo_leads SET ${sets.join(', ')} WHERE id = ?`, [...vals, req.params.id]);
  } else {
    const db = readLocalDb();
    const idx = db.leads.findIndex((l) => l.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Lead not found' });
    db.leads[idx] = {
      ...db.leads[idx],
      ...(stage ? { stage } : {}),
      ...(typeof assigned_to === 'string' ? { assigned_to } : {}),
      ...(typeof notes === 'string' ? { notes } : {}),
      updated_at: new Date().toISOString(),
    };
    writeLocalDb(db);
  }
  await logAudit(req.admin, 'lead.update', 'lead', req.params.id, { stage });
  res.json({ ok: true });
});

app.post('/api/admin/leads/:id/provision-trial', requireAdmin, requireRole('founder', 'sales'), async (req, res) => {
  let lead = null;
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM demo_leads WHERE id = ? LIMIT 1', [req.params.id]);
    lead = rows[0] || null;
  } else {
    lead = (readLocalDb().leads || []).find((l) => l.id === req.params.id) || null;
  }
  if (!lead) return res.status(404).json({ error: 'Lead not found' });

  const plans = await listPlans();
  const rawIntended = String((req.body && (req.body.plan || req.body.intended_plan)) || lead.plan || 'starter')
    .trim()
    .toLowerCase();
  const intendedCode = ['starter', 'pro', 'enterprise'].includes(rawIntended) ? rawIntended : 'starter';
  const targetPlan =
    plans.find((p) => p.code === intendedCode) ||
    plans.find((p) => p.code === 'starter') ||
    DEFAULT_PLANS[1];
  const cafeRecord = {
    id: `cafe-${crypto.randomUUID().slice(0, 8)}`,
    cafe_name: lead.business_name,
    brand_name: '',
    owner_name: lead.name,
    phone: lead.phone,
    email: '',
    city: lead.city || '',
    gstin: '',
    plan: 'trial',
    status: 'active',
    license_key: generateLicenseKey(),
    store_id: generateStoreId(lead.business_name),
    sync_secret: crypto.randomBytes(12).toString('hex'),
    machine_id: null,
    max_terminals: Number(targetPlan.max_terminals || 1),
    monthly_price: 0,
    features_json: JSON.stringify(targetPlan.features || {}),
    suspend_reason: null,
    expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    app_version: null,
    orders_today: 0,
    sales_today: 0,
    last_seen_at: null,
    notes: `Provisioned 7-day trial (${intendedCode} features) from lead ${lead.id}`,
    created_at: new Date().toISOString(),
  };
  await createCafe(cafeRecord);

  if (useMySQL) {
    await mysqlPool.query("UPDATE demo_leads SET stage = 'trial_active', converted_cafe_id = ? WHERE id = ?", [cafeRecord.id, lead.id]);
  } else {
    const db = readLocalDb();
    const idx = db.leads.findIndex((l) => l.id === lead.id);
    if (idx !== -1) {
      db.leads[idx].stage = 'trial_active';
      db.leads[idx].converted_cafe_id = cafeRecord.id;
      db.leads[idx].updated_at = new Date().toISOString();
      writeLocalDb(db);
    }
  }
  await logAudit(req.admin, 'lead.provision_trial', 'lead', lead.id, { cafe_id: cafeRecord.id, license_key: cafeRecord.license_key });
  res.status(201).json({ ok: true, cafe: cafeRecord });
});

// ── B2B Invoices & GST Billing ────────────────────────────────────────────────

app.get('/api/admin/invoices', requireAdmin, async (_req, res) => {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM b2b_invoices ORDER BY created_at DESC');
    return res.json({ invoices: rows });
  }
  res.json({ invoices: readLocalDb().invoices || [] });
});

app.post('/api/admin/invoices', requireAdmin, requireRole('founder', 'finance'), async (req, res) => {
  const { cafe_id, amount, gst_percent = 18, period_days = 30, payment_method = 'upi', notes = '', auto_renew = true } = req.body || {};
  const cafe = await findCafeById(cafe_id);
  if (!cafe) return res.status(404).json({ error: 'Cafe not found' });
  const baseAmt = Number(amount || cafe.monthly_price || 999);
  const gstAmt = Number(((baseAmt * Number(gst_percent || 0)) / 100).toFixed(2));
  const totalAmt = Number((baseAmt + gstAmt).toFixed(2));
  const inv = {
    id: `inv_${crypto.randomBytes(6).toString('hex')}`,
    invoice_number: `VNX-${new Date().toISOString().slice(0, 7).replace('-', '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    cafe_id: cafe.id,
    cafe_name: cafe.cafe_name,
    plan: cafe.plan,
    period_days: Math.max(1, Number.parseInt(String(period_days), 10) || 30),
    amount: baseAmt,
    gst_amount: gstAmt,
    total_amount: totalAmt,
    payment_method: String(payment_method || 'upi'),
    status: 'paid',
    notes: String(notes || '').trim(),
    created_at: new Date().toISOString(),
  };

  if (useMySQL) {
    await mysqlPool.query(
      `INSERT INTO b2b_invoices (id, invoice_number, cafe_id, cafe_name, plan, period_days, amount, gst_amount, total_amount, payment_method, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?)`,
      [inv.id, inv.invoice_number, inv.cafe_id, inv.cafe_name, inv.plan, inv.period_days, inv.amount, inv.gst_amount, inv.total_amount, inv.payment_method, inv.notes],
    );
  } else {
    const db = readLocalDb();
    db.invoices.unshift(inv);
    writeLocalDb(db);
  }

  if (auto_renew) {
    const baseMs = new Date(cafe.expires_at).getTime() > Date.now() ? new Date(cafe.expires_at).getTime() : Date.now();
    await updateCafe(cafe.id, { expires_at: new Date(baseMs + inv.period_days * 86_400_000).toISOString(), status: 'active' });
  }
  await logAudit(req.admin, 'invoice.create', 'invoice', inv.id, { invoice_number: inv.invoice_number, total_amount: inv.total_amount });
  res.status(201).json({ invoice: inv });
});

// ── Support Tickets Desk ──────────────────────────────────────────────────────

app.get('/api/admin/tickets', requireAdmin, async (_req, res) => {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM support_tickets ORDER BY created_at DESC');
    return res.json({ tickets: rows });
  }
  res.json({ tickets: readLocalDb().tickets || [] });
});

app.patch('/api/admin/tickets/:id', requireAdmin, requireRole('founder', 'support'), async (req, res) => {
  const { status, priority, admin_reply } = req.body || {};
  if (useMySQL) {
    const sets = [];
    const vals = [];
    if (status && ['open', 'in_progress', 'resolved'].includes(status)) { sets.push('status = ?'); vals.push(status); }
    if (priority && ['low', 'medium', 'high', 'urgent'].includes(priority)) { sets.push('priority = ?'); vals.push(priority); }
    if (typeof admin_reply === 'string') { sets.push('admin_reply = ?'); vals.push(admin_reply); }
    if (sets.length > 0) await mysqlPool.query(`UPDATE support_tickets SET ${sets.join(', ')} WHERE id = ?`, [...vals, req.params.id]);
  } else {
    const db = readLocalDb();
    const idx = db.tickets.findIndex((t) => t.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Ticket not found' });
    db.tickets[idx] = {
      ...db.tickets[idx],
      ...(status ? { status } : {}),
      ...(priority ? { priority } : {}),
      ...(typeof admin_reply === 'string' ? { admin_reply } : {}),
      updated_at: new Date().toISOString(),
    };
    writeLocalDb(db);
  }
  await logAudit(req.admin, 'ticket.update', 'ticket', req.params.id, { status, priority });
  res.json({ ok: true });
});

// ── Broadcasts & Version Rollout ──────────────────────────────────────────────

app.get('/api/admin/broadcasts', requireAdmin, async (_req, res) => {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM broadcast_announcements ORDER BY created_at DESC');
    return res.json({ broadcasts: rows });
  }
  res.json({ broadcasts: readLocalDb().broadcasts || [] });
});

app.post('/api/admin/broadcasts', requireAdmin, requireRole('founder', 'support'), async (req, res) => {
  const { title, message, target_plan = 'all', severity = 'info', latest_version = '', force_update = false } = req.body || {};
  if (!title || !message) return res.status(400).json({ error: 'title and message are required' });
  const item = {
    id: `brd_${crypto.randomBytes(5).toString('hex')}`,
    title: String(title).trim().slice(0, 190),
    message: String(message).trim(),
    target_plan: String(target_plan || 'all'),
    severity: ['info', 'warning', 'update'].includes(severity) ? severity : 'info',
    latest_version: latest_version ? String(latest_version).trim().slice(0, 32) : null,
    force_update: force_update ? 1 : 0,
    is_active: 1,
    created_at: new Date().toISOString(),
  };
  if (useMySQL) {
    await mysqlPool.query(
      `INSERT INTO broadcast_announcements (id, title, message, target_plan, severity, latest_version, force_update, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [item.id, item.title, item.message, item.target_plan, item.severity, item.latest_version, item.force_update],
    );
  } else {
    const db = readLocalDb();
    db.broadcasts.unshift(item);
    writeLocalDb(db);
  }
  await logAudit(req.admin, 'broadcast.create', 'broadcast', item.id, { title: item.title, target_plan: item.target_plan });
  res.status(201).json({ broadcast: item });
});

app.patch('/api/admin/broadcasts/:id', requireAdmin, requireRole('founder', 'support'), async (req, res) => {
  const isActive = req.body?.is_active ? 1 : 0;
  if (useMySQL) {
    await mysqlPool.query('UPDATE broadcast_announcements SET is_active = ? WHERE id = ?', [isActive, req.params.id]);
  } else {
    const db = readLocalDb();
    const idx = db.broadcasts.findIndex((b) => b.id === req.params.id);
    if (idx !== -1) { db.broadcasts[idx].is_active = isActive; writeLocalDb(db); }
  }
  res.json({ ok: true });
});

// ── Team RBAC & Audit Logs ────────────────────────────────────────────────────

app.get('/api/admin/team', requireAdmin, requireRole('founder'), async (_req, res) => {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT id, email, name, role, is_active, last_login_at, created_at FROM super_admins ORDER BY id ASC');
    return res.json({ team: rows });
  }
  const team = (readLocalDb().admins || []).map(({ password_hash: _p, ...rest }) => rest);
  res.json({ team });
});

app.post('/api/admin/team', requireAdmin, requireRole('founder'), async (req, res) => {
  const { email, name, password, role = 'support' } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !password || String(password).length < 6) {
    return res.status(400).json({ error: 'Valid email and password (min 6 chars) required' });
  }
  const validRole = ['founder', 'sales', 'support', 'finance'].includes(role) ? role : 'support';
  const hash = bcrypt.hashSync(String(password), 10);
  if (useMySQL) {
    await mysqlPool.query(
      'INSERT INTO super_admins (email, password_hash, name, role, is_active) VALUES (?, ?, ?, ?, 1)',
      [cleanEmail, hash, String(name || 'Team Member').trim(), validRole],
    );
  } else {
    const db = readLocalDb();
    if (db.admins.some((a) => a.email === cleanEmail)) return res.status(409).json({ error: 'Email already exists' });
    db.admins.push({ id: db.admins.length + 1, email: cleanEmail, password_hash: hash, name: String(name || 'Team Member').trim(), role: validRole, is_active: 1, created_at: new Date().toISOString() });
    writeLocalDb(db);
  }
  await logAudit(req.admin, 'team.create', 'admin', cleanEmail, { role: validRole });
  res.status(201).json({ ok: true });
});

app.get('/api/admin/audit-logs', requireAdmin, async (_req, res) => {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 200');
    return res.json({ logs: rows });
  }
  res.json({ logs: readLocalDb().audit_logs || [] });
});

app.get('/api/admin/downloads', requireAdmin, async (_req, res) => {
  if (useMySQL) {
    const [rows] = await mysqlPool.query('SELECT * FROM download_logs ORDER BY created_at DESC LIMIT 300');
    return res.json({ downloads: rows });
  }
  res.json({ downloads: readLocalDb().download_logs || [] });
});

function compareSemverStr(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function appendErrorLogEntry(entry) {
  const db = readLocalDb();
  if (!Array.isArray(db.error_logs)) db.error_logs = [];
  const storeName = String(entry.store_name || 'FoodNex Store').slice(0, 120);
  const mod = String(entry.module || 'general').slice(0, 60);
  const errMsg = String(entry.error_message || 'Unknown error').slice(0, 500);
  const today = new Date().toISOString().slice(0, 10);
  const existing = db.error_logs.find(
    (l) =>
      !l.resolved &&
      l.store_name === storeName &&
      l.module === mod &&
      l.error_message === errMsg &&
      String(l.created_at || '').startsWith(today),
  );
  if (existing) {
    existing.count = Number(existing.count || 1) + Number(entry.count || 1);
    existing.updated_at = new Date().toISOString();
    existing.meta = entry.meta || existing.meta || null;
  } else {
    db.error_logs.unshift({
      id: 'err_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      store_name: storeName,
      app_version: String(entry.app_version || 'unknown').slice(0, 32),
      os: String(entry.os || 'unknown').slice(0, 60),
      module: mod,
      severity: entry.severity === 'warning' ? 'warning' : 'error',
      error_message: errMsg,
      count: Number(entry.count || 1),
      meta: entry.meta || null,
      resolved: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    db.error_logs = db.error_logs.slice(0, 300);
  }
  writeLocalDb(db);
}

app.post('/api/reports/client-log', (req, res) => {
  const body = req.body || {};
  appendErrorLogEntry({
    store_name: body.store_name,
    app_version: body.app_version,
    os: body.os,
    module: body.module || 'pos_runtime',
    severity: body.severity || 'error',
    error_message: body.error_message || body.error || 'Client failure',
    count: body.count || 1,
    meta: body.meta || null,
  });
  res.json({ ok: true });
});

app.post('/api/reports/whatsapp-campaign', (req, res) => {
  const body = req.body || {};
  const summaryParts = Object.entries(body.failure_summary || {}).map(
    ([reason, cnt]) => `${reason}: ${cnt}`,
  );
  const errMsg =
    summaryParts.length > 0
      ? `Campaign failed (${body.failed || 0}/${body.total || 0}) — ${summaryParts.join('; ')}`
      : body.whatsapp_last_error || `Campaign status: ${body.status || 'failed'}`;
  appendErrorLogEntry({
    store_name: body.store_name || 'FoodNex Store',
    app_version: body.app_version || 'desktop',
    os: body.os || 'windows',
    module: 'whatsapp_campaign',
    severity: Number(body.failed || 0) > 0 ? 'error' : 'warning',
    error_message: errMsg,
    count: Number(body.failed || 1),
    meta: {
      campaign_id: body.campaign_id,
      sent: body.sent,
      failed: body.failed,
      skipped: body.skipped,
      total: body.total,
      whatsapp_state: body.whatsapp_state,
    },
  });
  res.json({ ok: true });
});

app.get('/api/admin/error-logs', requireAdmin, (_req, res) => {
  const logs = readLocalDb().error_logs || [];
  res.json({ logs });
});

app.patch('/api/admin/error-logs/:id', requireAdmin, (req, res) => {
  const db = readLocalDb();
  const list = Array.isArray(db.error_logs) ? db.error_logs : [];
  const item = list.find((l) => l.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Log not found' });
  item.resolved = Boolean(req.body?.resolved);
  item.updated_at = new Date().toISOString();
  writeLocalDb(db);
  res.json({ ok: true, log: item });
});

app.delete('/api/admin/error-logs/:id', requireAdmin, (req, res) => {
  const db = readLocalDb();
  db.error_logs = (Array.isArray(db.error_logs) ? db.error_logs : []).filter(
    (l) => l.id !== req.params.id,
  );
  writeLocalDb(db);
  res.json({ ok: true });
});

app.get('/api/app-update/latest', (req, res) => {
  const db = readLocalDb();
  const rel = db.app_release || {
    version: '3.14.13',
    download_url: 'https://foodnex.vayunexsolution.com/download/',
    sha256: '',
    size_bytes: 0,
    channel: 'stable',
    beta_store_ids: [],
    changelog: [],
    mandatory: false,
    enabled: false,
    paused: false,
    released_at: null,
  };
  const current = String(req.query.current_version || '0.0.0').trim();
  const storeId = String(req.query.store_id || '').trim();
  const licenseKey = String(req.query.license_key || '').trim();
  const storeIdentity = storeId || licenseKey;

  if (storeIdentity) {
    db.store_versions = db.store_versions && typeof db.store_versions === 'object' ? db.store_versions : {};
    db.store_versions[storeIdentity] = {
      store_id: storeId || null,
      license_key: licenseKey || null,
      current_version: current,
      last_seen_at: new Date().toISOString(),
    };
    try {
      writeLocalDb(db);
    } catch {}
  }

  const enabled = Boolean(rel.enabled) && !Boolean(rel.paused);
  const channel = rel.channel === 'beta' ? 'beta' : 'stable';
  const betaTargets = Array.isArray(rel.beta_store_ids)
    ? rel.beta_store_ids.map((s) => String(s).trim().toLowerCase()).filter(Boolean)
    : [];
  const allowedForStore =
    channel === 'stable' ||
    (storeId && betaTargets.includes(storeId.toLowerCase())) ||
    (licenseKey && betaTargets.includes(licenseKey.toLowerCase()));

  const hasUpdate = enabled && allowedForStore && compareSemverStr(rel.version, current) > 0;
  res.json({
    ok: true,
    enabled: Boolean(rel.enabled),
    paused: Boolean(rel.paused),
    channel,
    current_version: current,
    version: rel.version,
    latest_version: rel.version,
    has_update: hasUpdate,
    download_url: rel.download_url || 'https://foodnex.vayunexsolution.com/download/',
    installer_url: rel.download_url || null,
    sha256: rel.sha256 || null,
    size_bytes: Number(rel.size_bytes || 0),
    changelog: Array.isArray(rel.changelog) ? rel.changelog : [],
    mandatory: Boolean(rel.mandatory),
    released_at: rel.released_at || null,
  });
});

app.post('/api/reports/delivery-khata-summary', (req, res) => {
  try {
    const body = req.body || {};
    const storeKey = String(body.store_id || body.license_key || '').trim();
    if (!storeKey) return res.status(400).json({ error: 'store_id or license_key required' });

    const db = readLocalDb();
    if (!Array.isArray(db.delivery_khata_stats)) db.delivery_khata_stats = [];
    const entry = {
      store_id: storeKey,
      store_name: String(body.store_name || storeKey).slice(0, 120),
      license_key: body.license_key ? String(body.license_key).slice(0, 64) : null,
      total_riders: Number(body.total_riders || 0),
      on_duty_riders: Number(body.on_duty_riders || 0),
      pending_kyc_riders: Number(body.pending_kyc_riders || 0),
      active_delivery_orders: Number(body.active_delivery_orders || 0),
      delivered_today: Number(body.delivered_today || 0),
      unsettled_cod_cash: Number(body.unsettled_cod_cash || 0),
      khata_total_receivable: Number(body.khata_total_receivable || 0),
      khata_pending_accounts: Number(body.khata_pending_accounts || 0),
      updated_at: new Date().toISOString(),
    };
    const idx = db.delivery_khata_stats.findIndex((s) => s.store_id === storeKey);
    if (idx >= 0) db.delivery_khata_stats[idx] = entry;
    else db.delivery_khata_stats.unshift(entry);
    writeLocalDb(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save delivery/khata summary' });
  }
});

app.get('/api/admin/delivery-khata', requireAdmin, (_req, res) => {
  const db = readLocalDb();
  const stores = Array.isArray(db.delivery_khata_stats) ? db.delivery_khata_stats : [];
  const totals = stores.reduce(
    (acc, s) => ({
      total_riders: acc.total_riders + Number(s.total_riders || 0),
      on_duty_riders: acc.on_duty_riders + Number(s.on_duty_riders || 0),
      pending_kyc_riders: acc.pending_kyc_riders + Number(s.pending_kyc_riders || 0),
      active_delivery_orders: acc.active_delivery_orders + Number(s.active_delivery_orders || 0),
      delivered_today: acc.delivered_today + Number(s.delivered_today || 0),
      unsettled_cod_cash: acc.unsettled_cod_cash + Number(s.unsettled_cod_cash || 0),
      khata_total_receivable: acc.khata_total_receivable + Number(s.khata_total_receivable || 0),
    }),
    {
      total_riders: 0,
      on_duty_riders: 0,
      pending_kyc_riders: 0,
      active_delivery_orders: 0,
      delivered_today: 0,
      unsettled_cod_cash: 0,
      khata_total_receivable: 0,
    },
  );
  res.json({ totals, stores });
});

app.get('/api/admin/app-release', requireAdmin, (_req, res) => {
  const db = readLocalDb();
  const rel = db.app_release || {
    version: '3.14.13',
    download_url: 'https://foodnex.vayunexsolution.com/download/',
    sha256: '',
    size_bytes: 0,
    channel: 'stable',
    beta_store_ids: [],
    apk_version: '1.0.0',
    apk_url: 'https://foodnex-delivery.vayunexsolution.com/FoodNex-Rider.apk',
    changelog: [],
    mandatory: false,
    enabled: false,
    paused: false,
    released_at: null,
  };
  res.json({ release: rel, previous_release: db.previous_app_release || null });
});

app.put('/api/admin/app-release', requireAdmin, (req, res) => {
  const body = req.body || {};
  const version = String(body.version || '').trim();
  if (!version) return res.status(400).json({ error: 'Version is required (e.g. 3.14.14)' });
  const changelog = Array.isArray(body.changelog)
    ? body.changelog.map((s) => String(s).trim()).filter(Boolean)
    : String(body.release_notes || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
  const betaStoreIds = Array.isArray(body.beta_store_ids)
    ? body.beta_store_ids.map((s) => String(s).trim()).filter(Boolean)
    : String(body.beta_store_ids || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  const db = readLocalDb();
  if (db.app_release && db.app_release.version && db.app_release.version !== version) {
    db.previous_app_release = db.app_release;
  }
  db.app_release = {
    version,
    download_url: String(body.download_url || '').trim(),
    sha256: String(body.sha256 || '').trim().toLowerCase(),
    size_bytes: Number(body.size_bytes || 0),
    channel: body.channel === 'beta' ? 'beta' : 'stable',
    beta_store_ids: betaStoreIds,
    apk_version: String(body.apk_version || db.app_release?.apk_version || '1.0.0').trim(),
    apk_url: String(
      body.apk_url ||
        db.app_release?.apk_url ||
        'https://foodnex-delivery.vayunexsolution.com/FoodNex-Rider.apk',
    ).trim(),
    changelog,
    mandatory: Boolean(body.mandatory),
    enabled: body.enabled !== false,
    paused: Boolean(body.paused),
    released_at: new Date().toISOString(),
  };
  writeLocalDb(db);
  res.json({ ok: true, release: db.app_release });
});

app.post('/api/admin/app-release/promote', requireAdmin, (_req, res) => {
  const db = readLocalDb();
  if (!db.app_release) return res.status(404).json({ error: 'No release configured' });
  db.app_release.channel = 'stable';
  db.app_release.enabled = true;
  db.app_release.paused = false;
  db.app_release.released_at = new Date().toISOString();
  writeLocalDb(db);
  res.json({ ok: true, release: db.app_release });
});

app.post('/api/admin/app-release/pause', requireAdmin, (req, res) => {
  const db = readLocalDb();
  if (!db.app_release) return res.status(404).json({ error: 'No release configured' });
  const rollback = Boolean(req.body?.rollback);
  if (rollback && db.previous_app_release) {
    const current = db.app_release;
    db.app_release = { ...db.previous_app_release, paused: false, enabled: true };
    db.previous_app_release = current;
  } else {
    db.app_release.paused = req.body?.paused !== undefined ? Boolean(req.body.paused) : !db.app_release.paused;
  }
  writeLocalDb(db);
  res.json({ ok: true, release: db.app_release });
});

app.post('/api/admin/sync-github-release', requireAdmin, async (req, res) => {
  try {
    const repo = 'vayunex-solution/foodNex';
    const tag = String(req.body?.tag || '').trim();
    const apiUrl = tag
      ? `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`
      : `https://api.github.com/repos/${repo}/releases/latest`;
    const ghRes = await fetch(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'FoodNex-SuperAdmin/1.0',
      },
    });
    if (!ghRes.ok) {
      return res.status(ghRes.status).json({ error: `GitHub API returned HTTP ${ghRes.status}` });
    }
    const rel = await ghRes.json();
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const exeAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.exe'));
    const shaAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.sha256'));
    let sha256 = '';
    if (shaAsset && shaAsset.browser_download_url) {
      try {
        const sRes = await fetch(shaAsset.browser_download_url);
        if (sRes.ok) {
          sha256 = (await sRes.text()).trim().split(/\s+/)[0].toLowerCase();
        }
      } catch {}
    }
    const version = String(rel.tag_name || rel.name || '').replace(/^v/i, '').trim();
    const changelog = String(rel.body || '')
      .split('\n')
      .map((s) => s.replace(/^[-*]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 12);
    res.json({
      ok: true,
      version,
      download_url: exeAsset ? exeAsset.browser_download_url : '',
      size_bytes: exeAsset ? Number(exeAsset.size || 0) : 0,
      sha256,
      changelog,
      published_at: rel.published_at || null,
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'GitHub sync failed' });
  }
});

app.get('/api/admin/version-adoption', requireAdmin, (_req, res) => {
  const db = readLocalDb();
  const map = db.store_versions && typeof db.store_versions === 'object' ? db.store_versions : {};
  const stores = Object.values(map).sort((a, b) =>
    String(b.last_seen_at || '').localeCompare(String(a.last_seen_at || '')),
  );
  const byVersion = {};
  for (const s of stores) {
    const v = s.current_version || 'unknown';
    byVersion[v] = (byVersion[v] || 0) + 1;
  }
  res.json({
    by_version: byVersion,
    stores,
    ecosystem: {
      desktop_version: db.app_release?.version || '3.14.13',
      channel: db.app_release?.channel || 'stable',
      paused: Boolean(db.app_release?.paused),
      apk_version: db.app_release?.apk_version || '1.0.0',
      apk_url: db.app_release?.apk_url || 'https://foodnex-delivery.vayunexsolution.com/FoodNex-Rider.apk',
    },
  });
});

const RELEASES_DIR = path.join(__dirname, 'uploads', 'releases');
fs.mkdirSync(RELEASES_DIR, { recursive: true });

app.get('/api/admin/release-history', requireAdmin, (_req, res) => {
  res.json({ history: readLocalDb().release_history || [] });
});

app.post(
  '/api/admin/upload-release',
  requireAdmin,
  express.raw({ type: '*/*', limit: '10mb' }),
  async (req, res) => {
    try {
      const rawName = String(req.headers['x-filename'] || req.query.filename || 'foodnex-setup.exe');
      const safeName = rawName
        .replace(/[^a-zA-Z0-9._-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 120);
      if (!safeName.toLowerCase().endsWith('.exe')) {
        return res.status(400).json({ error: 'Only .exe installer files are allowed.' });
      }
      const finalName = safeName.toLowerCase().startsWith('foodnex') ? safeName : `foodnex-${safeName}`;
      const targetPath = path.resolve(RELEASES_DIR, finalName);
      if (!targetPath.startsWith(path.resolve(RELEASES_DIR) + path.sep)) {
        return res.status(400).json({ error: 'Invalid filename.' });
      }

      const chunkIndex = Number.parseInt(String(req.headers['x-chunk-index'] || '0'), 10) || 0;
      const totalChunks = Number.parseInt(String(req.headers['x-total-chunks'] || '1'), 10) || 1;
      const uploadId = String(req.headers['x-upload-id'] || 'single').replace(/[^a-zA-Z0-9_-]/g, '');
      const versionTag = String(req.headers['x-release-version'] || '').trim().slice(0, 32);
      const chunkBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
      if (chunkBuf.length === 0) {
        return res.status(400).json({ error: 'Empty chunk received.' });
      }

      const partPath = path.resolve(RELEASES_DIR, `.part-${uploadId}-${finalName}`);
      if (!partPath.startsWith(path.resolve(RELEASES_DIR) + path.sep)) {
        return res.status(400).json({ error: 'Invalid upload path.' });
      }

      if (chunkIndex === 0 && fs.existsSync(partPath)) {
        fs.rmSync(partPath, { force: true });
      }
      fs.appendFileSync(partPath, chunkBuf);

      if (chunkIndex + 1 < totalChunks) {
        return res.json({
          ok: true,
          partial: true,
          chunk_index: chunkIndex,
          total_chunks: totalChunks,
        });
      }

      const deletedOld = [];
      for (const existing of fs.readdirSync(RELEASES_DIR)) {
        if (!existing.startsWith('.part-') && existing.toLowerCase().endsWith('.exe') && existing !== finalName) {
          fs.rmSync(path.join(RELEASES_DIR, existing), { force: true });
          deletedOld.push(existing);
        }
      }
      if (fs.existsSync(targetPath)) {
        fs.rmSync(targetPath, { force: true });
      }
      fs.renameSync(partPath, targetPath);
      const finalSize = fs.statSync(targetPath).size;

      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
      const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
      const downloadUrl = `${proto}://${host}/downloads/releases/${encodeURIComponent(finalName)}`;

      const db = readLocalDb();
      if (!Array.isArray(db.release_history)) db.release_history = [];
      db.release_history.unshift({
        id: 'rel_' + Date.now(),
        version: versionTag || (db.app_release && db.app_release.version) || 'latest',
        filename: finalName,
        size: finalSize,
        download_url: downloadUrl,
        deleted_old_files: deletedOld,
        uploaded_by: (req.admin && req.admin.email) || 'admin',
        created_at: new Date().toISOString(),
      });
      db.release_history = db.release_history.slice(0, 100);
      writeLocalDb(db);
      await logAudit(req.admin, 'release.upload', 'app_release', finalName, {
        size: finalSize,
        deleted_old: deletedOld,
      });

      return res.json({
        ok: true,
        partial: false,
        filename: finalName,
        size: finalSize,
        download_url: downloadUrl,
        deleted_old_files: deletedOld,
      });
    } catch (err) {
      console.error('[Super Admin] Upload release error:', err);
      return res.status(500).json({ error: err.message || 'Upload failed' });
    }
  },
);

app.get('/downloads/releases/:filename', (req, res) => {
  const safeName = path.basename(String(req.params.filename || ''));
  if (!safeName || !safeName.toLowerCase().endsWith('.exe')) {
    return res.status(400).json({ error: 'Invalid installer filename.' });
  }
  const filePath = path.resolve(RELEASES_DIR, safeName);
  if (!filePath.startsWith(path.resolve(RELEASES_DIR) + path.sep) || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Installer not found.' });
  }
  res.download(filePath, safeName);
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

initStorage()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[FoodNex Enterprise Super Admin] Running at http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('[SuperAdmin] Startup failed:', err);
    process.exit(1);
  });
