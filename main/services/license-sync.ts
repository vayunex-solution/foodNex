import crypto from 'node:crypto';
import os from 'node:os';
import { app } from 'electron';
import { getDatabase, getSettingValue, now } from '../db';

export const DEFAULT_LICENSE_SERVER_URL = 'https://foodnex-adminx.vayunexsolution.com';
const LICENSE_POLL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;

let licenseTimer: ReturnType<typeof setInterval> | null = null;

function upsertSetting(key: string, value: string): void {
  const db = getDatabase();
  db.prepare(
    `INSERT INTO settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, value, now());
}

export function getMachineId(): string {
  const cached = (getSettingValue('machine_fingerprint') || '').trim();
  if (cached) return cached;
  const ifaces = os.networkInterfaces();
  const macs: string[] = [];
  for (const list of Object.values(ifaces)) {
    for (const item of list || []) {
      if (!item.internal && item.mac && item.mac !== '00:00:00:00:00:00') {
        macs.push(item.mac);
      }
    }
  }
  const raw = [
    os.hostname(),
    os.platform(),
    os.arch(),
    os.cpus()[0]?.model || '',
    macs.sort()[0] || '',
  ].join('|');
  const id = `FNX-PC-${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16).toUpperCase()}`;
  try {
    upsertSetting('machine_fingerprint', id);
  } catch {
    // ignore if DB not ready
  }
  return id;
}

export function getCachedLicenseState() {
  const serverUrl = getSettingValue('license_server_url') || DEFAULT_LICENSE_SERVER_URL;
  const licenseKey = getSettingValue('license_key') || '';
  const rawStatus = getSettingValue('license_status') || 'unconfigured';
  const plan = getSettingValue('license_plan') || '';
  const expiresAt = getSettingValue('license_expires_at') || getSettingValue('trial_expires_at') || '';

  let effectiveStatus = rawStatus;
  let daysRemaining: number | null = null;
  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs)) {
      const diffMs = expMs - Date.now();
      daysRemaining = Math.max(0, Math.ceil(diffMs / 86_400_000));
      if (diffMs <= 0 && effectiveStatus !== 'suspended' && effectiveStatus !== 'device_mismatch') {
        effectiveStatus = 'expired';
      } else if (effectiveStatus === 'unconfigured' && diffMs > 0) {
        effectiveStatus = 'trial';
      }
    }
  }

  let parsedFeatures: Record<string, boolean> | null = null;
  const rawFeatures = getSettingValue('license_features') || '';
  if (rawFeatures) {
    try {
      parsedFeatures = JSON.parse(rawFeatures) as Record<string, boolean>;
    } catch {
      parsedFeatures = null;
    }
  }

  return {
    license_server_url: serverUrl,
    license_key: licenseKey,
    license_status: effectiveStatus,
    license_plan: plan || (effectiveStatus === 'trial' ? 'trial' : ''),
    license_expires_at: expiresAt,
    days_remaining: daysRemaining,
    machine_id: getMachineId(),
    features: parsedFeatures,
    license_last_checked_at: getSettingValue('license_last_checked_at') || '',
  };
}

export async function startSevenDayTrialIfUnconfigured(input: {
  cafe_name?: string;
  owner_name?: string;
  phone?: string;
  email?: string;
  city?: string;
}): Promise<void> {
  const existingKey = (getSettingValue('license_key') || '').trim();
  if (existingKey) return;

  const serverUrl = (getSettingValue('license_server_url') || DEFAULT_LICENSE_SERVER_URL)
    .trim()
    .replace(/\/+$/, '');
  upsertSetting('license_server_url', serverUrl);

  const existingTrialExp = (getSettingValue('trial_expires_at') || '').trim();
  if (!existingTrialExp) {
    const expIso = new Date(Date.now() + 7 * 86_400_000).toISOString();
    upsertSetting('trial_started_at', now());
    upsertSetting('trial_expires_at', expIso);
    upsertSetting('license_expires_at', expIso);
    upsertSetting('license_plan', 'trial');
    upsertSetting('license_status', 'trial');
  }

  const machineId = getMachineId();
  const cafeName = (input.cafe_name || getSettingValue('business_name') || 'FoodNex Cafe').trim();
  try {
    const res = await fetch(`${serverUrl}/api/public/trial/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cafe_name: cafeName,
        owner_name: input.owner_name || 'Owner',
        phone: input.phone || getSettingValue('business_phone') || '',
        email: input.email || '',
        city: input.city || '',
        machine_id: machineId,
        app_version: app.getVersion(),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      ok?: boolean;
      cafe?: {
        license_key?: string;
        store_id?: string;
        sync_secret?: string;
        plan?: string;
        status?: string;
        expires_at?: string;
        features?: Record<string, boolean>;
      };
    };
    if (data?.cafe?.license_key) {
      upsertSetting('license_key', data.cafe.license_key);
      if (data.cafe.plan) upsertSetting('license_plan', data.cafe.plan);
      if (data.cafe.status) upsertSetting('license_status', data.cafe.status);
      if (data.cafe.features) upsertSetting('license_features', JSON.stringify(data.cafe.features));
      if (data.cafe.expires_at) {
        upsertSetting('license_expires_at', data.cafe.expires_at);
        upsertSetting('trial_expires_at', data.cafe.expires_at);
      }
      if (data.cafe.store_id && !getSettingValue('qr_cloud_store_id')) {
        upsertSetting('qr_cloud_store_id', data.cafe.store_id);
      }
      if (data.cafe.sync_secret && !getSettingValue('qr_cloud_sync_secret')) {
        upsertSetting('qr_cloud_sync_secret', data.cafe.sync_secret);
      }
    }
  } catch {
    // Offline-first: local 7-day trial stays active and syncs on next online check
  }
}

export async function verifyAndSyncLicense(overrides?: {
  serverUrl?: string;
  licenseKey?: string;
}): Promise<{
  ok: boolean;
  valid: boolean;
  status: string;
  plan?: string;
  expires_at?: string;
  store_id?: string;
  message: string;
}> {
  const serverUrl = (
    overrides?.serverUrl ??
    (getSettingValue('license_server_url') || DEFAULT_LICENSE_SERVER_URL)
  )
    .trim()
    .replace(/\/+$/, '');
  const licenseKey = (overrides?.licenseKey ?? getSettingValue('license_key') ?? '').trim();

  if (overrides?.serverUrl !== undefined) upsertSetting('license_server_url', serverUrl);
  if (overrides?.licenseKey !== undefined) upsertSetting('license_key', licenseKey);

  if (!serverUrl || !licenseKey) {
    upsertSetting('license_status', 'unconfigured');
    return {
      ok: false,
      valid: true,
      status: 'unconfigured',
      message: 'License server URL and key not configured',
    };
  }

  try {
    const db = getDatabase();
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const agg = db
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(total), 0) AS sum_total
         FROM orders
         WHERE status != 'cancelled' AND substr(created_at, 1, 10) = ?`,
      )
      .get(todayPrefix) as { cnt: number; sum_total: number } | undefined;

    const res = await fetch(`${serverUrl}/api/license/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        license_key: licenseKey,
        machine_id: getMachineId(),
        app_version: app.getVersion(),
        orders_today: agg?.cnt ?? 0,
        sales_today: agg?.sum_total ?? 0,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const data = (await res.json().catch(() => ({}))) as {
      valid?: boolean;
      status?: string;
      plan?: string;
      features?: Record<string, boolean>;
      expires_at?: string;
      store_id?: string;
      sync_secret?: string;
      message?: string;
    };

    const status = data.status || (res.ok ? 'active' : 'invalid');
    upsertSetting('license_status', status);
    if (data.plan) upsertSetting('license_plan', data.plan);
    if (data.features) upsertSetting('license_features', JSON.stringify(data.features));
    if (data.expires_at) upsertSetting('license_expires_at', data.expires_at);
    upsertSetting('license_last_checked_at', now());

    // Auto-provision multi-tenant Cloud QR Store ID & Sync Secret from Super Admin
    if (data.store_id && !getSettingValue('qr_cloud_store_id')) {
      upsertSetting('qr_cloud_store_id', data.store_id);
    }
    if (data.sync_secret && !getSettingValue('qr_cloud_sync_secret')) {
      upsertSetting('qr_cloud_sync_secret', data.sync_secret);
    }

    return {
      ok: res.ok,
      valid: Boolean(data.valid),
      status,
      plan: data.plan,
      expires_at: data.expires_at,
      store_id: data.store_id,
      message: data.message || (data.valid ? 'License active' : 'License check failed'),
    };
  } catch (err: unknown) {
    // Offline-first: do not overwrite cached status when offline
    return {
      ok: false,
      valid: getSettingValue('license_status') !== 'suspended',
      status: getSettingValue('license_status') || 'offline',
      message: err instanceof Error ? err.message : 'Unable to reach Super Admin server',
    };
  }
}

export function startLicenseSyncLoop(): void {
  if (licenseTimer) return;
  const run = () => {
    const url = getSettingValue('license_server_url') || DEFAULT_LICENSE_SERVER_URL;
    const key = getSettingValue('license_key');
    if (key) {
      void verifyAndSyncLicense({ serverUrl: url, licenseKey: key });
    } else if (getSettingValue('business_name')) {
      void startSevenDayTrialIfUnconfigured({});
    }
  };
  setTimeout(run, 5_000);
  licenseTimer = setInterval(run, LICENSE_POLL_MS);
  if (typeof licenseTimer.unref === 'function') licenseTimer.unref();
}

export function stopLicenseSyncLoop(): void {
  if (licenseTimer) {
    clearInterval(licenseTimer);
    licenseTimer = null;
  }
}
