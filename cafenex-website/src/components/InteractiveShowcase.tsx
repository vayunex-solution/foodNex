'use client';

import { useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  FileJson,
  MessageCircle,
  Package,
  Printer,
  QrCode,
  Receipt,
  Sparkles,
  Users,
  WifiOff,
} from 'lucide-react';

const HERO_VIEWS = [
  {
    id: 'pos',
    label: 'Counter POS',
    badge: 'Offline-First SQLite Engine',
    title: 'Fast 3-Click Counter Billing & UPI',
    points: [
      'Hold & recall tables, split bills, and instant Cash / Card / UPI settlement',
      'Dynamic UPI QR generated per bill total — zero manual amount entry',
      'Direct ESC/POS 58mm & 80mm thermal bill + kitchen KOT printing',
    ],
  },
  {
    id: 'qr',
    label: 'Table & Room QR',
    badge: '4G/5G Mobile Ordering',
    title: 'Guest Self-Ordering for Tables & Rooms',
    points: [
      'Separate Dining Table & Hotel Room QRs with category-wise Room Markup (+₹)',
      'Orders ring on counter with voice announcement (e.g. Room 101 · New Order)',
      'Auto-cancels unaccepted QR orders in 3 minutes & appends add-on items to unpaid bills',
    ],
  },
  {
    id: 'kds',
    label: 'Kitchen KDS',
    badge: 'Real-Time WebSocket',
    title: 'Live Kitchen Display & Prep Timers',
    points: [
      'Station-wise KOT routing across Kitchen, Bar, Bakery, and Tandoor',
      'Counter sets prep time (5m–30m) — guest sees live countdown on their phone',
      'Overdue order pill + voice chime alerts staff before delays happen',
    ],
  },
] as const;

export function HeroInteractivePreview() {
  const [active, setActive] = useState<(typeof HERO_VIEWS)[number]['id']>('pos');
  const current = HERO_VIEWS.find((v) => v.id === active) || HERO_VIEWS[0];

  return (
    <div className="animate-float-gentle rounded-3xl border border-blue-100 bg-white p-5 sm:p-6 shadow-2xl shadow-blue-900/10">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-blue-500" />
          <span className="h-3 w-3 rounded-full bg-sky-400" />
          <span className="h-3 w-3 rounded-full bg-indigo-500" />
          <span className="ml-2 text-xs font-bold text-slate-500">FoodNex OS v3.14.12</span>
        </div>
        <div className="inline-flex rounded-xl bg-blue-50/80 p-1">
          {HERO_VIEWS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActive(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                active === tab.id
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#111D4A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 space-y-4">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-[#2563EB]">
          <Sparkles className="h-3.5 w-3.5" />
          {current.badge}
        </div>
        <h3 className="text-xl font-extrabold text-slate-900">{current.title}</h3>
        <ul className="space-y-2.5">
          {current.points.map((pt) => (
            <li key={pt} className="flex items-start gap-2.5 text-sm text-slate-600">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{pt}</span>
            </li>
          ))}
        </ul>

        <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-2xl bg-slate-50 p-3.5 border border-slate-100 text-center">
          <div>
            <div className="text-xs font-semibold text-slate-500">Core Engine</div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-900">100% Offline</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-500">QR Ordering</div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-900">Tables + Rooms</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-500">Menu Setup</div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-900">AI JSON Import</div>
          </div>
        </div>
      </div>
    </div>
  );
}

const MODULES = [
  {
    id: 'billing',
    name: 'POS & Thermal Billing',
    icon: Receipt,
    headline: 'Lightning-fast counter billing that never stops when Wi-Fi drops',
    description:
      'Built on a local SQLite engine with Windows ESC/POS printing, dynamic UPI QR codes, hold/recall orders, and multi-tender settlements.',
    bullets: [
      '58mm & 80mm ESC/POS thermal receipt + kitchen KOT printing',
      'Dynamic UPI QR per bill with automatic payee VPA & amount',
      'Order hold, resume, split payment, and refund audit trail',
      'Zero internet dependency for daily counter operations',
    ],
  },
  {
    id: 'cloud-qr',
    name: 'Cloud QR (Tables & Rooms)',
    icon: QrCode,
    headline: '4G/5G self-ordering for Dining Tables & Hotel Guest Rooms',
    description:
      'Guests scan a tent-card QR on mobile data — no app download, no cafe Wi-Fi password. Set category-wise room service markups (+₹) automatically.',
    bullets: [
      'Separate Dining Table & Hotel / Guest Room modes',
      'Category-wise Room Menu Markup (+₹20, +₹50) applied automatically',
      'Append repeat orders to existing unpaid table/room bill',
      'Export & print all Table and Room QR cards together as PDF',
    ],
  },
  {
    id: 'ai-menu',
    name: 'AI Menu Import (JSON)',
    icon: FileJson,
    headline: 'Convert any Menu PDF or Photo into your full POS catalog in 60 seconds',
    description:
      'Copy our built-in ChatGPT prompt, upload your restaurant menu PDF or photos, and paste the JSON to create all categories, items, and Half/Full variants.',
    bullets: [
      '1-click ChatGPT / Gemini / Claude prompt inside Products',
      'Imports categories, items, prices, veg/non-veg tags & sizes',
      'Live preview before import + optional price update mode',
      'Saves hours of manual typing for new restaurant onboarding',
    ],
  },
  {
    id: 'kds-alerts',
    name: 'KDS & Voice Alerts',
    icon: ChefHat,
    headline: 'Instant kitchen routing & counter voice alerts for every QR order',
    description:
      'Real-time WebSocket Kitchen Display System (KDS) and Waiter App keep kitchen, floor, and counter synchronized.',
    bullets: [
      'Repeating counter chime + voice announcement (Table / Room / Floor)',
      'Accept with prep timer (5m–30m) or auto-cancel after 3 minutes',
      'Overdue order pill + alert when prep time exceeds estimate',
      'Standalone KDS (:3002) & Waiter App (:3003) on local Wi-Fi',
    ],
  },
  {
    id: 'whatsapp',
    name: 'Direct WhatsApp Bills',
    icon: MessageCircle,
    headline: 'Send digital bills & customer messages directly from FoodNex',
    description:
      'Link your store WhatsApp once inside FoodNex to deliver itemized bills and promotions straight from the POS without browser popups.',
    bullets: [
      'One-click WhatsApp bill delivery at checkout & in Order History',
      'Direct connected session — no wa.me browser redirect needed',
      'Customer phone directory & blocklist controls built in',
      'Customizable templates & automated bill rules',
    ],
  },
  {
    id: 'inventory-staff',
    name: 'Inventory & Staff',
    icon: Package,
    headline: 'Control stock, expenses, staff PINs & daily shift attendance',
    description:
      'Track ingredient/product stock, log daily outlet expenses, manage role-based permissions, and record staff clock-in/out.',
    bullets: [
      'Role-based PIN login (Owner, Manager, Cashier, Chef, Server)',
      'Stock deduction, variant multipliers & low-stock alerts',
      'Daily expense tracking & shift cash close exports',
      'Built-in staff attendance & shift logs',
    ],
  },
] as const;

export function ModuleSuiteTabs() {
  const [selectedId, setSelectedId] = useState<(typeof MODULES)[number]['id']>('billing');
  const activeModule = MODULES.find((m) => m.id === selectedId) || MODULES[0];
  const ActiveIcon = activeModule.icon;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-4 flex flex-col gap-2">
        {MODULES.map((mod) => {
          const Icon = mod.icon;
          const isSelected = mod.id === selectedId;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => setSelectedId(mod.id)}
              className={`flex items-center gap-3.5 rounded-2xl border px-4 py-3.5 text-left transition-all cursor-pointer ${
                isSelected
                  ? 'border-[#2563EB] bg-blue-50/80 text-[#111D4A] shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50/30'
              }`}
            >
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  isSelected ? 'bg-[#2563EB] text-white' : 'bg-blue-50 text-[#2563EB]'
                }`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <span className="text-sm font-bold">{mod.name}</span>
            </button>
          );
        })}
      </div>

      <div className="lg:col-span-8 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm flex flex-col justify-between">
        <div className="space-y-4">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0F172A] text-white">
            <ActiveIcon className="h-6 w-6" />
          </div>
          <h3 className="text-2xl font-extrabold text-slate-900">{activeModule.headline}</h3>
          <p className="text-base leading-relaxed text-slate-600">{activeModule.description}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {activeModule.bullets.map((b) => (
              <div
                key={b}
                className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 text-sm text-slate-700"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{b}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <WifiOff className="h-4 w-4 text-emerald-600" /> Works offline on Windows 10/11
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <Printer className="h-4 w-4 text-slate-600" /> ESC/POS Thermal Ready
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <BellRing className="h-4 w-4 text-[#2563EB]" /> Real-Time Counter Alerts
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <Users className="h-4 w-4 text-indigo-600" /> Multi-Role Staff PINs
          </span>
        </div>
      </div>
    </div>
  );
}
