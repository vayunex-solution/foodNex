import { app } from 'electron';
import { getDatabase, getSettingValue, now } from '../db';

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

export function getCachedLicenseState() {
  return {
    license_server_url: getSettingValue('license_server_url') || '',
    license_key: getSettingValue('license_key') || '',
    license_status: getSettingValue('license_status') || 'unconfigured',
    license_plan: getSettingValue('license_plan') || '',
    license_expires_at: getSettingValue('license_expires_at') || '',
    license_last_checked_at: getSettingValue('license_last_checked_at') || '',
  };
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
  const serverUrl = (overrides?.serverUrl ?? getSettingValue('license_server_url') ?? '')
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
      expires_at?: string;
      store_id?: string;
      sync_secret?: string;
      message?: string;
    };

    const status = data.status || (res.ok ? 'active' : 'invalid');
    upsertSetting('license_status', status);
    if (data.plan) upsertSetting('license_plan', data.plan);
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
    const url = getSettingValue('license_server_url');
    const key = getSettingValue('license_key');
    if (url && key) void verifyAndSyncLicense();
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
