'use client';

import { useEffect, useRef, useState } from 'react';
import { ShieldAlert, CheckCircle2, X } from 'lucide-react';
import api from '@/lib/api';

const REPEAT_THRESHOLD = 3;
const WINDOW_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 30 * 60 * 1000;

interface ErrorEntry {
  timestamps: number[];
  reportedAt: number;
}

interface ReportPopupState {
  module: string;
  message: string;
  count: number;
  sentToAdmin: boolean;
}

export default function AutoErrorReporter() {
  const trackerRef = useRef<Map<string, ErrorEntry>>(new Map());
  const [popup, setPopup] = useState<ReportPopupState | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const recordError = (mod: string, rawMessage: string) => {
      const msg = String(rawMessage || 'Unexpected error').trim().slice(0, 240);
      if (!msg || msg.includes('Network Error') || msg.includes('ECONNABORTED')) return;
      const key = `${mod}::${msg}`;
      const nowMs = Date.now();
      const prev = trackerRef.current.get(key) || { timestamps: [], reportedAt: 0 };
      const recent = prev.timestamps.filter((t) => nowMs - t <= WINDOW_MS);
      recent.push(nowMs);
      prev.timestamps = recent;
      trackerRef.current.set(key, prev);

      if (recent.length >= REPEAT_THRESHOLD && nowMs - prev.reportedAt >= COOLDOWN_MS) {
        prev.reportedAt = nowMs;
        trackerRef.current.set(key, prev);
        void api
          .post('/license/report-error', {
            module: mod,
            error_message: msg,
            count: recent.length,
          })
          .then((res) => {
            setPopup({
              module: mod,
              message: msg,
              count: recent.length,
              sentToAdmin: Boolean(res.data?.sent_to_admin),
            });
          })
          .catch(() => {
            setPopup({
              module: mod,
              message: msg,
              count: recent.length,
              sentToAdmin: false,
            });
          });
      }
    };

    const onError = (event: ErrorEvent) => {
      recordError('ui_runtime', event.message || event.error?.message || 'Runtime error');
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg =
        reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
      if (msg) recordError('ui_promise', msg);
    };

    const onApiError = (event: Event) => {
      const detail = (event as CustomEvent<{ module?: string; message?: string }>).detail;
      if (!detail?.message) return;
      recordError(detail.module || 'api_5xx', detail.message);
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('foodnex:api-error', onApiError);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('foodnex:api-error', onApiError);
    };
  }, []);

  if (!popup) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[9998] w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-amber-300/80 bg-card p-4 shadow-xl dark:border-amber-800">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {popup.sentToAdmin ? (
            <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
          ) : (
            <ShieldAlert className="size-4 text-amber-600 shrink-0" />
          )}
          <span>
            {popup.sentToAdmin ? 'Report Sent to Vayunex' : 'Repeated Issue Detected'}
          </span>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={() => setPopup(null)}
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">
        {popup.sentToAdmin
          ? `This issue happened ${popup.count} times. A diagnostic report has been automatically sent to Vayunex Support so we can fix it in the next update.`
          : `This issue happened ${popup.count} times. It has been logged locally (connect internet or configure license server to auto-send to Vayunex).`}
      </p>
      <div className="mt-2 rounded-md bg-muted px-2.5 py-1.5 font-mono text-[11px] text-foreground break-words">
        {popup.module}: {popup.message}
      </div>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={() => setPopup(null)}
          className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
        >
          OK
        </button>
      </div>
    </div>
  );
}
