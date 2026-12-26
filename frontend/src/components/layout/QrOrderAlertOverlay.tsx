'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, BellRing, Check, Clock, Volume2, VolumeX, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import api from '@/lib/api';
import { useAuthStore } from '@/store/auth';

interface IncomingQrAlert {
  order_id: string;
  order_number: string;
  table_number: string;
  location_type?: 'table' | 'room' | 'office';
  floor?: string | null;
  item_count: number;
  total: number;
}

interface IncomingWaiterCall {
  id: string;
  table_id: string;
  table_number: string;
  location_type?: 'table' | 'room' | 'office';
  reason: string;
  guest_name: string;
  created_at: string;
}

interface OverdueOrder {
  id: string;
  order_number: string;
  table_number: string;
  location_type?: 'table' | 'room' | 'office';
  floor?: string | null;
  overdue_minutes: number;
}

function formatLocationLabel(
  tableNumber: string,
  locationType?: 'table' | 'room' | 'office' | string,
  floor?: string | null,
  fallback = 'Counter',
): string {
  if (!tableNumber) return fallback;
  const prefix = locationType === 'room' ? 'Room' : locationType === 'office' ? 'Office' : 'Table';
  if ((locationType === 'room' || locationType === 'office') && floor) {
    return `${prefix} ${tableNumber} (${floor})`;
  }
  return `${prefix} ${tableNumber}`;
}

function parseUtcMs(value: unknown): number {
  if (!value) return NaN;
  const raw = String(value).trim();
  if (!raw) return NaN;
  const hasZone = /Z$|[+-]\d{2}:?\d{2}$/i.test(raw);
  const iso = raw.includes('T') ? raw : raw.replace(' ', 'T');
  return Date.parse(hasZone ? iso : `${iso}Z`);
}

function playOrderChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5 chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.18, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.36);
    });
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

function speakAnnouncement(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.98;
    utterance.pitch = 1.05;
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors
  }
}

export default function QrOrderAlertOverlay() {
  const router = useRouter();
  const token = useAuthStore((s) => s.token);
  const [muted, setMuted] = useState(false);
  const [alerts, setAlerts] = useState<IncomingQrAlert[]>([]);
  const [prepMinutesByOrder, setPrepMinutesByOrder] = useState<Record<string, number>>({});
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [waiterCalls, setWaiterCalls] = useState<IncomingWaiterCall[]>([]);
  const [resolvingCallId, setResolvingCallId] = useState<string | null>(null);
  const [overdueOrders, setOverdueOrders] = useState<OverdueOrder[]>([]);

  const seenQrOrderIdsRef = useRef<Set<string>>(new Set());
  const seenWaiterCallIdsRef = useRef<Set<string>>(new Set());
  const announcedOverdueIdsRef = useRef<Set<string>>(new Set());
  const announcedAutoCancelIdsRef = useRef<Set<string>>(new Set());
  const mutedRef = useRef(muted);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // Repeat bell + voice every 6 seconds until staff accepts, dismisses, or mutes
  useEffect(() => {
    if (alerts.length === 0 || muted) {
      if (alerts.length === 0 && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
      return;
    }
    const repeatTimer = window.setInterval(() => {
      playOrderChime();
      const allLabels = alerts
        .map((a) => formatLocationLabel(a.table_number, a.location_type, a.floor, 'counter'))
        .join(', ');
      speakAnnouncement(
        `Order waiting from ${allLabels}. ${alerts.length} ${
          alerts.length === 1 ? 'order' : 'orders'
        } pending.`,
      );
    }, 6_000);
    return () => window.clearInterval(repeatTimer);
  }, [alerts, muted]);

  const triggerWaiterCall = useCallback((call: IncomingWaiterCall) => {
    setWaiterCalls((prev) => [call, ...prev.filter((c) => c.id !== call.id)]);
    if (seenWaiterCallIdsRef.current.has(call.id)) return;
    seenWaiterCallIdsRef.current.add(call.id);
    if (!mutedRef.current) {
      playOrderChime();
      const loc = formatLocationLabel(call.table_number, call.location_type, null, 'table');
      speakAnnouncement(`Waiter requested at ${loc}. ${call.reason || ''}`);
    }
  }, []);

  const triggerAlert = useCallback((incoming: IncomingQrAlert) => {
    if (seenQrOrderIdsRef.current.has(incoming.order_id)) return;
    seenQrOrderIdsRef.current.add(incoming.order_id);

    setAlerts((prev) => [incoming, ...prev.filter((a) => a.order_id !== incoming.order_id)]);
    setPrepMinutesByOrder((prev) => ({
      ...prev,
      [incoming.order_id]: prev[incoming.order_id] ?? 15,
    }));

    if (!mutedRef.current) {
      playOrderChime();
      const locationLabel = formatLocationLabel(
        incoming.table_number,
        incoming.location_type,
        incoming.floor,
        'counter',
      );
      speakAnnouncement(
        `New order received from ${locationLabel}. ${incoming.item_count} ${
          incoming.item_count === 1 ? 'item' : 'items'
        }.`,
      );
    }
  }, []);

  // Poll pending/preparing orders for both QR fallback alerts and overdue prep timers
  const checkOrders = useCallback(async () => {
    if (!token) return;
    try {
      const res = await api.get('/orders?limit=40');
      const orders: Array<Record<string, unknown>> = Array.isArray(res.data?.orders)
        ? res.data.orders
        : Array.isArray(res.data)
          ? res.data
          : [];

      const nowMs = Date.now();
      const nextOverdue: OverdueOrder[] = [];
      const pendingQrIds = new Set<string>();
      const cancelledQrOrders = new Map<
        string,
        { order_number: string; label: string; reason: string }
      >();

      for (const order of orders) {
        const oid = String(order.id);
        const status = String(order.status || '');
        const source = String(order.order_source || '');
        const nestedTable = order.table as
          | { number?: unknown; location_type?: unknown; floor?: unknown }
          | undefined;
        const tableNum = String(order.table_number || nestedTable?.number || '');
        const rawLocType = nestedTable?.location_type ?? order.location_type;
        const locationType: 'table' | 'room' | 'office' =
          rawLocType === 'room' ? 'room' : rawLocType === 'office' ? 'office' : 'table';
        const floor =
          typeof nestedTable?.floor === 'string'
            ? nestedTable.floor
            : typeof order.floor === 'string'
              ? order.floor
              : null;

        if (status === 'pending' && (source === 'qr_order' || source === 'qr_cloud')) {
          pendingQrIds.add(oid);
          if (!seenQrOrderIdsRef.current.has(oid)) {
            triggerAlert({
              order_id: oid,
              order_number: String(order.order_number || ''),
              table_number: tableNum,
              location_type: locationType,
              floor,
              item_count: Array.isArray(order.items) ? order.items.length : 1,
              total: Number(order.total || 0),
            });
          }
        } else if (status === 'cancelled' && (source === 'qr_order' || source === 'qr_cloud')) {
          const reason = String(order.cancellation_reason || '').trim();
          if (reason) {
            cancelledQrOrders.set(oid, {
              order_number: String(order.order_number || ''),
              label: formatLocationLabel(tableNum, locationType, floor, 'QR'),
              reason,
            });
          }
        }

        const prepMins = Number(order.estimated_prep_minutes);
        const acceptedAt = parseUtcMs(order.accepted_at);
        if (
          Number.isFinite(prepMins) &&
          prepMins > 0 &&
          Number.isFinite(acceptedAt) &&
          !['ready', 'served', 'completed', 'cancelled'].includes(status)
        ) {
          const dueMs = acceptedAt + prepMins * 60_000;
          if (nowMs > dueMs) {
            const overdueMins = Math.max(1, Math.floor((nowMs - dueMs) / 60_000));
            nextOverdue.push({
              id: oid,
              order_number: String(order.order_number || ''),
              table_number: tableNum,
              location_type: locationType,
              floor,
              overdue_minutes: overdueMins,
            });
            if (!announcedOverdueIdsRef.current.has(oid)) {
              announcedOverdueIdsRef.current.add(oid);
              if (!mutedRef.current) {
                playOrderChime();
                const overdueLoc = formatLocationLabel(tableNum, locationType, floor, '');
                speakAnnouncement(
                  `Attention! Order ${order.order_number || ''} ${
                    overdueLoc ? `for ${overdueLoc}` : ''
                  } is overdue.`,
                );
              }
            }
          }
        }
      }

      setOverdueOrders(nextOverdue);
      setAlerts((prev) => {
        const remaining: IncomingQrAlert[] = [];
        for (const a of prev) {
          if (pendingQrIds.has(a.order_id)) {
            remaining.push(a);
          } else {
            const cancelledInfo = cancelledQrOrders.get(a.order_id);
            if (cancelledInfo && !announcedAutoCancelIdsRef.current.has(a.order_id)) {
              announcedAutoCancelIdsRef.current.add(a.order_id);
              toast.error(
                `Order #${cancelledInfo.order_number} (${cancelledInfo.label}) cancelled — ${cancelledInfo.reason}`,
                { duration: 7000 },
              );
            }
          }
        }
        return remaining;
      });

      // Also poll pending QR waiter calls as a fallback to WebSocket
      const wcRes = await api.get('/public/qr-order/waiter-calls').catch(() => null);
      const pendingCalls = Array.isArray(wcRes?.data?.calls)
        ? (wcRes.data.calls as IncomingWaiterCall[])
        : [];
      for (const c of pendingCalls) {
        triggerWaiterCall(c);
      }
      setWaiterCalls((prev) =>
        prev.filter((p) => pendingCalls.some((c) => c.id === p.id)),
      );
    } catch {
      // Ignore transient poll errors
    }
  }, [token, triggerAlert, triggerWaiterCall]);

  useEffect(() => {
    if (!token) return;
    const initTimer = window.setTimeout(() => void checkOrders(), 0);
    const timer = window.setInterval(() => void checkOrders(), 8_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [token, checkOrders]);

  // Real-time WebSocket listener for instant QR order alerts
  useEffect(() => {
    if (typeof window === 'undefined' || !token) return;
    let ws: WebSocket | null = null;
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${protocol}//${window.location.host}/kds`);
        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: 'auth', token }));
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data || '{}')) as {
              type?: string;
              order_id?: string | number;
              order_number?: string;
              table_number?: string;
              location_type?: 'table' | 'room' | 'office';
              floor?: string | null;
              item_count?: number;
              total?: number;
            };
            if (msg.type === 'qr_order_received' && msg.order_id !== undefined) {
              triggerAlert({
                order_id: String(msg.order_id),
                order_number: String(msg.order_number || ''),
                table_number: String(msg.table_number || ''),
                location_type:
                  msg.location_type === 'room'
                    ? 'room'
                    : msg.location_type === 'office'
                      ? 'office'
                      : 'table',
                floor: msg.floor || null,
                item_count: Number(msg.item_count || 1),
                total: Number(msg.total || 0),
              });
            } else if (msg.type === 'qr_waiter_call') {
              const wc = msg as unknown as IncomingWaiterCall;
              if (wc.id) triggerWaiterCall(wc);
            }
          } catch {
            // Ignore non-JSON frames
          }
        };
        ws.onclose = () => {
          if (!closedByCleanup) {
            reconnectTimer = window.setTimeout(connect, 5_000);
          }
        };
      } catch {
        // Ignore WS connection failures (poll fallback covers it)
      }
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [token, triggerAlert, triggerWaiterCall]);

  const handleAcceptPrep = async (orderId: string) => {
    const mins = Math.max(1, Math.min(180, Number(prepMinutesByOrder[orderId] || 15)));
    setAcceptingId(orderId);
    try {
      await api.post(`/orders/${encodeURIComponent(orderId)}/accept-prep`, { prep_minutes: mins });
      toast.success(`Order accepted · Ready in ${mins} min`);
      setAlerts((prev) => prev.filter((a) => a.order_id !== orderId));
      void checkOrders();
    } catch {
      toast.error('Failed to accept order');
    } finally {
      setAcceptingId(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setAcceptingId(orderId);
    try {
      await api.patch(`/orders/${encodeURIComponent(orderId)}/status`, {
        status: 'cancelled',
        reason: 'Cancelled from counter QR alert',
      });
      toast.success('Order cancelled');
      setAlerts((prev) => prev.filter((a) => a.order_id !== orderId));
      void checkOrders();
    } catch {
      toast.error('Failed to cancel order');
    } finally {
      setAcceptingId(null);
    }
  };

  const handleResolveWaiterCall = async (callId: string) => {
    setResolvingCallId(callId);
    try {
      await api.post(`/public/qr-order/waiter-calls/${encodeURIComponent(callId)}/resolve`);
      setWaiterCalls((prev) => prev.filter((c) => c.id !== callId));
      toast.success('Waiter call marked attended');
    } catch {
      toast.error('Failed to resolve waiter call');
    } finally {
      setResolvingCallId(null);
    }
  };

  if (alerts.length === 0 && waiterCalls.length === 0 && overdueOrders.length === 0) return null;

  return (
    <>
      {/* Overdue Orders Pill at top-right */}
      {overdueOrders.length > 0 && (
        <div className="fixed top-14 right-4 z-50 flex flex-col gap-2 max-w-xs">
          <button
            type="button"
            onClick={() => router.push('/orders')}
            className="flex items-center gap-2 rounded-xl border border-red-500/50 bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg animate-pulse hover:bg-red-700"
          >
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              {overdueOrders.length} Overdue {overdueOrders.length === 1 ? 'Order' : 'Orders'} (
              {overdueOrders
                .slice(0, 2)
                .map((o) => {
                  const tag = o.table_number
                    ? o.location_type === 'room'
                      ? `Room ${o.table_number}`
                      : o.location_type === 'office'
                        ? `Office ${o.table_number}`
                        : `Table ${o.table_number}`
                    : o.order_number;
                  return `${tag} +${o.overdue_minutes}m`;
                })
                .join(', ')}
              )
            </span>
          </button>
        </div>
      )}

      {/* Incoming Phone QR Order & Waiter Call Alerts at bottom-right */}
      {(alerts.length > 0 || waiterCalls.length > 0) && (
        <div className="fixed bottom-10 right-4 z-50 flex flex-col gap-3 w-88 max-w-[calc(100vw-2rem)] max-h-[85vh] overflow-y-auto">
          {waiterCalls.slice(0, 3).map((wc) => (
            <div
              key={wc.id}
              className="rounded-2xl border-2 border-amber-500 bg-card p-4 shadow-2xl space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex size-8 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 animate-bounce">
                    <BellRing className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-foreground">
                      {formatLocationLabel(wc.table_number, wc.location_type, null, 'Table')} · Call
                      Waiter!
                    </p>
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                      {wc.reason || 'Need assistance'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleResolveWaiterCall(wc.id)}
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                  aria-label="Dismiss waiter call"
                >
                  <X className="size-4" />
                </button>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={resolvingCallId === wc.id}
                onClick={() => void handleResolveWaiterCall(wc.id)}
                className="w-full bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
              >
                <Check className="size-4 me-1" />
                {resolvingCallId === wc.id ? 'Updating...' : 'Attended / Dismiss'}
              </Button>
            </div>
          ))}
          {alerts.slice(0, 6).map((alert) => {
            const mins = prepMinutesByOrder[alert.order_id] ?? 15;
            return (
              <div
                key={alert.order_id}
                className="rounded-2xl border-2 border-emerald-500 bg-card p-4 shadow-2xl space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex size-8 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 animate-bounce">
                      <BellRing className="size-4" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-foreground">
                        {formatLocationLabel(
                          alert.table_number,
                          alert.location_type,
                          alert.floor,
                          'QR',
                        )}{' '}
                        · New Order!
                      </p>
                      <p className="text-xs text-muted-foreground">
                        #{alert.order_number} · {alert.item_count}{' '}
                        {alert.item_count === 1 ? 'item' : 'items'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      title={muted ? 'Unmute voice alerts' : 'Mute voice alerts'}
                      className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                    >
                      {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAlerts((prev) => prev.filter((a) => a.order_id !== alert.order_id))
                      }
                      className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Clock className="size-3.5" />
                    <span>Set Prep / Waiting Time (minutes):</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[5, 10, 15, 20, 30].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setPrepMinutesByOrder((prev) => ({ ...prev, [alert.order_id]: m }))
                        }
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors ${
                          mins === m
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-background text-foreground border-border hover:bg-muted'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={mins}
                      onChange={(e) =>
                        setPrepMinutesByOrder((prev) => ({
                          ...prev,
                          [alert.order_id]: Number(e.target.value) || 1,
                        }))
                      }
                      className="w-14 rounded-lg border border-border bg-background px-2 py-1 text-xs text-center font-semibold"
                    />
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={acceptingId === alert.order_id}
                    onClick={() => void handleCancelOrder(alert.order_id)}
                    className="rounded-xl border-red-500/40 text-red-600 hover:bg-red-500/10 font-semibold"
                  >
                    <X className="size-4 me-1" />
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={acceptingId === alert.order_id}
                    onClick={() => void handleAcceptPrep(alert.order_id)}
                    className="flex-1 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-semibold"
                  >
                    <Check className="size-4 me-1.5" />
                    {acceptingId === alert.order_id
                      ? 'Working...'
                      : `Accept · ${mins}m`}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
