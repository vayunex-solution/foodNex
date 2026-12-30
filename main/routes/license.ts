import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { Router, Request, Response } from 'express';
import { getDatabase, getSettingValue } from '../db';
import { asyncHandler } from '../middleware/async-handler';
import { requirePermission } from '../services/authorization';
import { getCachedLicenseState, verifyAndSyncLicense } from '../services/license-sync';

function isTrustedUpdateUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'github.com' && u.pathname.toLowerCase().startsWith('/vayunex-solution/')) {
      return true;
    }
    if (host.endsWith('.githubusercontent.com')) return true;
    if (host === 'vayunexsolution.com' || host.endsWith('.vayunexsolution.com')) return true;
    return false;
  } catch {
    return false;
  }
}

const router = Router();
const WEBSITE_VERSION_URL = 'https://foodnex.vayunexsolution.com/version.json';
const WEBSITE_DOWNLOAD_URL = 'https://foodnex.vayunexsolution.com/download/';

function getCurrentAppVersion(): string {
  try {
    const pkgPath = path.resolve(__dirname, '..', '..', 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
      if (pkg.version) return String(pkg.version);
    }
  } catch {
    // Fallback to known version
  }
  return '3.14.12';
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

router.get(
  '/status',
  asyncHandler(async (req: Request, res: Response) => {
    const cached = getCachedLicenseState();
    if (req.query.live === '1' && cached.license_key) {
      await verifyAndSyncLicense();
      return res.json(getCachedLicenseState());
    }
    res.json(cached);
  }),
);

router.get(
  '/check-update',
  asyncHandler(async (_req: Request, res: Response) => {
    const currentVersion = getCurrentAppVersion();
    const cached = getCachedLicenseState();
    const licenseServerUrl = String(cached.license_server_url || '').trim().replace(/\/+$/, '');
    let storeId = '';
    try {
      storeId = String(getSettingValue('qr_cloud_store_id') || getSettingValue('business_name') || '').trim();
    } catch {}
    const qs = new URLSearchParams({ current_version: currentVersion });
    if (storeId) qs.set('store_id', storeId);
    if (cached.license_key) qs.set('license_key', String(cached.license_key));
    const candidateUrls = [
      ...(licenseServerUrl ? [`${licenseServerUrl}/api/app-update/latest?${qs.toString()}`] : []),
      WEBSITE_VERSION_URL,
    ];
    for (const url of candidateUrls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) continue;
        const data = (await response.json()) as {
          enabled?: boolean;
          paused?: boolean;
          channel?: string;
          version?: string;
          released_at?: string;
          download_url?: string;
          installer_url?: string;
          sha256?: string | null;
          size_bytes?: number;
          has_update?: boolean;
          changelog?: string[];
          mandatory?: boolean;
        };
        if (url.includes('/api/app-update/latest') && (data.enabled === false || data.paused === true)) {
          continue;
        }
        const latestVersion = String(data.version || currentVersion);
        const serverAllowsUpdate = data.has_update !== undefined ? Boolean(data.has_update) : true;
        return res.json({
          ok: true,
          offline: false,
          current_version: currentVersion,
          latest_version: latestVersion,
          has_update: serverAllowsUpdate && compareSemver(latestVersion, currentVersion) > 0,
          channel: data.channel || 'stable',
          paused: Boolean(data.paused),
          released_at: data.released_at || null,
          download_url: data.download_url || WEBSITE_DOWNLOAD_URL,
          installer_url: data.installer_url || null,
          sha256: data.sha256 || null,
          size_bytes: Number(data.size_bytes || 0),
          changelog: Array.isArray(data.changelog) ? data.changelog : [],
          mandatory: Boolean(data.mandatory),
        });
      } catch {
        continue;
      } finally {
        clearTimeout(timer);
      }
    }
    return res.json({
      ok: false,
      offline: true,
      current_version: currentVersion,
      latest_version: currentVersion,
      has_update: false,
      download_url: WEBSITE_DOWNLOAD_URL,
      changelog: [],
      mandatory: false,
    });
  }),
);

router.post(
  '/report-error',
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.body || {};
    const mod = String(body.module || 'pos_runtime').slice(0, 60);
    const errorMessage = String(body.error_message || 'Unexpected error').slice(0, 500);
    const count = Math.max(1, Number(body.count) || 1);
    const cached = getCachedLicenseState();
    const licenseServerUrl = String(cached.license_server_url || '')
      .trim()
      .replace(/\/+$/, '');
    const currentVersion = getCurrentAppVersion();
    let storeName = 'FoodNex Store';
    try {
      const { getSettingValue } = await import('../db');
      storeName = String(getSettingValue('business_name') || 'FoodNex Store');
    } catch {
      // ignore
    }

    let sentToAdmin = false;
    if (licenseServerUrl) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(`${licenseServerUrl}/api/reports/client-log`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            store_name: storeName,
            app_version: currentVersion,
            os: `${process.platform} ${process.arch}`,
            module: mod,
            severity: 'error',
            error_message: errorMessage,
            count,
          }),
          signal: controller.signal,
        });
        sentToAdmin = resp.ok;
      } catch {
        sentToAdmin = false;
      } finally {
        clearTimeout(timer);
      }
    }

    return res.json({ ok: true, sent_to_admin: sentToAdmin });
  }),
);

router.post(
  '/verify',
  requirePermission('settings.manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const serverUrl = typeof req.body?.server_url === 'string' ? req.body.server_url : undefined;
    const licenseKey = typeof req.body?.license_key === 'string' ? req.body.license_key : undefined;
    const result = await verifyAndSyncLicense({ serverUrl, licenseKey });
    res.status(result.ok ? 200 : 400).json({ ...result, state: getCachedLicenseState() });
  }),
);

interface UpdateDownloadState {
  status: 'idle' | 'downloading' | 'ready' | 'error';
  version: string;
  download_url: string;
  downloaded_bytes: number;
  total_bytes: number;
  percent: number;
  file_path: string | null;
  error: string | null;
}

let activeUpdateDownload: UpdateDownloadState = {
  status: 'idle',
  version: '',
  download_url: '',
  downloaded_bytes: 0,
  total_bytes: 0,
  percent: 0,
  file_path: null,
  error: null,
};

router.get('/download-update/status', (_req: Request, res: Response) => {
  res.json(activeUpdateDownload);
});

router.post(
  '/download-update',
  asyncHandler(async (req: Request, res: Response) => {
    if (activeUpdateDownload.status === 'downloading') {
      return res.status(202).json(activeUpdateDownload);
    }
    const rawUrl = String(req.body?.download_url || '').trim();
    const expectedSha256 = String(req.body?.expected_sha256 || '').trim().toLowerCase();
    const version = String(req.body?.version || 'latest')
      .replace(/[^a-zA-Z0-9._-]/g, '')
      .slice(0, 32);
    if (!rawUrl || !isTrustedUpdateUrl(rawUrl)) {
      return res.status(400).json({ error: 'Untrusted or invalid update download URL.' });
    }

    const safeFile = path.join(os.tmpdir(), `foodnex-update-${version || 'latest'}.exe`);
    activeUpdateDownload = {
      status: 'downloading',
      version,
      download_url: rawUrl,
      downloaded_bytes: 0,
      total_bytes: 0,
      percent: 0,
      file_path: safeFile,
      error: null,
    };

    void (async () => {
      try {
        const resp = await fetch(rawUrl, { redirect: 'follow' });
        if (!resp.ok || !resp.body) {
          throw new Error(`Server returned HTTP ${resp.status}`);
        }
        const total = Number(resp.headers.get('content-length') || 0);
        activeUpdateDownload.total_bytes = total;
        const out = fs.createWriteStream(safeFile);
        const hash = crypto.createHash('sha256');
        const nodeStream = Readable.fromWeb(resp.body as unknown as import('node:stream/web').ReadableStream);
        let received = 0;

        await new Promise<void>((resolve, reject) => {
          nodeStream.on('data', (chunk: Buffer) => {
            hash.update(chunk);
            received += chunk.length;
            activeUpdateDownload.downloaded_bytes = received;
            activeUpdateDownload.percent =
              total > 0 ? Math.min(99, Math.round((received / total) * 100)) : 50;
          });
          nodeStream.on('error', reject);
          out.on('error', reject);
          out.on('finish', () => resolve());
          nodeStream.pipe(out);
        });

        if (expectedSha256 && /^[a-f0-9]{64}$/.test(expectedSha256)) {
          const actualSha = hash.digest('hex').toLowerCase();
          if (actualSha !== expectedSha256) {
            throw new Error('SHA-256 checksum mismatch. Download aborted for safety.');
          }
        }

        activeUpdateDownload.percent = 100;
        activeUpdateDownload.status = 'ready';
      } catch (err) {
        fs.rmSync(safeFile, { force: true });
        activeUpdateDownload.status = 'error';
        activeUpdateDownload.error = err instanceof Error ? err.message : 'Download failed';
      }
    })();

    return res.status(202).json(activeUpdateDownload);
  }),
);

router.post(
  '/install-update',
  asyncHandler(async (_req: Request, res: Response) => {
    const filePath = activeUpdateDownload.file_path;
    if (
      activeUpdateDownload.status !== 'ready' ||
      !filePath ||
      !filePath.toLowerCase().endsWith('.exe') ||
      !fs.existsSync(filePath)
    ) {
      return res.status(400).json({ error: 'Downloaded installer not found.' });
    }
    let backupPath: string | null = null;
    try {
      const db = getDatabase();
      const userDataDir = process.env.FLO_USER_DATA_DIR || path.dirname(db.name);
      const backupDir = path.join(userDataDir, 'backups');
      fs.mkdirSync(backupDir, { recursive: true });
      const ver = activeUpdateDownload.version || 'next';
      backupPath = path.join(backupDir, `pre-update-${ver}-${Date.now()}.db`);
      await db.backup(backupPath);
    } catch {
      // Best-effort pre-update backup; continue launch
    }
    try {
      const child = spawn(filePath, [], { detached: true, stdio: 'ignore' });
      child.unref();
      res.json({ ok: true, launched: true, backup_path: backupPath });
      try {
        const electronMod = require('electron') as { app?: { isPackaged?: boolean; quit?: () => void } };
        if (electronMod?.app?.isPackaged && typeof electronMod.app.quit === 'function') {
          setTimeout(() => electronMod.app?.quit?.(), 1200);
        }
      } catch {
        // Dev/headless mode
      }
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not launch installer.',
      });
    }
  }),
);

export const licenseRoutes = router;
