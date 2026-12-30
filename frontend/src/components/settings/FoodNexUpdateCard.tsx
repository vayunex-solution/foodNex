'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, RefreshCw, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';

export interface FoodNexUpdateInfo {
  ok: boolean;
  offline?: boolean;
  current_version: string;
  latest_version: string;
  has_update: boolean;
  channel?: string;
  sha256?: string | null;
  released_at?: string | null;
  download_url: string;
  installer_url?: string | null;
  changelog: string[];
}

export function FoodNexUpdateCard() {
  const [info, setInfo] = useState<FoodNexUpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [dlState, setDlState] = useState<{ status: string; percent: number; error?: string | null } | null>(null);

  const checkUpdate = useCallback(async (manual = false) => {
    setChecking(true);
    try {
      const res = await api.get<FoodNexUpdateInfo>('/license/check-update');
      setInfo(res.data);
      if (manual) {
        if (res.data.offline) {
          toast.error('Cannot reach foodnex.vayunexsolution.com (offline)');
        } else if (res.data.has_update) {
          toast.success(`New update v${res.data.latest_version} available!`);
        } else {
          toast.success(`You are on the latest FoodNex v${res.data.current_version}`);
        }
      }
    } catch {
      if (manual) toast.error('Could not check website for updates');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .get<FoodNexUpdateInfo>('/license/check-update')
      .then((res) => {
        if (!cancelled) setInfo(res.data);
      })
      .catch(() => {
        // Ignore offline errors on initial mount
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const startBackgroundDownload = async () => {
    if (!info?.download_url) return;
    try {
      await api.post('/license/download-update', {
        download_url: info.download_url,
        version: info.latest_version,
        expected_sha256: info.sha256 || undefined,
      });
      setDlState({ status: 'downloading', percent: 1 });
      const timer = setInterval(async () => {
        try {
          const st = await api.get<{ status: string; percent: number; error?: string | null }>(
            '/license/download-update/status',
          );
          setDlState(st.data);
          if (st.data.status === 'ready' || st.data.status === 'error') {
            clearInterval(timer);
            if (st.data.status === 'ready') toast.success('Update verified & ready to install!');
            if (st.data.status === 'error') toast.error(st.data.error || 'Download failed');
          }
        } catch {
          clearInterval(timer);
        }
      }, 800);
    } catch {
      toast.error('Could not start background download');
    }
  };

  const launchInstall = async () => {
    try {
      await api.post('/license/install-update');
      toast.success('Database backed up & installer launched!');
    } catch {
      toast.error('Could not launch installer');
    }
  };

  const downloadUrl = info?.download_url || 'https://foodnex.vayunexsolution.com/download/';

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-brand" />
            <h3 className="text-base font-semibold text-foreground">
              FoodNex Official Website Updates
            </h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Check for new FoodNex releases, view release notes, and download the latest Windows
            installer directly from{' '}
            <span className="font-medium text-foreground">foodnex.vayunexsolution.com</span>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={checking}
            onClick={() => void checkUpdate(true)}
          >
            <RefreshCw className={`h-3.5 w-3.5 me-1.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking...' : 'Check Website'}
          </Button>
          <a
            href={downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition-opacity"
          >
            <Download className="h-3.5 w-3.5" />
            {info?.has_update ? `Download v${info.latest_version}` : 'Open Update Page'}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {info && (
        <div className="rounded-lg border border-border/80 bg-muted/30 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3">
              <span className="text-muted-foreground">
                Installed: <strong className="text-foreground">v{info.current_version}</strong>
              </span>
              <span className="text-muted-foreground">
                Latest Online: <strong className="text-foreground">v{info.latest_version}</strong>
              </span>
              {info.channel && (
                <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase">
                  {info.channel}
                </span>
              )}
            </div>
            {info.has_update ? (
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  New Update Available!
                </span>
                {dlState?.status === 'ready' ? (
                  <Button type="button" size="sm" onClick={() => void launchInstall()}>
                    Backup DB &amp; Install Now
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={dlState?.status === 'downloading'}
                    onClick={() => void startBackgroundDownload()}
                  >
                    {dlState?.status === 'downloading'
                      ? `Downloading ${dlState.percent}%`
                      : 'Download in Background'}
                  </Button>
                )}
              </div>
            ) : info.offline ? (
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-700 dark:text-amber-400">
                Offline (Check when online)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Up to date
              </span>
            )}
          </div>

          {info.changelog && info.changelog.length > 0 && (
            <div className="pt-1 border-t border-border/60 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                What&apos;s New {info.released_at ? `(${info.released_at})` : ''}
              </p>
              <ul className="space-y-1 text-xs text-foreground">
                {info.changelog.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="text-brand mt-0.5">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
