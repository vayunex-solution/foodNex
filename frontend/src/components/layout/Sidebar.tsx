'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  ShoppingCart,
  ClipboardList,
  Package,
  Grid3X3,
  Users,
  UserCog,
  Settings,
  LogOut,
  ChefHat,
  UserCircle,
  MessageCircle,
  LifeBuoy,
  ChevronUp,
  Sun,
  Moon,
  Monitor,
  Boxes,
  Receipt,
  Lock,
  KeyRound,
  Clock,
  Download,
  Megaphone,
  X,
  BookOpenCheck,
  Bike,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations, type AppConfig } from 'use-intl';
import { useAuthStore } from '@/store/auth';
import {
  CLOUD_ACCOUNT_STATUS_CHANGED_EVENT,
  useCloudAttentionStore,
} from '@/store/cloud-attention';
import { usePosSettingsStore } from '@/store/pos-settings';
import { getLandingPage } from '@/components/layout/AuthGuard';
import api from '@/lib/api';
import { useConfirm } from '@/hooks/use-confirm';
import { useThemeModeToggle } from '@/hooks/useThemeModeToggle';
import type { PermissionId } from '@shared/permissions';
import { tenantCan } from '@/lib/permissions';
import { AccountCredentialsDialog } from '@/components/auth/AccountCredentialsDialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';

// Leaf keys of the `nav` message namespace (use-intl resolves leaf keys
// within the namespace scope, so no dotted keys).
type NavKey = keyof AppConfig['Messages']['nav'];

interface NavItem {
  href: string;
  labelKey: NavKey;
  label?: string;
  icon: LucideIcon;
  permission: PermissionId;
  businessTypes: string[] | null;
}

// null = show for all business types
const ALL_NAV_ITEMS: NavItem[] = [
  { href: '/pos', labelKey: 'pos', icon: ShoppingCart, permission: 'pos.use', businessTypes: null },
  {
    href: '/dashboard',
    labelKey: 'dashboard',
    icon: LayoutDashboard,
    permission: 'dashboard.view',
    businessTypes: null,
  },
  {
    href: '/orders',
    labelKey: 'orders',
    icon: ClipboardList,
    permission: 'orders.read',
    businessTypes: null,
  },
  {
    href: '/whatsapp',
    labelKey: 'whatsapp',
    icon: MessageCircle,
    permission: 'whatsapp.use',
    businessTypes: null,
  },
  {
    href: '/marketing',
    labelKey: 'customers',
    label: 'Marketing',
    icon: Megaphone,
    permission: 'customers.view',
    businessTypes: null,
  },
  {
    href: '/products',
    labelKey: 'products',
    icon: Package,
    permission: 'catalog.manage',
    businessTypes: null,
  },
  {
    href: '/inventory',
    labelKey: 'inventory',
    icon: Boxes,
    permission: 'inventory.view',
    businessTypes: null,
  },
  {
    href: '/expenses',
    labelKey: 'expenses',
    icon: Receipt,
    permission: 'expenses.view',
    businessTypes: null,
  },
  {
    href: '/tables',
    labelKey: 'tables',
    icon: Grid3X3,
    permission: 'tables.view',
    businessTypes: ['restaurant'],
  },
  {
    href: '/settings?tab=kds',
    labelKey: 'kds',
    icon: ChefHat,
    permission: 'kitchen.stations.manage',
    businessTypes: ['restaurant'],
  },
  {
    href: '/customers',
    labelKey: 'customers',
    icon: Users,
    permission: 'customers.view',
    businessTypes: null,
  },
  {
    href: '/khata',
    labelKey: 'customers',
    label: 'Hisaab / Khata',
    icon: BookOpenCheck,
    permission: 'customers.view',
    businessTypes: null,
  },
  {
    href: '/delivery',
    labelKey: 'orders',
    label: 'Delivery & Riders',
    icon: Bike,
    permission: 'orders.read',
    businessTypes: null,
  },
  {
    href: '/staff',
    labelKey: 'staff',
    icon: UserCog,
    permission: 'staff.view',
    businessTypes: null,
  },
  {
    href: '/settings',
    labelKey: 'settings',
    icon: Settings,
    permission: 'settings.view',
    businessTypes: null,
  },
];

export default function AppSidebar() {
  const pathname = usePathname();
  const { user, currentTenant, logout, lock } = useAuthStore();
  const { tablesRequired, kdsEnabled, whatsappEnabled, setKdsEnabled, setWhatsappEnabled } =
    usePosSettingsStore();
  const { isMobile, setOpenMobile } = useSidebar();
  const t = useTranslations('nav');
  const tAuth = useTranslations('auth');
  const tPos = useTranslations('pos');
  const tCommon = useTranslations('common');
  const { confirm, ConfirmDialog } = useConfirm();
  const canManageCloudAccount = tenantCan(currentTenant, 'cloud.account.manage');
  const cloudAttentionTenantId = useCloudAttentionStore((s) => s.tenantId);
  const cloudNeedsAttention = useCloudAttentionStore((s) => s.anyNeedsAttention);
  const refreshCloudAttention = useCloudAttentionStore((s) => s.refreshForTenant);
  const settingsNeedsAttention =
    canManageCloudAccount &&
    currentTenant?.id != null &&
    cloudAttentionTenantId === currentTenant.id &&
    cloudNeedsAttention;
  const settingsAttentionDescId = useId();
  const [credentialsOpen, setCredentialsOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<{
    version: string;
    download_url: string;
    changelog?: string[];
    mandatory?: boolean;
  } | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [dlState, setDlState] = useState<{
    status: 'idle' | 'downloading' | 'ready' | 'error';
    percent: number;
    downloaded_bytes: number;
    total_bytes: number;
    error: string | null;
  }>({ status: 'idle', percent: 0, downloaded_bytes: 0, total_bytes: 0, error: null });
  const [launchingInstall, setLaunchingInstall] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{
        has_update?: boolean;
        latest_version?: string;
        download_url?: string;
        changelog?: string[];
        mandatory?: boolean;
      }>('/license/check-update')
      .then((res) => {
        if (cancelled) return;
        if (res.data?.has_update && res.data.latest_version) {
          setAvailableUpdate({
            version: res.data.latest_version,
            download_url:
              res.data.download_url || 'https://foodnex.vayunexsolution.com/download/',
            changelog: Array.isArray(res.data.changelog) ? res.data.changelog : [],
            mandatory: Boolean(res.data.mandatory),
          });
        }
      })
      .catch(() => {
        // Ignore offline/transient check errors
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  const tSettings = useTranslations('settings');
  const { mode: themeMode, cycle: cycleThemeMode } = useThemeModeToggle();
  const [licenseFeatures, setLicenseFeatures] = useState<Record<string, boolean> | null>(null);
  const [licensePlanInfo, setLicensePlanInfo] = useState<{
    plan: string;
    status: string;
    days_remaining?: number | null;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const syncLicense = () => {
      api
        .get('/license/status')
        .then((res) => {
          if (cancelled || !res.data) return;
          if (res.data.features && typeof res.data.features === 'object') {
            setLicenseFeatures(res.data.features);
          }
          if (res.data.license_plan) {
            setLicensePlanInfo({
              plan: String(res.data.license_plan).toLowerCase(),
              status: String(res.data.license_status || 'active').toLowerCase(),
              days_remaining: res.data.days_remaining ?? null,
            });
          }
        })
        .catch(() => {});
    };
    syncLicense();
    const timer = window.setInterval(syncLicense, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  const themeModeIcon = themeMode === 'light' ? Sun : themeMode === 'dark' ? Moon : Monitor;
  const themeModeLabel =
    themeMode === 'light'
      ? tSettings('themeLight')
      : themeMode === 'dark'
        ? tSettings('themeDark')
        : tSettings('themeSystem');
  const ThemeModeIcon = themeModeIcon;

  const businessType = currentTenant?.business_type || 'restaurant';
  const navItems = ALL_NAV_ITEMS.filter((item) => {
    if (item.href === '/tables' && !tablesRequired) return false;
    // Hide KDS settings navigation when KDS is disabled.
    if (item.href === '/settings?tab=kds' && !kdsEnabled) return false;
    // WhatsApp integration not enabled on this tenant → hide the nav entry.
    if (item.href === '/whatsapp' && !whatsappEnabled) return false;
    if (licenseFeatures) {
      if (item.href === '/whatsapp' && licenseFeatures.whatsapp === false) return false;
      if (item.href === '/marketing' && licenseFeatures.marketing === false) return false;
      if (item.href === '/inventory' && licenseFeatures.inventory === false) return false;
      if (item.href === '/kds' && licenseFeatures.kds === false) return false;
    }
    const permitted =
      item.href === '/staff'
        ? tenantCan(currentTenant, 'staff.view') || tenantCan(currentTenant, 'authorization.manage')
        : item.href === '/settings'
          ? [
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
            ].some((permission) => tenantCan(currentTenant, permission as PermissionId))
          : tenantCan(currentTenant, item.permission);
    return permitted && (item.businessTypes === null || item.businessTypes.includes(businessType));
  });
  const homeHref = getLandingPage(currentTenant);

  useEffect(() => {
    if (!currentTenant) return;
    if (tenantCan(currentTenant, 'settings.view')) {
      api
        .get('/settings/kds_enabled')
        .then((res) => setKdsEnabled(res.data.setting?.value !== 'false'))
        .catch(() => {});
    }
    if (tenantCan(currentTenant, 'whatsapp.use')) {
      // Sync WhatsApp status so the sidebar only shows the entry when enabled.
      api
        .get('/whatsapp/status')
        .then((res) => setWhatsappEnabled(!!res.data?.enabled))
        .catch(() => {});
    } else {
      setWhatsappEnabled(false);
    }
  }, [currentTenant, setKdsEnabled, setWhatsappEnabled]);

  useEffect(() => {
    void refreshCloudAttention(currentTenant);
    if (!canManageCloudAccount) return;
    const handleStatusChanged = () => {
      void refreshCloudAttention(currentTenant, { force: true });
    };
    window.addEventListener(CLOUD_ACCOUNT_STATUS_CHANGED_EVENT, handleStatusChanged);
    return () => {
      window.removeEventListener(CLOUD_ACCOUNT_STATUS_CHANGED_EVENT, handleStatusChanged);
    };
  }, [canManageCloudAccount, currentTenant, refreshCloudAttention]);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href={homeHref}>
                <img
                  src="/logo.png"
                  alt="FoodNex"
                  className="size-8 shrink-0 rounded-md object-contain"
                />
                <div className="flex flex-col gap-0.5 min-w-0 leading-none">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-semibold truncate">
                      {currentTenant?.business_name || 'FoodNex'}
                    </span>
                    {licensePlanInfo && (
                      <span
                        data-testid="sidebar-plan-badge"
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                          licensePlanInfo.plan === 'trial'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : licensePlanInfo.plan === 'enterprise'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : licensePlanInfo.plan === 'pro'
                                ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {licensePlanInfo.plan === 'trial' && licensePlanInfo.days_remaining != null
                          ? `Trial · ${licensePlanInfo.days_remaining}d`
                          : licensePlanInfo.plan}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-muted-foreground truncate">
                    FoodNex · Vayunex Solution
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={tCommon('menu')}>
              <SidebarMenu>
                {navItems.map((item) => {
                  const [hrefPath, hrefQuery] = item.href.split('?');
                  const isActive =
                    !hrefQuery && (pathname === hrefPath || pathname?.startsWith(hrefPath + '/'));
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={isActive} tooltip={item.label ?? t(item.labelKey)}>
                        <Link
                          href={item.href}
                          onClick={closeMobile}
                          aria-describedby={
                            item.href === '/settings' && settingsNeedsAttention
                              ? settingsAttentionDescId
                              : undefined
                          }
                        >
                          <span className="relative flex size-4 shrink-0 items-center justify-center">
                            <item.icon className="size-4 shrink-0" />
                            {item.href === '/settings' && settingsNeedsAttention && (
                              <span
                                data-testid="sidebar-settings-attention"
                                aria-hidden="true"
                                className="absolute -end-1 -top-1 h-2 w-2 rounded-full bg-red-500 ring-2 ring-sidebar"
                              />
                            )}
                          </span>
                          <span>{item.label ?? t(item.labelKey)}</span>
                        </Link>
                      </SidebarMenuButton>
                      {item.href === '/settings' && settingsNeedsAttention && (
                        <span id={settingsAttentionDescId} className="sr-only">
                          Action required
                        </span>
                      )}
                    </SidebarMenuItem>
                  );
                })}
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname === '/attendance' || pathname?.startsWith('/attendance/')}
                    tooltip="Staff Attendance"
                  >
                    <Link href="/attendance">
                      <span className="relative inline-flex shrink-0">
                        <Clock className="size-4 shrink-0" />
                      </span>
                      <span>Attendance</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          {availableUpdate && (
            <SidebarMenuItem>
              <SidebarMenuButton
                type="button"
                tooltip={`Update v${availableUpdate.version} available`}
                onClick={() => setUpdateModalOpen(true)}
                className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 font-semibold"
              >
                <Download className="size-4 shrink-0" />
                <span className="truncate">Update v{availableUpdate.version}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {availableUpdate && updateModalOpen && (
            <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4">
              <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-foreground">
                      FoodNex Update v{availableUpdate.version}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Download and install directly inside FoodNex (no browser needed).
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {availableUpdate.mandatory ? 'Required' : 'Ready'}
                    </span>
                    <button
                      type="button"
                      aria-label="Close"
                      onClick={() => setUpdateModalOpen(false)}
                      className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>

                {Array.isArray(availableUpdate.changelog) &&
                  availableUpdate.changelog.length > 0 && (
                    <div className="max-h-36 overflow-y-auto rounded-lg border bg-muted/40 p-3 text-xs space-y-1 text-foreground">
                      <div className="font-semibold mb-1">What&apos;s New:</div>
                      {availableUpdate.changelog.map((line, i) => (
                        <div key={i}>• {line}</div>
                      ))}
                    </div>
                  )}

                {dlState.status === 'downloading' && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium">
                      <span>Downloading update… {dlState.percent}%</span>
                      <span className="text-muted-foreground">
                        {(dlState.downloaded_bytes / 1048576).toFixed(1)} MB
                        {dlState.total_bytes > 0
                          ? ` / ${(dlState.total_bytes / 1048576).toFixed(1)} MB`
                          : ''}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${dlState.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                {dlState.status === 'ready' && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                    Download complete! Click <strong>Install Now</strong> to launch setup.
                  </div>
                )}

                {dlState.status === 'error' && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {dlState.error || 'Download failed.'}{' '}
                    <a
                      href={availableUpdate.download_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-semibold"
                    >
                      Open in browser instead
                    </a>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  {!launchingInstall && (
                    <button
                      type="button"
                      onClick={() => setUpdateModalOpen(false)}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                    >
                      {dlState.status === 'downloading' ? 'Hide' : 'Close'}
                    </button>
                  )}
                  {dlState.status === 'ready' ? (
                    <button
                      type="button"
                      disabled={launchingInstall}
                      onClick={async () => {
                        setLaunchingInstall(true);
                        try {
                          await api.post('/license/install-update');
                        } catch {
                          setLaunchingInstall(false);
                        }
                      }}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {launchingInstall ? 'Launching Setup…' : 'Install Now'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={dlState.status === 'downloading'}
                      onClick={async () => {
                        setDlState({
                          status: 'downloading',
                          percent: 0,
                          downloaded_bytes: 0,
                          total_bytes: 0,
                          error: null,
                        });
                        try {
                          await api.post('/license/download-update', {
                            download_url: availableUpdate.download_url,
                            version: availableUpdate.version,
                          });
                          const poll = window.setInterval(async () => {
                            try {
                              const { data } = await api.get('/license/download-update/status');
                              setDlState({
                                status: data.status || 'downloading',
                                percent: Number(data.percent || 0),
                                downloaded_bytes: Number(data.downloaded_bytes || 0),
                                total_bytes: Number(data.total_bytes || 0),
                                error: data.error || null,
                              });
                              if (data.status === 'ready') {
                                window.clearInterval(poll);
                                setLaunchingInstall(true);
                                await api.post('/license/install-update').catch(() => {
                                  setLaunchingInstall(false);
                                });
                              } else if (data.status === 'error') {
                                window.clearInterval(poll);
                              }
                            } catch {
                              // retry next tick
                            }
                          }, 700);
                        } catch (err: unknown) {
                          const msg =
                            (err as { response?: { data?: { error?: string } } })?.response?.data
                              ?.error || 'Could not start download';
                          setDlState({
                            status: 'error',
                            percent: 0,
                            downloaded_bytes: 0,
                            total_bytes: 0,
                            error: msg,
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Download className="size-3.5" />
                      {dlState.status === 'downloading'
                        ? `Downloading ${dlState.percent}%…`
                        : 'Download & Install Now'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
          <SidebarMenuItem>
            <SidebarMenuButton
              data-testid="sidebar-theme-toggle"
              onClick={cycleThemeMode}
              tooltip={`${tSettings('themeTitle')}: ${themeModeLabel}`}
              className="h-auto min-h-8 py-1.5 whitespace-normal"
            >
              <ThemeModeIcon className="size-4 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 leading-tight group-data-[collapsible=icon]:hidden">
                <span className="min-w-0 break-words">{tSettings('themeTitle')}</span>
                <span className="ms-auto min-w-0 break-words text-end text-xs text-muted-foreground">
                  {themeModeLabel}
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  className="rounded-xl border-0 bg-sidebar-accent/60 hover:bg-sidebar-accent hover:shadow-xs data-[state=open]:bg-sidebar-accent/90 transition-all h-9 px-3 font-normal group-data-[collapsible=icon]:h-8! group-data-[collapsible=icon]:p-2! group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:rounded-lg"
                  tooltip={user?.name || user?.email || t('user')}
                >
                  <UserCircle className="size-4 shrink-0 text-sidebar-primary" />
                  <span className="font-medium text-sm truncate group-data-[collapsible=icon]:hidden text-sidebar-foreground">
                    {user?.name || user?.email || t('user')}
                  </span>
                  <ChevronUp className="ms-auto size-4 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden transition-transform duration-200 group-data-[state=open]:rotate-180" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side={isMobile ? 'bottom' : 'top'}
                align={isMobile ? 'end' : 'start'}
                className="w-56 rounded-lg"
              >
                <DropdownMenuItem asChild className="cursor-pointer">
                  <Link href="/support" onClick={closeMobile} className="flex items-center gap-2">
                    <LifeBuoy className="size-4 shrink-0" />
                    <span>{t('support')}</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="cursor-pointer">
                  <Link href="/about" onClick={closeMobile} className="flex items-center gap-2">
                    <img src="/logo.png" alt="FoodNex" className="size-4 shrink-0 rounded-sm" />
                    <span>About FoodNex &amp; Policies</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  data-testid="sidebar-change-credentials-button"
                  onClick={() => {
                    closeMobile();
                    window.setTimeout(() => {
                      setCredentialsOpen(true);
                    }, 0);
                  }}
                  className="cursor-pointer flex items-center gap-2"
                >
                  <KeyRound className="size-4 shrink-0" />
                  <span>{tAuth('changePasswordAndPin')}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  data-testid="sidebar-lock-button"
                  onClick={() => {
                    closeMobile();
                    window.setTimeout(() => {
                      void lock();
                    }, 0);
                  }}
                  className="cursor-pointer flex items-center gap-2"
                >
                  <Lock className="size-4 shrink-0" />
                  <span>{tPos('lockTerminal')}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    window.setTimeout(async () => {
                      if (await confirm(t('confirmLogout'))) logout();
                    }, 0);
                  }}
                  className="cursor-pointer text-red-600 focus:text-red-600 focus:bg-red-50 dark:focus:bg-red-950/50 flex items-center gap-2"
                >
                  <LogOut className="size-4 shrink-0" />
                  <span>{t('logout')}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
      {ConfirmDialog}
      <AccountCredentialsDialog
        open={credentialsOpen}
        onOpenChange={setCredentialsOpen}
        initialHasPin={user?.has_pin}
        userId={user?.id}
      />
    </Sidebar>
  );
}
