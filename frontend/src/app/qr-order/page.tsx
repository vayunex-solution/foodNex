'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ShoppingBag,
  Plus,
  Minus,
  Search,
  CheckCircle2,
  QrCode,
  RefreshCw,
  Clock,
  UtensilsCrossed,
  X,
} from 'lucide-react';

interface QrVariant {
  id: string;
  name: string;
  price: number;
}

interface QrAddon {
  id: string;
  name: string;
  price: number;
}

interface QrAddonGroup {
  id: string;
  name: string;
  is_required: boolean;
  min_selection: number;
  max_selection: number;
  addons: QrAddon[];
}

interface QrProduct {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  track_inventory: number;
  stock_quantity: number;
  variants: QrVariant[];
  addon_groups: QrAddonGroup[];
}

interface QrCategory {
  id: string;
  name: string;
  description: string | null;
}

interface ActiveOrderItem {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total: number;
  status: string;
}

interface ActiveOrder {
  id: string;
  order_number: string;
  status: string;
  subtotal: number;
  tax_amount: number;
  total: number;
  estimated_prep_minutes?: number | null;
  accepted_at?: string | null;
  created_at?: string | null;
  upi_uri?: string | null;
  upi_qr_data_url?: string | null;
  items: ActiveOrderItem[];
}

interface MenuResponse {
  store: {
    business_name: string;
    currency: string;
    currency_symbol: string;
    taxes_enabled: boolean;
    upi_enabled: boolean;
    upi_vpa: string | null;
    upi_payee_name: string | null;
  };
  table: {
    id: string;
    number: string;
    location_type?: 'table' | 'room';
    capacity: number;
    status: string;
  };
  categories: QrCategory[];
  products: QrProduct[];
  active_order: ActiveOrder | null;
  recent_order?: ActiveOrder | null;
  order_history?: ActiveOrder[];
}

interface CartItem {
  key: string;
  product: QrProduct;
  variant: QrVariant | null;
  addons: QrAddon[];
  quantity: number;
  special_instructions: string;
}

function parseUtcMs(value: unknown): number {
  if (!value) return NaN;
  const raw = String(value).trim();
  if (!raw) return NaN;
  const hasZone = /Z$|[+-]\d{2}:?\d{2}$/i.test(raw);
  const iso = raw.includes('T') ? raw : raw.replace(' ', 'T');
  return Date.parse(hasZone ? iso : `${iso}Z`);
}

function QrOrderContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('t') || '';
  const storeParam = searchParams.get('store') || '';
  const storeQuery = storeParam ? `?store=${encodeURIComponent(storeParam)}` : '';

  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [customizingProduct, setCustomizingProduct] = useState<QrProduct | null>(null);
  const [chosenVariantId, setChosenVariantId] = useState<string | null>(null);
  const [chosenAddonIds, setChosenAddonIds] = useState<string[]>([]);
  const [itemInstructions, setItemInstructions] = useState('');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`,
  );

  const loadMenu = useCallback(async () => {
    if (!token) {
      setError('Missing table QR token. Please scan the QR code placed on your table.');
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/public/qr-order/${encodeURIComponent(token)}${storeQuery}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not load table menu');
        return;
      }
      setMenu(data);
      setError(null);
    } catch {
      setError('Unable to connect to restaurant counter. Please check your Wi-Fi.');
    } finally {
      setLoading(false);
    }
  }, [token, storeQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMenu();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadMenu]);

  const hasMenuLoaded = Boolean(menu);
  useEffect(() => {
    if (!token || !hasMenuLoaded) return;
    const interval = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/public/qr-order/${encodeURIComponent(token)}/status${storeQuery}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = await res.json();
        setMenu((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            active_order: data.active_order
              ? {
                  ...data.active_order,
                  upi_uri: prev.active_order?.upi_uri,
                  upi_qr_data_url: prev.active_order?.upi_qr_data_url,
                }
              : null,
            recent_order: data.recent_order ?? null,
            order_history: Array.isArray(data.order_history) ? data.order_history : prev.order_history,
          };
        });
      } catch {
        // Ignore transient polling failures
      }
    }, 5000);
    return () => window.clearInterval(interval);
  }, [token, hasMenuLoaded, storeQuery]);

  const filteredProducts = useMemo(() => {
    if (!menu) return [];
    const q = searchQuery.trim().toLowerCase();
    return menu.products.filter((p) => {
      if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        Boolean(p.description && p.description.toLowerCase().includes(q))
      );
    });
  }, [menu, selectedCategory, searchQuery]);

  const currencySymbol = menu?.store.currency_symbol || '₹';

  const unitPriceFor = (item: CartItem) => {
    const base = item.variant ? Number(item.variant.price) : Number(item.product.price);
    const addonsSum = item.addons.reduce((s, a) => s + Number(a.price), 0);
    return base + addonsSum;
  };

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + unitPriceFor(item) * item.quantity, 0),
    [cart],
  );

  const addProductQuickOrCustom = (product: QrProduct) => {
    if (product.variants.length > 0 || product.addon_groups.length > 0) {
      const defVariant = product.variants[0] || null;
      setCustomizingProduct(product);
      setChosenVariantId(defVariant ? defVariant.id : null);
      setChosenAddonIds([]);
      setItemInstructions('');
      return;
    }
    pushToCart(product, null, [], '');
  };

  const pushToCart = (
    product: QrProduct,
    variant: QrVariant | null,
    addons: QrAddon[],
    instructions: string,
  ) => {
    const addonKey = addons
      .map((a) => a.id)
      .sort()
      .join(',');
    const key = `${product.id}:${variant?.id || 'base'}:${addonKey}:${instructions.trim()}`;
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) => (c.key === key ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        { key, product, variant, addons, quantity: 1, special_instructions: instructions.trim() },
      ];
    });
  };

  const confirmCustomItem = () => {
    if (!customizingProduct) return;
    const variant =
      customizingProduct.variants.find((v) => v.id === chosenVariantId) || null;
    const allAddons = customizingProduct.addon_groups.flatMap((g) => g.addons);
    const addons = allAddons.filter((a) => chosenAddonIds.includes(a.id));
    pushToCart(customizingProduct, variant, addons, itemInstructions);
    setCustomizingProduct(null);
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0),
    );
  };

  const submitOrder = async () => {
    if (!token || cart.length === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/public/qr-order/${encodeURIComponent(token)}/orders${storeQuery}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guest_name: guestName.trim() || undefined,
          notes: orderNotes.trim() || undefined,
          idempotency_key: idempotencyKey,
          items: cart.map((c) => ({
            product_id: c.product.id,
            variant_id: c.variant?.id,
            addon_ids: c.addons.map((a) => a.id),
            quantity: c.quantity,
            special_instructions: c.special_instructions || undefined,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data?.error || 'Could not place order');
        return;
      }
      setCart([]);
      setOrderNotes('');
      setIdempotencyKey(
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`,
      );
      await loadMenu();
    } catch {
      setSubmitError('Network error submitting order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-600">
        Loading table menu...
      </main>
    );
  }

  if (error || !menu) {
    const missingToken = !token;
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <img src="/logo.png" alt="FoodNex" className="mx-auto h-14 w-14 rounded-2xl shadow-xs" />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-600">
            <QrCode className="size-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            {missingToken ? 'Scan Your Table QR Code' : 'Table Ordering Unavailable'}
          </h1>
          <p className="text-sm text-slate-600">
            {missingToken
              ? 'Each dining table has its own unique QR link (/qr-order/?t=<token>). Guests scan the table QR to view the menu and order directly to the kitchen.'
              : error || 'Unable to load menu.'}
          </p>
          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
            Staff tip: Go to <strong className="text-slate-700">Tables → Add Table</strong> and click{' '}
            <strong className="text-slate-700">QR Menu</strong> to copy or print any table&apos;s QR code.
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Link
              href="/tables"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Open Tables (Staff)
            </Link>
            <Link
              href="/auth/login"
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              POS Login
            </Link>
          </div>
          <div className="pt-2 text-[11px] text-slate-400">
            FoodNex POS · Vayunex Solution
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-28 text-slate-900">
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#0f172a] via-[#111D4A] to-[#1e3a8a] px-4 py-3.5 text-white shadow-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="truncate text-lg sm:text-xl font-extrabold tracking-tight text-white">
              {menu.store.business_name}
            </h1>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-amber-300/40 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                {menu.table.location_type === 'room'
                  ? `Room ${menu.table.number} · Room Service`
                  : `Table ${menu.table.number} · Dine-In`}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {Array.isArray(menu.order_history) && menu.order_history.length > 0 && (
              <button
                type="button"
                onClick={() => setHistoryOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  historyOpen
                    ? 'border-white bg-white text-[#111D4A]'
                    : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Clock size={14} /> History ({menu.order_history.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadMenu()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors"
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 p-4">
        {/* Live Table Order Status + UPI Pay */}
        {menu.active_order && (
          <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-emerald-600" />
                <div>
                  <div className="text-sm font-bold text-emerald-950">
                    Active Order #{menu.active_order.order_number}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-emerald-800 capitalize">
                    <Clock size={12} /> Status: {menu.active_order.status}
                  </div>
                  {(() => {
                    const prepMins = Number(menu.active_order.estimated_prep_minutes);
                    const accMs = parseUtcMs(menu.active_order.accepted_at);
                    if (!Number.isFinite(prepMins) || prepMins <= 0 || !Number.isFinite(accMs)) {
                      if (menu.active_order.status === 'pending') {
                        const createdMs = parseUtcMs(menu.active_order.created_at);
                        const waitSec = Number.isFinite(createdMs)
                          ? Math.max(0, Math.floor((nowMs - createdMs) / 1000))
                          : 0;
                        const wm = Math.floor(waitSec / 60);
                        const ws = String(waitSec % 60).padStart(2, '0');
                        return (
                          <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
                            <Clock size={12} className="animate-spin" />
                            Waiting for restaurant to accept · {wm}m {ws}s (3m limit)
                          </div>
                        );
                      }
                      return null;
                    }
                    if (['ready', 'served', 'completed'].includes(menu.active_order.status)) {
                      return (
                        <div className="mt-1 text-xs font-bold text-emerald-700">
                          Your order is ready!
                        </div>
                      );
                    }
                    const remSec = Math.floor((accMs + prepMins * 60_000 - nowMs) / 1000);
                    if (remSec <= 0) {
                      return (
                        <div className="mt-1 text-xs font-semibold text-amber-700">
                          Almost ready — taking a few extra minutes!
                        </div>
                      );
                    }
                    const mm = Math.floor(remSec / 60);
                    const ss = String(remSec % 60).padStart(2, '0');
                    return (
                      <div className="mt-1 text-xs font-bold text-emerald-900">
                        Preparing / Baking · Ready in ~{mm}m {ss}s
                      </div>
                    );
                  })()}
                </div>
              </div>
              <div className="text-end">
                <div className="text-xs text-emerald-800">Bill Total</div>
                <div className="text-lg font-bold text-emerald-950">
                  {currencySymbol}
                  {Number(menu.active_order.total).toFixed(2)}
                </div>
              </div>
            </div>

            <div className="divide-y divide-emerald-200/70 rounded-lg bg-white/80 px-3">
              {menu.active_order.items.map((it) => (
                <div key={it.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-medium text-slate-800">
                    {it.quantity}× {it.product_name}
                  </span>
                  <span className="capitalize text-slate-500">{it.status}</span>
                </div>
              ))}
            </div>

            {menu.active_order.upi_qr_data_url && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-emerald-200 bg-white p-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                    Pay via UPI
                  </div>
                  <div className="text-sm font-medium text-slate-800">
                    {menu.store.upi_payee_name || menu.store.business_name}
                  </div>
                  <div className="text-xs font-mono text-slate-500">{menu.store.upi_vpa}</div>
                  {menu.active_order.upi_uri && (
                    <a
                      href={menu.active_order.upi_uri}
                      className="mt-1 inline-block rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      Open UPI App
                    </a>
                  )}
                </div>
                <img
                  src={menu.active_order.upi_qr_data_url}
                  alt="UPI QR"
                  className="h-28 w-28 rounded border border-slate-100"
                />
              </div>
            )}
          </section>
        )}

        {/* Recent Cancelled / Completed Order Notice */}
        {!menu.active_order && menu.recent_order && (
          <section
            className={`rounded-xl border p-4 space-y-2 ${
              menu.recent_order.status === 'cancelled'
                ? 'border-red-200 bg-red-50/80 text-red-950'
                : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold">
                {menu.recent_order.status === 'cancelled'
                  ? `❌ Order #${menu.recent_order.order_number} Cancelled by Restaurant`
                  : `✅ Order #${menu.recent_order.order_number} Completed · Thank You!`}
              </div>
              <span className="text-xs font-bold">
                {currencySymbol}
                {Number(menu.recent_order.total).toFixed(2)}
              </span>
            </div>
            <div className="text-xs opacity-85">
              {menu.recent_order.items.map((it) => `${it.quantity}× ${it.product_name}`).join(', ')}
            </div>
          </section>
        )}

        {/* Today's Table Order History */}
        {historyOpen && Array.isArray(menu.order_history) && menu.order_history.length > 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Today&apos;s Order History (Table {menu.table.number})
              </h2>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {menu.order_history.map((ord) => (
                <div key={ord.id} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900">#{ord.order_number}</span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          ord.status === 'cancelled'
                            ? 'bg-red-100 text-red-700'
                            : ord.status === 'completed' || ord.status === 'ready'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ord.status}
                      </span>
                      <span className="font-bold text-slate-900">
                        {currencySymbol}
                        {Number(ord.total).toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs text-slate-500">
                    {ord.items.map((it) => `${it.quantity}× ${it.product_name}`).join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Search & Highlighted Category Filter */}
        <section className="sticky top-[68px] z-20 -mx-4 space-y-3 border-b border-slate-200/80 bg-slate-50/95 px-4 py-3 backdrop-blur-md">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3.5 top-3.5 size-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, noodles, coffee, desserts..."
              className="w-full rounded-2xl border-2 border-slate-200 bg-white py-2.5 ps-10 pe-9 text-sm sm:text-base font-medium shadow-sm outline-none transition-colors focus:border-[#111D4A]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute end-3 top-2.5 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-200"
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all shadow-sm ${
                selectedCategory === 'all'
                  ? 'bg-[#111D4A] text-white ring-2 ring-[#111D4A]/20'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <span>All Menu</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  selectedCategory === 'all'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {menu.products.length}
              </span>
            </button>
            {menu.categories.map((cat) => {
              const count = menu.products.filter((p) => p.category_id === cat.id).length;
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all shadow-sm ${
                    active
                      ? 'bg-[#111D4A] text-white ring-2 ring-[#111D4A]/20'
                      : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <span>{cat.name}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Product Grid */}
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 pb-24">
          {filteredProducts.map((product) => {
            const outOfStock =
              Number(product.track_inventory) === 1 && Number(product.stock_quantity) <= 0;
            const matchingCartItems = cart.filter((c) => c.product.id === product.id);
            const qtyInCart = matchingCartItems.reduce((s, c) => s + c.quantity, 0);
            const primaryCartItem = matchingCartItems[0] || null;
            const categoryName =
              menu.categories.find((c) => c.id === product.category_id)?.name || '';
            return (
              <div
                key={product.id}
                className={`flex flex-col justify-between rounded-2xl border-2 bg-white p-4 sm:p-5 shadow-sm transition-all hover:shadow-md ${
                  qtyInCart > 0
                    ? 'border-emerald-500 ring-2 ring-emerald-500/15'
                    : 'border-slate-200/90'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      {categoryName && (
                        <span className="inline-block rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                          {categoryName}
                        </span>
                      )}
                      <h3 className="text-base sm:text-lg font-bold leading-snug text-slate-900">
                        {product.name}
                      </h3>
                    </div>
                    <span className="shrink-0 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1 text-base font-extrabold text-emerald-700">
                      {currencySymbol}
                      {Number(product.price).toFixed(2)}
                    </span>
                  </div>
                  {product.description && (
                    <p className="text-xs sm:text-sm text-slate-500 line-clamp-2">
                      {product.description}
                    </p>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="text-xs font-semibold text-emerald-700">
                    {qtyInCart > 0
                      ? '✓ Added to cart'
                      : product.variants.length > 0
                        ? `${product.variants.length} sizes available`
                        : ''}
                  </span>
                  {outOfStock ? (
                    <span className="rounded-xl bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-slate-400">
                      Out of stock
                    </span>
                  ) : qtyInCart > 0 && primaryCartItem && product.variants.length === 0 && product.addon_groups.length === 0 ? (
                    <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-white shadow-sm">
                      <button
                        type="button"
                        onClick={() => updateCartQty(primaryCartItem.key, -1)}
                        className="rounded-md p-1 hover:bg-emerald-700"
                        aria-label="Decrease quantity"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="min-w-5 text-center text-sm font-extrabold">{qtyInCart}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(primaryCartItem.key, 1)}
                        className="rounded-md p-1 hover:bg-emerald-700"
                        aria-label="Increase quantity"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addProductQuickOrCustom(product)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold shadow-sm transition-colors ${
                        qtyInCart > 0
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-[#111D4A] text-white hover:bg-[#1e3a8a]'
                      }`}
                    >
                      <Plus size={15} /> {qtyInCart > 0 ? `Added (${qtyInCart})` : 'ADD'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {filteredProducts.length === 0 && (
            <div className="col-span-full rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              <UtensilsCrossed className="mx-auto mb-2 size-6 text-slate-400" />
              No menu items match your search.
            </div>
          )}
        </section>

        {/* Blinkit-style Sticky Floating Cart Bar */}
        {cart.length > 0 && !cartOpen && (
          <div className="fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-3xl">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="flex w-full items-center justify-between rounded-2xl bg-emerald-600 px-5 py-3.5 text-white shadow-2xl hover:bg-emerald-700 active:scale-[0.99] transition-all"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex size-8 items-center justify-center rounded-xl bg-white/20">
                  <ShoppingBag size={18} />
                </span>
                <div className="text-left">
                  <div className="text-xs font-medium text-emerald-100">
                    {cart.reduce((s, c) => s + c.quantity, 0)}{' '}
                    {cart.reduce((s, c) => s + c.quantity, 0) === 1 ? 'ITEM' : 'ITEMS'}
                  </div>
                  <div className="text-sm font-extrabold">
                    {currencySymbol}
                    {cartSubtotal.toFixed(2)}
                    {menu.store.taxes_enabled ? ' + tax' : ''}
                  </div>
                </div>
              </div>
              <span className="text-sm font-bold">View Cart &amp; Order &rarr;</span>
            </button>
          </div>
        )}

        {/* Slide-Up Cart Drawer */}
        {cartOpen && cart.length > 0 && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs">
            <section className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <ShoppingBag size={18} className="text-emerald-600" /> Your Order Cart (
                  {cart.reduce((s, c) => s + c.quantity, 0)})
                </h2>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {cart.map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-sm text-slate-900">
                        {item.product.name}
                        {item.variant ? ` (${item.variant.name})` : ''}
                      </div>
                      {item.addons.length > 0 && (
                        <div className="text-xs text-slate-500">
                          + {item.addons.map((a) => a.name).join(', ')}
                        </div>
                      )}
                      {item.special_instructions && (
                        <div className="text-xs italic text-slate-500">
                          “{item.special_instructions}”
                        </div>
                      )}
                      <div className="text-xs font-medium text-slate-600">
                        {currencySymbol}
                        {(unitPriceFor(item) * item.quantity).toFixed(2)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.key, -1)}
                        className="rounded-md border border-slate-200 p-1 hover:bg-slate-100"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-5 text-center text-sm font-semibold">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.key, 1)}
                        className="rounded-md border border-slate-200 p-1 hover:bg-slate-100"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Your name (optional)"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Kitchen notes (less spicy, no onion...)"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              {submitError && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {submitError}
                </div>
              )}

              <button
                type="button"
                onClick={() => void submitOrder().then(() => {
                  setCartOpen(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                })}
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-600 py-3.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting
                  ? 'Sending Order to Kitchen...'
                  : `Confirm & Place Order · ${currencySymbol}${cartSubtotal.toFixed(2)}`}
              </button>
            </section>
          </div>
        )}

        <footer className="pt-4 text-center text-xs text-slate-400">
          <div className="inline-flex items-center gap-1.5">
            <img src="/logo.png" alt="FoodNex" className="h-4 w-4 rounded-sm" />
            <span>
              Powered by <strong className="text-slate-600">FoodNex</strong> ·{' '}
              <a
                href="https://www.vayunexsolution.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-slate-600"
              >
                Vayunex Solution
              </a>
            </span>
          </div>
          <div className="mt-1 space-x-3">
            <Link href="/privacy-policy" className="hover:underline">
              Privacy Policy
            </Link>
            <span>·</span>
            <Link href="/terms" className="hover:underline">
              Terms
            </Link>
          </div>
        </footer>
      </main>

      {/* Variant & Addon Customization Modal */}
      {customizingProduct && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl bg-white p-5 space-y-4 sm:rounded-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{customizingProduct.name}</h3>
                {customizingProduct.description && (
                  <p className="text-xs text-slate-500">{customizingProduct.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCustomizingProduct(null)}
                className="text-sm text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>

            {customizingProduct.variants.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase text-slate-500">Choose Size</div>
                <div className="space-y-1.5">
                  {customizingProduct.variants.map((v) => (
                    <label
                      key={v.id}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="variant"
                          checked={chosenVariantId === v.id}
                          onChange={() => setChosenVariantId(v.id)}
                        />
                        {v.name}
                      </span>
                      <span className="font-semibold">
                        {currencySymbol}
                        {Number(v.price).toFixed(2)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {customizingProduct.addon_groups.map((grp) => (
              <div key={grp.id} className="space-y-2">
                <div className="text-xs font-semibold uppercase text-slate-500">{grp.name}</div>
                <div className="space-y-1.5">
                  {grp.addons.map((addon) => {
                    const checked = chosenAddonIds.includes(addon.id);
                    return (
                      <label
                        key={addon.id}
                        className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setChosenAddonIds((prev) =>
                                checked ? prev.filter((id) => id !== addon.id) : [...prev, addon.id],
                              )
                            }
                          />
                          {addon.name}
                        </span>
                        <span className="text-slate-600">
                          +{currencySymbol}
                          {Number(addon.price).toFixed(2)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}

            <input
              type="text"
              value={itemInstructions}
              onChange={(e) => setItemInstructions(e.target.value)}
              placeholder="Special instructions (optional)"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />

            <button
              type="button"
              onClick={confirmCustomItem}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Add to Cart
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function QrOrderPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-600">
          Loading menu...
        </main>
      }
    >
      <QrOrderContent />
    </Suspense>
  );
}
