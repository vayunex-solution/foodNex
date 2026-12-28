'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import toast from 'react-hot-toast';
import {
  Plus,
  X,
  Search,
  UserPlus,
  RotateCcw,
  Pencil,
  MapPin,
  MapPinned,
  List,
  ArrowRightLeft,
  MoreHorizontal,
  Trash2,
  Eye,
  QrCode,
  Copy,
  Printer,
  ShieldCheck,
  RefreshCw,
  Ban,
} from 'lucide-react';
import type { Table, Customer, Order, OrderItem } from '@/lib/types';
import FloorplanEditor from '@/components/tables/FloorplanEditor';
import MoveTableModal from '@/components/tables/MoveTableModal';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth';
import { tenantCan } from '@/lib/permissions';
import { countryName } from '@/lib/countries';
import { parsePhone, dialCodeFor } from '@/lib/phone';
import { useTranslations, type AppConfig } from 'use-intl';
import { Ltr } from '@/components/layout/Ltr';
import {
  ORDER_STATUS_LABEL_KEYS,
  ITEM_STATUS_LABEL_KEYS,
  TABLE_STATUS_LABEL_KEYS,
} from '@/lib/i18n-enums';
import { TableTurnoverBadge } from '@/components/tables/TableTurnoverBadge';
import { useFormatCurrency } from '@/hooks/useFormatCurrency';

const statusColors: Record<string, string> = {
  available: 'bg-green-500',
  occupied: 'bg-red-500',
  reserved: 'bg-yellow-500',
  cleaning: 'bg-gray-500',
  held: 'bg-blue-500',
};

type OrdersKey = keyof AppConfig['Messages']['orders'];

const itemStatusLabelKey = (status: OrderItem['status']): OrdersKey =>
  ITEM_STATUS_LABEL_KEYS[status] ?? 'itemStatusPending';

interface ReserveModalProps {
  table: Table;
  onClose: () => void;
  onDone: () => void;
}

function ReserveModal({ table, onClose, onDone }: ReserveModalProps) {
  const { currentTenant } = useAuthStore();
  const tTables = useTranslations('tables');
  const tPos = useTranslations('pos');
  const tNav = useTranslations('nav');
  const tSettings = useTranslations('settings');
  const tProducts = useTranslations('products');
  const dialCode = dialCodeFor(currentTenant?.country ?? '');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const searchRequestRef = useRef(0);

  const searchCustomers = (q: string) => {
    const requestId = ++searchRequestRef.current;
    if (q.length < 2) {
      setResults([]);
      return;
    }
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        const { data } = await api.get(`/customers-search?q=${encodeURIComponent(q)}`);
        if (requestId === searchRequestRef.current) setResults(Array.isArray(data) ? data : []);
      } catch {
        if (requestId === searchRequestRef.current) setResults([]);
      }
    }, 300);
  };

  const handleCreateCustomer = async () => {
    if (!newName.trim() || !newPhone.trim()) return;
    const country = currentTenant?.country ?? '';
    const parsed = parsePhone(newPhone, country);
    if (!parsed) {
      toast.error(tPos('invalidPhone', { country: countryName(country) }));
      return;
    }
    setCreating(true);
    try {
      const { data } = await api.post('/customers', {
        name: newName,
        phone: parsed.e164,
        country_code: parsed.countryCode,
      });
      setSelected(data.customer);
      setShowCreate(false);
      setQuery('');
      setResults([]);
      toast.success(tPos('customerCreated'));
    } catch {
      toast.error(tPos('createCustomerFailed'));
    } finally {
      setCreating(false);
    }
  };

  const handleReserve = async () => {
    setSaving(true);
    try {
      await api.patch(`/tables/${table.id}/status`, {
        status: 'reserved',
        reservation_customer_id: selected?.id ?? null,
      });
      const msg = selected
        ? tTables('reservedFor', { name: table.name, customer: selected.name })
        : tTables('reservedNoCustomer', { name: table.name });
      toast.success(msg);
      onDone();
    } catch {
      toast.error(tTables('tableReserveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card rounded-2xl p-6 w-full max-w-sm">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-bold">
            {tNav('tables')} · {table.name}
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-muted-foreground">
            <X size={20} />
          </button>
        </div>

        {selected ? (
          <div className="flex items-center justify-between px-3 py-2.5 bg-brand-light dark:bg-[var(--color-brand-light)] rounded-xl mb-4">
            <div>
              <p className="font-semibold text-brand dark:text-indigo-300 text-sm">
                {selected.name}
              </p>
              <p className="text-xs text-brand/70 dark:text-indigo-300">
                <Ltr>{selected.phone}</Ltr>
              </p>
            </div>
            <button
              onClick={() => setSelected(null)}
              className="text-brand dark:text-indigo-300 hover:text-brand-hover dark:hover:text-indigo-200"
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <div className="mb-4">
            <p className="text-sm text-muted-foreground mb-2">{tTables('linkCustomer')}</p>
            <div className="relative mb-2">
              <Search
                size={14}
                className="absolute start-2.5 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  searchCustomers(e.target.value);
                }}
                placeholder={tTables('searchCustomerPlaceholder')}
                className="w-full ps-8 pe-3 py-2 text-sm border border-border rounded-lg focus:ring-2 focus:ring-brand outline-none"
              />
            </div>
            {results.length > 0 && (
              <div className="border border-border rounded-lg overflow-hidden mb-2 max-h-36 overflow-y-auto">
                {results.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSelected(c);
                      setQuery('');
                      setResults([]);
                    }}
                    className="w-full text-start px-3 py-2 hover:bg-muted text-sm border-b border-border last:border-0"
                  >
                    <span className="font-medium">{c.name}</span>
                    <span className="text-gray-400 ms-2 text-xs">
                      <Ltr>{c.phone}</Ltr>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {!showCreate ? (
              <button
                onClick={() => {
                  setShowCreate(true);
                  if (/^\d+$/.test(query.trim())) setNewPhone(query.trim());
                }}
                className="flex items-center gap-1.5 text-sm text-brand font-medium hover:text-brand-hover"
              >
                <UserPlus size={14} /> {tTables('newCustomer')}
              </button>
            ) : (
              <div className="space-y-2 border border-border rounded-xl p-3">
                <input
                  type="text"
                  placeholder={tProducts('nameLabel')}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-border rounded-lg outline-none focus:ring-1 focus:ring-brand"
                />
                <div className="flex items-stretch gap-2">
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder={`${dialCode} ${tSettings('phone')}`}
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="flex-1 px-3 py-1.5 text-sm border border-border rounded-lg outline-none focus:ring-1 focus:ring-brand"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setShowCreate(false)}
                    className="flex-1 py-1.5 text-sm border border-border rounded-lg hover:bg-muted"
                  >
                    {tTables('cancel')}
                  </button>
                  <button
                    onClick={handleCreateCustomer}
                    disabled={creating || !newName.trim() || !newPhone.trim()}
                    className="flex-1 py-1.5 text-sm bg-brand text-white rounded-lg hover:opacity-90 disabled:opacity-50"
                  >
                    {creating ? tTables('creating') : tTables('create')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose} className="flex-1">
            {tTables('cancel')}
          </Button>
          <Button onClick={handleReserve} disabled={saving} className="flex-1">
            {saving ? tTables('reserving') : tTables('reserveTable')}
          </Button>
        </div>
      </div>
    </div>
  );
}

const itemStatusColors: Record<string, { bg: string; text: string; dot: string }> = {
  pending: {
    bg: 'bg-yellow-50 dark:bg-yellow-950',
    text: 'text-yellow-700 dark:text-yellow-300',
    dot: 'bg-yellow-400',
  },
  preparing: {
    bg: 'bg-blue-50 dark:bg-blue-950',
    text: 'text-blue-700 dark:text-blue-300',
    dot: 'bg-blue-500 dark:bg-blue-400',
  },
  ready: {
    bg: 'bg-green-50 dark:bg-green-950',
    text: 'text-green-700 dark:text-green-300',
    dot: 'bg-green-500 dark:bg-green-400',
  },
  served: {
    bg: 'bg-purple-50 dark:bg-purple-950',
    text: 'text-purple-700 dark:text-purple-300',
    dot: 'bg-purple-500 dark:bg-purple-400',
  },
  cancelled: {
    bg: 'bg-red-50 dark:bg-red-950',
    text: 'text-red-500 dark:text-red-400',
    dot: 'bg-red-400',
  },
  voided: {
    bg: 'bg-red-50 dark:bg-red-950',
    text: 'text-red-500 dark:text-red-400',
    dot: 'bg-red-400',
  },
  void_adjustment: {
    bg: 'bg-red-50 dark:bg-red-950',
    text: 'text-red-500 dark:text-red-400',
    dot: 'bg-red-400',
  },
};

export default function TablesPage() {
  const tTables = useTranslations('tables');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const tOrders = useTranslations('orders');
  const fmt = useFormatCurrency();
  const { currentTenant } = useAuthStore();
  const canManageTables = tenantCan(currentTenant, 'tables.manage');
  const canReadOrders = tenantCan(currentTenant, 'orders.read');
  const canMoveTable = tenantCan(currentTenant, 'tables.orders.move');
  const [tables, setTables] = useState<Table[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingTable, setEditingTable] = useState<Table | null>(null);
  const [movingTable, setMovingTable] = useState<Table | null>(null);
  const [selectedFloor, setSelectedFloor] = useState('all');
  const [reservingTable, setReservingTable] = useState<Table | null>(null);
  // List is the default view (table management + Add table); the floor
  // plan editor is the second view for visual layout work.
  const [view, setView] = useState<'plan' | 'list'>('list');
  const [layoutMode, setLayoutMode] = useState(false);
  const [form, setForm] = useState({
    name: '',
    capacity: '4',
    floor: 'Ground',
    section: '',
    location_type: 'table' as 'table' | 'room' | 'office' | 'delivery',
  });
  const [roomPricingOpen, setRoomPricingOpen] = useState(false);
  const [roomCategories, setRoomCategories] = useState<
    Array<{ id: string; name: string; room_price_markup: number }>
  >([]);
  const [qrSecurityOpen, setQrSecurityOpen] = useState(false);
  const [qrPinEnabled, setQrPinEnabled] = useState(false);
  const [qrRoomPinEnabled, setQrRoomPinEnabled] = useState(false);
  const [qrOfficePinEnabled, setQrOfficePinEnabled] = useState(false);
  const [qrPinRotation, setQrPinRotation] = useState<
    'manual' | 'per_order' | 'daily' | 'weekly' | 'monthly'
  >('manual');
  const [qrStandeePinRotation, setQrStandeePinRotation] = useState<'fixed' | 'monthly'>('fixed');
  const [fixedPinTableIds, setFixedPinTableIds] = useState<string[]>([]);
  const [togglingPinModeId, setTogglingPinModeId] = useState<string | null>(null);
  const [qrBlockedDevices, setQrBlockedDevices] = useState<
    Array<{ device_id: string; label?: string; reason?: string; blocked_at?: string }>
  >([]);
  const [savingQrSecurity, setSavingQrSecurity] = useState(false);
  const [rotatingAllPins, setRotatingAllPins] = useState(false);
  const [rotatingPinTableId, setRotatingPinTableId] = useState<string | null>(null);
  const [savingRoomPricing, setSavingRoomPricing] = useState(false);
  const [bulkRoomMarkup, setBulkRoomMarkup] = useState('');
  const [newFloorMode, setNewFloorMode] = useState(false);
  const [newFloorInput, setNewFloorInput] = useState('');
  const [floorMenuFor, setFloorMenuFor] = useState<string | null>(null);
  const [floorFormOpen, setFloorFormOpen] = useState(false);
  const [floorForm, setFloorForm] = useState({ name: '', tableName: '', capacity: '4' });
  const [floorFormSaving, setFloorFormSaving] = useState(false);
  const [floorRenameOpen, setFloorRenameOpen] = useState<{ from: string; to: string } | null>(null);
  const [floorDeleteTarget, setFloorDeleteTarget] = useState<string | null>(null);
  const [floorActionSaving, setFloorActionSaving] = useState(false);
  const floorMenuRef = useRef<HTMLDivElement>(null);
  const [qrModalData, setQrModalData] = useState<{
    table_id: string;
    table_number: string;
    qr_token: string;
    qr_url: string;
    qr_data_url: string;
    qr_ordering_enabled: boolean;
  } | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrRotating, setQrRotating] = useState(false);
  const [showDetails, setShowDetails] = useState(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('tables_showDetails');
      return stored !== null ? stored === 'true' : true;
    }
    return true;
  });

  useEffect(() => {
    if (!floorMenuFor || typeof window === 'undefined') return;
    const onDocPointer = (e: PointerEvent) => {
      const node = floorMenuRef.current;
      if (node && e.target instanceof Node && node.contains(e.target)) return;
      setFloorMenuFor(null);
    };
    window.addEventListener('pointerdown', onDocPointer);
    return () => window.removeEventListener('pointerdown', onDocPointer);
  }, [floorMenuFor]);

  const toggleDetails = () => {
    const next = !showDetails;
    setShowDetails(next);
    localStorage.setItem('tables_showDetails', String(next));
  };

  const openTableQr = async (table: Table) => {
    setQrLoading(true);
    try {
      const { data } = await api.get(`/tables/${table.id}/qr`);
      setQrModalData(data);
    } catch {
      toast.error('Failed to generate table QR code');
    } finally {
      setQrLoading(false);
    }
  };

  const handleRotateTableQr = async () => {
    if (!qrModalData) return;
    setQrRotating(true);
    try {
      const { data } = await api.post(`/tables/${qrModalData.table_id}/rotate-qr`);
      setQrModalData((prev) => (prev ? { ...prev, ...data } : data));
      toast.success('Table QR rotated');
    } catch {
      toast.error('Failed to rotate table QR code');
    } finally {
      setQrRotating(false);
    }
  };

  const copyTableQrUrl = async () => {
    if (!qrModalData) return;
    try {
      await navigator.clipboard.writeText(qrModalData.qr_url);
      toast.success('QR ordering URL copied');
    } catch {
      toast.error('Unable to copy link');
    }
  };

  const printTableTent = () => {
    if (!qrModalData) return;
    const win = window.open('', '_blank', 'width=420,height=560');
    if (!win) {
      toast.error('Pop-up blocked — allow pop-ups to print table tent');
      return;
    }
    win.document.write(
      `<!doctype html><html><head><title>Table ${qrModalData.table_number} QR</title><style>body{font-family:sans-serif;text-align:center;padding:32px;}img{width:240px;height:240px;margin:16px auto;display:block;}h1{margin:0 0 8px;font-size:24px;}p{color:#444;font-size:14px;}</style></head><body><h1>Table ${qrModalData.table_number}</h1><p>Scan to view menu &amp; place your order</p><img src="${qrModalData.qr_data_url}" alt="QR Code" /><p style="font-size:11px;word-break:break-all;color:#666;">${qrModalData.qr_url}</p><script>window.onload=function(){window.print();};</script></body></html>`,
    );
    win.document.close();
  };

  const printAllTableQrs = async () => {
    const win = window.open('', '_blank', 'width=900,height=720');
    if (!win) {
      toast.error('Pop-up blocked — allow pop-ups to save all table QRs as PDF');
      return;
    }
    try {
      const { data } = await api.get('/tables/all-qr');
      const items = (data?.tables || []) as Array<{
        table_number: string;
        location_type?: 'table' | 'room' | 'office';
        qr_url: string;
        qr_data_url: string;
      }>;
      if (items.length === 0) {
        win.close();
        toast.error('No active tables found');
        return;
      }
      const storeName = String(data?.business_name || 'FoodNex');
      const cardsHtml = items
        .map(
          (t) => `
          <div class="card">
            <div class="brand">${storeName}</div>
            <h2>${t.location_type === 'room' ? 'Room' : t.location_type === 'office' ? 'Office' : 'Table'} ${t.table_number}</h2>
            <p class="sub">${
              t.location_type === 'room'
                ? 'Scan QR for Room Service Menu'
                : t.location_type === 'office'
                  ? 'Scan QR for Office Delivery'
                  : 'Scan QR to View Menu &amp; Order'
            }</p>
            <img src="${t.qr_data_url}" alt="${t.location_type === 'room' ? 'Room' : t.location_type === 'office' ? 'Office' : 'Table'} ${t.table_number} QR" />
            <div class="url">${t.qr_url}</div>
            <div class="foot">Powered by FoodNex · Vayunex Solution</div>
          </div>`,
        )
        .join('');
      win.document.write(
        `<!doctype html><html><head><title>${storeName} - All Table QRs</title><style>
          @page { size: A4; margin: 12mm; }
          body { font-family: system-ui, -apple-system, sans-serif; margin: 0; color: #111d4a; }
          .toolbar { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background: #f1f5f9; border-bottom: 1px solid #cbd5e1; margin-bottom: 16px; }
          .toolbar button { background: #111d4a; color: #fff; border: 0; border-radius: 8px; padding: 8px 16px; font-weight: 700; cursor: pointer; }
          .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; padding: 8px; }
          .card { border: 2px solid #cbd5e1; border-radius: 14px; padding: 16px; text-align: center; break-inside: avoid; page-break-inside: avoid; }
          .brand { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #475569; }
          h2 { margin: 4px 0; font-size: 24px; }
          .sub { margin: 0 0 10px; font-size: 12px; color: #475569; }
          img { width: 175px; height: 175px; display: block; margin: 0 auto 8px; }
          .url { font-size: 9px; color: #64748b; word-break: break-all; }
          .foot { margin-top: 6px; font-size: 10px; font-weight: 600; color: #64748b; }
          @media print { .toolbar { display: none; } }
        </style></head><body>
          <div class="toolbar">
            <span><strong>${storeName}</strong> — ${items.length} Table QR Codes (Choose "Save as PDF" in Print Dialog)</span>
            <button onclick="window.print()">Save as PDF / Print</button>
          </div>
          <div class="grid">${cardsHtml}</div>
          <script>window.onload=function(){ setTimeout(function(){ window.print(); }, 300); };</script>
        </body></html>`,
      );
      win.document.close();
    } catch {
      win.close();
      toast.error('Failed to generate all table QRs');
    }
  };

  const fetchTables = async () => {
    try {
      const { data } = await api.get('/tables');
      setTables(data.tables || []);
    } catch {
      toast.error(tTables('loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const loadQrSecuritySettings = async () => {
    try {
      const { data } = await api.get('/settings');
      const s = (data?.settings || {}) as Record<string, string>;
      setQrPinEnabled(s.qr_table_pin_enabled === 'true');
      setQrRoomPinEnabled(s.qr_room_pin_enabled === 'true');
      setQrOfficePinEnabled(s.qr_office_pin_enabled === 'true');
      const rot = s.qr_table_pin_rotation;
      setQrPinRotation(
        rot === 'per_order' || rot === 'daily' || rot === 'weekly' || rot === 'monthly'
          ? rot
          : 'manual',
      );
      setQrStandeePinRotation(s.qr_standee_pin_rotation === 'monthly' ? 'monthly' : 'fixed');
      try {
        const parsedFixed = JSON.parse(s.qr_fixed_pin_table_ids || '[]');
        setFixedPinTableIds(Array.isArray(parsedFixed) ? parsedFixed.map(String) : []);
      } catch {
        setFixedPinTableIds([]);
      }
      try {
        const parsed = JSON.parse(s.qr_blocked_devices || '[]');
        setQrBlockedDevices(Array.isArray(parsed) ? parsed : []);
      } catch {
        setQrBlockedDevices([]);
      }
    } catch {
      // ignore non-fatal settings fetch error
    }
  };

  useEffect(() => {
    const load = () => {
      api
        .get('/tables')
        .then(({ data }) => setTables(data.tables || []))
        .catch(() => toast.error(tTables('loadFailed')))
        .finally(() => setLoading(false));
    };
    load();
    void loadQrSecuritySettings();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutMode]);

  const displaysOrderDetails = canReadOrders && showDetails;

  // Clear stale order list immediately when details panel is hidden.
  const [syncedShowDetails, setSyncedShowDetails] = useState(showDetails);
  if (showDetails !== syncedShowDetails) {
    setSyncedShowDetails(showDetails);
    if (!showDetails && view !== 'plan') setOrders([]);
  }

  const fetchOrders = useCallback(() => {
    if (!canReadOrders || (view !== 'plan' && !showDetails)) return;
    api
      .get('/orders', { params: { status: 'pending,preparing,ready,served', per_page: 500 } })
      .then(({ data }) => setOrders(data.orders || []))
      .catch(() => {
        // silently fail — tables still show
      });
  }, [canReadOrders, showDetails, view]);

  useEffect(() => {
    fetchOrders();
    const interval = setInterval(fetchOrders, 10000);
    return () => clearInterval(interval);
  }, [fetchOrders]);

  // Group active orders by table_id — always built so both the floorplan
  // editor and the list view can read active orders per table.
  const ordersByTable = new Map<string, Order[]>();
  for (const order of canReadOrders ? orders : []) {
    if (!order.table_id) continue;
    const tableKey = String(order.table_id);
    const existing = ordersByTable.get(tableKey);
    if (existing) existing.push(order);
    else ordersByTable.set(tableKey, [order]);
  }

  const namedFloors = [
    ...new Set(tables.map((table) => table.floor?.trim()).filter((f): f is string => Boolean(f))),
  ].sort((a, b) => a.localeCompare(b));

  const floorCounts = new Map<string, number>();
  let unassignedCount = 0;
  let deliveryCount = 0;
  for (const table of tables) {
    if ((table as Table & { location_type?: string }).location_type === 'delivery') {
      deliveryCount += 1;
      continue;
    }
    const f = table.floor?.trim() || '';
    if (f) {
      floorCounts.set(f, (floorCounts.get(f) ?? 0) + 1);
    } else {
      unassignedCount += 1;
    }
  }

  const floorFilter =
    selectedFloor === 'all' ||
    namedFloors.includes(selectedFloor) ||
    (selectedFloor === '__unassigned__' && unassignedCount > 0) ||
    (selectedFloor === '__delivery__' && deliveryCount > 0)
      ? selectedFloor
      : 'all';

  const defaultFloorForCreate = () => {
    if (floorFilter === '__unassigned__') return '';
    if (floorFilter !== 'all') return floorFilter;
    return namedFloors[0] ?? 'Ground';
  };

  const suggestTableName = () => {
    const nums = tables
      .map((tb) => /(\d+)\s*$/.exec(tb.name)?.[1])
      .filter((n): n is string => Boolean(n))
      .map(Number);
    return String((nums.length ? Math.max(...nums) : 0) + 1);
  };

  const closeTableForm = () => {
    setShowForm(false);
    setEditingTable(null);
    setNewFloorMode(false);
    setNewFloorInput('');
    setForm({
      name: '',
      capacity: '4',
      floor: namedFloors[0] ?? 'Ground',
      section: '',
      location_type: 'table',
    });
  };

  const openCreate = (explicitFloor?: string) => {
    const floor = explicitFloor !== undefined ? explicitFloor : defaultFloorForCreate();
    setEditingTable(null);
    setNewFloorMode(false);
    setNewFloorInput('');
    setForm({ name: '', capacity: '4', floor, section: '', location_type: 'table' });
    setShowForm(true);
  };

  const openEdit = (table: Table) => {
    setEditingTable(table);
    setNewFloorMode(false);
    setNewFloorInput('');
    const rawLoc = (table as Table & { location_type?: string }).location_type;
    const loc: 'table' | 'room' | 'office' | 'delivery' =
      rawLoc === 'room'
        ? 'room'
        : rawLoc === 'office'
          ? 'office'
          : rawLoc === 'delivery'
            ? 'delivery'
            : 'table';
    setForm({
      name: table.name,
      capacity: String(table.capacity),
      floor: table.floor?.trim() || '',
      section: table.section || '',
      location_type: loc,
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    const capacity = Number(form.capacity);
    const resolvedFloor = (newFloorMode ? newFloorInput : form.floor).trim();
    if (!name) {
      toast.error(tTables('tableNameRequired'));
      return;
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      toast.error(tTables('tableCapacityInvalid'));
      return;
    }
    if (newFloorMode && !resolvedFloor) {
      toast.error(tTables('tableLocationInvalid'));
      return;
    }

    try {
      const isDeliveryLoc = form.location_type === 'delivery';
      const previousFloor = editingTable ? (editingTable.floor?.trim() ?? '') : '';
      const floorChanged = Boolean(editingTable && (isDeliveryLoc ? '' : resolvedFloor) !== previousFloor);
      const payload = {
        name,
        capacity,
        floor: isDeliveryLoc ? null : resolvedFloor || null,
        section: form.section.trim() || null,
        location_type: form.location_type,
        ...(floorChanged ? { position_x: null, position_y: null } : {}),
      };
      if (editingTable) {
        const { data } = await api.put(`/tables/${editingTable.id}`, payload);
        setTables((current) =>
          current.map((table) =>
            table.id === editingTable.id
              ? { ...data.table, name: data.table.name || data.table.number }
              : table,
          ),
        );
        toast.success(tTables('tableUpdated'));
      } else {
        const { data } = await api.post('/tables', payload);
        setTables((current) => [
          ...current,
          { ...data.table, name: data.table.name || data.table.number },
        ]);
        toast.success(tTables('tableCreated'));
      }
      if (selectedFloor !== 'all') {
        setSelectedFloor(resolvedFloor || '__unassigned__');
      }
      closeTableForm();
    } catch (error: unknown) {
      const code = (error as { response?: { data?: { code?: string } } })?.response?.data?.code;
      const knownMessages: Record<string, string> = {
        TABLE_NAME_REQUIRED: tTables('tableNameRequired'),
        TABLE_CAPACITY_INVALID: tTables('tableCapacityInvalid'),
        TABLE_LOCATION_INVALID: tTables('tableLocationInvalid'),
        TABLE_NAME_DUPLICATE: tTables('tableNameDuplicate'),
        TABLE_INACTIVE_DUPLICATE: tTables('tableInactiveDuplicate'),
      };
      toast.error(
        (code && knownMessages[code]) ||
          (editingTable ? tTables('tableUpdateFailed') : tTables('tableCreateFailed')),
      );
    }
  };

  const submitFloorForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const floorName = floorForm.name.trim();
    const tableName = floorForm.tableName.trim();
    const capacity = Number(floorForm.capacity);
    if (!floorName || !tableName || !Number.isInteger(capacity) || capacity < 1) return;
    setFloorFormSaving(true);
    try {
      const { data } = await api.post('/tables', {
        name: tableName,
        capacity,
        floor: floorName,
      });
      setTables((current) => [
        ...current,
        { ...data.table, name: data.table.name || data.table.number },
      ]);
      toast.success(tTables('tableCreated'));
      setFloorFormOpen(false);
      setSelectedFloor(floorName);
      setFloorForm({ name: '', tableName: '', capacity: '4' });
    } catch {
      toast.error(tTables('tableCreateFailed'));
    } finally {
      setFloorFormSaving(false);
    }
  };

  const submitFloorRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!floorRenameOpen) return;
    const target = floorRenameOpen.to.trim();
    if (!target || target === floorRenameOpen.from) {
      setFloorRenameOpen(null);
      return;
    }
    setFloorActionSaving(true);
    try {
      const { from } = floorRenameOpen;
      await api.patch(`/tables/floors/${encodeURIComponent(from)}`, { newName: target });
      toast.success(tTables('floorRenamed'));
      setFloorRenameOpen(null);
      setSelectedFloor((cur) => (cur === from ? target : cur));
      fetchTables();
    } catch {
      toast.error(tTables('floorRenameFailed'));
    } finally {
      setFloorActionSaving(false);
    }
  };

  const submitFloorDelete = async () => {
    if (!floorDeleteTarget) return;
    setFloorActionSaving(true);
    try {
      const target = floorDeleteTarget;
      await api.delete(`/tables/floors/${encodeURIComponent(target)}`);
      toast.success(tTables('floorDeleted'));
      setFloorDeleteTarget(null);
      setSelectedFloor((cur) => (cur === target ? 'all' : cur));
      fetchTables();
    } catch {
      toast.error(tTables('floorDeleteFailed'));
    } finally {
      setFloorActionSaving(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      await api.patch(`/tables/${id}/status`, { status });
      fetchTables();
    } catch {
      toast.error(tTables('tableUpdateFailed'));
    }
  };

  const toggleActive = async (table: Table) => {
    try {
      await api.post(`/tables/${table.id}/${table.is_active ? 'deactivate' : 'reactivate'}`);
      fetchTables();
    } catch {
      toast.error(tTables('updateStatusFailed'));
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-brand border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const visibleTables =
    floorFilter === 'all'
      ? tables
      : floorFilter === '__delivery__'
        ? tables.filter((table) => (table as Table & { location_type?: string }).location_type === 'delivery')
        : floorFilter === '__unassigned__'
          ? tables.filter(
              (table) =>
                (table as Table & { location_type?: string }).location_type !== 'delivery' &&
                !table.floor?.trim(),
            )
          : tables.filter(
              (table) =>
                (table as Table & { location_type?: string }).location_type !== 'delivery' &&
                table.floor?.trim() === floorFilter,
            );

  const baseSelectableFloors = namedFloors.length === 0 ? ['Ground'] : namedFloors;
  const selectableFloors =
    form.floor && !baseSelectableFloors.includes(form.floor)
      ? [...baseSelectableFloors, form.floor]
      : baseSelectableFloors;

  const floorSections =
    floorFilter === 'all' && (namedFloors.length > 0 || unassignedCount > 0 || deliveryCount > 0)
      ? [
          ...namedFloors.map((floorName) => ({
            key: floorName,
            title: floorName,
            items: visibleTables.filter(
              (t) =>
                (t as Table & { location_type?: string }).location_type !== 'delivery' &&
                (t.floor?.trim() || '') === floorName,
            ),
          })),
          ...(unassignedCount > 0
            ? [
                {
                  key: '__unassigned__',
                  title: tTables('floorplanUnassigned'),
                  items: visibleTables.filter(
                    (t) =>
                      (t as Table & { location_type?: string }).location_type !== 'delivery' &&
                      !t.floor?.trim(),
                  ),
                },
              ]
            : []),
          ...(deliveryCount > 0
            ? [
                {
                  key: '__delivery__',
                  title: '🛵 Delivery QR Zones',
                  items: visibleTables.filter(
                    (t) => (t as Table & { location_type?: string }).location_type === 'delivery',
                  ),
                },
              ]
            : []),
        ].filter((section) => section.items.length > 0)
      : [{ key: '__flat__', title: null as string | null, items: visibleTables }];

  const locationBadge = (table: Table, hideFloor = false) => {
    const label = hideFloor
      ? table.section?.trim() || ''
      : [table.floor, table.section].filter(Boolean).join(' · ');
    if (!label) return null;
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
        <MapPin size={11} /> {label}
      </span>
    );
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-foreground">{tTables('title')}</h1>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 rounded-xl bg-muted p-1">
            <button
              onClick={() => {
                setView('list');
                setLayoutMode(false);
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-all ${
                view === 'list'
                  ? 'bg-card text-foreground shadow'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <List size={14} /> {tTables('floorplanViewList')}
            </button>
            <button
              onClick={() => {
                setView('plan');
                setLayoutMode(false);
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-all ${
                view === 'plan'
                  ? 'bg-card text-foreground shadow'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <MapPinned size={14} /> {tTables('floorplanViewPlan')}
            </button>
          </div>
          {view === 'plan' && !layoutMode && canManageTables && (
            <Button variant="outline" onClick={() => setLayoutMode(true)} aria-pressed={layoutMode}>
              {tTables('editLayout')}
            </Button>
          )}
          {layoutMode && (
            <Button variant="outline" onClick={() => setLayoutMode(false)}>
              {tTables('backToPlan')}
            </Button>
          )}
          {view === 'list' && canReadOrders && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showDetails}
                onChange={toggleDetails}
                className="w-4 h-4 rounded border-gray-300 dark:border-border text-brand focus:ring-brand"
              />
              {tTables('showOrderDetails')}
            </label>
          )}
          {view === 'list' && (
            <>
              {deliveryCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFloor('__delivery__')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                floorFilter === '__delivery__'
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
              }`}
            >
              <span>🛵 Delivery QR</span>
              <span aria-hidden="true" className="text-xs opacity-80">
                ({deliveryCount})
              </span>
            </button>
          )}

          {canManageTables && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      const { data } = await api.get('/tables/room-pricing');
                      setRoomCategories(data?.categories || []);
                      setRoomPricingOpen(true);
                    } catch {
                      toast.error('Failed to load room pricing');
                    }
                  }}
                >
                  Room Menu Pricing (+₹)
                </Button>
              )}
              <Button variant="outline" onClick={() => void printAllTableQrs()}>
                <QrCode size={16} className="me-1.5" /> Save All QRs (PDF)
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  void loadQrSecuritySettings();
                  setQrSecurityOpen(true);
                }}
                className={
                  qrPinEnabled || qrRoomPinEnabled || qrOfficePinEnabled
                    ? 'border-amber-400 text-amber-700 dark:text-amber-300'
                    : ''
                }
              >
                <ShieldCheck size={16} className="me-1.5" />
                QR Security
                {(qrPinEnabled || qrRoomPinEnabled || qrOfficePinEnabled) && (
                  <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                    PIN ON
                  </span>
                )}
                {qrBlockedDevices.length > 0 && (
                  <span className="ml-1 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                    {qrBlockedDevices.length} Blocked
                  </span>
                )}
              </Button>
            </>
          )}
          {view === 'list' && canManageTables && (
            <Button onClick={() => openCreate()}>
              <Plus size={16} className="me-1" /> {tTables('addTable')}
            </Button>
          )}
        </div>
      </div>

      {/* Plan view: floorplan editor stays mounted so unsaved drag edits
          survive view switches between Plan and List. */}
      <div className={view === 'plan' ? '' : 'hidden'}>
        <FloorplanEditor
          mode={layoutMode && canManageTables ? 'edit' : 'service'}
          canManage={canManageTables}
          tables={tables}
          ordersByTable={ordersByTable}
          onSaved={fetchTables}
          onReserve={(tb) => setReservingTable(tb)}
          onViewOrder={
            canReadOrders
              ? (tb) => router.push(`/orders?table=${encodeURIComponent(String(tb.id))}`)
              : undefined
          }
          onMoveTable={canMoveTable ? (tb) => setMovingTable(tb) : undefined}
        />
      </div>

      {view === 'list' && (tables.length > 0 || canManageTables) && (
        <div className="mb-5 flex flex-wrap items-center gap-2" aria-label={tTables('floorFilter')}>
          <button
            type="button"
            onClick={() => setSelectedFloor('all')}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              floorFilter === 'all'
                ? 'border-brand bg-brand text-white'
                : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
            }`}
          >
            <span>{tTables('allFloors')}</span>
            <span aria-hidden="true" className="text-xs opacity-80">
              ({tables.length})
            </span>
          </button>

          {namedFloors.map((floor) => {
            const count = floorCounts.get(floor) ?? 0;
            const isSelected = floorFilter === floor;
            const menuOpen = floorMenuFor === floor;
            return (
              <div
                key={floor}
                ref={menuOpen ? floorMenuRef : undefined}
                className="relative inline-flex items-center"
              >
                <button
                  type="button"
                  onClick={() => setSelectedFloor(floor)}
                  className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-sm font-medium transition-colors ${
                    canManageTables ? 'rounded-s-full pe-2' : 'rounded-full'
                  } ${
                    isSelected
                      ? 'border-brand bg-brand text-white'
                      : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
                  }`}
                >
                  <span>{floor}</span>
                  <span aria-hidden="true" className="text-xs opacity-80">
                    ({count})
                  </span>
                </button>
                {deliveryCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFloor('__delivery__')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                floorFilter === '__delivery__'
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
              }`}
            >
              <span>🛵 Delivery QR</span>
              <span aria-hidden="true" className="text-xs opacity-80">
                ({deliveryCount})
              </span>
            </button>
          )}

          {canManageTables && (
                  <>
                    <button
                      type="button"
                      data-testid={`list-floor-menu-${floor}`}
                      aria-label={tTables('floorActions')}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFloorMenuFor((cur) => (cur === floor ? null : floor));
                      }}
                      className={`inline-flex items-center justify-center rounded-e-full border border-s-0 px-2 py-1.5 text-sm transition-colors ${
                        isSelected
                          ? 'border-brand bg-brand text-white hover:bg-brand-hover'
                          : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
                      }`}
                    >
                      <MoreHorizontal size={14} />
                    </button>
                    {menuOpen && (
                      <div
                        role="menu"
                        data-testid={`list-floor-menu-panel-${floor}`}
                        className="absolute end-0 top-full z-30 mt-1 min-w-[160px] rounded-xl border border-border bg-card p-1 shadow-lg"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFloorMenuFor(null);
                            setFloorRenameOpen({ from: floor, to: floor });
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm text-foreground hover:bg-muted"
                        >
                          <Pencil size={14} /> {tTables('renameFloor')}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFloorMenuFor(null);
                            setFloorDeleteTarget(floor);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 size={14} /> {tTables('deleteFloor')}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}

          {unassignedCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFloor('__unassigned__')}
              title={tTables('floorplanUnassignedHint')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                floorFilter === '__unassigned__'
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
              }`}
            >
              <span>{tTables('floorplanUnassigned')}</span>
              <span aria-hidden="true" className="text-xs opacity-80">
                ({unassignedCount})
              </span>
            </button>
          )}

          {deliveryCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFloor('__delivery__')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                floorFilter === '__delivery__'
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
              }`}
            >
              <span>🛵 Delivery QR</span>
              <span aria-hidden="true" className="text-xs opacity-80">
                ({deliveryCount})
              </span>
            </button>
          )}

          {canManageTables && (
            <button
              type="button"
              data-testid="list-add-floor"
              onClick={() => {
                setFloorForm({ name: '', tableName: suggestTableName(), capacity: '4' });
                setFloorFormOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:border-brand hover:text-brand transition-colors"
            >
              <Plus size={14} /> {tTables('addFloor')}
            </button>
          )}
        </div>
      )}

      {view === 'list' && visibleTables.length > 0 && (
        <div className="space-y-6">
          {floorSections.map((section) => {
            const hideFloorInBadge = Boolean(section.title || floorFilter !== 'all');
            return (
              <section key={section.key} className="space-y-3">
                {section.title && (
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                        {section.title}
                      </h2>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        {section.items.length}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {section.items.filter((t) => t.status === 'occupied').length}{' '}
                      {tTables(TABLE_STATUS_LABEL_KEYS.occupied)}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {section.items.map((table) => {
                    const tableOrders = ordersByTable.get(table.id) || [];
                    const hasOrders = displaysOrderDetails && tableOrders.length > 0;
                    const canViewTableOrder = canReadOrders && hasOrders;
                    const canMoveThisTable = canMoveTable && table.status === 'occupied';
                    const canMarkAvailable =
                      canManageTables &&
                      (table.status === 'occupied' ||
                        table.status === 'reserved' ||
                        table.status === 'cleaning');
                    const canReserveTable =
                      canManageTables && Boolean(table.is_active) && table.status === 'available';
                    const showFooter =
                      canViewTableOrder ||
                      canMoveThisTable ||
                      canMarkAvailable ||
                      canReserveTable ||
                      Boolean(table.is_active);

                    return (
                      <div
                        key={table.id}
                        data-testid={`table-card-${table.id}`}
                        className={`bg-card rounded-xl border border-border flex flex-col justify-between hover:shadow-md transition-shadow ${
                          hasOrders ? 'border-s-4 border-s-brand' : ''
                        } ${!table.is_active ? 'opacity-60' : ''}`}
                      >
                        {/* Zone 1: Header */}
                        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <h3 className="font-bold text-foreground truncate">{table.name}</h3>
                            {(table as Table & { location_type?: string }).location_type !== 'delivery' && (
                              <span className="text-xs text-muted-foreground whitespace-nowrap">
                                · {tTables('capacitySeats', { count: table.capacity })}
                              </span>
                            )}
                            {locationBadge(table, hideFloorInBadge)}
                          </div>
                          <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            {table.status === 'occupied' && table.seated_at && (
                              <TableTurnoverBadge seatedAt={table.seated_at} />
                            )}
                            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium bg-muted text-foreground">
                              <span
                                className={`w-2 h-2 rounded-full ${statusColors[table.status]}`}
                              />
                              {tTables(TABLE_STATUS_LABEL_KEYS[table.status])}
                            </span>
                            {deliveryCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFloor('__delivery__')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                floorFilter === '__delivery__'
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
              }`}
            >
              <span>🛵 Delivery QR</span>
              <span aria-hidden="true" className="text-xs opacity-80">
                ({deliveryCount})
              </span>
            </button>
          )}

          {canManageTables && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEdit(table)}
                                  className="text-xs text-muted-foreground hover:text-foreground font-medium inline-flex items-center gap-1"
                                >
                                  <Pencil size={12} />{' '}
                                  {(table as Table & { location_type?: string }).location_type === 'room'
                                    ? 'Edit room'
                                    : (table as Table & { location_type?: string }).location_type === 'office'
                                      ? 'Edit office'
                                      : (table as Table & { location_type?: string }).location_type === 'delivery'
                                        ? 'Edit delivery QR'
                                        : tTables('editTable')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleActive(table)}
                                  className={`text-xs font-medium inline-flex items-center gap-1 ${
                                    !table.is_active
                                      ? 'text-green-600 hover:text-green-700'
                                      : 'text-red-500 hover:text-red-700'
                                  }`}
                                >
                                  {!table.is_active ? (
                                    <>
                                      <RotateCcw size={12} /> {tTables('reactivate')}
                                    </>
                                  ) : (
                                    tTables('deactivate')
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Zone 2: Body */}
                        <div className="px-4 py-3 flex-1 flex flex-col justify-center space-y-2.5">
                          {table.status === 'reserved' && table.reservation_customer_name && (
                            <div className="rounded-lg bg-yellow-50 dark:bg-yellow-950/40 px-3 py-2">
                              <p className="text-xs text-yellow-700 dark:text-yellow-300 font-medium truncate">
                                {table.reservation_customer_name}
                              </p>
                              {table.reservation_customer_phone && (
                                <p className="text-xs text-yellow-600 dark:text-yellow-400 mt-0.5">
                                  <Ltr>{table.reservation_customer_phone}</Ltr>
                                </p>
                              )}
                            </div>
                          )}

                          {displaysOrderDetails ? (
                            hasOrders ? (
                              <div className="space-y-2.5">
                                {tableOrders.map((order) => {
                                  const activeItems = (order.items ?? []).filter(
                                    (i) =>
                                      !['cancelled', 'voided', 'void_adjustment'].includes(
                                        i.status,
                                      ),
                                  );
                                  const visibleItems = activeItems.slice(0, 3);
                                  const overflowCount = Math.max(
                                    0,
                                    activeItems.length - visibleItems.length,
                                  );
                                  return (
                                    <div key={order.id} className="bg-muted/60 rounded-lg p-3">
                                      <div className="flex items-center justify-between gap-2 mb-1.5">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span className="text-sm font-semibold text-foreground">
                                            #<Ltr>{order.order_number}</Ltr>
                                          </span>
                                          {order.customer?.name && (
                                            <span className="text-xs text-muted-foreground truncate">
                                              · {order.customer.name}
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                          <span className="text-xs font-semibold text-foreground">
                                            <Ltr>{fmt(Number(order.total || 0))}</Ltr>
                                          </span>
                                          <span
                                            className={`text-xs px-2 py-0.5 rounded-full ${
                                              order.status === 'pending'
                                                ? 'bg-yellow-100 dark:bg-yellow-900 text-yellow-700 dark:text-yellow-300'
                                                : order.status === 'preparing'
                                                  ? 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300'
                                                  : order.status === 'ready'
                                                    ? 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300'
                                                    : order.status === 'served'
                                                      ? 'bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300'
                                                      : 'bg-muted text-muted-foreground'
                                            }`}
                                          >
                                            {tOrders(ORDER_STATUS_LABEL_KEYS[order.status])}
                                          </span>
                                        </div>
                                      </div>
                                      {visibleItems.length > 0 && (
                                        <div className="space-y-1">
                                          {visibleItems.map((item) => {
                                            const sc =
                                              itemStatusColors[item.status] ||
                                              itemStatusColors.pending;
                                            return (
                                              <div
                                                key={item.id}
                                                className={`flex items-center gap-2 px-2 py-1 rounded text-xs ${sc.bg}`}
                                              >
                                                <div
                                                  className={`w-1.5 h-1.5 rounded-full ${sc.dot} flex-shrink-0`}
                                                />
                                                <span className="flex-1 truncate text-foreground">
                                                  {item.product_name}
                                                </span>
                                                <span className="text-muted-foreground">
                                                  ×{item.quantity}
                                                </span>
                                                <span
                                                  className={`font-medium capitalize ${sc.text}`}
                                                >
                                                  {tOrders(itemStatusLabelKey(item.status))}
                                                </span>
                                              </div>
                                            );
                                          })}
                                          {overflowCount > 0 && (
                                            <p className="text-xs text-muted-foreground px-2 pt-0.5">
                                              +{overflowCount}
                                            </p>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : table.status === 'reserved' ? (
                              !table.reservation_customer_name ? (
                                <p className="text-xs text-yellow-700 dark:text-yellow-300 font-medium">
                                  {tTables(TABLE_STATUS_LABEL_KEYS.reserved)}
                                </p>
                              ) : null
                            ) : (
                              <p className="text-xs text-muted-foreground">
                                {tTables('noActiveOrders')}
                              </p>
                            )
                          ) : table.status === 'reserved' && !table.reservation_customer_name ? (
                            <p className="text-xs text-yellow-700 dark:text-yellow-300 font-medium">
                              {tTables(TABLE_STATUS_LABEL_KEYS.reserved)}
                            </p>
                          ) : null}
                        </div>

                        {/* Zone 3: Footer */}
                        {showFooter && (
                          <div className="px-4 py-2.5 border-t border-border flex flex-wrap items-center gap-2">
                            {canViewTableOrder && (
                              <button
                                type="button"
                                onClick={() =>
                                  router.push(
                                    `/orders?table=${encodeURIComponent(String(table.id))}`,
                                  )
                                }
                                className="text-xs text-brand hover:text-brand-hover font-medium inline-flex items-center gap-1"
                              >
                                <Eye size={12} /> {tTables('viewOrder')}
                              </button>
                            )}
                            {canMoveThisTable && (
                              <button
                                type="button"
                                onClick={() => setMovingTable(table)}
                                className="text-xs text-brand hover:text-brand-hover font-medium inline-flex items-center gap-1"
                              >
                                <ArrowRightLeft size={12} /> {tTables('moveTable')}
                              </button>
                            )}
                            {Boolean(table.is_active) && (
                              <button
                                type="button"
                                onClick={() => void openTableQr(table)}
                                disabled={qrLoading}
                                className="text-xs text-brand hover:text-brand-hover font-medium inline-flex items-center gap-1"
                              >
                                <QrCode size={12} /> QR Menu
                              </button>
                            )}
                            {Boolean(table.is_active) &&
                              Boolean((table as Table & { qr_pin?: string | null }).qr_pin) && (() => {
                                const currentPin = String(
                                  (table as Table & { qr_pin?: string | null }).qr_pin || '',
                                );
                                const isFixed = fixedPinTableIds.includes(String(table.id));
                                return (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                                    <button
                                      type="button"
                                      disabled={!canManageTables || togglingPinModeId === table.id}
                                      title={
                                        canManageTables
                                          ? 'Click to set a custom Fixed PIN'
                                          : 'Location QR PIN'
                                      }
                                      onClick={async () => {
                                        if (!canManageTables) return;
                                        const entered = window.prompt(
                                          `Enter custom Fixed PIN (4-8 digits) for ${table.name}:`,
                                          currentPin,
                                        );
                                        if (!entered) return;
                                        const clean = entered.trim();
                                        if (!/^\d{4,8}$/.test(clean)) {
                                          toast.error('PIN must be 4 to 8 digits');
                                          return;
                                        }
                                        setTogglingPinModeId(table.id);
                                        try {
                                          const { data } = await api.post(
                                            `/tables/${table.id}/pin-mode`,
                                            { mode: 'fixed', pin: clean },
                                          );
                                          setTables((prev) =>
                                            prev.map((item) =>
                                              item.id === table.id
                                                ? ({ ...item, qr_pin: data.qr_pin || clean } as Table)
                                                : item,
                                            ),
                                          );
                                          if (Array.isArray(data.fixed_table_ids)) {
                                            setFixedPinTableIds(data.fixed_table_ids.map(String));
                                          }
                                          toast.success(`${table.name} Fixed PIN set to ${clean}`);
                                        } catch {
                                          toast.error('Failed to update custom PIN');
                                        } finally {
                                          setTogglingPinModeId(null);
                                        }
                                      }}
                                      className="hover:underline"
                                    >
                                      PIN: {currentPin}
                                    </button>
                                    {deliveryCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFloor('__delivery__')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                floorFilter === '__delivery__'
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
              }`}
            >
              <span>🛵 Delivery QR</span>
              <span aria-hidden="true" className="text-xs opacity-80">
                ({deliveryCount})
              </span>
            </button>
          )}

          {canManageTables && (
                                      <>
                                        <button
                                          type="button"
                                          title="Generate new random PIN"
                                          disabled={rotatingPinTableId === table.id}
                                          onClick={async () => {
                                            setRotatingPinTableId(table.id);
                                            try {
                                              const { data } = await api.post(
                                                `/tables/${table.id}/rotate-pin`,
                                              );
                                              setTables((prev) =>
                                                prev.map((item) =>
                                                  item.id === table.id
                                                    ? ({ ...item, qr_pin: data.qr_pin } as Table)
                                                    : item,
                                                ),
                                              );
                                              toast.success(
                                                `${table.name} PIN changed to ${data.qr_pin}`,
                                              );
                                            } catch {
                                              toast.error('Failed to change table PIN');
                                            } finally {
                                              setRotatingPinTableId(null);
                                            }
                                          }}
                                          className="ml-0.5 rounded p-0.5 hover:bg-amber-200/70 dark:hover:bg-amber-900/60"
                                        >
                                          <RefreshCw
                                            size={10}
                                            className={
                                              rotatingPinTableId === table.id ? 'animate-spin' : ''
                                            }
                                          />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={togglingPinModeId === table.id}
                                          title={
                                            isFixed
                                              ? 'Fixed PIN (click to switch to Auto Rotate)'
                                              : 'Auto Rotate (click to Lock as Fixed PIN)'
                                          }
                                          onClick={async () => {
                                            const nextMode = isFixed ? 'auto' : 'fixed';
                                            setTogglingPinModeId(table.id);
                                            try {
                                              const { data } = await api.post(
                                                `/tables/${table.id}/pin-mode`,
                                                { mode: nextMode },
                                              );
                                              if (Array.isArray(data.fixed_table_ids)) {
                                                setFixedPinTableIds(
                                                  data.fixed_table_ids.map(String),
                                                );
                                              }
                                              toast.success(
                                                nextMode === 'fixed'
                                                  ? `${table.name} PIN locked as Fixed`
                                                  : `${table.name} switched to Auto Rotate`,
                                              );
                                            } catch {
                                              toast.error('Failed to update PIN mode');
                                            } finally {
                                              setTogglingPinModeId(null);
                                            }
                                          }}
                                          className={`ml-0.5 rounded px-1 py-0.5 text-[10px] font-semibold transition-colors ${
                                            isFixed
                                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                              : 'bg-amber-200/70 text-amber-900 hover:bg-amber-300/80 dark:bg-amber-900/60 dark:text-amber-200'
                                          }`}
                                        >
                                          {isFixed ? 'Fixed' : 'Auto'}
                                        </button>
                                      </>
                                    )}
                                  </span>
                                );
                              })()}
                            {Boolean(
                              (
                                table.activeOrder as
                                  | (Order & { qr_device_id?: string | null })
                                  | undefined
                              )?.qr_device_id,
                            ) &&
                              canManageTables && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ord = table.activeOrder as Order & {
                                      qr_device_id?: string | null;
                                    };
                                    if (!ord?.qr_device_id) return;
                                    if (
                                      !window.confirm(
                                        `Block QR device on ${table.name} and cancel active fake order?`,
                                      )
                                    ) {
                                      return;
                                    }
                                    try {
                                      const { data } = await api.post('/public/qr-order/block-device', {
                                        device_id: ord.qr_device_id,
                                        label: `${table.name} (${ord.order_number})`,
                                        reason: `Blocked from Tables (${table.name})`,
                                        cancel_order_id: !['completed', 'cancelled'].includes(
                                          ord.status,
                                        )
                                          ? ord.id
                                          : undefined,
                                      });
                                      setQrBlockedDevices(data?.blocked_devices || []);
                                      toast.success('QR device blocked');
                                      void fetchTables();
                                    } catch {
                                      toast.error('Failed to block device');
                                    }
                                  }}
                                  className="text-xs text-red-600 hover:text-red-700 font-medium inline-flex items-center gap-1"
                                >
                                  <Ban size={12} /> Block Device
                                </button>
                              )}
                            {canMarkAvailable && (
                              <button
                                type="button"
                                onClick={() => updateStatus(table.id, 'available')}
                                className="text-xs text-brand hover:text-brand-hover font-medium"
                              >
                                {tTables('markAvailable')}
                              </button>
                            )}
                            {canReserveTable && (
                              <button
                                type="button"
                                onClick={() => setReservingTable(table)}
                                className="text-xs text-yellow-600 dark:text-yellow-400 hover:text-yellow-700 font-medium"
                              >
                                {tTables('reserve')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {view === 'list' && visibleTables.length === 0 && (
        <p className="text-center text-muted-foreground py-12">{tTables('noTablesYet')}</p>
      )}

      {/* Reserve Modal */}
      {reservingTable && (
        <ReserveModal
          table={reservingTable}
          onClose={() => setReservingTable(null)}
          onDone={() => {
            setReservingTable(null);
            fetchTables();
          }}
        />
      )}

      {/* Add / Edit Table Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-2xl p-6 w-full max-w-md shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  {editingTable ? tTables('editTable') : tTables('add')}
                </h2>
                {editingTable && (
                  <p className="text-xs text-muted-foreground mt-0.5">{tTables('editTableHelp')}</p>
                )}
              </div>
              <button
                type="button"
                onClick={closeTableForm}
                className="text-gray-400 hover:text-muted-foreground"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  Location Type
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, location_type: 'table' })}
                    className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      form.location_type === 'table'
                        ? 'border-brand bg-brand/10 text-brand'
                        : 'border-border text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    🍽️ Dining Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, location_type: 'room' })}
                    className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      form.location_type === 'room'
                        ? 'border-brand bg-brand/10 text-brand'
                        : 'border-border text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    🛏️ Hotel Room
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, location_type: 'office' })}
                    className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      form.location_type === 'office'
                        ? 'border-brand bg-brand/10 text-brand'
                        : 'border-border text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    🏢 Office / Cabin
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, location_type: 'delivery' })}
                    className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      form.location_type === 'delivery'
                        ? 'border-brand bg-brand/10 text-brand'
                        : 'border-border text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    🛵 Delivery QR
                  </button>
                </div>
              </div>
              <div>
                <label
                  htmlFor="table-form-name"
                  className="block text-sm font-medium text-foreground mb-1"
                >
                  {form.location_type === 'room'
                    ? 'Room Number / Name'
                    : form.location_type === 'office'
                      ? 'Office / Cabin Number'
                      : form.location_type === 'delivery'
                        ? 'Delivery QR / Zone Name'
                        : tTables('tableName')}
                </label>
                <input
                  id="table-form-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={
                    form.location_type === 'room'
                      ? 'e.g. 101, Suite 1'
                      : form.location_type === 'office'
                        ? 'e.g. Cabin 4, Office 202'
                        : form.location_type === 'delivery'
                          ? 'e.g. Home Delivery 1, Motia City'
                          : tTables('tableNamePlaceholder')
                  }
                  className="w-full px-3 py-2 border border-gray-300 dark:border-border rounded-lg outline-none focus:ring-2 focus:ring-brand"
                  required
                />
              </div>
              {form.location_type !== 'delivery' && (
                <div className={`grid gap-3 ${form.location_type === 'table' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {form.location_type === 'table' && (
                    <div>
                      <label
                        htmlFor="table-form-capacity"
                        className="block text-sm font-medium text-foreground mb-1"
                      >
                        {tTables('capacity')}
                      </label>
                      <input
                        id="table-form-capacity"
                        type="number"
                        min="1"
                        value={form.capacity}
                        onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-border rounded-lg outline-none focus:ring-2 focus:ring-brand"
                        required
                      />
                    </div>
                  )}
                  <div>
                  <label
                    htmlFor="floorplan-table-floor"
                    className="block text-sm font-medium text-foreground mb-1"
                  >
                    {tTables('floor')}
                  </label>
                  {newFloorMode ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        id="floorplan-table-newfloor"
                        type="text"
                        value={newFloorInput}
                        onChange={(e) => setNewFloorInput(e.target.value)}
                        placeholder={tTables('floorName')}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-border bg-card rounded-lg outline-none focus:ring-2 focus:ring-brand"
                        autoFocus
                        required
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setNewFloorMode(false);
                          setNewFloorInput('');
                        }}
                        aria-label={tTables('cancel')}
                        className="p-2 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ) : (
                    <select
                      id="floorplan-table-floor"
                      value={form.floor}
                      onChange={(e) => {
                        if (e.target.value === '__new__') {
                          setNewFloorMode(true);
                          setNewFloorInput('');
                        } else {
                          setForm({ ...form, floor: e.target.value });
                        }
                      }}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-border bg-card rounded-lg outline-none focus:ring-2 focus:ring-brand"
                    >
                      <option value="">{tTables('floorplanUnassigned')}</option>
                      {selectableFloors.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                      <option value="__new__">+ {tTables('newFloor')}</option>
                    </select>
                  )}
                </div>
              </div>
              )}
              {Boolean(editingTable?.section?.trim()) && (
                <div>
                  <label
                    htmlFor="table-form-section"
                    className="block text-sm font-medium text-foreground mb-1"
                  >
                    {tTables('section')}
                  </label>
                  <input
                    id="table-form-section"
                    type="text"
                    value={form.section}
                    onChange={(e) => setForm({ ...form, section: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-border rounded-lg outline-none focus:ring-2 focus:ring-brand"
                  />
                </div>
              )}
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={closeTableForm} className="flex-1">
                  {tTables('cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={
                    !form.name.trim() ||
                    !Number.isInteger(Number(form.capacity)) ||
                    Number(form.capacity) < 1 ||
                    (newFloorMode && !newFloorInput.trim())
                  }
                  className="flex-1"
                >
                  {editingTable ? tTables('saveChanges') : tTables('createTable')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {floorFormOpen && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setFloorFormOpen(false)}
        >
          <div
            className="bg-card text-foreground rounded-2xl p-6 w-full max-w-sm shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            data-testid="list-floor-form"
            role="dialog"
            aria-modal="true"
          >
            <h2 className="text-lg font-bold mb-4">{tTables('newFloor')}</h2>
            <form onSubmit={submitFloorForm} className="space-y-4">
              <div>
                <label
                  htmlFor="list-floor-name"
                  className="block text-sm font-medium text-foreground mb-1"
                >
                  {tTables('floorName')}
                </label>
                <input
                  id="list-floor-name"
                  type="text"
                  value={floorForm.name}
                  onChange={(e) => setFloorForm({ ...floorForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-border bg-card rounded-lg outline-none focus:ring-2 focus:ring-brand"
                  autoFocus
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="list-floor-table"
                    className="block text-sm font-medium text-foreground mb-1"
                  >
                    {tTables('tableName')}
                  </label>
                  <input
                    id="list-floor-table"
                    type="text"
                    value={floorForm.tableName}
                    onChange={(e) => setFloorForm({ ...floorForm, tableName: e.target.value })}
                    className="w-full px-3 py-2 border border-border bg-card rounded-lg outline-none focus:ring-2 focus:ring-brand"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="list-floor-capacity"
                    className="block text-sm font-medium text-foreground mb-1"
                  >
                    {tTables('capacity')}
                  </label>
                  <input
                    id="list-floor-capacity"
                    type="number"
                    min="1"
                    value={floorForm.capacity}
                    onChange={(e) => setFloorForm({ ...floorForm, capacity: e.target.value })}
                    className="w-full px-3 py-2 border border-border bg-card rounded-lg outline-none focus:ring-2 focus:ring-brand"
                    required
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setFloorFormOpen(false)}
                  disabled={floorFormSaving}
                >
                  {tTables('cancel')}
                </Button>
                <Button type="submit" className="flex-1" disabled={floorFormSaving}>
                  {floorFormSaving ? tCommon('saving') : tTables('createTable')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {floorRenameOpen && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setFloorRenameOpen(null)}
        >
          <div
            className="bg-card text-foreground rounded-2xl p-6 w-full max-w-sm shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            data-testid="list-floor-rename-form"
            role="dialog"
            aria-modal="true"
          >
            <h2 className="text-lg font-bold mb-1">
              {tTables('renameFloorTitle', { name: floorRenameOpen.from })}
            </h2>
            <p className="text-xs text-muted-foreground mb-4">{tTables('renameFloorHint')}</p>
            <form onSubmit={submitFloorRename} className="space-y-4">
              <div>
                <label
                  htmlFor="list-rename-name"
                  className="block text-sm font-medium text-foreground mb-1"
                >
                  {tTables('floorName')}
                </label>
                <input
                  id="list-rename-name"
                  type="text"
                  value={floorRenameOpen.to}
                  onChange={(e) =>
                    setFloorRenameOpen({ from: floorRenameOpen!.from, to: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-border bg-card rounded-lg outline-none focus:ring-2 focus:ring-brand"
                  autoFocus
                  required
                />
              </div>
              {floorRenameOpen.to.trim() &&
                floorRenameOpen.to.trim() !== floorRenameOpen.from &&
                namedFloors.includes(floorRenameOpen.to.trim()) && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                    {tTables('renameFloorMergeHint', { target: floorRenameOpen.to.trim() })}
                  </div>
                )}
              <div className="flex gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setFloorRenameOpen(null)}
                  disabled={floorActionSaving}
                >
                  {tTables('cancel')}
                </Button>
                <Button
                  type="submit"
                  className="flex-1"
                  disabled={
                    floorActionSaving ||
                    !floorRenameOpen.to.trim() ||
                    floorRenameOpen.to.trim() === floorRenameOpen.from
                  }
                >
                  {floorActionSaving ? tCommon('saving') : tTables('renameFloorConfirm')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {floorDeleteTarget && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setFloorDeleteTarget(null)}
        >
          <div
            className="bg-card text-foreground rounded-2xl p-6 w-full max-w-sm shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            data-testid="list-floor-delete-form"
            role="dialog"
            aria-modal="true"
          >
            <h2 className="text-lg font-bold mb-1">
              {tTables('deleteFloorTitle', { name: floorDeleteTarget })}
            </h2>
            <p className="text-xs text-muted-foreground mb-4">
              {tTables('deleteFloorHint', { count: floorCounts.get(floorDeleteTarget) ?? 0 })}
            </p>
            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => setFloorDeleteTarget(null)}
                disabled={floorActionSaving}
              >
                {tTables('cancel')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="flex-1"
                onClick={submitFloorDelete}
                disabled={floorActionSaving}
              >
                {floorActionSaving ? tCommon('saving') : tTables('deleteFloorConfirm')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {movingTable && (
        <MoveTableModal
          sourceTable={movingTable}
          tables={tables}
          onClose={() => setMovingTable(null)}
          onSuccess={() => {
            setMovingTable(null);
            fetchTables();
            fetchOrders();
          }}
        />
      )}

      {qrModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground">
                Table {qrModalData.table_number} Self-Order QR
              </h3>
              <button
                type="button"
                onClick={() => setQrModalData(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X size={18} />
              </button>
            </div>

            {!qrModalData.qr_ordering_enabled && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                Table QR self-ordering is currently disabled in Settings → Payment Methods.
              </div>
            )}

            <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-white p-4">
              <img
                src={qrModalData.qr_data_url}
                alt={`Table ${qrModalData.table_number} QR Code`}
                className="h-52 w-52"
              />
              <p className="mt-2 break-all text-center font-mono text-xs text-slate-600">
                {qrModalData.qr_url}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="flex-1" onClick={copyTableQrUrl}>
                <Copy size={14} className="me-1.5" /> Copy Link
              </Button>
              <Button variant="outline" className="flex-1" onClick={printTableTent}>
                <Printer size={14} className="me-1.5" /> Print Tent
              </Button>
              {deliveryCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFloor('__delivery__')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                floorFilter === '__delivery__'
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
              }`}
            >
              <span>🛵 Delivery QR</span>
              <span aria-hidden="true" className="text-xs opacity-80">
                ({deliveryCount})
              </span>
            </button>
          )}

          {canManageTables && (
                <Button
                  variant="destructive"
                  className="w-full"
                  onClick={handleRotateTableQr}
                  disabled={qrRotating}
                >
                  <RotateCcw size={14} className="me-1.5" />
                  {qrRotating ? 'Rotating...' : 'Rotate QR Token (Invalidate Old)'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {roomPricingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-xl border border-border bg-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-foreground">Room Menu Pricing (+₹ Extra)</h3>
                <p className="text-xs text-muted-foreground">
                  Extra amount added automatically to each item in that category when ordered from
                  a Room QR code.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoomPricingOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-2.5">
              <input
                type="number"
                min={0}
                value={bulkRoomMarkup}
                onChange={(e) => setBulkRoomMarkup(e.target.value)}
                placeholder="Apply +₹ to all (e.g. 20)"
                className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const val = Math.max(0, Number(bulkRoomMarkup) || 0);
                  setRoomCategories((prev) =>
                    prev.map((c) => ({ ...c, room_price_markup: val })),
                  );
                }}
              >
                Apply to All
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-border pr-1">
              {roomCategories.map((cat) => (
                <div key={cat.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium text-foreground">{cat.name}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">+₹</span>
                    <input
                      type="number"
                      min={0}
                      value={cat.room_price_markup}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setRoomCategories((prev) =>
                          prev.map((c) =>
                            c.id === cat.id ? { ...c, room_price_markup: val } : c,
                          ),
                        );
                      }}
                      className="w-24 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-right font-semibold"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button variant="outline" onClick={() => setRoomPricingOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={savingRoomPricing}
                onClick={async () => {
                  setSavingRoomPricing(true);
                  try {
                    await api.put('/tables/room-pricing', { categories: roomCategories });
                    toast.success('Room menu pricing saved!');
                    setRoomPricingOpen(false);
                  } catch {
                    toast.error('Failed to save room pricing');
                  } finally {
                    setSavingRoomPricing(false);
                  }
                }}
              >
                {savingRoomPricing ? 'Saving...' : 'Save Room Pricing'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {qrSecurityOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-xl border border-border bg-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-amber-600" />
                <h2 className="text-base font-bold text-foreground">
                  QR Security &amp; Anti-Fake-Order Controls
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setQrSecurityOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto pr-1">
              <div className="rounded-lg border border-border p-3 space-y-2.5">
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    Location-Type Wise PIN Protection
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Every location has its own unique 4-digit PIN shown on its card. Toggle PIN
                    requirement independently for Tables, Rooms, and Offices.
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-2 text-xs cursor-pointer">
                    <span className="font-semibold">Dine-In Tables</span>
                    <input
                      type="checkbox"
                      checked={qrPinEnabled}
                      onChange={(e) => setQrPinEnabled(e.target.checked)}
                      className="size-4 accent-primary cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-2 text-xs cursor-pointer">
                    <span className="font-semibold">Hotel Rooms</span>
                    <input
                      type="checkbox"
                      checked={qrRoomPinEnabled}
                      onChange={(e) => setQrRoomPinEnabled(e.target.checked)}
                      className="size-4 accent-primary cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-2 text-xs cursor-pointer">
                    <span className="font-semibold">Offices / Cabins</span>
                    <input
                      type="checkbox"
                      checked={qrOfficePinEnabled}
                      onChange={(e) => setQrOfficePinEnabled(e.target.checked)}
                      className="size-4 accent-primary cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-lg border border-border p-3 space-y-2">
                <label className="block text-xs font-semibold text-foreground">
                  Room &amp; Office Standee PIN Mode
                </label>
                <select
                  value={qrStandeePinRotation}
                  onChange={(e) =>
                    setQrStandeePinRotation(e.target.value as 'fixed' | 'monthly')
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="fixed">Fixed Standee PIN (1-Click Rotate only)</option>
                  <option value="monthly">Auto-change: Every Month (Monthly)</option>
                </select>
                <div className="text-[11px] text-muted-foreground">
                  Rooms &amp; Offices keep a fixed/monthly standee PIN so staff/guests don&apos;t need a new PIN every order.
                </div>
              </div>

              <div className="rounded-lg border border-border p-3 space-y-2">
                <label className="block text-xs font-semibold text-foreground">
                  Auto-Change All Table PINs Schedule
                </label>
                <select
                  value={qrPinRotation}
                  onChange={(e) =>
                    setQrPinRotation(
                      e.target.value as 'manual' | 'per_order' | 'daily' | 'weekly' | 'monthly',
                    )
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="manual">Manual (Only when you click Rotate)</option>
                  <option value="per_order">After Every Order (Auto-change per table)</option>
                  <option value="daily">Every Day (Daily)</option>
                  <option value="weekly">Every Week (Weekly)</option>
                  <option value="monthly">Every Month (Monthly)</option>
                </select>
                {deliveryCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFloor('__delivery__')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                floorFilter === '__delivery__'
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
              }`}
            >
              <span>🛵 Delivery QR</span>
              <span aria-hidden="true" className="text-xs opacity-80">
                ({deliveryCount})
              </span>
            </button>
          )}

          {canManageTables && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={rotatingAllPins}
                    onClick={async () => {
                      setRotatingAllPins(true);
                      try {
                        await api.post('/tables/rotate-all-pins');
                        await fetchTables();
                        toast.success('All table PINs rotated!');
                      } catch {
                        toast.error('Failed to rotate table PINs');
                      } finally {
                        setRotatingAllPins(false);
                      }
                    }}
                    className="gap-1.5"
                  >
                    <RefreshCw size={13} className={rotatingAllPins ? 'animate-spin' : ''} />
                    {rotatingAllPins ? 'Rotating...' : 'Rotate All Table PINs Now'}
                  </Button>
                )}
              </div>

              <div className="rounded-lg border border-border p-3 space-y-2">
                <div className="text-xs font-semibold text-foreground">
                  Blocked QR Devices ({qrBlockedDevices.length})
                </div>
                {qrBlockedDevices.length === 0 ? (
                  <div className="text-xs text-muted-foreground">
                    No devices blocked. You can block a suspicious phone from any QR order card or
                    Orders screen.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {qrBlockedDevices.map((dev) => (
                      <div
                        key={dev.device_id}
                        className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-semibold">{dev.label || 'Unknown Device'}</span>
                          <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                            {dev.device_id.slice(0, 14)}…
                          </span>
                        </div>
                        {deliveryCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFloor('__delivery__')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                floorFilter === '__delivery__'
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-card text-muted-foreground hover:border-brand hover:text-brand'
              }`}
            >
              <span>🛵 Delivery QR</span>
              <span aria-hidden="true" className="text-xs opacity-80">
                ({deliveryCount})
              </span>
            </button>
          )}

          {canManageTables && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={async () => {
                              try {
                                const { data } = await api.post('/public/qr-order/unblock-device', {
                                  device_id: dev.device_id,
                                });
                                setQrBlockedDevices(data?.blocked_devices || []);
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
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button variant="outline" onClick={() => setQrSecurityOpen(false)}>
                Close
              </Button>
              <Button
                disabled={savingQrSecurity}
                onClick={async () => {
                  setSavingQrSecurity(true);
                  try {
                    await api.put('/settings/qr_table_pin_enabled', {
                      value: String(qrPinEnabled),
                    });
                    await api.put('/settings/qr_room_pin_enabled', {
                      value: String(qrRoomPinEnabled),
                    });
                    await api.put('/settings/qr_office_pin_enabled', {
                      value: String(qrOfficePinEnabled),
                    });
                    await api.put('/settings/qr_table_pin_rotation', {
                      value: qrPinRotation,
                    });
                    await api.put('/settings/qr_standee_pin_rotation', {
                      value: qrStandeePinRotation,
                    });
                    await api.post('/public/qr-order/sync-cloud').catch(() => {});
                    toast.success('QR Security settings saved!');
                    setQrSecurityOpen(false);
                  } catch {
                    toast.error('Failed to save QR Security settings');
                  } finally {
                    setSavingQrSecurity(false);
                  }
                }}
              >
                {savingQrSecurity ? 'Saving...' : 'Save QR Security'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
