import { Router, Request, Response } from 'express';
import { getDatabase } from '../db';
import { requirePermission } from '../services/authorization';
import { asyncHandler } from '../middleware/async-handler';
import {
  authRateLimit,
  normalizeIpForPinRateLimit,
  withPinVerificationLock,
} from '../middleware/security';
import {
  AttendanceError,
  clockInStaff,
  clockOutStaff,
  getMyAttendance,
  listTeamAttendance,
  punchByPin,
  updateAttendanceRecord,
} from '../services/attendance';

const router = Router();
const pinClockRateLimit = authRateLimit({ skipSuccessfulRequests: true });

function sendError(res: Response, error: unknown): void {
  if (error instanceof AttendanceError) {
    res.status(error.statusCode).json({
      error: error.message,
      ...(error.code ? { code: error.code } : {}),
    });
    return;
  }
  console.error('[Attendance] Internal error:', error);
  res.status(500).json({ error: 'Internal server error' });
}

function callerUserId(req: Request): string {
  return String((req as Request & { user?: { userId?: string } }).user?.userId || '');
}

router.get('/me', (req: Request, res: Response) => {
  try {
    const userId = callerUserId(req);
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    res.json(getMyAttendance(getDatabase(), userId));
  } catch (error) {
    sendError(res, error);
  }
});

router.post('/clock-in', (req: Request, res: Response) => {
  try {
    const userId = callerUserId(req);
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    const record = clockInStaff(getDatabase(), userId, userId, req.body?.notes);
    res.status(201).json({ record });
  } catch (error) {
    sendError(res, error);
  }
});

router.post('/clock-out', (req: Request, res: Response) => {
  try {
    const userId = callerUserId(req);
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    const record = clockOutStaff(getDatabase(), userId, userId, {
      breakMinutes: req.body?.break_minutes,
      notes: req.body?.notes,
    });
    res.json({ record });
  } catch (error) {
    sendError(res, error);
  }
});

router.post(
  '/pin-clock',
  pinClockRateLimit,
  requirePermission('pos.use'),
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const pin = String(req.body?.pin || '').trim();
      const actorId = callerUserId(req);
      const clientIp = normalizeIpForPinRateLimit(req.ip || req.socket.remoteAddress || '');
      const result = await withPinVerificationLock(clientIp, () =>
        punchByPin(getDatabase(), pin, actorId, {
          breakMinutes: req.body?.break_minutes,
          notes: req.body?.notes,
        }),
      );
      res.json(result);
    } catch (error) {
      sendError(res, error);
    }
  }),
);

router.get('/', requirePermission('staff.view'), (req: Request, res: Response) => {
  try {
    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : undefined;
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
        ? req.query.to
        : undefined;
    const userId =
      typeof req.query.user_id === 'string' && req.query.user_id.trim()
        ? req.query.user_id.trim()
        : undefined;
    res.json(listTeamAttendance(getDatabase(), { from, to, userId }));
  } catch (error) {
    sendError(res, error);
  }
});

router.patch(
  '/:id',
  requirePermission('staff.operational.manage'),
  (req: Request, res: Response) => {
    try {
      const record = updateAttendanceRecord(
        getDatabase(),
        String(req.params.id),
        {
          breakMinutes: req.body?.break_minutes,
          notes: req.body?.notes,
          clockOutNow: req.body?.clock_out_now === true,
        },
        callerUserId(req),
      );
      res.json({ record });
    } catch (error) {
      sendError(res, error);
    }
  },
);

export const attendanceRoutes = router;
