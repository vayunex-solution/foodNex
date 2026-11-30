import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/async-handler';
import { requirePermission } from '../services/authorization';
import { getCachedLicenseState, verifyAndSyncLicense } from '../services/license-sync';

const router = Router();

router.get('/status', (_req: Request, res: Response) => {
  res.json(getCachedLicenseState());
});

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
