'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Bike,
  RefreshCw,
  Plus,
  ShieldCheck,
  FileCheck2,
  IndianRupee,
  Radio,
  CheckCircle2,
  XCircle,
  KeyRound,
  Settings,
  ExternalLink,
  Copy,
  UserCheck,
  Ban,
  History,
} from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

interface RiderRow {
  id: string;
  name: string;
  phone: string;
  vehicle_type: string;
  vehicle_number: string | null;
  upi_id: string | null;
  is_on_duty: number;
  is_active: number;
  kyc_status: 'pending' | 'approved' | 'rejected';
  kyc_notes: string | null;
  last_seen_at: string | null;
  pending_docs: number;
  unsettled_cod_cash: number;
  active_orders: number;
}

interface DeliveryOrderRow {
  id: string;
  order_number: string;
  status: string;
  total: number;
  payment_status: string;
  created_at: string;
  delivery_status: string | null;
  delivery_rider_id: string | null;
  delivery_otp: string | null;
  delivery_payment_mode: string | null;
  delivery_cod_settled: number;
  delivery_notes: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_address: string | null;
  rider_name: string | null;
  rider_phone: string | null;
}

interface RiderDocumentRow {
  id: string;
  rider_id: string;
  doc_type: string;
  original_name: string | null;
  mime_type: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewer_note: string | null;
  created_at: string;
}

interface RiderLogRow {
  id: string;
  rider_id: string;
  rider_name: string | null;
  rider_phone: string | null;
  order_id: string | null;
  order_number: string | null;
  event_type: string;
  amount: number | null;
  payment_mode: string | null;
  note: string | null;
  created_at: string;
}

function fmtMoney(n: number): string {
  return `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function getErrMsg(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { error?: string } } };
  return e?.response?.data?.error || fallback;
}

export default function DeliveryPage() {
  const [tab, setTab] = useState<'dispatch' | 'riders' | 'cod' | 'history' | 'settings'>('dispatch');
  const [riders, setRiders] = useState<RiderRow[]>([]);
  const [orders, setOrders] = useState<DeliveryOrderRow[]>([]);
  const [logs, setLogs] = useState<RiderLogRow[]>([]);
  const [logRiderFilter, setLogRiderFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [addRiderOpen, setAddRiderOpen] = useState(false);
  const [riderForm, setRiderForm] = useState({
    name: '',
    phone: '',
    pin: '',
    vehicle_type: 'bike',
    vehicle_number: '',
    upi_id: '',
  });

  const [kycRider, setKycRider] = useState<RiderRow | null>(null);
  const [kycDocs, setKycDocs] = useState<RiderDocumentRow[]>([]);
  const [kycPreviews, setKycPreviews] = useState<Record<string, { url: string; mime: string }>>({});
  const [kycLoading, setKycLoading] = useState(false);
  const [reviewingDocId, setReviewingDocId] = useState<string | null>(null);
  const [rejectingDocId, setRejectingDocId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('Unclear photo');

  const [settings, setSettings] = useState({
    delivery_portal_url: 'https://foodnex-delivery.vayunexsolution.com',
    delivery_auto_broadcast_kds: true,
    delivery_require_otp: true,
    delivery_require_pod_photo: false,
    delivery_allow_rider_khata: true,
    delivery_kyc_provider: 'manual',
    delivery_kyc_api_key: '',
    delivery_kyc_api_key_set: false,
  });

  const fetchOverview = useCallback(async () => {
    const [ovRes, setRes] = await Promise.all([
      api.get<{ riders: RiderRow[]; orders: DeliveryOrderRow[]; logs?: RiderLogRow[] }>('/delivery/overview'),
      api.get('/delivery/settings'),
    ]);
    return {
      riders: ovRes.data.riders || [],
      orders: ovRes.data.orders || [],
      logs: ovRes.data.logs || [],
      settings: setRes.data,
    };
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchOverview();
      setRiders(data.riders);
      setOrders(data.orders);
      setLogs(data.logs);
      if (data.settings) setSettings(data.settings);
    } catch {
      toast.error('Failed to load delivery dashboard');
    } finally {
      setLoading(false);
    }
  }, [fetchOverview]);

  useEffect(() => {
    let cancelled = false;
    fetchOverview()
      .then((data) => {
        if (cancelled) return;
        setRiders(data.riders);
        setOrders(data.orders);
        setLogs(data.logs);
        if (data.settings) setSettings(data.settings);
      })
      .catch(() => {
        if (!cancelled) toast.error('Failed to load delivery dashboard');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const timer = setInterval(() => {
      void fetchOverview()
        .then((data) => {
          if (cancelled) return;
          setRiders(data.riders);
          setOrders(data.orders);
          setLogs(data.logs);
        })
        .catch(() => {});
    }, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [fetchOverview]);

  const handleCloudSync = async () => {
    setSyncing(true);
    try {
      const res = await api.post<{ synced: boolean; reason?: string }>('/delivery/sync');
      if (res.data.synced) {
        toast.success('Synced with Delivery Portal');
        await loadOverview();
      } else {
        toast.error('Set Store ID & Sync Secret in Settings → Payment Methods & QR Ordering first');
      }
    } catch {
      toast.error('Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleAddRider = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/delivery/riders', riderForm);
      toast.success('Rider added! Approve KYC or let rider upload documents.');
      setAddRiderOpen(false);
      setRiderForm({ name: '', phone: '', pin: '', vehicle_type: 'bike', vehicle_number: '', upi_id: '' });
      await loadOverview();
    } catch (err: unknown) {
      toast.error(getErrMsg(err, 'Could not add rider'));
    }
  };

  const closeKycModal = () => {
    Object.values(kycPreviews).forEach((p) => {
      try {
        URL.revokeObjectURL(p.url);
      } catch {}
    });
    setKycPreviews({});
    setKycRider(null);
  };

  const openKycModal = async (rider: RiderRow) => {
    Object.values(kycPreviews).forEach((p) => {
      try {
        URL.revokeObjectURL(p.url);
      } catch {}
    });
    setKycPreviews({});
    setKycRider(rider);
    setKycLoading(true);
    try {
      const res = await api.get<{ documents: RiderDocumentRow[] }>(
        `/delivery/riders/${encodeURIComponent(rider.id)}/documents`,
      );
      const docs = res.data.documents || [];
      setKycDocs(docs);
      const loaded: Record<string, { url: string; mime: string }> = {};
      await Promise.all(
        docs.map(async (d) => {
          try {
            const fileRes = await api.get<Blob>(
              `/delivery/documents/${encodeURIComponent(d.id)}/file`,
              { responseType: 'blob' },
            );
            const mime = d.mime_type || fileRes.data.type || 'image/jpeg';
            loaded[d.id] = { url: URL.createObjectURL(fileRes.data), mime };
          } catch {}
        }),
      );
      setKycPreviews(loaded);
    } catch {
      toast.error('Failed to load rider KYC documents');
    } finally {
      setKycLoading(false);
    }
  };

  const handleReviewDoc = async (docId: string, status: 'approved' | 'rejected', reason?: string) => {
    setReviewingDocId(docId);
    try {
      await api.patch(`/delivery/documents/${encodeURIComponent(docId)}`, {
        status,
        reviewer_note: status === 'rejected' ? (reason || 'Unclear photo').trim() : undefined,
      });
      setKycDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, status } : d)));
      setRejectingDocId(null);
      toast.success(`Document marked ${status}`);
      await loadOverview();
    } catch (err: unknown) {
      toast.error(getErrMsg(err, 'Failed to update document status'));
    } finally {
      setReviewingDocId(null);
    }
  };

  const handleAssignRider = async (orderId: string, riderId: string) => {
    if (!riderId) return;
    try {
      await api.post(`/delivery/orders/${encodeURIComponent(orderId)}/assign`, { rider_id: riderId });
      toast.success('Rider assigned');
      await loadOverview();
    } catch (err: unknown) {
      toast.error(getErrMsg(err, 'Assignment failed'));
    }
  };

  const handleBroadcastOrder = async (orderId: string) => {
    try {
      await api.post(`/delivery/orders/${encodeURIComponent(orderId)}/broadcast`);
      toast.success('Order broadcasted to all On-Duty riders!');
      await loadOverview();
    } catch {
      toast.error('Broadcast failed');
    }
  };

  const handleSettleCod = async (rider: RiderRow) => {
    if (!window.confirm(`Confirm ${fmtMoney(rider.unsettled_cod_cash)} cash received from ${rider.name}?`)) {
      return;
    }
    try {
      const res = await api.post<{ settled_amount: number }>(
        `/delivery/riders/${encodeURIComponent(rider.id)}/settle-cod`,
      );
      toast.success(`Settled ${fmtMoney(res.data.settled_amount)} from ${rider.name}`);
      await loadOverview();
    } catch (err: unknown) {
      toast.error(getErrMsg(err, 'Settlement failed'));
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/delivery/settings', settings);
      toast.success('Delivery settings saved');
    } catch {
      toast.error('Failed to save settings');
    }
  };

  const approvedRiders = riders.filter((r) => r.is_active && r.kyc_status === 'approved');
  const totalUnsettledCod = riders.reduce((s, r) => s + Number(r.unsettled_cod_cash || 0), 0);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <Bike className="size-6 text-blue-600" />
            Delivery &amp; Riders
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Auto-broadcast KDS orders, verify Rider KYC documents, prevent duplicate accepts, and settle COD cash.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAddRiderOpen(true)}
            className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 flex items-center gap-1.5"
          >
            <Plus className="size-4" />
            Add Rider
          </button>
          <button
            type="button"
            onClick={handleCloudSync}
            disabled={syncing}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted flex items-center gap-1.5"
          >
            <RefreshCw className={`size-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync Rider Portal
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">On-Duty Approved Riders</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">
            {riders.filter((r) => r.is_active && r.is_on_duty && r.kyc_status === 'approved').length}
            <span className="text-sm font-normal text-muted-foreground"> / {riders.length} total</span>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Broadcasting / Active Orders</div>
          <div className="text-2xl font-bold text-blue-600 mt-1">
            {orders.filter((o) => o.delivery_status && o.delivery_status !== 'delivered').length}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Pending KYC Reviews</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">
            {riders.filter((r) => r.kyc_status === 'pending' || r.pending_docs > 0).length}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Unsettled COD Cash-in-Hand</div>
          <div className="text-2xl font-bold text-red-600 mt-1">{fmtMoney(totalUnsettledCod)}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        {(
          [
            ['dispatch', 'Live Dispatch Board', Radio],
            ['riders', 'Riders & KYC Vault', ShieldCheck],
            ['cod', 'COD Cash Settlement', IndianRupee],
            ['history', 'History & Logs', History],
            ['settings', 'Portal & Rules', Settings],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              tab === key ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-muted-foreground'
            }`}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Live Dispatch */}
      {tab === 'dispatch' && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer &amp; Address</th>
                  <th className="px-4 py-3">Amount &amp; OTP</th>
                  <th className="px-4 py-3">Delivery Status</th>
                  <th className="px-4 py-3">Rider</th>
                  <th className="px-4 py-3 text-right">Dispatch Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      Loading delivery orders...
                    </td>
                  </tr>
                ) : orders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      No delivery orders yet. Create a Delivery order from POS to see it here!
                    </td>
                  </tr>
                ) : (
                  orders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="font-bold">#{ord.order_number}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {new Date(ord.created_at).toLocaleTimeString()}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-semibold">{ord.customer_name || 'Walk-in Delivery'}</div>
                        <div className="text-xs text-muted-foreground truncate">
                          {ord.customer_phone || ''} {ord.customer_address ? `• ${ord.customer_address}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold">{fmtMoney(ord.total)}</div>
                        {ord.delivery_otp && (
                          <span className="inline-block rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono font-bold">
                            OTP: {ord.delivery_otp}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            ord.delivery_status === 'delivered'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ord.delivery_status === 'broadcasting'
                                ? 'bg-amber-100 text-amber-800'
                                : ord.delivery_status
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {ord.delivery_status || 'Waiting Kitchen'}
                        </span>
                        {ord.delivery_payment_mode && (
                          <div className="text-[10px] uppercase text-muted-foreground mt-0.5">
                            Paid via: {ord.delivery_payment_mode}
                          </div>
                        )}
                        {ord.delivery_notes && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 italic">
                            &ldquo;{ord.delivery_notes}&rdquo;
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {ord.rider_name ? (
                          <div>
                            <div className="font-semibold">{ord.rider_name}</div>
                            <div className="text-muted-foreground">{ord.rider_phone}</div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {ord.delivery_status !== 'delivered' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleBroadcastOrder(ord.id)}
                                className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                Broadcast
                              </button>
                              <select
                                defaultValue=""
                                onChange={(e) => handleAssignRider(ord.id, e.target.value)}
                                className="rounded-md border border-border bg-background px-2 py-1 text-xs"
                              >
                                <option value="" disabled>
                                  Assign Rider...
                                </option>
                                {approvedRiders.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.name} {r.is_on_duty ? '(On Duty)' : ''}
                                  </option>
                                ))}
                              </select>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Riders & KYC Vault */}
      {tab === 'riders' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {riders.map((r) => (
            <div key={r.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-base">{r.name}</h3>
                  <p className="text-xs text-muted-foreground">
                    {r.phone} • {r.vehicle_type} {r.vehicle_number || ''}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    r.kyc_status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : r.kyc_status === 'rejected'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  KYC: {r.kyc_status}
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    r.is_on_duty ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {r.is_on_duty ? 'On Duty' : 'Off Duty'}
                </span>
                <span className="text-muted-foreground">Active Orders: {r.active_orders}</span>
                {r.pending_docs > 0 && (
                  <span className="text-amber-700 font-semibold">{r.pending_docs} pending doc(s)</span>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => openKycModal(r)}
                  className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted flex items-center gap-1"
                >
                  <FileCheck2 className="size-3.5" />
                  KYC Docs
                </button>
                {r.kyc_status !== 'approved' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.patch(`/delivery/riders/${r.id}`, { kyc_status: 'approved' });
                      toast.success(`${r.name} KYC approved`);
                      await loadOverview();
                    }}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 flex items-center gap-1"
                  >
                    <UserCheck className="size-3.5" />
                    Approve
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    const pin = window.prompt(`Enter new 4-6 digit PIN for ${r.name}:`);
                    if (!pin) return;
                    try {
                      await api.patch(`/delivery/riders/${r.id}`, { pin });
                      toast.success('PIN updated & old rider sessions revoked');
                    } catch (err: unknown) {
                      toast.error(getErrMsg(err, 'Failed'));
                    }
                  }}
                  className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted flex items-center gap-1"
                >
                  <KeyRound className="size-3.5" />
                  PIN
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.patch(`/delivery/riders/${r.id}`, { is_active: !r.is_active });
                    toast.success(r.is_active ? 'Rider suspended' : 'Rider reactivated');
                    await loadOverview();
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1 ${
                    r.is_active ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  <Ban className="size-3.5" />
                  {r.is_active ? 'Suspend' : 'Activate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 3: COD Cash Settlement */}
      {tab === 'cod' && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-3">Rider</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Unsettled COD Cash-in-Hand</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {riders.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-semibold">{r.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{r.phone}</td>
                  <td className="px-4 py-3 font-bold text-red-600">
                    {fmtMoney(r.unsettled_cod_cash || 0)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={!r.unsettled_cod_cash}
                      onClick={() => handleSettleCod(r)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      Settle Cash to Counter
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 4: Rider History & Logs */}
      {tab === 'history' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Permanent Rider Activity &amp; Delivery History</h3>
            <select
              value={logRiderFilter}
              onChange={(e) => setLogRiderFilter(e.target.value)}
              className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Riders</option>
              {riders.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.phone})
                </option>
              ))}
            </select>
          </div>
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Rider</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Order / Amount</th>
                  <th className="px-4 py-3">Description / Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs
                  .filter((l) => logRiderFilter === 'all' || l.rider_id === logRiderFilter)
                  .map((l) => (
                    <tr key={l.id} className="hover:bg-muted/30">
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        {new Date(l.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold">{l.rider_name || 'Rider'}</div>
                        <div className="text-[11px] text-muted-foreground">{l.rider_phone || ''}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase">
                          {l.event_type.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {l.order_number ? <span className="font-bold">#{l.order_number} </span> : ''}
                        {l.amount != null ? <span className="font-bold text-emerald-600">{fmtMoney(l.amount)}</span> : '—'}
                        {l.payment_mode ? <span className="ml-1 uppercase text-muted-foreground">({l.payment_mode})</span> : ''}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{l.note || '—'}</td>
                    </tr>
                  ))}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No rider activity logs recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Settings */}
      {tab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="max-w-2xl rounded-xl border border-border bg-card p-6 space-y-4">
          <div>
            <label className="text-xs font-semibold">Rider Mobile PWA Portal Domain</label>
            <div className="flex gap-2 mt-1">
              <input
                type="url"
                value={settings.delivery_portal_url}
                onChange={(e) => setSettings({ ...settings, delivery_portal_url: e.target.value })}
                className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(settings.delivery_portal_url);
                  toast.success('Portal URL copied');
                }}
                className="rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted flex items-center gap-1"
              >
                <Copy className="size-3.5" />
                Copy
              </button>
              <a
                href={settings.delivery_portal_url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted flex items-center gap-1"
              >
                <ExternalLink className="size-3.5" />
                Open
              </a>
            </div>
          </div>

          <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
            <span>Auto-broadcast delivery orders to On-Duty riders when KDS marks &ldquo;Preparing&rdquo;</span>
            <input
              type="checkbox"
              checked={settings.delivery_auto_broadcast_kds}
              onChange={(e) => setSettings({ ...settings, delivery_auto_broadcast_kds: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
            <span>Require 4-Digit Delivery OTP on order completion</span>
            <input
              type="checkbox"
              checked={settings.delivery_require_otp}
              onChange={(e) => setSettings({ ...settings, delivery_require_otp: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
            <span>Allow Riders to mark regular orders as Khata (Pay Later)</span>
            <input
              type="checkbox"
              checked={settings.delivery_allow_rider_khata}
              onChange={(e) => setSettings({ ...settings, delivery_allow_rider_khata: e.target.checked })}
            />
          </label>

          <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
            <div className="text-xs font-bold text-foreground">
              Rider KYC Verification Mode (Live Selfie + Optional DigiLocker / Aadhaar API)
            </div>
            <p className="text-[11px] text-muted-foreground">
              Default mode verifies Rider Live Selfie + Aadhaar/DL/RC inside the private KYC Vault. Connect a licensed Indian KYC provider (Surepass / Setu / Cashfree) to enable instant DigiLocker verification.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={settings.delivery_kyc_provider || 'manual'}
                onChange={(e) => setSettings({ ...settings, delivery_kyc_provider: e.target.value })}
                className="rounded-lg border border-border bg-background px-3 py-2 text-xs"
              >
                <option value="manual">Manual Live Selfie + Photo Vault (Free)</option>
                <option value="surepass">Surepass (DigiLocker / Aadhaar OTP)</option>
                <option value="setu">Setu (DigiLocker API)</option>
                <option value="cashfree">Cashfree Verification Suite</option>
              </select>
              {settings.delivery_kyc_provider !== 'manual' && (
                <input
                  type="password"
                  placeholder={settings.delivery_kyc_api_key_set ? 'API Key Saved (enter to replace)' : 'Paste Provider API Key / Token'}
                  value={settings.delivery_kyc_api_key || ''}
                  onChange={(e) => setSettings({ ...settings, delivery_kyc_api_key: e.target.value })}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-xs"
                />
              )}
            </div>
          </div>

          <button
            type="submit"
            className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
          >
            Save Delivery Settings
          </button>
        </form>
      )}

      {/* Add Rider Modal */}
      {addRiderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleAddRider} className="w-full max-w-md rounded-2xl border border-border bg-card p-5 space-y-3">
            <h3 className="text-base font-bold">Add Delivery Rider</h3>
            <input
              required
              placeholder="Full Name"
              value={riderForm.name}
              onChange={(e) => setRiderForm({ ...riderForm, name: e.target.value })}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="10-Digit Mobile Number"
              value={riderForm.phone}
              onChange={(e) => setRiderForm({ ...riderForm, phone: e.target.value })}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Login PIN (4-6 digits)"
              value={riderForm.pin}
              onChange={(e) => setRiderForm({ ...riderForm, pin: e.target.value })}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={riderForm.vehicle_type}
                onChange={(e) => setRiderForm({ ...riderForm, vehicle_type: e.target.value })}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              >
                <option value="bike">Bike / Scooter</option>
                <option value="ev">Electric Scooter</option>
                <option value="cycle">Cycle / Walk</option>
              </select>
              <input
                placeholder="Vehicle No (e.g. DL01AB1234)"
                value={riderForm.vehicle_number}
                onChange={(e) => setRiderForm({ ...riderForm, vehicle_number: e.target.value })}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <input
              placeholder="Rider UPI ID (Optional)"
              value={riderForm.upi_id}
              onChange={(e) => setRiderForm({ ...riderForm, upi_id: e.target.value })}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddRiderOpen(false)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Create Rider
              </button>
            </div>
          </form>
        </div>
      )}

      {/* KYC Documents Vault Modal */}
      {kycRider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-border bg-card p-5 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">KYC Vault — {kycRider.name}</h3>
                <p className="text-xs text-muted-foreground">
                  Stored privately (authenticated inline preview). Match Live Selfie with Aadhaar, PAN, DL &amp; RC.
                </p>
              </div>
              <button
                type="button"
                onClick={closeKycModal}
                className="rounded-lg border border-border px-3 py-1.5 text-xs"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['selfie', 'aadhaar', 'dl', 'pan', 'rc'] as const).map((reqType) => {
                const matched = kycDocs.find((d) => d.doc_type === reqType);
                const badgeCls =
                  matched?.status === 'approved'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : matched?.status === 'rejected'
                      ? 'bg-red-100 text-red-800 border-red-300'
                      : matched
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-muted text-muted-foreground border-border';
                return (
                  <span key={reqType} className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${badgeCls}`}>
                    {reqType}: {matched ? matched.status : 'missing'}
                  </span>
                );
              })}
            </div>

            {kycLoading ? (
              <div className="py-6 text-center text-sm text-muted-foreground">Loading documents...</div>
            ) : kycDocs.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                No documents uploaded by this rider yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {kycDocs.map((doc) => {
                  const preview = kycPreviews[doc.id];
                  const isPdf = (preview?.mime || doc.mime_type || '').includes('pdf');
                  return (
                    <div
                      key={doc.id}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-border p-3 bg-background/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-sm uppercase">{doc.doc_type}</div>
                          <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                            {doc.original_name} • <strong>{doc.status}</strong>
                          </div>
                        </div>
                      </div>

                      {preview ? (
                        isPdf ? (
                          <div className="rounded-lg border border-border bg-muted/40 p-3 text-center">
                            <a
                              href={preview.url}
                              download={doc.original_name}
                              className="text-xs font-semibold text-blue-600 underline"
                            >
                              Download PDF ({doc.original_name})
                            </a>
                          </div>
                        ) : (
                          <a href={preview.url} download={doc.original_name} title="Click to download">
                            <img
                              src={preview.url}
                              alt={doc.doc_type}
                              className="w-full h-44 object-cover rounded-lg border border-border bg-black/5"
                            />
                          </a>
                        )
                      ) : (
                        <div className="h-32 rounded-lg border border-dashed border-border flex items-center justify-center text-xs text-muted-foreground">
                          Preview unavailable
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={reviewingDocId === doc.id}
                          onClick={() => void handleReviewDoc(doc.id, 'approved')}
                          className="flex-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white flex items-center justify-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 className="size-3" />{' '}
                          {reviewingDocId === doc.id ? 'Saving...' : doc.status === 'approved' ? 'Approved' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          disabled={reviewingDocId === doc.id}
                          onClick={() => {
                            setRejectingDocId(rejectingDocId === doc.id ? null : doc.id);
                            setRejectReason('Unclear photo');
                          }}
                          className="flex-1 rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white flex items-center justify-center gap-1 disabled:opacity-50"
                        >
                          <XCircle className="size-3" /> Reject
                        </button>
                      </div>
                      {rejectingDocId === doc.id && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Rejection reason..."
                            className="flex-1 rounded-md border border-border bg-background px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            disabled={reviewingDocId === doc.id}
                            onClick={() => void handleReviewDoc(doc.id, 'rejected', rejectReason)}
                            className="rounded-md bg-red-700 px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            Confirm
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
