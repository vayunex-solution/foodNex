import Link from 'next/link';
import {
  Check,
  ChefHat,
  Coffee,
  Database,
  Download,
  Flame,
  Hotel,
  Monitor,
  Printer,
  QrCode,
  ShieldCheck,
  Store,
  Utensils,
  WifiOff,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import {
  HeroInteractivePreview,
  ModuleSuiteTabs,
  RoomQrTentVisual,
} from '@/components/InteractiveShowcase';
import { BookDemoButton, DemoBookingModal } from '@/components/DemoBookingModal';

const FAQS = [
  {
    q: 'Does FoodNex continue billing when the internet disconnects?',
    a: 'Yes. All bills, KOTs, menu items, and inventory are stored locally in SQLite on your Windows 10/11 PC. Counter billing and 58mm/80mm thermal printing work at full speed with zero internet.',
  },
  {
    q: 'How does Hotel Room QR pricing differ from Dining Table QR?',
    a: 'FoodNex generates separate QR batches for Dining Tables and Hotel Rooms. Room QRs automatically apply category-wise Room Price Markups (+₹) and support appending repeat orders to the guest’s unpaid bill.',
  },
  {
    q: 'Which thermal printers and hardware are supported?',
    a: 'FoodNex runs on Windows 10 and Windows 11 (64-bit) PCs and supports standard 58mm and 80mm ESC/POS thermal printers over USB or LAN.',
  },
  {
    q: 'How fast can I import my existing restaurant menu?',
    a: 'Copy FoodNex’s ChatGPT prompt, upload your menu PDF or photos, and paste the JSON output into FoodNex to bulk import categories, items, Veg/Non-Veg tags, and Half/Full variants in 1 click.',
  },
  {
    q: 'Does Direct WhatsApp Billing open external browser tabs?',
    a: 'No. Link your store WhatsApp session inside FoodNex POS and send itemized bills directly without browser redirects.',
  },
];

export default function HomePage() {
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };

  return (
    <div id="top" className="min-h-screen flex flex-col bg-white text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <Navbar />
      <DemoBookingModal />

      <main className="flex-1">
        {/* 2. HERO STAGE */}
        <section className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-14 lg:pt-16 lg:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Column */}
              <div className="lg:col-span-6 flex flex-col items-start gap-6">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EFF6FF] border border-slate-200">
                  <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
                  <span className="text-[13px] font-semibold text-[#1E3A8A]">
                    Smart Restaurant &amp; Hotel OS · By Vayunex Solution
                  </span>
                </div>

                <h1 className="text-[32px] leading-[38px] lg:text-[52px] lg:leading-[60px] font-extrabold tracking-tight text-[#111D4A]">
                  Restaurant POS that works offline, orders on Mobile QR &amp; bills in seconds
                </h1>

                <p className="text-lg leading-7 text-slate-600 max-w-prose">
                  Offline SQLite counter billing, 58mm/80mm ESC/POS thermal printing, per-bill
                  Dynamic UPI QR, Table &amp; Hotel Room QR ordering, AI Menu JSON import, Kitchen
                  KDS voice alerts, and Direct WhatsApp Bills.
                </p>

                <div className="flex flex-wrap items-center gap-3.5 pt-1">
                  <Link
                    href="/download/"
                    className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[15px] font-semibold shadow-md transition-colors"
                  >
                    <Download className="h-5 w-5" />
                    <span>Download Windows Setup (.exe)</span>
                  </Link>

                  <BookDemoButton className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-[10px] border border-[#2563EB] bg-white hover:bg-[#EFF6FF] text-[#2563EB] text-[15px] font-semibold transition-colors cursor-pointer">
                    <span>Book Free Demo</span>
                  </BookDemoButton>
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 border-t border-slate-200 w-full">
                  <div className="flex items-center gap-2">
                    <Monitor className="h-4 w-4 text-[#2563EB]" />
                    <span className="text-[13px] font-semibold text-[#111D4A]">
                      Windows 10/11 (64-bit)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <WifiOff className="h-4 w-4 text-emerald-700" />
                    <span className="text-[13px] font-semibold text-[#111D4A]">
                      Works Without Internet
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-[#2563EB]" />
                    <span className="text-[13px] font-semibold text-[#111D4A]">
                      Local Data Ownership
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="lg:col-span-6">
                <HeroInteractivePreview />
              </div>
            </div>

            {/* 3-Card Bento Capability Strip */}
            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-4">
                <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#2563EB] shrink-0">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-base font-semibold text-[#111D4A]">Offline SQLite Engine</p>
                  <p className="text-[13px] text-slate-600">
                    Zero internet dependency at the billing counter
                  </p>
                </div>
              </div>
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-4">
                <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#2563EB] shrink-0">
                  <Printer className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-base font-semibold text-[#111D4A]">58mm / 80mm ESC/POS</p>
                  <p className="text-[13px] text-slate-600">
                    Instant USB &amp; LAN receipts + kitchen KOTs
                  </p>
                </div>
              </div>
              <div className="p-5 rounded-2xl bg-[#EFF6FF] border border-slate-200 flex items-center gap-4">
                <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#2563EB] shrink-0">
                  <QrCode className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-base font-semibold text-[#111D4A]">Mobile Table &amp; Room QR</p>
                  <p className="text-[13px] text-[#1E3A8A]">
                    Auto Room Markup (+₹) &amp; 1-click PDF export
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. INTERACTIVE POS MODULE SUITE */}
        <section id="pos-modules" className="py-16 lg:py-24 bg-slate-50 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12 flex flex-col gap-3">
              <h2 className="text-3xl lg:text-[44px] lg:leading-[52px] font-extrabold tracking-tight text-[#111D4A]">
                Complete POS Module Suite
              </h2>
              <p className="text-lg text-slate-600">
                Six specialized operational engines built for Indian restaurants, cafes, and hotel
                properties.
              </p>
            </div>

            <ModuleSuiteTabs />
          </div>
        </section>

        {/* 4. DARK NAVY SPOTLIGHT SECTION */}
        <section id="qr-spotlight" className="py-16 lg:py-24 bg-[#111D4A] text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              <div className="lg:col-span-5">
                <RoomQrTentVisual />
              </div>

              <div className="lg:col-span-7 flex flex-col gap-8">
                <div className="flex flex-col gap-3">
                  <h2 className="text-3xl lg:text-[44px] lg:leading-[52px] font-extrabold text-white">
                    One QR System for Dining Tables &amp; Hotel Room Service
                  </h2>
                  <p className="text-lg text-slate-300">
                    Separate Table and Room QRs route pricing, kitchen voice alerts, and settlement
                    automatically.
                  </p>
                </div>

                <div className="flex flex-col gap-4">
                  <div className="p-5 rounded-xl bg-[#0B1437] border border-[#23326B] flex items-start gap-4">
                    <span className="font-mono text-xl font-bold text-blue-200 shrink-0">01</span>
                    <div>
                      <h3 className="text-xl font-bold text-white">Scan on Mobile Phone</h3>
                      <p className="text-[15px] text-slate-400 mt-1">
                        No app needed. Hotel Room QRs automatically apply category-wise Room Markup
                        (+₹).
                      </p>
                    </div>
                  </div>

                  <div className="p-5 rounded-xl bg-[#0B1437] border border-[#23326B] flex items-start gap-4">
                    <span className="font-mono text-xl font-bold text-blue-200 shrink-0">02</span>
                    <div>
                      <h3 className="text-xl font-bold text-white">Counter Voice Alert</h3>
                      <p className="text-[15px] text-slate-400 mt-1">
                        Instant WebSocket chime &amp; voice announcement: “Room 101 · New Order!”
                      </p>
                    </div>
                  </div>

                  <div className="p-5 rounded-xl bg-[#0B1437] border border-[#23326B] flex items-start gap-4">
                    <span className="font-mono text-xl font-bold text-blue-200 shrink-0">03</span>
                    <div>
                      <h3 className="text-xl font-bold text-white">
                        Dynamic UPI QR &amp; Direct WhatsApp Bill
                      </h3>
                      <p className="text-[15px] text-slate-400 mt-1">
                        Append repeat orders to the unpaid bill, collect via Dynamic UPI QR, and
                        send receipts via WhatsApp.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. OUTLET FORMATS GRID (ARCHITECTURAL 6-CELL MATRIX) */}
        <section id="outlet-types" className="py-16 lg:py-24 bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12 flex flex-col gap-3">
              <h2 className="text-3xl lg:text-[44px] lg:leading-[52px] font-extrabold text-[#111D4A]">
                Engineered for every hospitality format
              </h2>
              <p className="text-lg text-slate-600">
                Adapt FoodNex to your service model—from quick-turnaround cafe counters to
                multi-floor hotel room service.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border-t border-l border-slate-200">
              <article className="p-6 lg:p-8 border-r border-b border-slate-200 flex flex-col gap-3 bg-white hover:bg-slate-50 transition-colors">
                <Coffee className="h-6 w-6 text-[#2563EB]" />
                <h3 className="text-xl font-bold text-[#111D4A]">Cafes &amp; Bakeries</h3>
                <p className="text-[15px] text-slate-600">
                  Rapid counter checkout with Half/Full variants, Dynamic UPI QR, and low-stock
                  alerts.
                </p>
              </article>

              <article className="p-6 lg:p-8 border-r border-b border-slate-200 flex flex-col gap-3 bg-white hover:bg-slate-50 transition-colors">
                <Utensils className="h-6 w-6 text-[#2563EB]" />
                <h3 className="text-xl font-bold text-[#111D4A]">Dine-In Restaurants</h3>
                <p className="text-[15px] text-slate-600">
                  Table &amp; floor management, hold/recall/split bills, 58mm/80mm KOTs, and Table
                  QR ordering.
                </p>
              </article>

              <article className="p-6 lg:p-8 border-r border-b border-slate-200 flex flex-col gap-3 bg-white hover:bg-slate-50 transition-colors">
                <Hotel className="h-6 w-6 text-[#2563EB]" />
                <h3 className="text-xl font-bold text-[#111D4A]">Hotels &amp; Guest Rooms</h3>
                <p className="text-[15px] text-slate-600">
                  Separate Room QRs with automatic category Room Markup (+₹) and
                  append-to-unpaid-bill.
                </p>
              </article>

              <article className="p-6 lg:p-8 border-r border-b border-slate-200 flex flex-col gap-3 bg-white hover:bg-slate-50 transition-colors">
                <Flame className="h-6 w-6 text-[#2563EB]" />
                <h3 className="text-xl font-bold text-[#111D4A]">QSR &amp; Fast Food</h3>
                <p className="text-[15px] text-slate-600">
                  Sub-second offline SQLite billing, token KOTs, and KDS prep timers (5m–30m).
                </p>
              </article>

              <article className="p-6 lg:p-8 border-r border-b border-slate-200 flex flex-col gap-3 bg-white hover:bg-slate-50 transition-colors">
                <ChefHat className="h-6 w-6 text-[#2563EB]" />
                <h3 className="text-xl font-bold text-[#111D4A]">Cloud Kitchens</h3>
                <p className="text-[15px] text-slate-600">
                  AI JSON menu import, WebSocket KDS routing, recipe deduction, and Direct WhatsApp
                  bills.
                </p>
              </article>

              <article className="p-6 lg:p-8 border-r border-b border-slate-200 flex flex-col gap-3 bg-white hover:bg-slate-50 transition-colors">
                <Store className="h-6 w-6 text-[#2563EB]" />
                <h3 className="text-xl font-bold text-[#111D4A]">Food Courts &amp; Chains</h3>
                <p className="text-[15px] text-slate-600">
                  Role-based staff PINs, daily shift attendance, expense ledgers, and Super Admin
                  control.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 6. TRANSPARENT LICENSING / PLANS & FEATURE MATRIX */}
        <section id="plans" className="py-16 lg:py-24 bg-slate-50 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mx-auto text-center mb-12 flex flex-col gap-3">
              <h2 className="text-3xl lg:text-[44px] lg:leading-[52px] font-extrabold text-[#111D4A]">
                Transparent SaaS Plans &amp; Matrix
              </h2>
              <p className="text-lg text-slate-600">
                Start with a full-featured 7-Day Free Trial after setup, then choose the plan that
                fits your cafe, restaurant, or hotel.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
              <article className="h-full bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-4">
                  <div>
                    <h3 className="text-xl font-bold text-[#111D4A]">7-Day Free Trial</h3>
                    <p className="text-3xl font-extrabold text-[#111D4A] mt-2">
                      ₹0 <span className="text-sm font-normal text-slate-600">/ 7 days</span>
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2 pt-3 border-t border-slate-200 text-sm text-[#111D4A]">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> All Modules Unlocked
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> Auto-starts after Setup
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> 1 POS Terminal
                    </li>
                  </ul>
                </div>
                <Link
                  href="/download/"
                  className="block w-full py-2.5 px-4 rounded-[10px] border border-[#2563EB] bg-white hover:bg-[#EFF6FF] text-[#2563EB] text-center text-sm font-semibold transition-colors"
                >
                  Download Free Trial
                </Link>
              </article>

              <article className="h-full bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-4">
                  <div>
                    <h3 className="text-xl font-bold text-[#111D4A]">Starter POS</h3>
                    <p className="text-3xl font-extrabold text-[#111D4A] mt-2">
                      ₹499 <span className="text-sm font-normal text-slate-600">/ month</span>
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2 pt-3 border-t border-slate-200 text-sm text-[#111D4A]">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> Offline SQLite Billing &amp; KOT
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> KDS + Inventory + AI Menu
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> 1 POS Terminal
                    </li>
                  </ul>
                </div>
                <BookDemoButton className="w-full py-2.5 px-4 rounded-[10px] border border-[#2563EB] bg-white hover:bg-[#EFF6FF] text-[#2563EB] text-sm font-semibold transition-colors cursor-pointer">
                  Choose Starter
                </BookDemoButton>
              </article>

              <article className="h-full bg-[#111D4A] text-white border border-[#23326B] rounded-2xl p-6 flex flex-col justify-between gap-6 shadow-xl">
                <div className="flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xl font-bold text-white">Pro + QR + WA</h3>
                    <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-[#2563EB] text-white shrink-0">
                      Popular
                    </span>
                  </div>
                  <p className="text-3xl font-extrabold text-white">
                    ₹999 <span className="text-sm font-normal text-blue-200">/ month</span>
                  </p>
                  <ul className="flex flex-col gap-2 pt-3 border-t border-[#23326B] text-sm text-white">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-blue-200 shrink-0" /> Cloud Table QR + Google Login
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-blue-200 shrink-0" /> Direct WhatsApp Bills &amp; Inbox Lock
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-blue-200 shrink-0" /> Marketing &amp; Guest CRM (2 PCs)
                    </li>
                  </ul>
                </div>
                <BookDemoButton className="w-full py-3 px-4 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer">
                  Book Demo &amp; Activate
                </BookDemoButton>
              </article>

              <article className="h-full bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-4">
                  <div>
                    <h3 className="text-xl font-bold text-[#111D4A]">Enterprise Hotel</h3>
                    <p className="text-3xl font-extrabold text-[#111D4A] mt-2">
                      ₹1,999 <span className="text-sm font-normal text-slate-600">/ month</span>
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2 pt-3 border-t border-slate-200 text-sm text-[#111D4A]">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> Hotel Room QR + Auto Markup
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> All Pro + Multi-Outlet Control
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> Up to 5 POS Terminals
                    </li>
                  </ul>
                </div>
                <BookDemoButton className="w-full py-2.5 px-4 rounded-[10px] border border-[#2563EB] bg-white hover:bg-[#EFF6FF] text-[#2563EB] text-sm font-semibold transition-colors cursor-pointer">
                  Request Enterprise
                </BookDemoButton>
              </article>
            </div>

            <div className="mt-10 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100/80 text-xs font-bold uppercase text-[#111D4A]">
                  <tr>
                    <th className="px-5 py-3.5">Module / Feature</th>
                    <th className="px-4 py-3.5 text-center">7-Day Trial</th>
                    <th className="px-4 py-3.5 text-center">Starter (₹499)</th>
                    <th className="px-4 py-3.5 text-center">Pro (₹999)</th>
                    <th className="px-4 py-3.5 text-center">Enterprise (₹1,999)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  {[
                    ['Offline POS, Billing & Thermal KOT', '✓', '✓', '✓', '✓'],
                    ['Kitchen Display (KDS) & Voice Alerts', '✓', '✓', '✓', '✓'],
                    ['Inventory & AI Menu JSON Import', '✓', '✓', '✓', '✓'],
                    ['4G/5G Cloud Table QR + Google Sign-In', '✓', '—', '✓', '✓'],
                    ['Direct WhatsApp Bills & Inbox Password Lock', '✓', '—', '✓', '✓'],
                    ['Marketing & Guest Audience CRM', '✓', '—', '✓', '✓'],
                    ['Hotel Rooms QR & Category Markup (+₹)', '✓', '—', '—', '✓'],
                    ['Max POS Terminals', '1 PC', '1 PC', '2 PCs', '5 PCs'],
                  ].map(([feat, t, s, p, e]) => (
                    <tr key={feat} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-[#111D4A]">{feat}</td>
                      <td className="px-4 py-3 text-center font-semibold text-[#2563EB]">{t}</td>
                      <td className="px-4 py-3 text-center">{s}</td>
                      <td className="px-4 py-3 text-center font-semibold text-[#15803D]">{p}</td>
                      <td className="px-4 py-3 text-center font-semibold text-[#111D4A]">{e}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 7. FAQ ACCORDION + BOTTOM CONVERSION BANNER */}
        <section id="faq" className="py-16 lg:py-24 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-5 flex flex-col gap-4">
                <h2 className="text-3xl lg:text-[44px] lg:leading-[52px] font-extrabold text-[#111D4A]">
                  Frequently Asked Questions
                </h2>
                <p className="text-[15px] text-slate-600">
                  Direct answers on offline SQLite reliability, ESC/POS thermal printers, Hotel Room
                  QR pricing, and Windows installation.
                </p>
              </div>

              <div className="lg:col-span-7 flex flex-col gap-3">
                {FAQS.map((item, idx) => (
                  <details
                    key={item.q}
                    open={idx === 0}
                    className="group border border-slate-200 rounded-xl bg-white"
                  >
                    <summary className="flex items-center justify-between gap-4 p-5 cursor-pointer list-none hover:bg-slate-50 transition-colors">
                      <span className="text-base font-semibold text-[#111D4A]">{item.q}</span>
                      <span className="text-[#2563EB] text-xl font-bold transition-transform group-open:rotate-45 shrink-0">
                        +
                      </span>
                    </summary>
                    <div className="px-5 pb-5 pt-2 border-t border-slate-200">
                      <p className="text-[15px] text-slate-600">{item.a}</p>
                    </div>
                  </details>
                ))}
              </div>
            </div>

            {/* Bottom Conversion Banner */}
            <div className="mt-16 bg-[#EFF6FF] border border-slate-200 rounded-2xl p-8 lg:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
              <div className="max-w-2xl flex flex-col gap-2">
                <h2 className="text-2xl lg:text-4xl font-bold text-[#111D4A]">
                  Ready to run offline billing, Kitchen KDS, and Room QR on one OS?
                </h2>
                <p className="text-[15px] text-[#1E3A8A]">
                  Download FoodNex v3.14.12 for Windows 10/11 (64-bit) or book a live demo with
                  Vayunex Solution.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <BookDemoButton className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-[10px] border border-[#2563EB] bg-white hover:bg-slate-50 text-[#2563EB] text-[15px] font-semibold transition-colors cursor-pointer">
                  Book Demo
                </BookDemoButton>
                <Link
                  href="/download/"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-md text-[15px] font-semibold transition-colors"
                >
                  <Download className="h-4 w-4" />
                  <span>Download .EXE</span>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
