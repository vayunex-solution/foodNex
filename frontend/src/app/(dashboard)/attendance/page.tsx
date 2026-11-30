'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import toast from 'react-hot-toast';
import {
  Clock,
  LogIn,
  LogOut,
  KeyRound,
  Download,
  RefreshCw,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth';
import { tenantCan } from '@/lib/permissions';

interface AttendanceRecord {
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
}

interface TeamSummaryRow {
  user_id: string;
  user_name: string;
  user_role: string;
  total_shifts: number;
  open_shifts: number;
  total_worked_minutes: number;
  total_break_minutes: number;
}

function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
}

function formatLocalDateTime(ts: string | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts.includes('T') ? ts : `${ts.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString();
}

function todayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function extractApiError(err: unknown, fallback: string): string {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: unknown } } }).response;
    if (typeof resp?.data?.error === 'string' && resp.data.error) {
      return resp.data.error;
    }
  }
  return fallback;
}

function sevenDaysAgoYmd(): string {
  const d = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function AttendancePage() {
  const { user, currentTenant } = useAuthStore();
  const canUsePos = tenantCan(currentTenant, 'pos.use');
  const canViewTeam = tenantCan(currentTenant, 'staff.view');
  const canManageTeam = tenantCan(currentTenant, 'staff.operational.manage');

  const [openShift, setOpenShift] = useState<AttendanceRecord | null>(null);
  const [myRecords, setMyRecords] = useState<AttendanceRecord[]>([]);
  const [loadingMe, setLoadingMe] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const [shiftNotes, setShiftNotes] = useState('');
  const [breakMinutes, setBreakMinutes] = useState('0');
  const [elapsedNow, setElapsedNow] = useState(() => Date.now());

  const [pinInput, setPinInput] = useState('');
  const [pinBreakMinutes, setPinBreakMinutes] = useState('0');
  const [pinLoading, setPinLoading] = useState(false);
  const [lastPinResult, setLastPinResult] = useState<string | null>(null);

  const [fromDate, setFromDate] = useState(sevenDaysAgoYmd);
  const [toDate, setToDate] = useState(todayYmd);
  const [teamRecords, setTeamRecords] = useState<AttendanceRecord[]>([]);
  const [teamSummary, setTeamSummary] = useState<TeamSummaryRow[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [editBreak, setEditBreak] = useState('0');
  const [editNotes, setEditNotes] = useState('');
  const [editClockOutNow, setEditClockOutNow] = useState(false);

  const loadMine = useCallback(async () => {
    try {
      const { data } = await api.get('/attendance/me');
      setOpenShift(data.open_shift || null);
      setMyRecords(data.records || []);
    } catch {
      toast.error('Failed to load your attendance');
    } finally {
      setLoadingMe(false);
    }
  }, []);

  const loadTeam = useCallback(async () => {
    if (!canViewTeam) return;
    try {
      const { data } = await api.get('/attendance', {
        params: { from: fromDate, to: toDate },
      });
      setTeamRecords(data.records || []);
      setTeamSummary(data.summary || []);
    } catch {
      toast.error('Failed to load team attendance');
    } finally {
      setTeamLoading(false);
    }
  }, [canViewTeam, fromDate, toDate]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMine();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadMine]);

  useEffect(() => {
    if (!canViewTeam) return;
    const timer = window.setTimeout(() => {
      void loadTeam();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [canViewTeam, loadTeam]);

  useEffect(() => {
    if (!openShift) return;
    const t = window.setInterval(() => setElapsedNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [openShift]);

  const liveElapsedMinutes = useMemo(() => {
    if (!openShift) return 0;
    const raw = openShift.clock_in_at;
    const startMs = new Date(raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`).getTime();
    if (!Number.isFinite(startMs)) return 0;
    return Math.max(0, Math.floor((elapsedNow - startMs) / 60_000));
  }, [openShift, elapsedNow]);

  const handleClockIn = async () => {
    setActionLoading(true);
    try {
      await api.post('/attendance/clock-in', {
        notes: shiftNotes.trim() || undefined,
      });
      toast.success('Clocked in');
      setShiftNotes('');
      await Promise.all([loadMine(), loadTeam()]);
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Clock-in failed'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleClockOut = async () => {
    setActionLoading(true);
    try {
      await api.post('/attendance/clock-out', {
        break_minutes: Number(breakMinutes || '0'),
        notes: shiftNotes.trim() || undefined,
      });
      toast.success('Clocked out');
      setShiftNotes('');
      setBreakMinutes('0');
      await Promise.all([loadMine(), loadTeam()]);
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Clock-out failed'));
    } finally {
      setActionLoading(false);
    }
  };

  const handlePinPunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setPinLoading(true);
    setLastPinResult(null);
    try {
      const { data } = await api.post('/attendance/pin-clock', {
        pin: pinInput.trim(),
        break_minutes: Number(pinBreakMinutes || '0'),
      });
      const verb = data.action === 'clocked_in' ? 'Clocked IN' : 'Clocked OUT';
      const msg = `${data.staff?.name || 'Staff'} — ${verb}`;
      setLastPinResult(msg);
      toast.success(msg);
      setPinInput('');
      setPinBreakMinutes('0');
      await Promise.all([loadMine(), loadTeam()]);
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Invalid PIN or punch failed'));
    } finally {
      setPinLoading(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingRecord) return;
    try {
      await api.patch(`/attendance/${editingRecord.id}`, {
        break_minutes: Number(editBreak || '0'),
        notes: editNotes.trim() || null,
        ...(editClockOutNow && editingRecord.status === 'clocked_in'
          ? { clock_out_now: true }
          : {}),
      });
      toast.success('Attendance updated');
      setEditingRecord(null);
      await Promise.all([loadMine(), loadTeam()]);
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Failed to update attendance'));
    }
  };

  const exportCsv = () => {
    const header = [
      'Staff',
      'Role',
      'Business Date',
      'Clock In',
      'Clock Out',
      'Break (min)',
      'Worked (min)',
      'Status',
      'Notes',
    ];
    const escapeCell = (val: unknown) => {
      const s = String(val ?? '');
      return `"${s.replaceAll('"', '""')}"`;
    };
    const rows = teamRecords.map((r) =>
      [
        r.user_name || '',
        r.user_role || '',
        r.business_date,
        r.clock_in_at,
        r.clock_out_at || '',
        r.break_minutes,
        r.worked_minutes ?? '',
        r.status,
        r.notes || '',
      ]
        .map(escapeCell)
        .join(','),
    );
    const csv = [header.map(escapeCell).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance_${fromDate}_to_${toDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Staff Attendance</h1>
          <p className="text-sm text-muted-foreground">
            Track shift clock-in/clock-out, break durations, and PIN counter punches.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void loadMine();
            void loadTeam();
          }}
        >
          <RefreshCw size={14} className="me-1.5" /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* My Shift Card */}
        <section className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="size-5 text-brand" />
              <h2 className="text-lg font-semibold text-foreground">
                My Shift ({user?.name || 'Staff'})
              </h2>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                openShift
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {openShift ? 'On Duty' : 'Off Duty'}
            </span>
          </div>

          {loadingMe ? (
            <p className="text-sm text-muted-foreground">Loading shift status...</p>
          ) : openShift ? (
            <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Clocked in at</span>
                <span className="font-medium text-foreground">
                  {formatLocalDateTime(openShift.clock_in_at)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Elapsed duration</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                  {formatDuration(liveElapsedMinutes)}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Break Minutes
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={720}
                    value={breakMinutes}
                    onChange={(e) => setBreakMinutes(e.target.value)}
                    className="w-full rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Shift Notes
                  </label>
                  <input
                    type="text"
                    value={shiftNotes}
                    onChange={(e) => setShiftNotes(e.target.value)}
                    placeholder="Optional notes"
                    className="w-full rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground"
                  />
                </div>
              </div>
              <Button
                variant="destructive"
                className="w-full"
                onClick={handleClockOut}
                disabled={actionLoading}
              >
                <LogOut size={16} className="me-1.5" />
                {actionLoading ? 'Clocking Out...' : 'Clock Out'}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Shift Notes (optional)
                </label>
                <input
                  type="text"
                  value={shiftNotes}
                  onChange={(e) => setShiftNotes(e.target.value)}
                  placeholder="Opening shift / counter station"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <Button className="w-full" onClick={handleClockIn} disabled={actionLoading}>
                <LogIn size={16} className="me-1.5" />
                {actionLoading ? 'Clocking In...' : 'Clock In Now'}
              </Button>
            </div>
          )}
        </section>

        {/* Shared Counter PIN Punch Card */}
        {canUsePos && (
          <section className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="size-5 text-brand" />
              <h2 className="text-lg font-semibold text-foreground">Shared Counter PIN Punch</h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Staff can enter their personal POS PIN here to toggle Clock In / Clock Out on a shared
              terminal.
            </p>
            <form onSubmit={handlePinPunch} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Staff PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="Enter 4-6 digit PIN"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm tracking-widest text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Break Min (on clock-out)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={720}
                    value={pinBreakMinutes}
                    onChange={(e) => setPinBreakMinutes(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>
              <Button type="submit" variant="outline" className="w-full" disabled={pinLoading}>
                {pinLoading ? 'Processing PIN...' : 'Punch In / Out by PIN'}
              </Button>
            </form>
            {lastPinResult && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 size={16} />
                <span>{lastPinResult}</span>
              </div>
            )}
          </section>
        )}
      </div>

      {/* My Recent Shifts */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h2 className="text-base font-semibold text-foreground">My Recent Shifts</h2>
        {myRecords.length === 0 ? (
          <p className="text-sm text-muted-foreground">No shifts recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-start text-xs text-muted-foreground">
                  <th className="py-2 pe-3 font-medium">Date</th>
                  <th className="py-2 pe-3 font-medium">Clock In</th>
                  <th className="py-2 pe-3 font-medium">Clock Out</th>
                  <th className="py-2 pe-3 font-medium">Break</th>
                  <th className="py-2 pe-3 font-medium">Worked</th>
                  <th className="py-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {myRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pe-3 font-medium">{r.business_date}</td>
                    <td className="py-2 pe-3">{formatLocalDateTime(r.clock_in_at)}</td>
                    <td className="py-2 pe-3">{formatLocalDateTime(r.clock_out_at)}</td>
                    <td className="py-2 pe-3">{r.break_minutes}m</td>
                    <td className="py-2 pe-3 font-medium">
                      {r.status === 'clocked_in'
                        ? 'Active'
                        : formatDuration(r.worked_minutes)}
                    </td>
                    <td className="py-2 text-muted-foreground">{r.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Team Register & Manager Controls */}
      {canViewTeam && (
        <section className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="size-5 text-brand" />
              <h2 className="text-lg font-semibold text-foreground">Team Attendance Register</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground"
              />
              <Button variant="outline" size="sm" onClick={exportCsv} disabled={teamRecords.length === 0}>
                <Download size={14} className="me-1.5" /> CSV
              </Button>
            </div>
          </div>

          {teamSummary.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {teamSummary.map((s) => (
                <div key={s.user_id} className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-foreground">{s.user_name}</span>
                    <span className="text-xs uppercase text-muted-foreground">{s.user_role}</span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {s.total_shifts} shifts · {formatDuration(s.total_worked_minutes)} worked
                    {s.open_shifts > 0 && (
                      <span className="ms-1.5 font-medium text-emerald-600">
                        ({s.open_shifts} active)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {teamLoading ? (
            <p className="text-sm text-muted-foreground">Loading team logs...</p>
          ) : teamRecords.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No attendance records for selected date range.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-start text-xs text-muted-foreground">
                    <th className="py-2 pe-3 font-medium">Staff</th>
                    <th className="py-2 pe-3 font-medium">Date</th>
                    <th className="py-2 pe-3 font-medium">Clock In</th>
                    <th className="py-2 pe-3 font-medium">Clock Out</th>
                    <th className="py-2 pe-3 font-medium">Break</th>
                    <th className="py-2 pe-3 font-medium">Worked</th>
                    <th className="py-2 pe-3 font-medium">Status</th>
                    {canManageTeam && <th className="py-2 font-medium text-end">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {teamRecords.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pe-3 font-medium">
                        {r.user_name || r.user_id}{' '}
                        <span className="text-xs text-muted-foreground">({r.user_role})</span>
                      </td>
                      <td className="py-2 pe-3">{r.business_date}</td>
                      <td className="py-2 pe-3">{formatLocalDateTime(r.clock_in_at)}</td>
                      <td className="py-2 pe-3">{formatLocalDateTime(r.clock_out_at)}</td>
                      <td className="py-2 pe-3">{r.break_minutes}m</td>
                      <td className="py-2 pe-3 font-medium">{formatDuration(r.worked_minutes)}</td>
                      <td className="py-2 pe-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            r.status === 'clocked_in'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {r.status === 'clocked_in' ? 'On Duty' : 'Completed'}
                        </span>
                      </td>
                      {canManageTeam && (
                        <td className="py-2 text-end">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingRecord(r);
                              setEditBreak(String(r.break_minutes ?? 0));
                              setEditNotes(r.notes || '');
                              setEditClockOutNow(false);
                            }}
                          >
                            Adjust
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {editingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 space-y-4">
            <h3 className="text-lg font-bold text-foreground">
              Adjust Shift — {editingRecord.user_name}
            </h3>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Break Minutes
              </label>
              <input
                type="number"
                min={0}
                max={720}
                value={editBreak}
                onChange={(e) => setEditBreak(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Notes</label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </div>
            {editingRecord.status === 'clocked_in' && (
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={editClockOutNow}
                  onChange={(e) => setEditClockOutNow(e.target.checked)}
                />
                Force clock out now
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditingRecord(null)}>
                Cancel
              </Button>
              <Button onClick={handleSaveEdit}>Save Changes</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
