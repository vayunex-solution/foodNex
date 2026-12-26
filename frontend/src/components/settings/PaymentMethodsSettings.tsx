'use client';

import { useEffect, useRef, useState } from 'react';
import { CreditCard, Plus, Save, Trash2, Merge, QrCode } from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { SettingsTabShell } from '@/components/settings/SettingsTabShell';
import { useTranslations } from 'use-intl';
import { useFormatDate } from '@/hooks/useFormatDate';
import type { CustomPaymentMethod } from '@/lib/payment-methods';

interface MergeRecord {
  id: number;
  source_name: string;
  target_name: string;
  affected_payments: number;
  merged_at: string;
}

export function PaymentMethodsSettings({
  isAdmin,
  canManagePaymentMethods = isAdmin,
}: {
  isAdmin: boolean;
  canManagePaymentMethods?: boolean;
}) {
  const t = useTranslations('settings');
  const tCommon = useTranslations('common');
  const tPos = useTranslations('pos');
  const { formatDate } = useFormatDate();

  const builtInMethods = [
    { key: 'cash', labelKey: 'methodCash' },
    { key: 'card', labelKey: 'methodCard' },
    { key: 'wallet', labelKey: 'loyaltyWallet' },
  ] as const;
  const [methods, setMethods] = useState<CustomPaymentMethod[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [newName, setNewName] = useState('');
  const [mergeTargets, setMergeTargets] = useState<Record<number, string>>({});
  const [merges, setMerges] = useState<MergeRecord[]>([]);
  const [splitChecksEnabled, setSplitChecksEnabled] = useState(false);
  const [requireOpenShift, setRequireOpenShift] = useState(false);
  const [oneShiftPerStaff, setOneShiftPerStaff] = useState(false);
  const [cardTransactionIdRequired, setCardTransactionIdRequired] = useState(false);
  const [upiVpa, setUpiVpa] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [upiPrintOnReceipt, setUpiPrintOnReceipt] = useState(false);
  const [qrOrderingEnabled, setQrOrderingEnabled] = useState(true);
  const [qrOrderingAutoKds, setQrOrderingAutoKds] = useState(true);
  const [qrTablePinEnabled, setQrTablePinEnabled] = useState(false);
  const [qrRoomPinEnabled, setQrRoomPinEnabled] = useState(false);
  const [qrOfficePinEnabled, setQrOfficePinEnabled] = useState(false);
  const [qrTablePin, setQrTablePin] = useState('');
  const [qrTablePinRotation, setQrTablePinRotation] = useState<
    'manual' | 'per_order' | 'daily' | 'weekly' | 'monthly'
  >('manual');
  const [qrStandeePinRotation, setQrStandeePinRotation] = useState<'fixed' | 'monthly'>('fixed');
  const [qrBlockedDevices, setQrBlockedDevices] = useState<
    Array<{ device_id: string; label?: string; reason?: string; blocked_at?: string }>
  >([]);
  const [qrPublicBaseUrl, setQrPublicBaseUrl] = useState('');
  const [qrCloudStoreId, setQrCloudStoreId] = useState('');
  const [qrCloudSyncSecret, setQrCloudSyncSecret] = useState('');
  const [syncingCloudQr, setSyncingCloudQr] = useState(false);
  const [licenseServerUrl, setLicenseServerUrl] = useState('');
  const [licenseKey, setLicenseKey] = useState('');
  const [licenseStatus, setLicenseStatus] = useState('unconfigured');
  const [licenseExpiresAt, setLicenseExpiresAt] = useState('');
  const [verifyingLicense, setVerifyingLicense] = useState(false);
  const [savingUpi, setSavingUpi] = useState(false);
  const [cardTransactionSettingState, setCardTransactionSettingState] = useState<
    'loading' | 'ready' | 'error'
  >('loading');
  const [isSavingCardTransactionIdRequired, setIsSavingCardTransactionIdRequired] = useState(false);
  const cardTransactionSaveEpochRef = useRef(0);
  const cardTransactionSaveInFlightRef = useRef(false);

  const loadCardTransactionSetting = async () => {
    if (cardTransactionSaveInFlightRef.current) return;
    const epoch = cardTransactionSaveEpochRef.current;
    setCardTransactionSettingState('loading');
    try {
      const cardTransactionRes = await api.get('/settings/card_transaction_id_required');
      if (cardTransactionSaveInFlightRef.current || epoch !== cardTransactionSaveEpochRef.current) {
        return;
      }
      setCardTransactionIdRequired(cardTransactionRes.data?.setting?.value === 'true');
      setCardTransactionSettingState('ready');
    } catch {
      if (cardTransactionSaveInFlightRef.current || epoch !== cardTransactionSaveEpochRef.current) {
        return;
      }
      setCardTransactionSettingState('error');
    }
  };

  const load = async () => {
    const [methodsRes, historyRes, splitRes, requireShiftRes, perStaffShiftRes, allSettingsRes] = await Promise.all(
      [
        api.get('/payment-methods?include_inactive=true'),
        canManagePaymentMethods
          ? api.get('/payment-methods/merge-history').catch(() => ({ data: { merges: [] } }))
          : Promise.resolve({ data: { merges: [] } }),
        api
          .get('/settings/split_checks_enabled')
          .catch(() => ({ data: { setting: { value: 'false' } } })),
        api
          .get('/settings/require_open_shift')
          .catch(() => ({ data: { setting: { value: 'false' } } })),
        api
          .get('/settings/one_shift_per_staff')
          .catch(() => ({ data: { setting: { value: 'false' } } })),
        api.get('/settings').catch(() => ({ data: { settings: {} } })),
        loadCardTransactionSetting(),
      ],
    );
    const allSettings = (allSettingsRes.data?.settings || {}) as Record<string, string>;
    setUpiVpa(allSettings.upi_vpa || '');
    setUpiPayeeName(allSettings.upi_payee_name || '');
    setUpiPrintOnReceipt(allSettings.upi_print_on_receipt === 'true');
    setQrOrderingEnabled(allSettings.qr_ordering_enabled !== 'false');
    setQrOrderingAutoKds(allSettings.qr_ordering_auto_kds !== 'false');
    setQrTablePinEnabled(allSettings.qr_table_pin_enabled === 'true');
    setQrRoomPinEnabled(allSettings.qr_room_pin_enabled === 'true');
    setQrOfficePinEnabled(allSettings.qr_office_pin_enabled === 'true');
    setQrTablePin(allSettings.qr_table_pin || '');
    const rot = allSettings.qr_table_pin_rotation;
    setQrTablePinRotation(
      rot === 'per_order' || rot === 'daily' || rot === 'weekly' || rot === 'monthly'
        ? rot
        : 'manual',
    );
    setQrStandeePinRotation(
      allSettings.qr_standee_pin_rotation === 'monthly' ? 'monthly' : 'fixed',
    );
    try {
      const parsedBlocked = JSON.parse(allSettings.qr_blocked_devices || '[]');
      setQrBlockedDevices(Array.isArray(parsedBlocked) ? parsedBlocked : []);
    } catch {
      setQrBlockedDevices([]);
    }
    setQrPublicBaseUrl(allSettings.qr_public_base_url || '');
    setQrCloudStoreId(allSettings.qr_cloud_store_id || '');
    setQrCloudSyncSecret(allSettings.qr_cloud_sync_secret || '');
    setLicenseServerUrl(allSettings.license_server_url || '');
    setLicenseKey(allSettings.license_key || '');
    setLicenseStatus(allSettings.license_status || 'unconfigured');
    setLicenseExpiresAt(allSettings.license_expires_at || '');
    const rows = methodsRes.data.payment_methods || [];
    setMethods(rows);
    setNames(Object.fromEntries(rows.map((row: CustomPaymentMethod) => [row.id, row.name])));
    setMerges(historyRes.data.merges || []);
    setSplitChecksEnabled(splitRes.data?.setting?.value === 'true');
    setRequireOpenShift(requireShiftRes.data?.setting?.value === 'true');
    setOneShiftPerStaff(perStaffShiftRes.data?.setting?.value === 'true');
  };

  useEffect(() => {
    // oxlint-disable-next-line react-hooks/set-state-in-effect
    void load().catch(() => toast.error(t('loadFailed')));
  }, []); // oxlint-disable-line react-hooks/exhaustive-deps

  const add = async () => {
    if (!canManagePaymentMethods) return;
    if (!newName.trim()) return;
    try {
      await api.post('/payment-methods', { name: newName });
      setNewName('');
      await load();
    } catch {
      toast.error(t('saveFailed'));
    }
  };

  const update = async (method: CustomPaymentMethod, changes: Record<string, unknown>) => {
    if (!canManagePaymentMethods) return;
    try {
      await api.put(`/payment-methods/${method.id}`, changes);
      await load();
    } catch {
      toast.error(t('saveFailed'));
    }
  };

  const remove = async (method: CustomPaymentMethod) => {
    if (!canManagePaymentMethods) return;
    if (!window.confirm(t('deletePaymentMethodConfirm'))) return;
    try {
      await api.delete(`/payment-methods/${method.id}`);
      await load();
    } catch {
      toast.error(t('saveFailed'));
    }
  };

  const merge = async (method: CustomPaymentMethod) => {
    if (!canManagePaymentMethods) return;
    const target = mergeTargets[method.id];
    if (!target) return;
    if (!window.confirm(t('mergePaymentMethodConfirm'))) return;
    try {
      await api.post(
        `/payment-methods/${method.id}/merge`,
        target === 'card'
          ? { target_type: 'card' }
          : { target_type: 'custom', target_id: Number(target) },
      );
      await load();
      toast.success(t('paymentMethodMerged'));
    } catch {
      toast.error(t('saveFailed'));
    }
  };

  return (
    <SettingsTabShell>
      <div
        data-setting-section="payment-methods"
        className="bg-card rounded-xl border border-border p-6"
      >
        <div className="flex items-center gap-2 mb-2">
          <CreditCard size={20} className="text-muted-foreground" />
          <h2 className="font-semibold text-foreground">{t('paymentMethods')}</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-5">{t('paymentMethodsHint')}</p>
        <div className="rounded-lg border border-border divide-y">
          {builtInMethods.map((method) => (
            <div key={method.key} className="px-3 py-2 flex justify-between text-sm">
              <span>{tPos(method.labelKey)}</span>
              <span className="text-xs text-gray-400">{t('builtIn')}</span>
            </div>
          ))}
        </div>
        <div className="mt-5 space-y-3">
          {methods.map((method) => (
            <div key={method.id} className="rounded-lg border border-border p-3 space-y-2">
              <div className="flex gap-2 items-center">
                <input
                  disabled={!canManagePaymentMethods}
                  value={names[method.id] ?? method.name}
                  onChange={(e) => {
                    if (!canManagePaymentMethods) return;
                    setNames((old) => ({ ...old, [method.id]: e.target.value }));
                  }}
                  className="flex-1 px-3 py-2 text-sm border rounded-lg disabled:bg-muted disabled:cursor-not-allowed"
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canManagePaymentMethods || names[method.id] === method.name}
                  onClick={() => update(method, { name: names[method.id] })}
                >
                  <Save size={14} />
                </Button>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    disabled={!canManagePaymentMethods}
                    checked={method.is_active}
                    onChange={(e) => update(method, { is_active: e.target.checked })}
                  />{' '}
                  {t('active')}
                </label>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canManagePaymentMethods || Boolean(method.usage_count)}
                  onClick={() => remove(method)}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
              {Boolean(method.usage_count) && canManagePaymentMethods && (
                <div className="flex gap-2 items-center">
                  <select
                    value={mergeTargets[method.id] || ''}
                    onChange={(e) =>
                      setMergeTargets((old) => ({ ...old, [method.id]: e.target.value }))
                    }
                    className="flex-1 px-2 py-1.5 text-xs border rounded-md bg-card"
                  >
                    <option value="">{t('mergeInto')}…</option>
                    <option value="card">{tPos('methodCard')}</option>
                    {methods
                      .filter((target) => target.id !== method.id)
                      .map((target) => (
                        <option key={target.id} value={target.id}>
                          {target.name}
                        </option>
                      ))}
                  </select>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!mergeTargets[method.id]}
                    onClick={() => merge(method)}
                  >
                    <Merge size={14} className="me-1" />
                    {t('merge')}
                  </Button>
                </div>
              )}
            </div>
          ))}
          {canManagePaymentMethods && (
            <div className="flex gap-2">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void add();
                }}
                placeholder={t('paymentMethodName')}
                className="flex-1 px-3 py-2 text-sm border rounded-lg"
              />
              <Button onClick={add} disabled={!newName.trim()}>
                <Plus size={14} className="me-1" />
                {tCommon('add')}
              </Button>
            </div>
          )}
        </div>
      </div>

      <div
        data-setting-section="split-checks"
        className="bg-card rounded-xl border border-border p-6 flex items-center justify-between gap-4"
      >
        <div>
          <h2 className="font-semibold text-foreground">{t('splitChecks')}</h2>
          <p className="text-sm text-muted-foreground mt-1">{t('splitChecksHint')}</p>
        </div>
        <input
          type="checkbox"
          className="size-5 disabled:cursor-not-allowed"
          disabled={!isAdmin}
          checked={splitChecksEnabled}
          onChange={async (e) => {
            if (!isAdmin) return;
            const value = e.target.checked;
            setSplitChecksEnabled(value);
            try {
              await api.put('/settings/split_checks_enabled', { value: String(value) });
            } catch {
              setSplitChecksEnabled(!value);
              toast.error(t('saveFailed'));
            }
          }}
        />
      </div>

      <div
        data-setting-section="card-transaction-id"
        className="bg-card rounded-xl border border-border p-6 flex items-center justify-between gap-4"
      >
        <div>
          <h2 id="card-transaction-id-required-label" className="font-semibold text-foreground">
            {t('cardTransactionIdRequired')}
          </h2>
          <p id="card-transaction-id-required-hint" className="text-sm text-muted-foreground mt-1">
            {t('cardTransactionIdRequiredHint')}
          </p>
        </div>
        {cardTransactionSettingState === 'error' ? (
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-destructive">{t('loadFailed')}</span>
            <Button variant="outline" size="sm" onClick={() => void loadCardTransactionSetting()}>
              {t('retry')}
            </Button>
          </div>
        ) : (
          <input
            id="card-transaction-id-required"
            type="checkbox"
            aria-labelledby="card-transaction-id-required-label"
            aria-describedby="card-transaction-id-required-hint"
            className="size-5 shrink-0 disabled:cursor-not-allowed"
            disabled={
              !isAdmin ||
              cardTransactionSettingState !== 'ready' ||
              isSavingCardTransactionIdRequired
            }
            checked={cardTransactionIdRequired}
            onChange={async (e) => {
              if (
                !isAdmin ||
                isSavingCardTransactionIdRequired ||
                cardTransactionSaveInFlightRef.current
              )
                return;
              const previousValue = cardTransactionIdRequired;
              const value = e.target.checked;
              cardTransactionSaveEpochRef.current += 1;
              cardTransactionSaveInFlightRef.current = true;
              setCardTransactionIdRequired(value);
              setIsSavingCardTransactionIdRequired(true);
              try {
                await api.put('/settings/card_transaction_id_required', { value: String(value) });
                setCardTransactionIdRequired(value);
                setCardTransactionSettingState('ready');
              } catch {
                setCardTransactionIdRequired(previousValue);
                toast.error(t('saveFailed'));
              } finally {
                cardTransactionSaveInFlightRef.current = false;
                setIsSavingCardTransactionIdRequired(false);
              }
            }}
          />
        )}
      </div>

      <div
        data-setting-section="require-open-shift"
        className="bg-card rounded-xl border border-border p-6 flex items-center justify-between gap-4"
      >
        <div>
          <h2 id="require-open-shift-label" className="font-semibold text-foreground">
            {t('requireOpenShift')}
          </h2>
          <p id="require-open-shift-hint" className="text-sm text-muted-foreground mt-1">
            {t('requireOpenShiftHint')}
          </p>
        </div>
        <input
          id="require-open-shift"
          type="checkbox"
          aria-labelledby="require-open-shift-label"
          aria-describedby="require-open-shift-hint"
          className="size-5 shrink-0 disabled:cursor-not-allowed"
          disabled={!isAdmin}
          checked={requireOpenShift}
          onChange={async (e) => {
            if (!isAdmin) return;
            const value = e.target.checked;
            setRequireOpenShift(value);
            try {
              await api.put('/settings/require_open_shift', { value: String(value) });
            } catch {
              setRequireOpenShift(!value);
              toast.error(t('saveFailed'));
            }
          }}
        />
      </div>

      <div
        data-setting-section="one-shift-per-staff"
        className="bg-card rounded-xl border border-border p-6 flex items-center justify-between gap-4"
      >
        <div>
          <h2 id="one-shift-per-staff-label" className="font-semibold text-foreground">
            {t('oneShiftPerStaff')}
          </h2>
          <p id="one-shift-per-staff-hint" className="text-sm text-muted-foreground mt-1">
            {t('oneShiftPerStaffHint')}
          </p>
          <p className="text-xs text-amber-600 dark:text-amber-400 mt-2">
            {t('oneShiftPerStaffSharedDrawerWarning')}
          </p>
        </div>
        <input
          id="one-shift-per-staff"
          type="checkbox"
          aria-labelledby="one-shift-per-staff-label"
          aria-describedby="one-shift-per-staff-hint"
          className="size-5 shrink-0 disabled:cursor-not-allowed"
          disabled={!isAdmin}
          checked={oneShiftPerStaff}
          onChange={async (e) => {
            if (!isAdmin) return;
            const value = e.target.checked;
            setOneShiftPerStaff(value);
            try {
              await api.put('/settings/one_shift_per_staff', { value: String(value) });
            } catch (err: unknown) {
              setOneShiftPerStaff(!value);
              const status = (err as { response?: { status?: number } })?.response?.status;
              if (status === 409) {
                toast.error(t('oneShiftPerStaffDisableBlocked'));
              } else {
                toast.error(t('saveFailed'));
              }
            }
          }}
        />
      </div>

      {merges.length > 0 && (
        <div className="bg-card rounded-xl border border-border p-6">
          <h2 className="font-semibold text-foreground mb-3">{t('mergeHistory')}</h2>
          <div className="space-y-2 text-sm text-muted-foreground">
            {merges.map((entry) => (
              <p key={entry.id}>
                {entry.source_name} → {entry.target_name} · {entry.affected_payments} ·{' '}
                {formatDate(entry.merged_at)}
              </p>
            ))}
          </div>
        </div>
      )}

      <div className="bg-card rounded-xl border border-border p-6 space-y-4">
        <div className="flex items-center gap-2">
          <QrCode className="size-5 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h2 className="font-semibold text-foreground">UPI Dynamic QR & Table Self-Ordering</h2>
            <p className="text-sm text-muted-foreground">
              Configure your UPI ID for POS Checkout, Customer Display, and Thermal Receipt QR codes, plus guest Table QR ordering.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              Merchant UPI ID (VPA)
            </label>
            <input
              type="text"
              placeholder="e.g. mycafe@upi"
              disabled={!isAdmin}
              value={upiVpa}
              onChange={(e) => setUpiVpa(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              Payee Display Name
            </label>
            <input
              type="text"
              placeholder="e.g. Vayunex Cafe"
              disabled={!isAdmin}
              value={upiPayeeName}
              onChange={(e) => setUpiPayeeName(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
            />
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm text-foreground">
              Print UPI QR on unpaid thermal receipts
            </span>
            <input
              type="checkbox"
              className="size-4"
              disabled={!isAdmin}
              checked={upiPrintOnReceipt}
              onChange={(e) => setUpiPrintOnReceipt(e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm text-foreground">
              Enable Table QR Self-Ordering Portal (/qr-order)
            </span>
            <input
              type="checkbox"
              className="size-4"
              disabled={!isAdmin}
              checked={qrOrderingEnabled}
              onChange={(e) => setQrOrderingEnabled(e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm text-foreground">
              Auto-send QR guest orders directly to Kitchen Display (KDS)
            </span>
            <input
              type="checkbox"
              className="size-4"
              disabled={!isAdmin}
              checked={qrOrderingAutoKds}
              onChange={(e) => setQrOrderingAutoKds(e.target.checked)}
            />
          </label>
          <div className="pt-2 border-t border-border space-y-3">
            <div>
              <p className="text-sm font-medium text-foreground">
                Live Cloud QR Menu (cPanel / 4G-5G Support)
              </p>
              <p className="text-xs text-muted-foreground">
                Set your cPanel Cloud QR Relay URL so guests can scan table QR codes using mobile
                data without needing cafe Wi-Fi. Leave blank for local Wi-Fi only.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Public Cloud QR URL (cPanel)
                </label>
                <input
                  type="url"
                  disabled={!isAdmin}
                  value={qrPublicBaseUrl}
                  onChange={(e) => setQrPublicBaseUrl(e.target.value)}
                  placeholder="https://menu.vayunexsolution.com"
                  className="w-full px-3 py-2 text-sm border rounded-lg bg-background disabled:bg-muted"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Restaurant / Store ID
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={qrCloudStoreId}
                  onChange={(e) => setQrCloudStoreId(e.target.value)}
                  placeholder="my-cafe-1"
                  className="w-full px-3 py-2 text-sm border rounded-lg bg-background disabled:bg-muted"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Cloud Sync Secret
                </label>
                <input
                  type="password"
                  disabled={!isAdmin}
                  value={qrCloudSyncSecret}
                  onChange={(e) => setQrCloudSyncSecret(e.target.value)}
                  placeholder="Optional shared secret"
                  className="w-full px-3 py-2 text-sm border rounded-lg bg-background disabled:bg-muted"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-border/60 space-y-3">
              <div>
                <div className="text-xs font-semibold text-foreground">
                  Anti-Fake QR: Location-Type Wise PIN Protection
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Control PIN requirement separately for Dine-In Tables, Hotel Rooms, and Offices / Cabins.
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <label className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-xs cursor-pointer">
                  <div>
                    <div className="font-semibold text-foreground">Dine-In Tables</div>
                    <div className="text-[11px] text-muted-foreground">Require Table PIN</div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={qrTablePinEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setQrTablePinEnabled(next);
                      if (next && !qrTablePin.trim()) {
                        setQrTablePin(String(Math.floor(1000 + Math.random() * 9000)));
                      }
                    }}
                    className="size-4 accent-primary cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-xs cursor-pointer">
                  <div>
                    <div className="font-semibold text-foreground">Hotel Rooms</div>
                    <div className="text-[11px] text-muted-foreground">Require Room PIN</div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={qrRoomPinEnabled}
                    onChange={(e) => setQrRoomPinEnabled(e.target.checked)}
                    className="size-4 accent-primary cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-xs cursor-pointer">
                  <div>
                    <div className="font-semibold text-foreground">Offices / Cabins</div>
                    <div className="text-[11px] text-muted-foreground">Require Office PIN</div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={qrOfficePinEnabled}
                    onChange={(e) => setQrOfficePinEnabled(e.target.checked)}
                    className="size-4 accent-primary cursor-pointer"
                  />
                </label>
              </div>

              {(qrRoomPinEnabled || qrOfficePinEnabled) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200/70 bg-blue-50/40 px-3 py-2 dark:border-blue-900/50 dark:bg-blue-950/20">
                  <div>
                    <div className="text-xs font-semibold text-foreground">
                      Room &amp; Office Standee PIN Mode
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Fixed PIN stays printed on the cabin/room QR standee (1-click rotate anytime in Tables).
                    </div>
                  </div>
                  <select
                    disabled={!isAdmin}
                    value={qrStandeePinRotation}
                    onChange={(e) =>
                      setQrStandeePinRotation(e.target.value as 'fixed' | 'monthly')
                    }
                    className="px-2.5 py-1.5 text-xs font-medium border rounded-lg bg-background"
                  >
                    <option value="fixed">Fixed Standee PIN (1-Click Rotate)</option>
                    <option value="monthly">Auto-change: Every Month (Monthly)</option>
                  </select>
                </div>
              )}

              {qrTablePinEnabled && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    disabled={!isAdmin}
                    value={qrTablePin}
                    onChange={(e) => setQrTablePin(e.target.value)}
                    placeholder="4-digit PIN (e.g. 4821)"
                    className="w-36 px-3 py-1.5 text-sm font-bold tracking-widest border rounded-lg bg-background"
                  />
                  <select
                    disabled={!isAdmin}
                    value={qrTablePinRotation}
                    onChange={(e) =>
                      setQrTablePinRotation(
                        e.target.value as 'manual' | 'per_order' | 'daily' | 'weekly' | 'monthly',
                      )
                    }
                    className="px-2.5 py-1.5 text-xs font-medium border rounded-lg bg-background"
                    title="Auto-change PIN schedule"
                  >
                    <option value="manual">Change: Manual</option>
                    <option value="per_order">Auto-change: After Every Order</option>
                    <option value="daily">Auto-change: Every Day (Daily)</option>
                    <option value="weekly">Auto-change: Every Week (Weekly)</option>
                    <option value="monthly">Auto-change: Every Month (Monthly)</option>
                  </select>
                  {isAdmin && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setQrTablePin(String(Math.floor(1000 + Math.random() * 9000)))
                      }
                    >
                      New Random PIN
                    </Button>
                  )}
                </div>
              )}

              {qrBlockedDevices.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <div className="text-xs font-semibold text-foreground">
                    Blocked QR Devices ({qrBlockedDevices.length})
                  </div>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {qrBlockedDevices.map((dev) => (
                      <div
                        key={dev.device_id}
                        className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-semibold">{dev.label || 'Unknown Device'}</span>
                          <span className="ml-2 text-muted-foreground font-mono text-[11px]">
                            {dev.device_id.slice(0, 14)}…
                          </span>
                        </div>
                        {isAdmin && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={async () => {
                              try {
                                const res = await api.post('/public/qr-order/unblock-device', {
                                  device_id: dev.device_id,
                                });
                                setQrBlockedDevices(res.data?.blocked_devices || []);
                                toast.success('Device unblocked');
                              } catch {
                                toast.error('Failed to unblock device');
                              }
                            }}
                          >
                            Unblock
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {isAdmin && (
          <div className="pt-2 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={savingUpi}
              onClick={async () => {
                setSavingUpi(true);
                try {
                  await api.put('/settings/upi_vpa', { value: upiVpa.trim() });
                  await api.put('/settings/upi_payee_name', { value: upiPayeeName.trim() });
                  await api.put('/settings/upi_print_on_receipt', {
                    value: String(upiPrintOnReceipt),
                  });
                  await api.put('/settings/qr_ordering_enabled', {
                    value: String(qrOrderingEnabled),
                  });
                  await api.put('/settings/qr_ordering_auto_kds', {
                    value: String(qrOrderingAutoKds),
                  });
                  await api.put('/settings/qr_table_pin_enabled', {
                    value: String(qrTablePinEnabled),
                  });
                  await api.put('/settings/qr_room_pin_enabled', {
                    value: String(qrRoomPinEnabled),
                  });
                  await api.put('/settings/qr_office_pin_enabled', {
                    value: String(qrOfficePinEnabled),
                  });
                  await api.put('/settings/qr_table_pin', {
                    value: qrTablePin.trim(),
                  });
                  await api.put('/settings/qr_table_pin_rotation', {
                    value: qrTablePinRotation,
                  });
                  await api.put('/settings/qr_standee_pin_rotation', {
                    value: qrStandeePinRotation,
                  });
                  await api.put('/settings/qr_table_pin_rotated_at', {
                    value: new Date().toISOString(),
                  });
                  await api.put('/settings/qr_public_base_url', {
                    value: qrPublicBaseUrl.trim().replace(/\/+$/, ''),
                  });
                  await api.put('/settings/qr_cloud_store_id', {
                    value: qrCloudStoreId.trim(),
                  });
                  await api.put('/settings/qr_cloud_sync_secret', {
                    value: qrCloudSyncSecret.trim(),
                  });
                  await api.post('/public/qr-order/sync-cloud').catch(() => {});
                  toast.success('UPI & QR Ordering settings saved');
                } catch (err: unknown) {
                  const errResp =
                    typeof err === 'object' && err !== null && 'response' in err
                      ? (err as { response?: { data?: { error?: unknown } } }).response
                      : undefined;
                  const msg = errResp?.data?.error;
                  toast.error(typeof msg === 'string' ? msg : 'Failed to save UPI settings');
                } finally {
                  setSavingUpi(false);
                }
              }}
              className="gap-1.5"
            >
              <Save className="size-4" />
              {savingUpi ? 'Saving...' : 'Save UPI & QR Settings'}
            </Button>
            {qrPublicBaseUrl.trim() && (
              <Button
                type="button"
                variant="outline"
                disabled={syncingCloudQr}
                onClick={async () => {
                  setSyncingCloudQr(true);
                  try {
                    const res = await api.post('/public/qr-order/sync-cloud');
                    toast.success(
                      `Live menu synced! (${res.data?.pulledOrders ?? 0} new cloud orders pulled)`,
                    );
                  } catch (err: unknown) {
                    const errResp =
                      typeof err === 'object' && err !== null && 'response' in err
                        ? (err as { response?: { data?: { error?: string } } }).response
                        : undefined;
                    toast.error(errResp?.data?.error || 'Failed to sync menu to cloud relay');
                  } finally {
                    setSyncingCloudQr(false);
                  }
                }}
              >
                {syncingCloudQr ? 'Syncing...' : 'Sync Live Menu to Cloud Now'}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Vayunex Super Admin License & Sync */}
      <div
        data-setting-section="vayunex-license"
        className="bg-card rounded-xl border border-border p-6 space-y-4 mt-6"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-foreground">Vayunex License &amp; Super Admin Sync</h2>
            <p className="text-xs text-muted-foreground">
              Connect this POS to your Vayunex Super Admin Panel to activate your license and
              auto-configure Cloud QR Store ID.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
              licenseStatus === 'active'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : licenseStatus === 'suspended' || licenseStatus === 'expired'
                  ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                  : 'bg-muted text-muted-foreground'
            }`}
          >
            {licenseStatus}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Super Admin Server URL
            </label>
            <input
              type="url"
              disabled={!isAdmin}
              value={licenseServerUrl}
              onChange={(e) => setLicenseServerUrl(e.target.value)}
              placeholder="https://admin.vayunexsolution.com"
              className="w-full px-3 py-2 text-sm border rounded-lg bg-background disabled:bg-muted"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              License Key
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={licenseKey}
              onChange={(e) => setLicenseKey(e.target.value)}
              placeholder="CNX-XXXX-XXXX-XXXX"
              className="w-full px-3 py-2 text-sm border rounded-lg bg-background font-mono disabled:bg-muted"
            />
          </div>
        </div>

        {licenseExpiresAt && (
          <p className="text-xs text-muted-foreground">
            Expires: <span className="font-medium text-foreground">{licenseExpiresAt.slice(0, 10)}</span>
          </p>
        )}

        {isAdmin && (
          <Button
            type="button"
            disabled={verifyingLicense}
            onClick={async () => {
              setVerifyingLicense(true);
              try {
                const res = await api.post('/license/verify', {
                  server_url: licenseServerUrl.trim(),
                  license_key: licenseKey.trim(),
                });
                const st = res.data?.state || {};
                setLicenseStatus(st.license_status || res.data?.status || 'active');
                setLicenseExpiresAt(st.license_expires_at || res.data?.expires_at || '');
                if (res.data?.valid) {
                  toast.success(res.data?.message || 'License verified & synced!');
                  await load();
                } else {
                  toast.error(res.data?.message || 'License invalid or suspended');
                }
              } catch (err: unknown) {
                const errResp =
                  typeof err === 'object' && err !== null && 'response' in err
                    ? (err as { response?: { data?: { message?: string; error?: string } } })
                        .response
                    : undefined;
                toast.error(errResp?.data?.message || errResp?.data?.error || 'Verification failed');
              } finally {
                setVerifyingLicense(false);
              }
            }}
          >
            {verifyingLicense ? 'Verifying...' : 'Verify & Sync License'}
          </Button>
        )}
      </div>
    </SettingsTabShell>
  );
}
