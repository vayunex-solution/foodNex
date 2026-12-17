'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  BellRing,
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
  dietary_tags?: string[] | string | null;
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
    google_client_id?: string | null;
    require_table_pin?: boolean;
    device_blocked?: boolean;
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

const FOOD_QUOTES = [
  'Garam chai aur accha khana — dono yahin milte hain!',
  'Good food = Good mood. Freshly cooked for you!',
  'Bhookh lagi hai? Tap karein, garma-garam aata hi hoga!',
  'Khana Dil Se, Service Speed Se.',
  'Great taste takes a moment — freshly prepared on order.',
];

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
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'nonveg'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [quoteIdx, setQuoteIdx] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => {
      setQuoteIdx((i) => (i + 1) % FOOD_QUOTES.length);
    }, 4500);
    return () => window.clearInterval(t);
  }, []);

  const [customizingProduct, setCustomizingProduct] = useState<QrProduct | null>(null);
  const [chosenVariantId, setChosenVariantId] = useState<string | null>(null);
  const [chosenAddonIds, setChosenAddonIds] = useState<string[]>([]);
  const [itemInstructions, setItemInstructions] = useState('');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [guestName, setGuestName] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      const raw = window.localStorage.getItem('foodnex_qr_guest_profile');
      const parsed = raw ? JSON.parse(raw) : null;
      return typeof parsed?.name === 'string' ? parsed.name : '';
    } catch {
      return '';
    }
  });
  const [guestProfile, setGuestProfile] = useState<{
    name: string;
    phone: string;
    email: string;
    whatsapp_opt_in: boolean;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem('foodnex_qr_guest_profile');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [signInOpen, setSignInOpen] = useState(false);
  const [signInStep, setSignInStep] = useState<'google' | 'details'>('google');
  const [openHistoryAfterSignIn, setOpenHistoryAfterSignIn] = useState(false);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formWhatsappOptIn, setFormWhatsappOptIn] = useState(true);
  const [checkoutPhone, setCheckoutPhone] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      const raw = window.localStorage.getItem('foodnex_qr_guest_profile');
      const parsed = raw ? JSON.parse(raw) : null;
      return typeof parsed?.phone === 'string' ? parsed.phone : '';
    } catch {
      return '';
    }
  });
  const [checkoutEmail, setCheckoutEmail] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      const raw = window.localStorage.getItem('foodnex_qr_guest_profile');
      const parsed = raw ? JSON.parse(raw) : null;
      return typeof parsed?.email === 'string' ? parsed.email : '';
    } catch {
      return '';
    }
  });
  const [checkoutOptIn, setCheckoutOptIn] = useState(true);
  const [gsiReady, setGsiReady] = useState(false);
  const modalGoogleBtnRef = useRef<HTMLDivElement | null>(null);
  const checkoutGoogleBtnRef = useRef<HTMLDivElement | null>(null);
  const [savingGuest, setSavingGuest] = useState(false);
  const [guestFormError, setGuestFormError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const [orderNotes, setOrderNotes] = useState('');
  const [tablePin, setTablePin] = useState('');
  const [callWaiterOpen, setCallWaiterOpen] = useState(false);
  const [waiterReason, setWaiterReason] = useState('Need Waiter / Assistance');
  const [callingWaiter, setCallingWaiter] = useState(false);
  const [waiterCallMsg, setWaiterCallMsg] = useState<string | null>(null);
  const [waiterCallErr, setWaiterCallErr] = useState<string | null>(null);
  const [qrDeviceId] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const existing = window.localStorage.getItem('foodnex_qr_device_id');
      if (existing) return existing;
      const generated =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `qrdev-${crypto.randomUUID()}`
          : `qrdev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem('foodnex_qr_device_id', generated);
      return generated;
    } catch {
      return '';
    }
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`,
  );

  const buildGuestQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (storeParam) params.set('store', storeParam);
    if (guestProfile?.phone) params.set('guest_phone', guestProfile.phone);
    if (guestProfile?.email) params.set('guest_email', guestProfile.email);
    if (qrDeviceId) params.set('device_id', qrDeviceId);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [storeParam, guestProfile, qrDeviceId]);

  const loadMenu = useCallback(async () => {
    if (!token) {
      setError('Missing table QR token. Please scan the QR code placed on your table.');
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/public/qr-order/${encodeURIComponent(token)}${buildGuestQuery()}`, {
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
  }, [token, buildGuestQuery]);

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
        const res = await fetch(`/api/public/qr-order/${encodeURIComponent(token)}/status${buildGuestQuery()}`, {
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
  }, [token, hasMenuLoaded, buildGuestQuery]);

  const getProductDiet = useCallback(
    (p: QrProduct): 'veg' | 'nonveg' | null => {
      let tags: string[] = [];
      if (Array.isArray(p.dietary_tags)) {
        tags = p.dietary_tags.map((t) => String(t).toLowerCase());
      } else if (typeof p.dietary_tags === 'string' && p.dietary_tags.trim()) {
        try {
          const parsed = JSON.parse(p.dietary_tags);
          if (Array.isArray(parsed)) tags = parsed.map((t) => String(t).toLowerCase());
        } catch {
          tags = [p.dietary_tags.toLowerCase()];
        }
      }
      if (tags.some((t) => t.includes('non_veg') || t.includes('non-veg'))) return 'nonveg';
      if (tags.some((t) => t === 'veg' || t === 'vegetarian')) return 'veg';
      const catName = (
        menu?.categories.find((c) => c.id === p.category_id)?.name || ''
      ).toLowerCase();
      if (catName.includes('non-veg') || catName.includes('non veg') || catName.includes('chicken') || catName.includes('mutton') || catName.includes('fish')) {
        return 'nonveg';
      }
      if (catName.includes('vegetarian') || catName.includes('veg')) return 'veg';
      return null;
    },
    [menu],
  );

  const filteredProducts = useMemo(() => {
    if (!menu) return [];
    const q = searchQuery.trim().toLowerCase();
    return menu.products.filter((p) => {
      if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;
      if (dietFilter !== 'all') {
        const d = getProductDiet(p);
        if (d !== dietFilter) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        Boolean(p.description && p.description.toLowerCase().includes(q))
      );
    });
  }, [menu, selectedCategory, dietFilter, searchQuery, getProductDiet]);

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

  const googleClientId = menu?.store?.google_client_id || '';

  const handleGoogleCredential = useCallback((credential: string) => {
    try {
      const parts = credential.split('.');
      if (parts.length < 2) return;
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const jsonStr = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
          .join(''),
      );
      const payload = JSON.parse(jsonStr) as { name?: string; email?: string };
      const gName = typeof payload.name === 'string' ? payload.name.trim() : '';
      const gEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
      if (gName) {
        setFormName(gName);
        setGuestName((prev: string) => prev || gName);
      }
      if (gEmail) {
        setFormEmail(gEmail);
        setCheckoutEmail(gEmail);
      }
      setSignInStep('details');
    } catch {
      setSignInStep('details');
    }
  }, []);

  useEffect(() => {
    if (!googleClientId || typeof window === 'undefined') return;
    const win = window as unknown as {
      google?: {
        accounts?: {
          id?: {
            initialize: (cfg: { client_id: string; callback: (r: { credential: string }) => void }) => void;
            renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
          };
        };
      };
    };
    if (win.google?.accounts?.id) {
      const t = window.setTimeout(() => setGsiReady(true), 0);
      return () => window.clearTimeout(t);
    }
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      const onLoad = () => setGsiReady(true);
      existing.addEventListener('load', onLoad);
      return () => existing.removeEventListener('load', onLoad);
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => setGsiReady(true);
    document.head.appendChild(script);
  }, [googleClientId]);

  useEffect(() => {
    if (!gsiReady || !googleClientId) return;
    const win = window as unknown as {
      google?: {
        accounts?: {
          id?: {
            initialize: (cfg: { client_id: string; callback: (r: { credential: string }) => void }) => void;
            renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
          };
        };
      };
    };
    const gsi = win.google?.accounts?.id;
    if (!gsi) return;
    gsi.initialize({
      client_id: googleClientId,
      callback: (res) => {
        if (res?.credential) handleGoogleCredential(res.credential);
      },
    });
    if (signInOpen && signInStep === 'google' && modalGoogleBtnRef.current) {
      modalGoogleBtnRef.current.innerHTML = '';
      gsi.renderButton(modalGoogleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        width: 320,
      });
    }
    if (cartOpen && !guestProfile && checkoutGoogleBtnRef.current) {
      checkoutGoogleBtnRef.current.innerHTML = '';
      gsi.renderButton(checkoutGoogleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        width: 320,
      });
    }
  }, [gsiReady, googleClientId, signInOpen, signInStep, cartOpen, guestProfile, handleGoogleCredential]);

  const submitOrder = async (): Promise<boolean> => {
    if (!token || cart.length === 0) return false;
    const effectivePhone = (guestProfile?.phone || checkoutPhone).trim();
    const effectiveName = (guestName || guestProfile?.name || '').trim() || 'Table Guest';
    const effectiveEmail = (guestProfile?.email || checkoutEmail).trim().toLowerCase();
    const effectiveOptIn = guestProfile ? guestProfile.whatsapp_opt_in : checkoutOptIn;

    if (googleClientId && !effectiveEmail) {
      setSubmitError('Please sign in with Google first before placing your order.');
      return false;
    }
    if (!effectivePhone || effectivePhone.replace(/\D/g, '').length < 10) {
      setSubmitError('Please enter your 10-digit WhatsApp / mobile number to place the order.');
      return false;
    }
    if (menu?.store?.require_table_pin && !tablePin.trim()) {
      setSubmitError('Please enter the Dine-In Table PIN shown on your table or ask staff.');
      return false;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/public/qr-order/${encodeURIComponent(token)}/orders${storeQuery}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guest_name: effectiveName,
          guest_phone: effectivePhone,
          guest_email: effectiveEmail || undefined,
          whatsapp_opt_in: effectiveOptIn,
          notes: orderNotes.trim() || undefined,
          device_id: qrDeviceId || undefined,
          table_pin: tablePin.trim() || undefined,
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
        return false;
      }
      const nextProfile = {
        name: effectiveName,
        phone: effectivePhone,
        email: effectiveEmail,
        whatsapp_opt_in: effectiveOptIn,
      };
      setGuestProfile(nextProfile);
      try {
        window.localStorage.setItem('foodnex_qr_guest_profile', JSON.stringify(nextProfile));
      } catch {
        // Ignore storage errors
      }
      setCart([]);
      setOrderNotes('');
      setIdempotencyKey(
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`,
      );
      await loadMenu();
      return true;
    } catch {
      setSubmitError('Network error submitting order. Please try again.');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const openSignInModal = (forHistory = false) => {
    setOpenHistoryAfterSignIn(forHistory);
    setFormName(guestProfile?.name || guestName || '');
    setFormPhone(guestProfile?.phone || '');
    setFormEmail(guestProfile?.email || '');
    setFormWhatsappOptIn(guestProfile ? guestProfile.whatsapp_opt_in : true);
    setGuestFormError(null);
    setSignInStep(guestProfile ? 'details' : 'google');
    setSignInOpen(true);
  };

  const handleSaveGuestProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    const cleanPhone = formPhone.trim();
    const cleanEmail = formEmail.trim().toLowerCase();
    if (!cleanName) {
      setGuestFormError('Please enter your name.');
      return;
    }
    if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 8) {
      setGuestFormError('Please enter a valid WhatsApp / mobile number.');
      return;
    }
    setSavingGuest(true);
    setGuestFormError(null);
    try {
      const res = await fetch(`/api/public/qr-order/${encodeURIComponent(token)}/guest${storeQuery}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail || undefined,
          whatsapp_opt_in: formWhatsappOptIn,
          device_id: qrDeviceId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGuestFormError(data?.error || 'Could not save your details.');
        return;
      }
      const nextProfile = {
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        whatsapp_opt_in: formWhatsappOptIn,
      };
      setGuestProfile(nextProfile);
      setGuestName(cleanName);
      try {
        window.localStorage.setItem('foodnex_qr_guest_profile', JSON.stringify(nextProfile));
      } catch {
        // Ignore storage errors
      }
      if (Array.isArray(data.order_history)) {
        setMenu((prev) => (prev ? { ...prev, order_history: data.order_history } : prev));
      }
      setSignInOpen(false);
      if (openHistoryAfterSignIn) {
        setHistoryOpen(true);
      }
    } catch {
      setGuestFormError('Network error saving profile. Please try again.');
    } finally {
      setSavingGuest(false);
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
    <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-b from-blue-50/80 via-sky-50/40 to-white pb-28 text-slate-900">
      <style>{`
        @keyframes qrDoodleDrift {
          0% { background-position: 0px 0px; }
          50% { background-position: 80px 60px; }
          100% { background-position: 0px 0px; }
        }
        .qr-food-doodles {
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160' fill='none' stroke='%231E3A8A' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 26h24l-12 22z'/%3E%3Ccircle cx='28' cy='33' r='2' fill='%231E3A8A'/%3E%3Cpath d='M70 18h18v14a9 9 0 0 1-18 0z'/%3E%3Cpath d='M88 21h4a3.5 3.5 0 0 1 0 7h-4'/%3E%3Cpath d='M75 12c0-2.5 1.5-3.5 1.5-6M82 12c0-2.5 1.5-3.5 1.5-6'/%3E%3Cpath d='M120 24c0-6 7-10 14-10s14 4 14 10H120zM119 30h30M121 35h26a3 3 0 0 1-3 3h-20a3 3 0 0 1-3-3z'/%3E%3Cpath d='M20 82a14 14 0 0 0 28 0z'/%3E%3Cpath d='M25 82l5-10M35 82l4-11'/%3E%3Cpath d='M78 72l14 0l-7 22z'/%3E%3Ccircle cx='85' cy='68' r='5'/%3E%3Cpath d='M122 86c0-7 6-12 12-12s12 5 12 12h-24zM122 86h24v6a4 4 0 0 1-4 4h-16a4 4 0 0 1-4-4v-6z'/%3E%3Ccircle cx='34' cy='132' r='11'/%3E%3Cpath d='M27 132h14M29 126h10M29 138h10'/%3E%3Cpath d='M80 122v24M76 122v7a4 4 0 0 0 8 0v-7M100 122v24M100 122c4 0 5 5 5 10h-5'/%3E%3Cpath d='M128 134a11 11 0 0 0 22 0z'/%3E%3Cpath d='M139 123v-4'/%3E%3C/svg%3E");
          background-size: 160px 160px;
          animation: qrDoodleDrift 16s ease-in-out infinite;
        }
      `}</style>
      <div
        aria-hidden="true"
        className="qr-food-doodles pointer-events-none fixed inset-0 z-0 opacity-[0.22]"
      />

      <header className="relative z-10 bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#0284C7] px-4 pt-4 pb-5 text-white rounded-b-2xl shadow-md">
        <div className="mx-auto max-w-3xl space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-none">
                  {menu.store.business_name}
                </h1>
                <span className="rounded-full bg-white/20 border border-white/30 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                  Live
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    menu.table.location_type === 'room'
                      ? 'bg-sky-100 text-sky-900'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {menu.table.location_type === 'room'
                    ? `Room ${menu.table.number} · Room Service`
                    : `Table ${menu.table.number} · Dine-In`}
                </span>
                <span className="text-xs text-blue-100">Powered by FoodNex</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
              <button
                type="button"
                onClick={() => {
                  setWaiterCallErr(null);
                  setCallWaiterOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-amber-300/70 bg-amber-400/95 px-3 py-1.5 text-xs font-extrabold text-slate-950 shadow-sm hover:bg-amber-300 transition-colors"
              >
                <BellRing size={13} /> Call Waiter
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!guestProfile) {
                    openSignInModal(true);
                  } else {
                    setHistoryOpen((o) => !o);
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                  historyOpen
                    ? 'border-white bg-white text-[#1E3A8A]'
                    : 'border-white/30 bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {guestProfile && <span className="h-2 w-2 rounded-full bg-emerald-300" />}
                <Clock size={13} /> History{Array.isArray(menu.order_history) && menu.order_history.length > 0 ? ` (${menu.order_history.length})` : ''}
              </button>
              <button
                type="button"
                onClick={() => void loadMenu()}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25 transition-colors"
              >
                <RefreshCw size={13} /> Refresh
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-white/15 border border-white/20 px-3 py-1.5 text-xs font-medium text-blue-50 backdrop-blur-sm">
            “{FOOD_QUOTES[quoteIdx]}”
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-3xl space-y-4 p-4">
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

        {/* Sticky Search, Big Category Pills & Dietary Filter Dock */}
        <section className="sticky top-0 z-30 -mx-4 space-y-3 border-b border-slate-200 bg-white px-4 pt-3.5 pb-3 shadow-sm">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3.5 top-3 size-4 text-[#2563EB]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, noodles, coffee, desserts..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 ps-10 pe-9 text-sm font-medium text-[#111D4A] placeholder:text-slate-400 outline-none transition-colors focus:border-[#2563EB] focus:bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute end-3 top-2.5 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-slate-300"
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          {/* Big Blinkit/Zepto Category Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-[#2563EB] text-white shadow-md'
                  : 'bg-[#EFF6FF] border border-slate-200 text-[#111D4A] hover:border-[#2563EB]'
              }`}
            >
              <span>All Menu</span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                  selectedCategory === 'all'
                    ? 'bg-white text-[#2563EB]'
                    : 'bg-white text-[#111D4A] border border-slate-200'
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
                  className={`shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-colors ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-md'
                      : 'bg-[#EFF6FF] border border-slate-200 text-[#111D4A] hover:border-[#2563EB]'
                  }`}
                >
                  <span>{cat.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                      active
                        ? 'bg-white text-[#2563EB]'
                        : 'bg-white text-[#111D4A] border border-slate-200'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Dietary Filter Chips */}
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setDietFilter('all')}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors ${
                dietFilter === 'all'
                  ? 'bg-[#111D4A] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Dishes
            </button>
            <button
              type="button"
              onClick={() => setDietFilter('veg')}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                dietFilter === 'veg'
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-emerald-600/50 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  dietFilter === 'veg' ? 'bg-white' : 'bg-emerald-600'
                }`}
              />
              <span>Pure Veg</span>
            </button>
            <button
              type="button"
              onClick={() => setDietFilter('nonveg')}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                dietFilter === 'nonveg'
                  ? 'border-red-700 bg-red-700 text-white'
                  : 'border-red-600/50 bg-red-50 text-red-900 hover:bg-red-100'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  dietFilter === 'nonveg' ? 'bg-white' : 'bg-red-600'
                }`}
              />
              <span>Non-Veg</span>
            </button>
          </div>
        </section>

        {/* Blinkit / Zepto Dish Cards */}
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 pb-24">
          {filteredProducts.map((product) => {
            const outOfStock =
              Number(product.track_inventory) === 1 && Number(product.stock_quantity) <= 0;
            const matchingCartItems = cart.filter((c) => c.product.id === product.id);
            const qtyInCart = matchingCartItems.reduce((s, c) => s + c.quantity, 0);
            const primaryCartItem = matchingCartItems[0] || null;
            const categoryName =
              menu.categories.find((c) => c.id === product.category_id)?.name || '';
            const diet = getProductDiet(product);
            return (
              <article
                key={product.id}
                className={`flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm transition-all ${
                  qtyInCart > 0
                    ? 'border-2 border-emerald-600'
                    : 'border border-slate-200 hover:border-blue-300'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {diet && (
                      <span
                        className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${
                          diet === 'veg' ? 'border-emerald-600' : 'border-red-600'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            diet === 'veg' ? 'bg-emerald-600' : 'bg-red-600'
                          }`}
                        />
                      </span>
                    )}
                    {categoryName && (
                      <span className="rounded-[5px] bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1E3A8A]">
                        {categoryName}
                      </span>
                    )}
                  </div>
                  <h2 className="text-base font-bold leading-snug text-[#111D4A]">
                    {product.name}
                  </h2>
                  <p className="text-lg font-extrabold text-[#111D4A] tabular-nums">
                    {currencySymbol}
                    {Number(product.price).toFixed(2)}
                  </p>
                  {product.description && (
                    <p className="text-xs text-slate-500 line-clamp-2">{product.description}</p>
                  )}
                  {qtyInCart > 0 ? (
                    <p className="flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                      <CheckCircle2 size={13} /> Added to cart
                    </p>
                  ) : product.variants.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => addProductQuickOrCustom(product)}
                      className="text-left text-[11px] font-bold text-[#2563EB] hover:underline"
                    >
                      {product.variants.length} sizes available
                    </button>
                  ) : null}
                </div>

                <div className="shrink-0 flex flex-col items-center">
                  {product.image_url && (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="mb-2 h-20 w-20 rounded-xl border border-slate-200 object-cover"
                    />
                  )}
                  {outOfStock ? (
                    <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-400">
                      Out of stock
                    </span>
                  ) : qtyInCart > 0 && primaryCartItem && product.variants.length === 0 && product.addon_groups.length === 0 ? (
                    <div className="inline-flex items-center overflow-hidden rounded-lg bg-emerald-600 text-white shadow-md">
                      <button
                        type="button"
                        onClick={() => updateCartQty(primaryCartItem.key, -1)}
                        className="px-2.5 py-1.5 text-sm font-bold hover:bg-emerald-700"
                        aria-label="Decrease quantity"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="px-2 font-mono text-xs font-bold tabular-nums">
                        {qtyInCart}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(primaryCartItem.key, 1)}
                        className="px-2.5 py-1.5 text-sm font-bold hover:bg-emerald-700"
                        aria-label="Increase quantity"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addProductQuickOrCustom(product)}
                      className={`inline-flex items-center gap-1 rounded-lg px-4 py-2 text-xs font-bold shadow-md transition-colors whitespace-nowrap ${
                        qtyInCart > 0
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-[#111D4A] text-white hover:bg-[#2563EB]'
                      }`}
                    >
                      <Plus size={14} /> {qtyInCart > 0 ? `Added (${qtyInCart})` : 'ADD'}
                    </button>
                  )}
                </div>
              </article>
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

              {guestProfile ? (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs">
                  <div className="text-emerald-950">
                    Ordering as <strong>{guestProfile.name}</strong> · <span className="font-mono">{guestProfile.phone}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openSignInModal(false)}
                    className="font-bold text-[#2563EB] hover:underline"
                  >
                    Edit
                  </button>
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/50 p-3.5">
                  {googleClientId ? (
                    <div className="flex flex-col items-center gap-1.5">
                      <div className="text-xs font-bold text-[#111D4A]">
                        {checkoutEmail ? 'Step 1 Complete ✓' : 'Step 1: Sign in with Google to order *'}
                      </div>
                      <div ref={checkoutGoogleBtnRef} className="min-h-[40px]" />
                      {checkoutEmail && (
                        <span className="text-[11px] font-semibold text-emerald-700">
                          Google connected: {checkoutEmail}
                        </span>
                      )}
                    </div>
                  ) : null}
                  {(!googleClientId || Boolean(checkoutEmail)) && (
                    <>
                      <div className="text-xs font-bold text-[#111D4A]">
                        {googleClientId ? 'Step 2: Enter your WhatsApp number *' : 'Enter your WhatsApp number *'}
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <input
                          type="tel"
                          required
                          value={checkoutPhone}
                          onChange={(e) => setCheckoutPhone(e.target.value)}
                          placeholder="WhatsApp / Mobile Number *"
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={guestName}
                          onChange={(e) => setGuestName(e.target.value)}
                          placeholder="Your name"
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checkoutOptIn}
                          onChange={(e) => setCheckoutOptIn(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>Send me order updates, bills &amp; offers on <strong>WhatsApp</strong></span>
                      </label>
                    </>
                  )}
                </div>
              )}

              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Kitchen notes (less spicy, no onion...)"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />

              {menu?.store?.require_table_pin && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5">
                  <label className="mb-1 block text-xs font-semibold text-amber-900">
                    Dine-In Table PIN (Ask staff or check table card) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={tablePin}
                    onChange={(e) => setTablePin(e.target.value)}
                    placeholder="Enter 4-digit Dine-In PIN"
                    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-semibold tracking-widest"
                  />
                </div>
              )}

              {submitError && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {submitError}
                </div>
              )}

              {(() => {
                const needGoogle = Boolean(googleClientId && !guestProfile && !checkoutEmail);
                const phoneDigits = (guestProfile?.phone || checkoutPhone).replace(/\D/g, '').length;
                const needPhone = phoneDigits < 10;
                const blocked = submitting || needGoogle || needPhone;
                return (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await submitOrder();
                      if (ok) {
                        setCartOpen(false);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    disabled={blocked}
                    className="w-full rounded-xl bg-emerald-600 py-3.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                  >
                    {submitting
                      ? 'Sending Order to Kitchen...'
                      : needGoogle
                        ? 'Sign in with Google above to Order'
                        : needPhone
                          ? 'Enter 10-digit WhatsApp Number to Order'
                          : `Confirm & Place Order · ${currencySymbol}${cartSubtotal.toFixed(2)}`}
                  </button>
                );
              })()}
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

      {signInOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#111D4A]">
                  {signInStep === 'google' ? 'Sign in to View Order History' : 'Your Guest & WhatsApp Details'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {signInStep === 'google'
                    ? 'Continue with Google to save your order history and receive WhatsApp bill updates.'
                    : 'Confirm your name & WhatsApp number so we can link your orders and send updates.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSignInOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close sign in"
              >
                <X size={18} />
              </button>
            </div>

            {signInStep === 'google' ? (
              <div className="space-y-3 pt-1">
                {googleClientId ? (
                  <div className="flex justify-center py-1">
                    <div ref={modalGoogleBtnRef} className="min-h-[44px]" />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSignInStep('details')}
                    className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-xs hover:bg-slate-50 active:scale-[0.99] transition-all"
                  >
                    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                    </svg>
                    Continue with Google
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSignInStep('details')}
                  className="w-full text-center text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  Or enter Name &amp; WhatsApp Number directly →
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveGuestProfile} className="space-y-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">Your Name *</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">WhatsApp Phone Number *</label>
                  <input
                    type="tel"
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">Google Email (Gmail)</label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="e.g. rahul@gmail.com"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <label className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formWhatsappOptIn}
                    onChange={(e) => setFormWhatsappOptIn(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-xs font-medium text-emerald-950 leading-relaxed">
                    Yes, send me order status, digital bills &amp; future offers on <strong>WhatsApp</strong>.
                  </span>
                </label>

                {guestFormError && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {guestFormError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={savingGuest}
                  className="w-full rounded-xl bg-[#2563EB] py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {savingGuest ? 'Saving...' : 'Save & Continue'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {callWaiterOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-[1px]">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                  <BellRing size={20} />
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Call Waiter · {menu.table.location_type === 'room' ? 'Room' : 'Table'}{' '}
                    {menu.table.number}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tap a quick option below and staff will be right with you.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCallWaiterOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                'Need Waiter / Assistance',
                'Water / Cutlery',
                'Need Bill / Check',
                'Clean Table',
              ].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setWaiterReason(opt)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-bold text-left transition-all ${
                    waiterReason === opt
                      ? 'border-amber-500 bg-amber-50 text-amber-900 shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>

            <div>
              <input
                type="text"
                value={waiterReason}
                onChange={(e) => setWaiterReason(e.target.value)}
                placeholder="Or type custom request (e.g. Extra tissues, Ketchup...)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-amber-500"
              />
            </div>

            {waiterCallErr && (
              <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {waiterCallErr}
              </div>
            )}
            {waiterCallMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                <span>{waiterCallMsg}</span>
              </div>
            )}

            <button
              type="button"
              disabled={callingWaiter || !token}
              onClick={async () => {
                setCallingWaiter(true);
                setWaiterCallErr(null);
                setWaiterCallMsg(null);
                try {
                  const res = await fetch(
                    `/api/public/qr-order/${encodeURIComponent(token)}/call-waiter${storeQuery}`,
                    {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        reason: waiterReason.trim() || 'Need assistance',
                        guest_name: (guestName || guestProfile?.name || '').trim() || 'Table Guest',
                        device_id: qrDeviceId || undefined,
                      }),
                    },
                  );
                  const data = await res.json();
                  if (!res.ok) {
                    setWaiterCallErr(data?.error || 'Could not notify waiter');
                    return;
                  }
                  setWaiterCallMsg(
                    `Waiter notified for ${menu.table.location_type === 'room' ? 'Room' : 'Table'} ${menu.table.number}!`,
                  );
                } catch {
                  setWaiterCallErr('Network error. Please try again.');
                } finally {
                  setCallingWaiter(false);
                }
              }}
              className="w-full rounded-xl bg-amber-500 py-3 text-sm font-extrabold text-slate-950 shadow-sm hover:bg-amber-400 disabled:opacity-60 transition-colors"
            >
              {callingWaiter ? 'Notifying Staff...' : 'Ring Waiter Now 🔔'}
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
