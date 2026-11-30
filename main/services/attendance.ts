import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  localDateInTimezone,
  now,
  parseDbTimestamp,
  tenantBusinessDayStartTime,
  verifyPinAsync,
} from '../db';
import { tenantTimezone } from '../routes/cash-closures';

export interface AttendanceRecord {
  id: string;
  user_id: string;
  user_name?: string;
  user_role?: string;
  business_date: string;
  clock_in_at: string;
  clock_out_at: string | null;
  break_minutes: number;
  worked_minutes: number | null;
  status: 'clocked_in' | 'clocked_out';
  notes: string | null;
  recorded_by: string | null;
  created_at: string;
  updated_at: string;
}

export class AttendanceError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'AttendanceError';
  }
}

function currentBusinessDate(db: Database.Database): string {
  return localDateInTimezone(new Date(), tenantTimezone(), tenantBusinessDayStartTime(db));
}

function sanitizeNotes(notes: unknown): string | null {
  if (notes === undefined || notes === null) return null;
  if (typeof notes !== 'string') throw new AttendanceError(400, 'Notes must be a string');
  const trimmed = notes.trim().slice(0, 300);
  return trimmed || null;
}

function normalizeBreakMinutes(value: unknown): number {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 720) {
    throw new AttendanceError(400, 'break_minutes must be an integer between 0 and 720');
  }
  return n;
}

function computeWorkedMinutes(clockInAt: string, clockOutAt: string, breakMinutes: number): number {
  const startMs = parseDbTimestamp(clockInAt).getTime();
  const endMs = parseDbTimestamp(clockOutAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
  const totalMinutes = Math.floor((endMs - startMs) / 60_000);
  return Math.max(0, totalMinutes - breakMinutes);
}

export function getOpenAttendance(
  db: Database.Database,
  userId: string,
): AttendanceRecord | null {
  const row = db
    .prepare(
      `SELECT sa.*, u.name AS user_name, u.role AS user_role
       FROM staff_attendance sa
       JOIN users u ON u.id = sa.user_id
       WHERE sa.user_id = ? AND sa.status = 'clocked_in'
       ORDER BY sa.clock_in_at DESC
       LIMIT 1`,
    )
    .get(userId) as AttendanceRecord | undefined;
  return row ?? null;
}

export function clockInStaff(
  db: Database.Database,
  userId: string,
  recordedBy: string,
  notes?: unknown,
): AttendanceRecord {
  const user = db
    .prepare('SELECT id, name, role, is_active FROM users WHERE id = ?')
    .get(userId) as { id: string; name: string; role: string; is_active: number } | undefined;
  if (!user || user.is_active !== 1) {
    throw new AttendanceError(404, 'Active staff member not found');
  }

  const existing = getOpenAttendance(db, userId);
  if (existing) {
    throw new AttendanceError(409, 'Already clocked in', 'already_clocked_in');
  }

  const id = `att-${randomUUID()}`;
  const ts = now();
  const businessDate = currentBusinessDate(db);
  const cleanNotes = sanitizeNotes(notes);

  db.prepare(
    `INSERT INTO staff_attendance (
      id, user_id, business_date, clock_in_at, break_minutes, status, notes, recorded_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 0, 'clocked_in', ?, ?, ?, ?)`,
  ).run(id, userId, businessDate, ts, cleanNotes, recordedBy, ts, ts);

  return db
    .prepare(
      `SELECT sa.*, u.name AS user_name, u.role AS user_role
       FROM staff_attendance sa
       JOIN users u ON u.id = sa.user_id
       WHERE sa.id = ?`,
    )
    .get(id) as AttendanceRecord;
}

export function clockOutStaff(
  db: Database.Database,
  userId: string,
  recordedBy: string,
  opts?: { breakMinutes?: unknown; notes?: unknown },
): AttendanceRecord {
  const open = getOpenAttendance(db, userId);
  if (!open) {
    throw new AttendanceError(409, 'Not currently clocked in', 'not_clocked_in');
  }

  const ts = now();
  const breakMinutes =
    opts?.breakMinutes !== undefined
      ? normalizeBreakMinutes(opts.breakMinutes)
      : open.break_minutes;
  const cleanNotes = opts?.notes !== undefined ? sanitizeNotes(opts.notes) : open.notes;
  const workedMinutes = computeWorkedMinutes(open.clock_in_at, ts, breakMinutes);

  db.prepare(
    `UPDATE staff_attendance
     SET clock_out_at = ?, break_minutes = ?, worked_minutes = ?, status = 'clocked_out',
         notes = ?, recorded_by = ?, updated_at = ?
     WHERE id = ?`,
  ).run(ts, breakMinutes, workedMinutes, cleanNotes, recordedBy, ts, open.id);

  return db
    .prepare(
      `SELECT sa.*, u.name AS user_name, u.role AS user_role
       FROM staff_attendance sa
       JOIN users u ON u.id = sa.user_id
       WHERE sa.id = ?`,
    )
    .get(open.id) as AttendanceRecord;
}

export async function punchByPin(
  db: Database.Database,
  pin: string,
  recordedBy: string,
  opts?: { breakMinutes?: unknown; notes?: unknown },
): Promise<{
  action: 'clocked_in' | 'clocked_out';
  staff: { id: string; name: string; role: string };
  record: AttendanceRecord;
}> {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new AttendanceError(400, 'PIN must be 4 to 6 digits');
  }
  const candidates = db
    .prepare(
      'SELECT id, name, role, pin_hash FROM users WHERE is_active = 1 AND pin_hash IS NOT NULL',
    )
    .all() as Array<{ id: string; name: string; role: string; pin_hash: string }>;

  let matched: { id: string; name: string; role: string } | null = null;
  for (const candidate of candidates) {
    if (await verifyPinAsync(candidate.pin_hash, pin)) {
      matched = { id: candidate.id, name: candidate.name, role: candidate.role };
      break;
    }
  }
  if (!matched) {
    throw new AttendanceError(401, 'Invalid staff PIN');
  }

  const open = getOpenAttendance(db, matched.id);
  if (open) {
    const record = clockOutStaff(db, matched.id, recordedBy, opts);
    return { action: 'clocked_out', staff: matched, record };
  }
  const record = clockInStaff(db, matched.id, recordedBy, opts?.notes);
  return { action: 'clocked_in', staff: matched, record };
}

export function getMyAttendance(
  db: Database.Database,
  userId: string,
): { open_shift: AttendanceRecord | null; records: AttendanceRecord[] } {
  const openShift = getOpenAttendance(db, userId);
  const records = db
    .prepare(
      `SELECT sa.*, u.name AS user_name, u.role AS user_role
       FROM staff_attendance sa
       JOIN users u ON u.id = sa.user_id
       WHERE sa.user_id = ?
       ORDER BY sa.clock_in_at DESC
       LIMIT 60`,
    )
    .all(userId) as AttendanceRecord[];
  return { open_shift: openShift, records };
}

export function listTeamAttendance(
  db: Database.Database,
  filters: { from?: string; to?: string; userId?: string },
): {
  records: AttendanceRecord[];
  summary: Array<{
    user_id: string;
    user_name: string;
    user_role: string;
    total_shifts: number;
    open_shifts: number;
    total_worked_minutes: number;
    total_break_minutes: number;
  }>;
} {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.from) {
    clauses.push('sa.business_date >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    clauses.push('sa.business_date <= ?');
    params.push(filters.to);
  }
  if (filters.userId) {
    clauses.push('sa.user_id = ?');
    params.push(filters.userId);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const records = db
    .prepare(
      `SELECT sa.*, u.name AS user_name, u.role AS user_role
       FROM staff_attendance sa
       JOIN users u ON u.id = sa.user_id
       ${where}
       ORDER BY sa.clock_in_at DESC
       LIMIT 500`,
    )
    .all(...params) as AttendanceRecord[];

  const summaryMap = new Map<
    string,
    {
      user_id: string;
      user_name: string;
      user_role: string;
      total_shifts: number;
      open_shifts: number;
      total_worked_minutes: number;
      total_break_minutes: number;
    }
  >();
  for (const r of records) {
    const existing = summaryMap.get(r.user_id) ?? {
      user_id: r.user_id,
      user_name: r.user_name || 'Staff',
      user_role: r.user_role || '',
      total_shifts: 0,
      open_shifts: 0,
      total_worked_minutes: 0,
      total_break_minutes: 0,
    };
    existing.total_shifts += 1;
    if (r.status === 'clocked_in') existing.open_shifts += 1;
    existing.total_worked_minutes += r.worked_minutes ?? 0;
    existing.total_break_minutes += r.break_minutes ?? 0;
    summaryMap.set(r.user_id, existing);
  }

  return {
    records,
    summary: Array.from(summaryMap.values()).sort((a, b) =>
      a.user_name.localeCompare(b.user_name),
    ),
  };
}

export function updateAttendanceRecord(
  db: Database.Database,
  id: string,
  patch: { breakMinutes?: unknown; notes?: unknown; clockOutNow?: boolean },
  actorId: string,
): AttendanceRecord {
  const existing = db.prepare('SELECT * FROM staff_attendance WHERE id = ?').get(id) as
    | AttendanceRecord
    | undefined;
  if (!existing) {
    throw new AttendanceError(404, 'Attendance record not found');
  }

  const ts = now();
  const breakMinutes =
    patch.breakMinutes !== undefined
      ? normalizeBreakMinutes(patch.breakMinutes)
      : existing.break_minutes;
  const notes = patch.notes !== undefined ? sanitizeNotes(patch.notes) : existing.notes;
  let clockOutAt = existing.clock_out_at;
  let status = existing.status;
  let workedMinutes = existing.worked_minutes;

  if (patch.clockOutNow && existing.status === 'clocked_in') {
    clockOutAt = ts;
    status = 'clocked_out';
  }
  if (clockOutAt) {
    workedMinutes = computeWorkedMinutes(existing.clock_in_at, clockOutAt, breakMinutes);
  }

  db.prepare(
    `UPDATE staff_attendance
     SET clock_out_at = ?, break_minutes = ?, worked_minutes = ?, status = ?, notes = ?, recorded_by = ?, updated_at = ?
     WHERE id = ?`,
  ).run(clockOutAt, breakMinutes, workedMinutes, status, notes, actorId, ts, id);

  return db
    .prepare(
      `SELECT sa.*, u.name AS user_name, u.role AS user_role
       FROM staff_attendance sa
       JOIN users u ON u.id = sa.user_id
       WHERE sa.id = ?`,
    )
    .get(id) as AttendanceRecord;
}
