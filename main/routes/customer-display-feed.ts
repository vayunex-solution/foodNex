import { Router, Request, Response } from 'express';
import expressRateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import {
  buildDisplayFeed,
  DisplayFeedPaginationError,
  touchDisplayToken,
  verifyDisplayToken,
} from '../services/customer-display-tokens';
import {
  clearActiveUpiCheckout,
  getActiveUpiCheckout,
  setActiveUpiCheckout,
} from '../services/active-upi';
import { requireAnyPermission } from '../services/authorization';
import { getJWTSecret } from '../security/jwt-secret';
import { getUserAuthStatus, isTokenRevoked, isTokenStale } from '../middleware/security';
import { asyncHandler } from '../middleware/async-handler';

const router = Router();

const feedRateLimit = expressRateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
});

// Exempt from the JWT middleware by exact path; this handler is the only credential check,
// and a display token is not a JWT so it cannot authorize any other route.
router.get('/feed', feedRateLimit, (req: Request, res: Response) => {
  try {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
    const tokenId = token ? verifyDisplayToken(token) : null;
    if (!tokenId) {
      return res.status(401).json({ error: 'Display not paired' });
    }
    let cursor: string | undefined;
    if (req.query.cursor !== undefined) {
      if (typeof req.query.cursor !== 'string' || req.query.cursor.length === 0) {
        return res.status(400).json({ error: 'Invalid cursor' });
      }
      cursor = req.query.cursor;
    }
    const feed = buildDisplayFeed({ cursor });
    touchDisplayToken(tokenId);
    res.setHeader('Cache-Control', 'no-store');
    res.json(feed);
  } catch (error) {
    res.locals.postHogError = error;
    if (error instanceof DisplayFeedPaginationError) {
      return res.status(400).json({ error: error.message });
    }
    console.error('[API] Internal error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

function isValidStaffOrDisplayToken(req: Request): boolean {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
  if (!token) return false;
  if (verifyDisplayToken(token)) return true;
  try {
    if (isTokenRevoked(token)) return false;
    const decoded = jwt.verify(token, getJWTSecret()) as { userId?: string; iat?: number };
    if (!decoded?.userId) return false;
    const status = getUserAuthStatus(decoded.userId);
    if (!status || !status.isActive) return false;
    if (isTokenStale(decoded.iat, status.tokensValidAfter)) return false;
    return true;
  } catch {
    return false;
  }
}

router.get('/active-upi', feedRateLimit, (req: Request, res: Response) => {
  if (!isValidStaffOrDisplayToken(req)) {
    return res.status(401).json({ error: 'Display or staff authentication required' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ active_upi: getActiveUpiCheckout() });
});

router.post(
  '/active-upi',
  requireAnyPermission('pos.use', 'bills.print', 'orders.create'),
  asyncHandler(async (req: Request, res: Response) => {
    const amount = Number(req.body?.amount ?? 0);
    const orderNumber =
      typeof req.body?.order_number === 'string' ? req.body.order_number : null;
    if (!Number.isFinite(amount) || amount <= 0) {
      clearActiveUpiCheckout();
      return res.json({ active_upi: null });
    }
    const active = await setActiveUpiCheckout({ amount, orderNumber });
    res.json({ active_upi: active });
  }),
);

router.delete(
  '/active-upi',
  requireAnyPermission('pos.use', 'bills.print', 'orders.create'),
  (_req: Request, res: Response) => {
    clearActiveUpiCheckout();
    res.json({ active_upi: null });
  },
);

export { router as customerDisplayFeedRoutes };
