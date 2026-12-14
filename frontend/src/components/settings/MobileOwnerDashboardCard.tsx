'use client';

import { useState, useEffect } from 'react';
import { Smartphone, Lock, Copy, ExternalLink, QrCode, Save, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';

export function MobileOwnerDashboardCard() {
  const [enabled, setEnabled] = useState(false);
  const [password, setPassword] = useState('');
  const [mobileUrl, setMobileUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get('/settings').catch(() => ({ data: { settings: {} } })),
      api.get('/public/qr-order/mobile-qr').catch(() => ({ data: {} })),
    ])
      .then(([settingsRes, qrRes]) => {
        if (cancelled) return;
        const s = (settingsRes.data?.settings || {}) as Record<string, string>;
        setEnabled(s.mobile_owner_enabled === 'true');
        setPassword(s.mobile_owner_password || '');
        if (qrRes.data?.mobileUrl) setMobileUrl(qrRes.data.mobileUrl);
        if (qrRes.data?.qrDataUrl) setQrDataUrl(qrRes.data.qrDataUrl);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = async () => {
    if (enabled && password.trim().length < 4) {
      toast.error('Please enter a password (at least 4 characters)');
      return;
    }
    setSaving(true);
    try {
      await api.put('/settings/mobile_owner_enabled', { value: String(enabled) });
      await api.put('/settings/mobile_owner_password', { value: password.trim() });
      const syncRes = await api.post('/public/qr-order/sync-cloud').catch((err) => err?.response);
      const qrRes = await api.get('/public/qr-order/mobile-qr').catch(() => ({ data: {} }));
      if (qrRes.data?.mobileUrl) setMobileUrl(qrRes.data.mobileUrl);
      if (qrRes.data?.qrDataUrl) setQrDataUrl(qrRes.data.qrDataUrl);
      if (syncRes && syncRes.status >= 400) {
        toast.error(
          syncRes.data?.error || 'Saved locally, but Cloud Sync failed. Check QR Cloud settings.',
        );
      } else {
        toast.success('FoodNex Mobile Owner Dashboard saved & synced!');
      }
    } catch {
      toast.error('Failed to save Mobile Owner settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-setting-section="foodnex-mobile-owner"
      className="bg-card rounded-xl border border-border p-6 space-y-5"
    >
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2.5">
          <Smartphone size={20} className="text-brand shrink-0" />
          <div>
            <h2 className="font-semibold text-foreground">
              FoodNex Mobile — Live Owner Dashboard (URL + Password)
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Check live sales, today&apos;s orders, payment split, and occupied tables from your
              phone browser on 4G/5G — protected by your own password.
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="size-4 accent-primary cursor-pointer"
          />
          {enabled ? 'Enabled' : 'Disabled'}
        </label>
      </div>

      {!loading && (
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-5 items-start">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Home / Unlock Password (for Mobile Browser)
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 max-w-xs">
                  <Lock
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="e.g. 2580 or royal123"
                    className="w-full pl-8 pr-3 py-2 text-sm border rounded-lg bg-background"
                  />
                </div>
                <Button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="gap-1.5"
                >
                  {saving ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <Save size={14} />
                  )}
                  {saving ? 'Saving...' : 'Save & Sync'}
                </Button>
              </div>
            </div>

            {mobileUrl && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-muted-foreground">
                  Your Mobile App URL (Add to Home Screen on Phone)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-xs bg-muted px-2.5 py-1.5 rounded-lg border border-border break-all">
                    {mobileUrl}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard?.writeText(mobileUrl);
                      toast.success('Mobile URL copied!');
                    }}
                    className="gap-1"
                  >
                    <Copy size={13} /> Copy
                  </Button>
                  <a
                    href={mobileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline px-2 py-1"
                  >
                    <ExternalLink size={13} /> Open
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className="shrink-0 flex flex-col items-center gap-1.5">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="FoodNex Mobile Owner Dashboard QR"
                className="w-28 h-28 rounded-xl border border-border bg-white p-1.5"
              />
            ) : (
              <div className="w-28 h-28 rounded-xl border border-border flex items-center justify-center text-muted-foreground">
                <QrCode size={32} />
              </div>
            )}
            <span className="text-[11px] text-muted-foreground">Scan on Owner Phone</span>
          </div>
        </div>
      )}
    </div>
  );
}
