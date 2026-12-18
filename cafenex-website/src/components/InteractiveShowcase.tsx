'use client';

import { useState } from 'react';
import { ArrowRight, Check, QrCode, Terminal } from 'lucide-react';

export function HeroInteractivePreview() {
  const [activeTab, setActiveTab] = useState<'counter' | 'qr' | 'kds'>('counter');
  const [simTotal, setSimTotal] = useState(985);
  const [simAdded, setSimAdded] = useState(false);

  const addSimCoffee = () => {
    if (simAdded) return;
    setSimAdded(true);
    setSimTotal((t) => t + 140);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
        <img
          src="/images/hero-pos.jpg"
          alt="Modern restaurant billing counter running FoodNex Windows POS and thermal printer"
          className="w-full h-52 sm:h-60 object-cover"
        />
      </div>

      {/* Interactive Simulator Card */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="bg-[#111D4A] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-blue-200" />
            <span className="text-[13px] font-semibold text-white">
              FoodNex OS · Interactive Preview
            </span>
          </div>
          <div role="tablist" aria-label="POS Preview Modes" className="flex flex-wrap gap-1">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'counter'}
              onClick={() => setActiveTab('counter')}
              className={`px-3 py-1 rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer ${
                activeTab === 'counter'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#0B1437] text-slate-400 hover:text-white'
              }`}
            >
              Counter POS
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'qr'}
              onClick={() => setActiveTab('qr')}
              className={`px-3 py-1 rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer ${
                activeTab === 'qr'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#0B1437] text-slate-400 hover:text-white'
              }`}
            >
              Table &amp; Room QR
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'kds'}
              onClick={() => setActiveTab('kds')}
              className={`px-3 py-1 rounded-[6px] text-[11px] font-bold transition-colors cursor-pointer ${
                activeTab === 'kds'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#0B1437] text-slate-400 hover:text-white'
              }`}
            >
              Kitchen KDS
            </button>
          </div>
        </div>

        {activeTab === 'counter' && (
          <div className="p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div>
                <span className="font-mono text-xs text-[#2563EB]">
                  Bill #FN-4092 · Bina Internet Billing
                </span>
                <h2 className="text-lg font-bold text-[#111D4A]">Table T-04 · Main Dining</h2>
              </div>
              <span className="text-2xl font-bold text-[#111D4A] tabular-nums">
                ₹{simTotal.toFixed(2)}
              </span>
            </div>
            <div className="flex flex-col gap-1.5 text-[13px] font-medium text-[#111D4A]">
              <div className="flex justify-between">
                <span>2× Paneer Tikka Platter (Full)</span>
                <span className="font-mono tabular-nums">₹680.00</span>
              </div>
              <div className="flex justify-between">
                <span>3× Garlic Butter Naan + 2× Masala Chaas</span>
                <span className="font-mono tabular-nums">₹305.00</span>
              </div>
              {simAdded && (
                <div className="flex justify-between text-[#2563EB] font-semibold">
                  <span>1× Cold Coffee</span>
                  <span className="font-mono tabular-nums">₹140.00</span>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={addSimCoffee}
                disabled={simAdded}
                className="px-3 py-1.5 rounded-[6px] bg-slate-50 hover:bg-[#EFF6FF] border border-slate-200 text-[#111D4A] text-[11px] font-bold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {simAdded ? '✓ Added Cold Coffee' : '+ Add Cold Coffee (₹140)'}
              </button>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-[6px] bg-[#EFF6FF] text-[#1E3A8A] text-[11px] font-bold">
                  Dynamic UPI QR
                </span>
                <span className="px-2.5 py-1 rounded-[6px] bg-[#2563EB] text-white text-[11px] font-bold">
                  80mm KOT
                </span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'qr' && (
          <div className="p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div>
                <span className="font-mono text-xs text-[#2563EB]">Mobile Zero-App Menu</span>
                <h2 className="text-lg font-bold text-[#111D4A]">Table vs Hotel Room Markup</h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-[#EFF6FF] text-[#1E3A8A] text-[11px] font-bold">
                PDF QR Export
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[13px] font-semibold text-[#111D4A]">Table T-04</p>
                <p className="text-[13px] text-slate-600">Veg Club Sandwich</p>
                <p className="font-mono text-xs text-[#111D4A] tabular-nums mt-1">₹220.00</p>
              </div>
              <div className="p-3 rounded-xl bg-[#EFF6FF] border border-[#2563EB]">
                <p className="text-[13px] font-semibold text-[#111D4A]">Room 101 (+₹40)</p>
                <p className="text-[13px] text-[#1E3A8A]">Auto Room Markup</p>
                <p className="font-mono text-xs text-[#2563EB] tabular-nums mt-1">₹260.00</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'kds' && (
          <div className="p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div>
                <span className="font-mono text-xs text-[#2563EB]">
                  Instant Kitchen Alert · Prep 5m–30m
                </span>
                <h2 className="text-lg font-bold text-[#111D4A]">Counter Voice Alert Active</h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-900 text-[11px] font-bold">
                Overdue Alert
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-[#EFF6FF] border border-[#2563EB]">
                <p className="text-[13px] font-semibold text-[#111D4A]">Room 101 · 1st Floor</p>
                <p className="text-[13px] text-[#1E3A8A]">3-min Auto-Cancel Rule</p>
              </div>
              <div className="p-3 rounded-xl bg-red-50 border border-red-300">
                <p className="text-[13px] font-semibold text-red-900">Table T-02 (18:20)</p>
                <p className="text-[13px] text-red-800">Overdue Kitchen Ticket</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const MODULES = [
  {
    id: 'billing',
    title: 'POS & Thermal Billing',
    sub: '58mm/80mm Thermal Print · Dynamic UPI QR · Bina Internet',
  },
  {
    id: 'qr',
    title: 'Mobile QR Ordering (Tables & Rooms)',
    sub: 'Mobile ordering · Room Markup +₹ · PDF export',
  },
  {
    id: 'ai',
    title: '1-Click Menu Setup',
    sub: 'Send PDF/photos · Ready in 10 mins with Half/Full variants',
  },
  {
    id: 'kds',
    title: 'KDS & Counter Voice Alerts',
    sub: 'Instant Kitchen Alert · Voice callout · 5m–30m timer',
  },
  {
    id: 'whatsapp',
    title: 'Direct WhatsApp Billing',
    sub: 'Link store WhatsApp · Zero browser redirects',
  },
  {
    id: 'inventory',
    title: 'Inventory & Staff Attendance',
    sub: 'Recipe deduction · PIN login · Expense ledger',
  },
] as const;

export function ModuleSuiteTabs() {
  const [selected, setSelected] = useState<(typeof MODULES)[number]['id']>('billing');
  const [copied, setCopied] = useState(false);

  const handleCopyPrompt = () => {
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <div
        role="tablist"
        aria-label="FoodNex POS Modules"
        className="lg:col-span-5 flex flex-col border-t border-slate-200"
      >
        {MODULES.map((m) => {
          const isActive = selected === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSelected(m.id)}
              className={`text-left py-4 px-4 border-b border-slate-200 border-l-4 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                isActive
                  ? 'border-l-[#2563EB] bg-white'
                  : 'border-l-transparent hover:bg-white'
              }`}
            >
              <div>
                <h3 className="text-base font-semibold text-[#111D4A]">{m.title}</h3>
                <p className="text-[13px] font-medium text-slate-600">{m.sub}</p>
              </div>
              <ArrowRight
                className={`h-5 w-5 shrink-0 ${isActive ? 'text-[#2563EB]' : 'text-slate-400'}`}
              />
            </button>
          );
        })}
      </div>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 lg:p-10 shadow-sm">
        {selected === 'billing' && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between gap-3">
              <span className="px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1E3A8A] text-[13px] font-semibold">
                Bina Internet Billing
              </span>
              <span className="font-mono text-xs text-slate-500">Thermal 58mm &amp; 80mm</span>
            </div>
            <h3 className="text-2xl font-bold text-[#111D4A]">POS &amp; Thermal Billing</h3>
            <p className="text-[15px] leading-6 text-slate-600">
              Print 58mm/80mm thermal receipts and KOTs offline, generate a Dynamic UPI QR locked to
              each bill total, and hold, recall, or split table bills without internet latency.
            </p>
            <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs text-[#111D4A] flex flex-col gap-1.5">
              <div className="flex justify-between border-b border-slate-200 pb-1.5">
                <span>80mm THERMAL RECEIPT · #FN-4092</span>
                <span>SAVED OFFLINE</span>
              </div>
              <div className="flex justify-between">
                <span>2× Paneer Tikka (Full)</span>
                <span className="tabular-nums">₹680.00</span>
              </div>
              <div className="flex justify-between">
                <span>3× Garlic Butter Naan</span>
                <span className="tabular-nums">₹195.00</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold">
                <span>DYNAMIC UPI QR TOTAL</span>
                <span className="tabular-nums">₹875.00</span>
              </div>
            </div>
          </div>
        )}

        {selected === 'qr' && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between gap-3">
              <span className="px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1E3A8A] text-[13px] font-semibold">
                Mobile Guest Ordering
              </span>
              <span className="font-mono text-xs text-slate-500">No App Needed</span>
            </div>
            <h3 className="text-2xl font-bold text-[#111D4A]">Cloud QR (Tables &amp; Rooms)</h3>
            <p className="text-[15px] leading-6 text-slate-600">
              Separate Dining Table and Hotel Room QRs with automatic category-wise Room Price
              Markup (+₹), append-to-unpaid-bill for repeat room orders, and 1-click PDF export for
              all QRs.
            </p>
            <div className="p-4 rounded-xl bg-[#EFF6FF] border border-blue-200 flex flex-col gap-2">
              <div className="flex justify-between text-[13px] font-semibold text-[#111D4A]">
                <span>Main Course (Table vs Room 101)</span>
                <span className="font-mono tabular-nums">₹320 → ₹360 (+₹40)</span>
              </div>
              <div className="flex justify-between text-[13px] text-[#1E3A8A]">
                <span>Append-to-Unpaid-Bill Enabled</span>
                <span className="font-mono">Export All QRs (PDF)</span>
              </div>
            </div>
          </div>
        )}

        {selected === 'ai' && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between gap-3">
              <span className="px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1E3A8A] text-[13px] font-semibold">
                1-Click Bulk Import
              </span>
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="px-3 py-1 rounded-[6px] bg-[#2563EB] text-white text-[11px] font-bold cursor-pointer"
              >
                {copied ? 'Prompt Ready in POS!' : 'Copy ChatGPT Prompt'}
              </button>
            </div>
            <h3 className="text-2xl font-bold text-[#111D4A]">1-Click Menu Setup</h3>
            <p className="text-[15px] leading-6 text-slate-600">
              Share your menu PDF or photos with our onboarding team and get all categories, items,
              Veg/Non-Veg tags, GST, and Half/Full variants configured in 10 minutes.
            </p>
            <div className="p-4 rounded-xl bg-[#111D4A] text-white font-mono text-xs overflow-x-auto space-y-1">
              <p>
                {`{ "category": "Starters", "item": "Paneer Tikka", "is_veg": true,`}
              </p>
              <p className="pl-4">
                {`"variants": [{ "name": "Half", "price": 190 }, { "name": "Full", "price": 340 }] }`}
              </p>
            </div>
          </div>
        )}

        {selected === 'kds' && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between gap-3">
              <span className="px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1E3A8A] text-[13px] font-semibold">
                Instant Kitchen Alert
              </span>
              <span className="font-mono text-xs text-slate-500">5m–30m Prep Timer</span>
            </div>
            <h3 className="text-2xl font-bold text-[#111D4A]">KDS &amp; Counter Voice Alerts</h3>
            <p className="text-[15px] leading-6 text-slate-600">
              Instant Kitchen Display with a repeating counter chime and voice announcement for
              Table, Room, and Floor—plus 5m–30m prep timers, 3-min auto-cancel, and overdue alert
              pills.
            </p>
            <div className="p-4 rounded-xl bg-[#EFF6FF] border border-[#2563EB] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-lg font-bold text-[#111D4A]">
                  “Room 101 · 1st Floor · New Order!”
                </p>
                <p className="text-[13px] text-[#1E3A8A]">
                  3-min auto-cancel + Overdue alert pill
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-red-700 text-white text-[11px] font-bold">
                Overdue Alert
              </span>
            </div>
          </div>
        )}

        {selected === 'whatsapp' && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between gap-3">
              <span className="px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1E3A8A] text-[13px] font-semibold">
                Direct Store Session
              </span>
              <span className="font-mono text-xs text-slate-500">Zero Browser Redirects</span>
            </div>
            <h3 className="text-2xl font-bold text-[#111D4A]">Direct WhatsApp Billing</h3>
            <p className="text-[15px] leading-6 text-slate-600">
              Link your store WhatsApp inside FoodNex POS and send clean itemized bills directly to
              customers without browser redirects.
            </p>
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[13px] font-medium flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-emerald-700" />
                Bill #FN-4092 sent directly from store WhatsApp
              </span>
              <span className="font-mono font-bold">0 Redirects</span>
            </div>
          </div>
        )}

        {selected === 'inventory' && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between gap-3">
              <span className="px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1E3A8A] text-[13px] font-semibold">
                Back-Office Control
              </span>
              <span className="font-mono text-xs text-slate-500">Role-Based PINs</span>
            </div>
            <h3 className="text-2xl font-bold text-[#111D4A]">Inventory &amp; Staff Attendance</h3>
            <p className="text-[15px] leading-6 text-slate-600">
              Stock &amp; recipe deduction per billed dish, low-stock alerts, role-based staff PIN
              login, daily shift attendance, and expense ledger.
            </p>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-[13px] text-slate-700 flex items-center justify-between">
              <span>Owner · Manager · Cashier · Chef · Server</span>
              <span className="font-mono font-semibold text-[#111D4A]">Shift Logs</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function RoomQrTentVisual() {
  return (
    <div className="rounded-2xl border border-[#23326B] bg-gradient-to-br from-[#0B1437] to-[#172554] p-6 shadow-2xl space-y-5">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-[#2563EB]/20 border border-blue-400/30 px-3 py-1 text-[11px] font-bold text-blue-200">
          Hotel Room Tent Card
        </span>
        <span className="font-mono text-xs text-slate-400">Room 101 · 1st Floor</span>
      </div>

      <div className="rounded-2xl bg-white p-5 text-[#111D4A] flex items-center justify-between gap-4 shadow-lg">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
            Scan on Mobile Phone
          </p>
          <h3 className="text-lg font-extrabold leading-tight">Room 101 · Room Service</h3>
          <p className="text-xs text-slate-500">
            No app install · Auto room pricing · Pay via UPI or room bill
          </p>
        </div>
        <div className="h-20 w-20 shrink-0 rounded-xl bg-[#EFF6FF] border border-blue-200 flex items-center justify-center text-[#111D4A]">
          <QrCode className="h-12 w-12" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl bg-white/5 border border-white/10 p-3">
          <p className="text-slate-400">Veg Noodles (Table)</p>
          <p className="font-mono font-bold text-white mt-0.5">₹140.00</p>
        </div>
        <div className="rounded-xl bg-[#2563EB]/20 border border-blue-400/40 p-3">
          <p className="text-blue-200">Veg Noodles (Room +₹20)</p>
          <p className="font-mono font-bold text-white mt-0.5">₹160.00</p>
        </div>
      </div>
    </div>
  );
}
