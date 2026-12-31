'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BookOpenCheck,
  Search,
  IndianRupee,
  MessageCircle,
  Download,
  CheckCircle2,
  Ban,
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
  Monitor,
  QrCode,
  Bike,
  LayoutGrid,
  List,
} from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/auth';
import { tenantCan } from '@/lib/permissions';

interface KhataSummary {
  total_receivable: number;
  total_udhaar: number;
  total_paid: number;
  pending_accounts: number;
  over_limit_accounts: number;
  collected_today: number;
  udhaar_today: number;
  channel_breakdown?: {
    delivery_udhaar: number;
    qr_udhaar: number;
    pos_udhaar: number;
    delivery_pending_accounts: number;
  };
}

interface KhataAccountRow {
  customer_id: string;
  name: string;
  phone: string | null;
  address: string | null;
  credit_limit: number;
  total_udhaar: number;
  total_paid: number;
  current_balance: number;
  is_blocked: number;
  notes: string | null;
  last_transaction_at: string | null;
  last_reminder_at?: string | null;
  delivery_udhaar?: number;
  qr_udhaar?: number;
  pos_udhaar?: number;
  total_orders?: number;
  delivery_orders?: number;
  qr_orders?: number;
  pos_orders?: number;
}

interface KhataLinkedOrder {
  id: string;
  order_number: string;
  type: string;
  order_source: string | null;
  total: number;
  status: string;
  delivery_status: string | null;
  delivery_payment_mode: string | null;
  resolved_payment_mode?: string | null;
  delivery_address?: string | null;
  delivery_notes?: string | null;
  special_instructions?: string | null;
  items_summary?: string | null;
  created_at: string;
  location_name: string | null;
  location_type: string | null;
  rider_name: string | null;
}

interface KhataPaymentSummary {
  cash_paid: number;
  upi_paid: number;
  card_paid: number;
  khata_settled: number;
  khata_pending: number;
  advance_balance?: number;
}

function formatBalanceBadge(bal: number): { label: string; value: string; cls: string } {
  const n = Number(bal || 0);
  if (n > 0) return { label: 'Pending', value: fmtMoney(n), cls: 'text-red-600' };
  if (n < 0) return { label: 'Advance', value: fmtMoney(Math.abs(n)), cls: 'text-emerald-600' };
  return { label: 'Settled', value: fmtMoney(0), cls: 'text-emerald-600' };
}

interface KhataProfileStats {
  total_orders: number;
  total_spent: number;
  delivery_orders: number;
  qr_orders: number;
  pos_orders: number;
  last_order_at: string | null;
}

interface KhataTransaction {
  id: string;
  customer_id: string;
  order_id: string | null;
  type: 'udhaar' | 'jama' | 'adjustment';
  amount: number;
  payment_mode: string | null;
  source: string;
  note: string | null;
  actor_id: string | null;
  created_at: string;
}

function fmtMoney(n: number): string {
  return `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function getErrMsg(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { error?: string } } };
  return e?.response?.data?.error || fallback;
}

export default function KhataPage() {
  const { currentTenant } = useAuthStore();
  const isManagerOrOwner = tenantCan(currentTenant, 'customers.edit');

  const [summary, setSummary] = useState<KhataSummary | null>(null);
  const [accounts, setAccounts] = useState<KhataAccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | 'pos' | 'qr' | 'delivery'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'over_limit' | 'blocked'>('all');
  const [sortBy, setSortBy] = useState<'balance' | 'recent' | 'name'>('balance');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [showAllCustomers, setShowAllCustomers] = useState(false);

  const [reminderModal, setReminderModal] = useState<{
    customerId: string;
    customerName: string;
    phone: string | null;
    pendingBalance: number;
    upiVpa: string;
    storeName: string;
    qrDataUrl: string;
    message: string;
    whatsappConnected: boolean;
  } | null>(null);
  const [reminderLoading, setReminderLoading] = useState(false);
  const [sendingReminder, setSendingReminder] = useState(false);

  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{
    customer: { id: string; name: string; phone: string | null; address: string | null };
    account: KhataAccountRow;
    transactions: KhataTransaction[];
    recent_orders?: KhataLinkedOrder[];
    profile_stats?: KhataProfileStats;
    payment_summary?: KhataPaymentSummary;
    store_upi: { upi_vpa: string; upi_payee_name: string; business_name: string };
  } | null>(null);

  const [entryModal, setEntryModal] = useState<{
    mode: 'jama' | 'udhaar';
    customerId: string;
    customerName: string;
    currentBalance: number;
  } | null>(null);
  const [entryAmount, setEntryAmount] = useState('');
  const [entryPaymentMode, setEntryPaymentMode] = useState<'cash' | 'upi' | 'card'>('cash');
  const [entryNote, setEntryNote] = useState('');
  const [overrideLimit, setOverrideLimit] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [limitEdit, setLimitEdit] = useState('');

  const fetchKhata = useCallback(async () => {
    const [sumRes, accRes] = await Promise.all([
      api.get<KhataSummary>('/khata/summary'),
      api.get<{ accounts: KhataAccountRow[] }>('/khata/accounts', {
        params: {
          q: search || undefined,
          all: showAllCustomers ? '1' : undefined,
          channel: channelFilter !== 'all' ? channelFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          sort: sortBy,
        },
      }),
    ]);
    return { sum: sumRes.data, accounts: accRes.data.accounts || [] };
  }, [search, showAllCustomers, channelFilter, statusFilter, sortBy]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchKhata();
      setSummary(data.sum);
      setAccounts(data.accounts);
    } catch {
      toast.error('Failed to load Khata ledger');
    } finally {
      setLoading(false);
    }
  }, [fetchKhata]);

  useEffect(() => {
    let cancelled = false;
    fetchKhata()
      .then((data) => {
        if (cancelled) return;
        setSummary(data.sum);
        setAccounts(data.accounts);
      })
      .catch(() => {
        if (!cancelled) toast.error('Failed to load Khata ledger');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchKhata]);

  const openDetail = async (customerId: string) => {
    setSelectedCustomerId(customerId);
    setDetailLoading(true);
    try {
      const res = await api.get(`/khata/accounts/${encodeURIComponent(customerId)}`);
      setDetailData(res.data);
      setLimitEdit(String(res.data.account?.credit_limit ?? 0));
    } catch {
      toast.error('Failed to load customer statement');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryModal) return;
    const amt = Number(entryAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter a valid amount greater than 0');
      return;
    }
    setSubmitting(true);
    try {
      if (entryModal.mode === 'jama') {
        await api.post('/khata/jama', {
          customer_id: entryModal.customerId,
          amount: amt,
          payment_mode: entryPaymentMode,
          note: entryNote.trim() || undefined,
        });
        toast.success(`Collected ${fmtMoney(amt)} from ${entryModal.customerName}`);
      } else {
        await api.post('/khata/udhaar', {
          customer_id: entryModal.customerId,
          amount: amt,
          note: entryNote.trim() || undefined,
          override_limit: overrideLimit,
        });
        toast.success(`Added ${fmtMoney(amt)} Udhaar for ${entryModal.customerName}`);
      }
      setEntryModal(null);
      setEntryAmount('');
      setEntryNote('');
      setOverrideLimit(false);
      await loadData();
      if (selectedCustomerId === entryModal.customerId) {
        await openDetail(entryModal.customerId);
      }
    } catch (err: unknown) {
      toast.error(getErrMsg(err, 'Could not save entry'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateAccountSettings = async (
    customerId: string,
    payload: { credit_limit?: number; is_blocked?: boolean },
  ) => {
    try {
      await api.patch(`/khata/accounts/${encodeURIComponent(customerId)}`, payload);
      toast.success('Khata settings updated');
      await loadData();
      if (selectedCustomerId === customerId) {
        await openDetail(customerId);
      }
    } catch (err: unknown) {
      toast.error(getErrMsg(err, 'Update failed'));
    }
  };

  const openReminderModal = async (acc: KhataAccountRow) => {
    if (!acc.phone) {
      toast.error('Customer phone number missing');
      return;
    }
    setReminderLoading(true);
    try {
      const res = await api.get<{
        customer_id: string;
        customer_name: string;
        customer_phone: string | null;
        pending_balance: number;
        upi_vpa: string;
        store_name: string;
        qr_data_url: string;
        message_preview: string;
        whatsapp_connected: boolean;
      }>(`/khata/accounts/${encodeURIComponent(acc.customer_id)}/qr-slip`);
      setReminderModal({
        customerId: res.data.customer_id,
        customerName: res.data.customer_name,
        phone: res.data.customer_phone,
        pendingBalance: res.data.pending_balance,
        upiVpa: res.data.upi_vpa,
        storeName: res.data.store_name,
        qrDataUrl: res.data.qr_data_url,
        message: res.data.message_preview,
        whatsappConnected: res.data.whatsapp_connected,
      });
    } catch (err: unknown) {
      toast.error(getErrMsg(err, 'Failed to prepare UPI QR reminder'));
    } finally {
      setReminderLoading(false);
    }
  };

  const handleSendWhatsAppQrReminder = async () => {
    if (!reminderModal) return;
    setSendingReminder(true);
    try {
      const res = await api.post<{ ok: boolean; sent_with_qr: boolean }>(
        `/khata/accounts/${encodeURIComponent(reminderModal.customerId)}/send-reminder`,
        { message: reminderModal.message, include_qr: true },
      );
      toast.success(
        res.data.sent_with_qr
          ? `WhatsApp reminder + UPI QR sent to ${reminderModal.customerName}!`
          : `WhatsApp reminder sent to ${reminderModal.customerName}!`,
      );
      setReminderModal(null);
      await loadData();
    } catch (err: unknown) {
      toast.error(getErrMsg(err, 'Could not send WhatsApp reminder'));
    } finally {
      setSendingReminder(false);
    }
  };

  const handleExportCsv = async (customerId: string, customerName?: string) => {
    try {
      const res = await api.get<Blob>(
        `/khata/accounts/${encodeURIComponent(customerId)}/export`,
        { responseType: 'blob' },
      );
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      const safeName = (customerName || 'customer').replace(/[^a-zA-Z0-9_-]/g, '_');
      a.href = url;
      a.download = `khata-${safeName}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Khata CSV exported');
    } catch (err: unknown) {
      toast.error(getErrMsg(err, 'Failed to export Khata CSV'));
    }
  };

  const sendWhatsAppReminder = (
    name: string,
    phone: string | null,
    balance: number,
    upiVpa?: string,
    businessName?: string,
    customText?: string,
  ) => {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length < 10) {
      toast.error('Customer phone number missing');
      return;
    }
    const target = digits.length === 10 ? `91${digits}` : digits;
    const store = businessName || 'FoodNex';
    const upiLine = upiVpa ? `\nUPI ID: ${upiVpa}` : '';
    const msg =
      customText ||
      `Namaste ${name} ji,\n\nAapka ${store} par pending Hisaab/Khata balance *${fmtMoney(balance)}* hai.${upiLine}\n\nKripya jaldi payment settle kar dein. Dhanyavaad!`;
    window.open(`https://wa.me/${target}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <BookOpenCheck className="size-6 text-emerald-600" />
            Hisaab / Khata (Customer Credit Ledger)
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Track &ldquo;Pay Later / Baad Mein Denge&rdquo; balances synced from POS &amp; Delivery Riders.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAllCustomers((v) => !v)}
            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              showAllCustomers
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-card hover:bg-muted border-border'
            }`}
          >
            {showAllCustomers ? 'Showing All Customers' : '+ Add / View All Customers'}
          </button>
          <button
            type="button"
            onClick={loadData}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted flex items-center gap-1.5"
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Total Pending Udhaar</div>
          <div className="text-2xl font-bold text-red-600 mt-1">
            {fmtMoney(summary?.total_receivable || 0)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            {summary?.pending_accounts || 0} customers with balance
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Collected Today (Jama)</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">
            {fmtMoney(summary?.collected_today || 0)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            New Udhaar today: {fmtMoney(summary?.udhaar_today || 0)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Lifetime Udhaar Given</div>
          <div className="text-2xl font-bold mt-1">{fmtMoney(summary?.total_udhaar || 0)}</div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Total Paid: {fmtMoney(summary?.total_paid || 0)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">Over Credit Limit</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">
            {summary?.over_limit_accounts || 0}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Accounts needing follow-up
          </div>
        </div>
      </div>

      {/* Channel Sections (POS / QR Ordering / Delivery & Rider QR) */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: 'All Khata', amount: summary?.total_udhaar || 0, Icon: BookOpenCheck },
            { id: 'pos', label: 'POS / Counter', amount: summary?.channel_breakdown?.pos_udhaar || 0, Icon: Monitor },
            { id: 'qr', label: 'QR Ordering', amount: summary?.channel_breakdown?.qr_udhaar || 0, Icon: QrCode },
            {
              id: 'delivery',
              label: `Delivery & Rider QR (${summary?.channel_breakdown?.delivery_pending_accounts || 0} pending)`,
              amount: summary?.channel_breakdown?.delivery_udhaar || 0,
              Icon: Bike,
            },
          ] as const
        ).map((tabItem) => {
          const TabIcon = tabItem.Icon;
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setChannelFilter(tabItem.id)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors flex items-center gap-2 ${
                channelFilter === tabItem.id
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : 'bg-card text-foreground border-border hover:bg-muted'
              }`}
            >
              <TabIcon className="size-3.5 shrink-0" />
              <span>{tabItem.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  channelFilter === tabItem.id ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'
                }`}
              >
                {fmtMoney(tabItem.amount)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Advanced Filters + View Mode */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer name or phone..."
              className="w-full rounded-lg border border-border bg-card pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold"
          >
            <option value="all">Status: All Accounts</option>
            <option value="pending">Pending Balance (&gt; ₹0)</option>
            <option value="over_limit">Over Credit Limit</option>
            <option value="blocked">Blocked Accounts</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold"
          >
            <option value="balance">Sort: Highest Balance</option>
            <option value="recent">Sort: Most Recent</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>
        </div>
        <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 ${
              viewMode === 'cards' ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <LayoutGrid className="size-3.5" /> Cards
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 ${
              viewMode === 'table' ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <List className="size-3.5" /> Table
          </button>
        </div>
      </div>

      {/* Person 360 Cards View */}
      {viewMode === 'cards' ? (
        loading ? (
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Loading Khata accounts...
          </div>
        ) : accounts.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            No Khata accounts match your filters. Click <strong>+ Add / View All Customers</strong> above to open a customer&apos;s Khata.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {accounts.map((acc) => {
              const overLimit = acc.credit_limit > 0 && acc.current_balance > acc.credit_limit;
              const limitPct =
                acc.credit_limit > 0
                  ? Math.min(100, Math.round((Math.max(0, acc.current_balance) / acc.credit_limit) * 100))
                  : 0;
              return (
                <div
                  key={acc.customer_id}
                  className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3 hover:shadow-md transition-shadow"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-base truncate flex items-center gap-2">
                          {acc.name}
                          {acc.is_blocked ? (
                            <span className="rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-[10px] font-bold">
                              Blocked
                            </span>
                          ) : overLimit ? (
                            <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                              Over Limit
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {acc.phone || 'No phone'}
                          {acc.address ? ` • ${acc.address}` : ''}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {(() => {
                          const b = formatBalanceBadge(acc.current_balance);
                          return (
                            <>
                              <div className="text-[10px] uppercase text-muted-foreground font-semibold">{b.label}</div>
                              <div className={`text-lg font-extrabold ${b.cls}`}>{b.value}</div>
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2.5 text-center text-xs">
                      <div>
                        <div className="text-[10px] text-muted-foreground">Udhaar</div>
                        <div className="font-bold">{fmtMoney(acc.total_udhaar)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground">Paid</div>
                        <div className="font-bold text-emerald-600">{fmtMoney(acc.total_paid)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground">Orders</div>
                        <div className="font-bold">{acc.total_orders || 0}</div>
                      </div>
                    </div>

                    {acc.credit_limit > 0 && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                          <span>Limit: {fmtMoney(acc.credit_limit)}</span>
                          <span>{limitPct}% used</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full ${overLimit ? 'bg-red-500' : 'bg-emerald-500'}`}
                            style={{ width: `${limitPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1">
                      {Number(acc.delivery_udhaar || 0) > 0 && (
                        <span className="rounded-md bg-purple-100 text-purple-800 px-1.5 py-0.5 text-[10px] font-semibold inline-flex items-center gap-1">
                          <Bike className="size-3" /> Delivery {fmtMoney(Number(acc.delivery_udhaar))}
                        </span>
                      )}
                      {Number(acc.qr_udhaar || 0) > 0 && (
                        <span className="rounded-md bg-blue-100 text-blue-800 px-1.5 py-0.5 text-[10px] font-semibold inline-flex items-center gap-1">
                          <QrCode className="size-3" /> QR {fmtMoney(Number(acc.qr_udhaar))}
                        </span>
                      )}
                      {Number(acc.pos_udhaar || 0) > 0 && (
                        <span className="rounded-md bg-slate-100 text-slate-700 px-1.5 py-0.5 text-[10px] font-semibold inline-flex items-center gap-1">
                          <Monitor className="size-3" /> POS {fmtMoney(Number(acc.pos_udhaar))}
                        </span>
                      )}
                      {acc.last_reminder_at && (
                        <span className="text-[10px] text-emerald-700 font-medium">
                          • Reminded {new Date(acc.last_reminder_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border">
                    <button
                      type="button"
                      onClick={() =>
                        setEntryModal({
                          mode: 'jama',
                          customerId: acc.customer_id,
                          customerName: acc.name,
                          currentBalance: acc.current_balance,
                        })
                      }
                      className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      + Jama
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEntryModal({
                          mode: 'udhaar',
                          customerId: acc.customer_id,
                          customerName: acc.name,
                          currentBalance: acc.current_balance,
                        })
                      }
                      className="rounded-md border border-border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"
                    >
                      + Udhaar
                    </button>
                    {acc.current_balance > 0 && acc.phone && (
                      <button
                        type="button"
                        disabled={reminderLoading}
                        onClick={() => void openReminderModal(acc)}
                        className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1"
                      >
                        <MessageCircle className="size-3.5" /> QR Remind
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openDetail(acc.customer_id)}
                      className="ml-auto rounded-md border border-border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"
                    >
                      360° Profile
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
      /* Ledger Table */
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Credit Limit</th>
                <th className="px-4 py-3">Total Udhaar</th>
                <th className="px-4 py-3">Total Paid</th>
                <th className="px-4 py-3">Pending Balance</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    Loading Khata accounts...
                  </td>
                </tr>
              ) : accounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No Khata accounts yet. Click <strong>+ Add / View All Customers</strong> above to open a customer&apos;s Khata.
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => {
                  const overLimit = acc.credit_limit > 0 && acc.current_balance > acc.credit_limit;
                  return (
                    <tr key={acc.customer_id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="font-semibold flex items-center gap-2">
                          {acc.name}
                          {acc.is_blocked ? (
                            <span className="rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-[10px] font-bold">
                              Blocked
                            </span>
                          ) : overLimit ? (
                            <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                              Over Limit
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted-foreground">{acc.phone || 'No phone'}</div>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {Number(acc.delivery_udhaar || 0) > 0 && (
                            <span className="rounded-md bg-purple-100 text-purple-800 px-1.5 py-0.5 text-[10px] font-semibold inline-flex items-center gap-1">
                              <Bike className="size-3" /> Delivery {fmtMoney(Number(acc.delivery_udhaar))}
                            </span>
                          )}
                          {Number(acc.qr_udhaar || 0) > 0 && (
                            <span className="rounded-md bg-blue-100 text-blue-800 px-1.5 py-0.5 text-[10px] font-semibold inline-flex items-center gap-1">
                              <QrCode className="size-3" /> QR {fmtMoney(Number(acc.qr_udhaar))}
                            </span>
                          )}
                          {Number(acc.pos_udhaar || 0) > 0 && (
                            <span className="rounded-md bg-slate-100 text-slate-700 px-1.5 py-0.5 text-[10px] font-semibold inline-flex items-center gap-1">
                              <Monitor className="size-3" /> POS {fmtMoney(Number(acc.pos_udhaar))}
                            </span>
                          )}
                          {acc.last_reminder_at && (
                            <span className="text-[10px] text-emerald-700 font-medium">
                              • Reminded {new Date(acc.last_reminder_at).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {acc.credit_limit > 0 ? fmtMoney(acc.credit_limit) : 'No Limit'}
                      </td>
                      <td className="px-4 py-3">{fmtMoney(acc.total_udhaar)}</td>
                      <td className="px-4 py-3 text-emerald-600">{fmtMoney(acc.total_paid)}</td>
                      <td className="px-4 py-3">
                        {(() => {
                          const b = formatBalanceBadge(acc.current_balance);
                          return (
                            <span className={`font-bold ${b.cls}`}>
                              {acc.current_balance < 0 ? `Advance ${b.value}` : b.value}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setEntryModal({
                                mode: 'jama',
                                customerId: acc.customer_id,
                                customerName: acc.name,
                                currentBalance: acc.current_balance,
                              })
                            }
                            className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            + Jama
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEntryModal({
                                mode: 'udhaar',
                                customerId: acc.customer_id,
                                customerName: acc.name,
                                currentBalance: acc.current_balance,
                              })
                            }
                            className="rounded-md border border-border px-2.5 py-1 text-xs font-semibold hover:bg-muted"
                          >
                            + Udhaar
                          </button>
                          {acc.current_balance > 0 && acc.phone && (
                            <button
                              type="button"
                              disabled={reminderLoading}
                              title="Send WhatsApp Reminder with UPI QR"
                              onClick={() => void openReminderModal(acc)}
                              className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1"
                            >
                              <MessageCircle className="size-3.5" />
                              QR Remind
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openDetail(acc.customer_id)}
                            className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                          >
                            Ledger
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Jama / Udhaar Entry Modal */}
      {entryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveEntry}
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-base font-bold">
                {entryModal.mode === 'jama'
                  ? `Collect Payment (Jama) — ${entryModal.customerName}`
                  : `Add Credit (Udhaar) — ${entryModal.customerName}`}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {(() => {
                  const b = formatBalanceBadge(entryModal.currentBalance);
                  return (
                    <>
                      Current {b.label}: <strong className={b.cls}>{b.value}</strong>
                    </>
                  );
                })()}
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Amount (₹)</label>
              <div className="relative">
                <IndianRupee className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  placeholder="Enter amount"
                  className="w-full rounded-lg border border-border bg-background pl-9 pr-3 py-2 text-sm"
                />
              </div>
              {entryModal.mode === 'jama' && entryModal.currentBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setEntryAmount(String(entryModal.currentBalance))}
                  className="text-[11px] font-semibold text-emerald-600 hover:underline"
                >
                  Fill full pending ({fmtMoney(entryModal.currentBalance)})
                </button>
              )}
            </div>

            {entryModal.mode === 'jama' && (
              <div className="space-y-1">
                <label className="text-xs font-semibold">Payment Mode</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['cash', 'upi', 'card'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEntryPaymentMode(m)}
                      className={`rounded-lg border py-1.5 text-xs font-semibold uppercase ${
                        entryPaymentMode === m
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'border-border hover:bg-muted'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-semibold">Note (Optional)</label>
              <input
                type="text"
                value={entryNote}
                onChange={(e) => setEntryNote(e.target.value)}
                placeholder="e.g., Paid via GPay / Afternoon chai bill"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>

            {entryModal.mode === 'udhaar' && isManagerOrOwner && (
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={overrideLimit}
                  onChange={(e) => setOverrideLimit(e.target.checked)}
                />
                Override Credit Limit (Manager/Owner)
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEntryModal(null)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Statement Modal */}
      {selectedCustomerId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-border flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold">
                  {detailData?.customer?.name || 'Customer Statement'}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {detailData?.customer?.phone || 'No phone'} •{' '}
                  {(() => {
                    const b = formatBalanceBadge(detailData?.account?.current_balance || 0);
                    return (
                      <>
                        {b.label}: <strong className={b.cls}>{b.value}</strong>
                      </>
                    );
                  })()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {detailData?.customer?.phone && (detailData?.account?.current_balance || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      sendWhatsAppReminder(
                        detailData.customer.name,
                        detailData.customer.phone,
                        detailData.account.current_balance,
                        detailData.store_upi?.upi_vpa,
                        detailData.store_upi?.business_name,
                      )
                    }
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 flex items-center gap-1.5"
                  >
                    <MessageCircle className="size-3.5" />
                    WhatsApp Reminder
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleExportCsv(selectedCustomerId, detailData?.customer?.name)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted flex items-center gap-1.5"
                >
                  <Download className="size-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCustomerId(null)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  Close
                </button>
              </div>
            </div>

            {isManagerOrOwner && detailData && (
              <div className="px-5 py-3 bg-muted/30 border-b border-border flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold">Credit Limit (₹):</label>
                  <input
                    type="number"
                    min="0"
                    value={limitEdit}
                    onChange={(e) => setLimitEdit(e.target.value)}
                    className="w-28 rounded-md border border-border bg-background px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateAccountSettings(selectedCustomerId, {
                        credit_limit: Number(limitEdit) || 0,
                      })
                    }
                    className="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                  >
                    Save Limit
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateAccountSettings(selectedCustomerId, {
                      is_blocked: !detailData.account.is_blocked,
                    })
                  }
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold flex items-center gap-1 ${
                    detailData.account.is_blocked
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-red-100 text-red-700'
                  }`}
                >
                  {detailData.account.is_blocked ? (
                    <>
                      <CheckCircle2 className="size-3.5" /> Unblock Khata
                    </>
                  ) : (
                    <>
                      <Ban className="size-3.5" /> Block Credit
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {detailLoading ? (
                <div className="text-center text-sm text-muted-foreground py-8">Loading...</div>
              ) : (
                <>
                  {detailData?.profile_stats && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div className="rounded-xl border border-border bg-muted/30 p-2.5 text-center">
                        <div className="text-[10px] text-muted-foreground uppercase font-semibold">Total Orders</div>
                        <div className="text-base font-bold">{detailData.profile_stats.total_orders}</div>
                      </div>
                      <div className="rounded-xl border border-border bg-muted/30 p-2.5 text-center">
                        <div className="text-[10px] text-muted-foreground uppercase font-semibold">Total Spent</div>
                        <div className="text-base font-bold">{fmtMoney(detailData.profile_stats.total_spent)}</div>
                      </div>
                      <div className="rounded-xl border border-border bg-purple-50/60 dark:bg-purple-950/20 p-2.5 text-center">
                        <div className="text-[10px] text-purple-700 dark:text-purple-300 uppercase font-semibold">Delivery</div>
                        <div className="text-base font-bold">{detailData.profile_stats.delivery_orders}</div>
                      </div>
                      <div className="rounded-xl border border-border bg-blue-50/60 dark:bg-blue-950/20 p-2.5 text-center">
                        <div className="text-[10px] text-blue-700 dark:text-blue-300 uppercase font-semibold">QR Orders</div>
                        <div className="text-base font-bold">{detailData.profile_stats.qr_orders}</div>
                      </div>
                      <div className="rounded-xl border border-border bg-slate-50 dark:bg-slate-900/40 p-2.5 text-center">
                        <div className="text-[10px] text-slate-600 dark:text-slate-300 uppercase font-semibold">POS</div>
                        <div className="text-base font-bold">{detailData.profile_stats.pos_orders}</div>
                      </div>
                    </div>
                  )}

                  {detailData?.payment_summary && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        Payments Record Breakdown
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 px-2.5 py-2 text-center">
                          <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase">Cash Paid</div>
                          <div className="text-sm font-bold">{fmtMoney(detailData.payment_summary.cash_paid)}</div>
                        </div>
                        <div className="rounded-lg border border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 px-2.5 py-2 text-center">
                          <div className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 uppercase">UPI Paid</div>
                          <div className="text-sm font-bold">{fmtMoney(detailData.payment_summary.upi_paid)}</div>
                        </div>
                        <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 dark:bg-indigo-950/20 px-2.5 py-2 text-center">
                          <div className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 uppercase">Card Paid</div>
                          <div className="text-sm font-bold">{fmtMoney(detailData.payment_summary.card_paid)}</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/30 px-2.5 py-2 text-center">
                          <div className="text-[10px] font-semibold text-muted-foreground uppercase">Khata Jama</div>
                          <div className="text-sm font-bold text-emerald-600">{fmtMoney(detailData.payment_summary.khata_settled)}</div>
                        </div>
                        <div className="rounded-lg border border-red-200 bg-red-50/50 dark:bg-red-950/20 px-2.5 py-2 text-center">
                          <div className="text-[10px] font-semibold text-red-700 dark:text-red-300 uppercase">
                            {(detailData.payment_summary.advance_balance || 0) > 0 ? 'Advance Credit' : 'Khata Pending'}
                          </div>
                          <div
                            className={`text-sm font-bold ${
                              (detailData.payment_summary.advance_balance || 0) > 0
                                ? 'text-emerald-600'
                                : detailData.payment_summary.khata_pending > 0
                                  ? 'text-red-600'
                                  : 'text-emerald-600'
                            }`}
                          >
                            {(detailData.payment_summary.advance_balance || 0) > 0
                              ? fmtMoney(detailData.payment_summary.advance_balance || 0)
                              : fmtMoney(detailData.payment_summary.khata_pending)}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {detailData?.recent_orders && detailData.recent_orders.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        Linked Orders &amp; Item Descriptions
                      </div>
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {detailData.recent_orders.map((ord) => (
                          <div
                            key={ord.id}
                            className="rounded-lg border border-border/80 bg-muted/20 px-3 py-2 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-bold">#{ord.order_number}</span>{' '}
                                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                                  {ord.type === 'delivery' || ord.location_type === 'delivery'
                                    ? 'Delivery'
                                    : ord.order_source === 'qr_order'
                                      ? `QR (${ord.location_type || 'table'})`
                                      : 'POS'}
                                </span>
                                {ord.location_name && (
                                  <span className="text-muted-foreground ml-1.5">{ord.location_name}</span>
                                )}
                                {ord.rider_name && (
                                  <span className="text-purple-700 dark:text-purple-300 ml-1.5">
                                    • Rider: {ord.rider_name}
                                  </span>
                                )}
                              </div>
                              <div className="text-right">
                                <span className="font-bold">{fmtMoney(ord.total)}</span>
                                <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                                  {ord.resolved_payment_mode || ord.delivery_payment_mode || ord.status}
                                </span>
                              </div>
                            </div>
                            {ord.items_summary && (
                              <div className="text-[11px] text-foreground font-medium">
                                Items: {ord.items_summary}
                              </div>
                            )}
                            {(ord.delivery_address || ord.delivery_notes || ord.special_instructions) && (
                              <div className="text-[11px] text-muted-foreground">
                                {[ord.delivery_address, ord.delivery_notes, ord.special_instructions]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </div>
                            )}
                            <div className="text-[10px] text-muted-foreground">
                              {new Date(ord.created_at).toLocaleString()}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Khata Transaction Ledger
                  </div>
                  {!detailData?.transactions?.length ? (
                    <div className="text-center text-sm text-muted-foreground py-6">
                      No transactions recorded yet.
                    </div>
                  ) : (
                    detailData.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border px-3.5 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`rounded-full p-1.5 ${
                          tx.type === 'jama'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {tx.type === 'jama' ? (
                          <ArrowDownLeft className="size-4" />
                        ) : (
                          <ArrowUpRight className="size-4" />
                        )}
                      </div>
                      <div>
                        <div className="font-semibold capitalize">
                          {tx.type === 'jama' ? 'Payment Received (Jama)' : 'Credit (Udhaar)'}
                          <span className="ml-2 text-[11px] font-normal text-muted-foreground uppercase">
                            {tx.payment_mode || ''} • {tx.source}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(tx.created_at).toLocaleString()}
                          {tx.note ? ` • ${tx.note}` : ''}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`font-bold ${
                        tx.type === 'jama' ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {tx.type === 'jama' ? '-' : '+'}
                      {fmtMoney(tx.amount)}
                    </div>
                  </div>
                ))
              )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp UPI QR Reminder Modal */}
      {reminderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">WhatsApp Payment Reminder + UPI QR</h3>
                <p className="text-xs text-muted-foreground">
                  {reminderModal.customerName} • Pending:{' '}
                  <strong className="text-red-600">{fmtMoney(reminderModal.pendingBalance)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReminderModal(null)}
                className="rounded-lg border border-border px-2.5 py-1 text-xs"
              >
                Close
              </button>
            </div>

            {reminderModal.qrDataUrl ? (
              <div className="flex flex-col items-center rounded-xl border border-border bg-white p-3">
                <img
                  src={reminderModal.qrDataUrl}
                  alt="UPI Payment QR"
                  className="w-44 h-44 object-contain"
                />
                <div className="text-xs font-semibold text-slate-800 mt-1">
                  Pay {fmtMoney(reminderModal.pendingBalance)} to {reminderModal.storeName}
                </div>
                <div className="text-[11px] text-slate-500">UPI: {reminderModal.upiVpa}</div>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                Store UPI ID is not configured in Settings yet. Text reminder will still be sent.
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-semibold">WhatsApp Message</label>
              <textarea
                rows={4}
                value={reminderModal.message}
                onChange={(e) =>
                  setReminderModal({ ...reminderModal, message: e.target.value })
                }
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  sendWhatsAppReminder(
                    reminderModal.customerName,
                    reminderModal.phone,
                    reminderModal.pendingBalance,
                    reminderModal.upiVpa,
                    reminderModal.storeName,
                    reminderModal.message,
                  )
                }
                className="rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted"
              >
                Open wa.me (Fallback)
              </button>
              <button
                type="button"
                disabled={sendingReminder || !reminderModal.whatsappConnected}
                onClick={() => void handleSendWhatsAppQrReminder()}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {sendingReminder
                  ? 'Sending...'
                  : reminderModal.whatsappConnected
                    ? 'Send WhatsApp + QR Image'
                    : 'WhatsApp Disconnected'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
