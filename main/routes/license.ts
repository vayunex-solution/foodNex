import fs from 'node:fs';
import path from 'node:path';
import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/async-handler';
import { requirePermission } from '../services/authorization';
import { getCachedLicenseState, verifyAndSyncLicense } from '../services/license-sync';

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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(WEBSITE_VERSION_URL, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        return res.json({
          ok: false,
          offline: false,
          current_version: currentVersion,
          latest_version: currentVersion,
          has_update: false,
          download_url: WEBSITE_DOWNLOAD_URL,
          changelog: [],
        });
      }
      const data = (await response.json()) as {
        version?: string;
        released_at?: string;
        download_url?: string;
        installer_url?: string;
        changelog?: string[];
      };
      const latestVersion = String(data.version || currentVersion);
      return res.json({
        ok: true,
        offline: false,
        current_version: currentVersion,
        latest_version: latestVersion,
        has_update: compareSemver(latestVersion, currentVersion) > 0,
        released_at: data.released_at || null,
        download_url: data.download_url || WEBSITE_DOWNLOAD_URL,
        installer_url: data.installer_url || null,
        changelog: Array.isArray(data.changelog) ? data.changelog : [],
      });
    } catch {
      return res.json({
        ok: false,
        offline: true,
        current_version: currentVersion,
        latest_version: currentVersion,
        has_update: false,
        download_url: WEBSITE_DOWNLOAD_URL,
        changelog: [],
      });
    } finally {
      clearTimeout(timer);
    }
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

export const licenseRoutes = router;
