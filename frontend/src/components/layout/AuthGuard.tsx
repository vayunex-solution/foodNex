'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useAuthStore } from '@/store/auth';
import api from '@/lib/api';
import { showPrintLanguageLoadErrorsToast } from '@/lib/printer/warnings-toast';
import { tenantCan } from '@/lib/permissions';
import { clearStaleBodyPointerEvents, normalizePathname } from '@/lib/utils';
import type { Tenant } from '@/lib/types';

export const LANDING_PAGE_CANDIDATES = [
  ['pos.use', '/pos'],
  ['dashboard.view', '/dashboard'],
  ['orders.read', '/orders'],
  ['kitchen.use', '/kds'],
  ['tables.view', '/tables'],
  ['whatsapp.use', '/whatsapp'],
  ['catalog.manage', '/products'],
  ['inventory.view', '/inventory'],
  ['expenses.view', '/expenses'],
  ['customers.view', '/customers'],
  ['staff.view', '/staff'],
  ['settings.view', '/settings'],
  ['support.use', '/support'],
  ['printers.manage', '/print-test'],
] as const;

export function getLandingPage(tenant?: Tenant | null): string {
  return (
    LANDING_PAGE_CANDIDATES.find(([permission]) => tenantCan(tenant, permission))?.[1] ??
    '/auth/login'
  );
}

export function resolveSafeRedirect(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return null;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || trimmed[i] === '\\') {
      return null;
    }
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed, 'http://localhost');
  } catch {
    return null;
  }
  if (parsed.origin !== 'http://localhost') {
    return null;
  }
  const normalized = normalizePathname(parsed.pathname);
  if (
    !normalized.startsWith('/') ||
    normalized.startsWith('//') ||
    normalized.startsWith('/auth') ||
    normalized.startsWith('/setup')
  ) {
    return null;
  }
  return normalized;
}

const PUBLIC_PATHS = [
  '/kds',
  '/kds-standalone',
  '/server-standalone',
  '/customer-display',
  '/qr-order',
  '/privacy-policy',
  '/terms',
  '/about',
  '/trust',
  '/auth/login',
  '/auth/register',
  '/auth/recover',
  '/setup',
];

export const PAGE_PERMISSIONS = [
  ['/pos', 'pos.use'],
  ['/dashboard', 'dashboard.view'],
  ['/order-history-demo', 'dashboard.view'],
  ['/orders', 'orders.read'],
  ['/products', 'catalog.manage'],
  ['/addon-groups', 'catalog.manage'],
  ['/inventory', 'inventory.view'],
  ['/expenses', 'expenses.view'],
  ['/tables', 'tables.view'],
  ['/customers', 'customers.view'],
  ['/marketing', 'customers.view'],
  ['/whatsapp', 'whatsapp.use'],
  ['/support', 'support.use'],
  ['/print-test', 'printers.manage'],
] as const;

const SETUP_STATUS_MAX_RETRIES = 2;
const SETUP_STATUS_RETRY_DELAY_MS = 400;

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const t = useTranslations('common');
  const { user, currentTenant, loading, loadFromStorage, refreshAuthContext } = useAuthStore();
  const printLanguageLoadErrors = useAuthStore((s) => s.printLanguageLoadErrors);
  const router = useRouter();
  // Normalized once at the source so every comparison below (public paths,
  // page permissions, the /staff and /settings gates) agrees with dev mode —
  // see normalizePathname's doc comment for why this matters.
  const pathname = normalizePathname(usePathname());
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null); // null = still checking
  const [licenseState, setLicenseState] = useState<{
    license_status: string;
    license_plan: string;
    days_remaining: number | null;
    machine_id?: string;
    license_key?: string;
    features?: Record<string, boolean> | null;
  } | null>(null);
  const [licenseInput, setLicenseInput] = useState('');
  const [activatingLicense, setActivatingLicense] = useState(false);
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const [activateOpen, setActivateOpen] = useState(false);

  const isPublicPath = PUBLIC_PATHS.some((p) => pathname === p || pathname?.startsWith(p + '/'));
  const isSetupPath = pathname === '/setup' || pathname?.startsWith('/setup/');
  const isStandalonePath =
    pathname?.startsWith('/kds') ||
    pathname?.startsWith('/server-standalone') ||
    pathname === '/customer-display' ||
    pathname?.startsWith('/customer-display/') ||
    pathname === '/qr-order' ||
    pathname?.startsWith('/qr-order/') ||
    pathname === '/privacy-policy' ||
    pathname?.startsWith('/privacy-policy/') ||
    pathname === '/terms' ||
    pathname?.startsWith('/terms/') ||
    pathname === '/about' ||
    pathname?.startsWith('/about/');
  const isDashboardKdsPath = pathname === '/kds';

  useEffect(() => {
    clearStaleBodyPointerEvents();
  }, [pathname, user]);

  useEffect(() => {
    // Standalone KDS, Server App, and paired customer display pages manage their own
    // auth sessions; skip loading shared POS auth store unless a dashboard tenant session
    // is present on the in-dashboard /kds route.
    const authState = typeof useAuthStore.getState === 'function' ? useAuthStore.getState() : null;
    if (isStandalonePath) {
      if (
        isDashboardKdsPath &&
        (!authState?.user || !authState?.currentTenant) &&
        typeof window !== 'undefined' &&
        Boolean(window.localStorage.getItem('token')) &&
        Boolean(window.localStorage.getItem('tenant'))
      ) {
        loadFromStorage();
      }
      return;
    }
    if (!authState?.user || !authState?.currentTenant) {
      loadFromStorage();
    }
  }, [isDashboardKdsPath, isStandalonePath, loadFromStorage]);

  useEffect(() => {
    if (isStandalonePath || !user || !currentTenant) return;
    const refresh = () => {
      void refreshAuthContext();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('flo:authorization-denied', refresh);
    const interval = window.setInterval(refresh, 30_000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('flo:authorization-denied', refresh);
      window.clearInterval(interval);
    };
  }, [currentTenant, isStandalonePath, refreshAuthContext, user]);

  useEffect(() => {
    showPrintLanguageLoadErrorsToast(printLanguageLoadErrors);
  }, [printLanguageLoadErrors]);

  // Single effect: determine where to redirect after auth state + setup status are known
  useEffect(() => {
    if (loading) return; // wait for auth state to load

    // If we don't know setup status yet, fetch it
    if (!isStandalonePath && needsSetup === null) {
      const controller = new AbortController();
      let active = true;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;

      const checkSetupStatus = (attempt: number) => {
        api
          .get('/auth/setup/status', { signal: controller.signal })
          .then(({ data }) => {
            if (active) setNeedsSetup(Boolean(data?.needsSetup));
          })
          .catch((err) => {
            if (
              !active ||
              (err instanceof Error && (err.name === 'CanceledError' || err.name === 'AbortError'))
            )
              return;
            if (attempt < SETUP_STATUS_MAX_RETRIES) {
              retryTimer = setTimeout(() => {
                if (active) checkSetupStatus(attempt + 1);
              }, SETUP_STATUS_RETRY_DELAY_MS);
              return;
            }
            console.error('[AuthGuard] Failed to check setup status:', err);
            // Fall back to normal auth routing rather than sending an initialized store to /setup.
            setNeedsSetup(false);
          });
      };

      checkSetupStatus(0);
      return () => {
        active = false;
        if (retryTimer !== null) clearTimeout(retryTimer);
        controller.abort();
      }; // wait for the result before redirecting
    }

    if (needsSetup && !isSetupPath) {
      router.push('/setup');
      return;
    }

    if (isPublicPath) return; // don't redirect from public paths unless setup is needed

    // Auth loaded + setup status known + not on public path
    if (!user) {
      router.push('/auth/login');
    } else if (!currentTenant) {
      router.push('/auth/login?select_tenant=true');
    } else {
      const pagePermission = PAGE_PERMISSIONS.find(
        ([prefix]) => pathname === prefix || pathname?.startsWith(`${prefix}/`),
      );
      const canOpenStaff =
        pathname === '/staff' &&
        (tenantCan(currentTenant, 'staff.view') ||
          tenantCan(currentTenant, 'authorization.manage'));
      const canOpenSettings =
        pathname === '/settings' &&
        [
          'settings.view',
          'settings.manage',
          'tax-packs.view-test',
          'tax-configuration.manage',
          'tax-packs.manage',
          'printers.manage',
          'print-templates.view',
          'print-templates.manage',
          'payment-methods.manage',
          'cloud.manage',
          'cloud.account.manage',
          'google-drive.manage',
          'database.manage',
          'mobile-access.manage',
          'kitchen.stations.manage',
          'whatsapp.manage',
        ].some((permission) =>
          tenantCan(currentTenant, permission as import('@shared/permissions').PermissionId),
        );
      if (
        (pagePermission && !tenantCan(currentTenant, pagePermission[1])) ||
        (pathname === '/staff' && !canOpenStaff) ||
        (pathname === '/settings' && !canOpenSettings)
      ) {
        router.replace(getLandingPage(currentTenant));
      }
    }
  }, [
    loading,
    user,
    currentTenant,
    isPublicPath,
    isSetupPath,
    isStandalonePath,
    needsSetup,
    pathname,
    router,
  ]);

  useEffect(() => {
    if (!user || isPublicPath || isSetupPath || isStandalonePath) return;
    let cancelled = false;
    const checkLicense = () => {
      api
        .get('/license/status?live=1')
        .then((res) => {
          if (!cancelled && res.data) setLicenseState(res.data);
        })
        .catch(() => {});
    };
    checkLicense();
    const timer = window.setInterval(checkLicense, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user, pathname, isPublicPath, isSetupPath, isStandalonePath]);

  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = licenseInput.trim();
    if (!key) return;
    setActivatingLicense(true);
    setLicenseError(null);
    try {
      const { data } = await api.post('/license/verify', { license_key: key });
      if (data?.state) setLicenseState(data.state);
      if (data?.valid) {
        setActivateOpen(false);
        setLicenseInput('');
      } else {
        setLicenseError(data?.message || 'Invalid license key');
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data
          ?.message ||
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not verify license key';
      setLicenseError(msg);
    } finally {
      setActivatingLicense(false);
    }
  };

  if (isStandalonePath || isSetupPath) {
    return <>{children}</>;
  }

  if (loading || needsSetup === null || needsSetup === true) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-brand border-t-transparent rounded-full animate-spin" />
          <p className="text-muted-foreground text-sm">{t('loadingScreen')}</p>
        </div>
      </div>
    );
  }

  if (isPublicPath) {
    return <>{children}</>;
  }

  if (!user || !currentTenant) return null;

  const isLicenseBlocked =
    licenseState?.license_status === 'expired' ||
    licenseState?.license_status === 'suspended' ||
    licenseState?.license_status === 'device_mismatch' ||
    licenseState?.license_status === 'invalid';

  if (isLicenseBlocked) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/95 backdrop-blur-sm p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
          <div className="space-y-1 text-center">
            <h1 className="text-xl font-bold text-slate-900">
              {licenseState?.license_status === 'suspended'
                ? 'FoodNex License Suspended'
                : licenseState?.license_status === 'device_mismatch'
                  ? 'License Bound to Another PC'
                  : '7-Day Free Trial / License Expired'}
            </h1>
            <p className="text-xs text-slate-500">
              Enter a valid FoodNex License Key from Vayunex Solution to continue billing.
            </p>
          </div>
          {licenseState?.machine_id && (
            <div className="rounded-lg bg-slate-100 px-3 py-2 text-center font-mono text-xs text-slate-700">
              Device ID: {licenseState.machine_id}
            </div>
          )}
          <form onSubmit={handleActivateLicense} className="space-y-3">
            <input
              type="text"
              required
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
              placeholder="Enter License Key (e.g. CNX-XXXX-XXXX-XXXX)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono uppercase focus:border-blue-600 focus:outline-none"
            />
            {licenseError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {licenseError}
              </p>
            )}
            <button
              type="submit"
              disabled={activatingLicense}
              className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {activatingLicense ? 'Verifying...' : 'Activate License'}
            </button>
          </form>
          <p className="text-center text-[11px] text-slate-400">
            Need a license? Contact Vayunex Solution (foodnex.vayunexsolution.com)
          </p>
        </div>
      </div>
    );
  }

  const isFeatureLocked = (() => {
    const f = licenseState?.features;
    if (!f) return false;
    if (pathname.startsWith('/whatsapp') && f.whatsapp === false) return true;
    if (pathname.startsWith('/marketing') && f.marketing === false) return true;
    if (pathname.startsWith('/inventory') && f.inventory === false) return true;
    if (pathname.startsWith('/kds') && f.kds === false) return true;
    return false;
  })();

  if (isFeatureLocked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-lg space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Module Locked in Current Plan</h2>
          <p className="text-xs text-slate-600">
            Your current plan (<strong>{String(licenseState?.license_plan || 'starter').toUpperCase()}</strong>) does not include this module. Upgrade via Vayunex Super Admin to unlock it.
          </p>
          <button
            type="button"
            onClick={() => router.replace(getLandingPage(currentTenant))}
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Back to POS
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {licenseState?.license_plan === 'trial' &&
        (licenseState?.license_status === 'active' || licenseState?.license_status === 'trial') && (
          <div className="fixed bottom-10 right-4 z-40 flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50/95 px-3.5 py-1.5 text-xs text-amber-950 shadow-lg backdrop-blur-xs">
            <span>
              <strong>Trial:</strong> {licenseState.days_remaining ?? 7}d left
            </span>
            <button
              type="button"
              onClick={() => setActivateOpen(true)}
              className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700"
            >
              Activate Key
            </button>
          </div>
        )}
      {activateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleActivateLicense}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-3"
          >
            <h2 className="text-base font-bold text-slate-900">Activate FoodNex License</h2>
            <input
              type="text"
              required
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
              placeholder="CNX-XXXX-XXXX-XXXX"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
            />
            {licenseError && <p className="text-xs text-red-600">{licenseError}</p>}
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setActivateOpen(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={activatingLicense}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                {activatingLicense ? 'Activating...' : 'Activate'}
              </button>
            </div>
          </form>
        </div>
      )}
      {children}
    </>
  );
}
