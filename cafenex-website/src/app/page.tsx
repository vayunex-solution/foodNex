import Link from 'next/link';
import {
  ArrowRight,
  BedDouble,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Coffee,
  Download,
  Flame,
  QrCode,
  ShieldCheck,
  Store,
  Utensils,
  Zap,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { HeroInteractivePreview, ModuleSuiteTabs } from '@/components/InteractiveShowcase';
import { BookDemoButton, DemoBookingModal } from '@/components/DemoBookingModal';

const OUTLET_TYPES = [
  {
    icon: Coffee,
    title: 'Cafes & Bakeries',
    desc: 'Fast counter billing, Half/Full & size variants, modifiers, and instant coffee/bakery KOTs.',
  },
  {
    icon: Utensils,
    title: 'Dine-In Restaurants',
    desc: 'Floor & table management, 4G/5G table QR ordering, append-to-bill, and split settlements.',
  },
  {
    icon: BedDouble,
    title: 'Hotels & Guest Rooms',
    desc: 'Room service QR ordering with category-wise room price markup (+₹) and floor-aware alerts.',
  },
  {
    icon: Flame,
    title: 'QSR & Fast Food',
    desc: 'High-speed 3-click billing, dynamic UPI QR, combo/addon groups, and direct WhatsApp receipts.',
  },
  {
    icon: Store,
    title: 'Cloud Kitchens',
    desc: 'Real-time KDS screen, prep timers, overdue voice alerts, and stock/recipe tracking.',
  },
  {
    icon: Building2,
    title: 'Food Courts & Chains',
    desc: 'Multi-station KOT routing, role-based staff PINs, and centralized license & store control.',
  },
];

const PLANS = [
  {
    name: 'Desktop Trial',
    tag: 'Start Free',
    price: 'Free Download',
    sub: 'Test on your Windows counter PC',
    features: [
      'Full offline SQLite POS billing & ESC/POS printing',
      'AI Menu Import (PDF / Photo → ChatGPT JSON)',
      'Dynamic UPI QR & GST/tax configuration',
      'Local KDS (:3002) & Waiter App (:3003)',
    ],
    cta: 'Download .EXE',
    type: 'link' as const,
    href: '/download/',
    featured: false,
  },
  {
    name: 'FoodNex Pro',
    tag: 'Most Popular',
    price: 'Custom License',
    sub: 'Single outlet · Full Cloud + QR + WhatsApp',
    features: [
      'Everything in Desktop Trial',
      '4G/5G Cloud QR Ordering (Tables + Hotel Rooms)',
      'Category-wise Room Price Markup (+₹)',
      'Direct WhatsApp Bills & Bulk PDF QR Tent Cards',
      'Cloud Backup & Priority Vayunex Support',
    ],
    cta: 'Book Pro Demo',
    type: 'demo' as const,
    href: '#demo',
    featured: true,
  },
  {
    name: 'Multi-Outlet Enterprise',
    tag: 'Chains & Hotels',
    price: 'Custom Quote',
    sub: 'Multi-branch deployment & dedicated onboarding',
    features: [
      'Everything in FoodNex Pro',
      'Centralized Super Admin & License Control',
      'Custom Menu Onboarding & Hardware Setup Help',
      'Dedicated Account & Engineering Support',
    ],
    cta: 'Request Enterprise Demo',
    type: 'demo' as const,
    href: '#demo',
    featured: false,
  },
];

const FAQS = [
  {
    q: 'Does FoodNex POS work without an internet connection?',
    a: 'Yes. FoodNex is built offline-first on a local SQLite database. Counter billing, table management, ESC/POS thermal receipt printing, kitchen KOTs, and local KDS continue working seamlessly even when internet is down.',
  },
  {
    q: 'How does 4G/5G QR ordering work for both Dining Tables and Hotel Rooms?',
    a: 'FoodNex generates unique QR codes for every Dining Table and Hotel Room and syncs your menu to the FoodNex Cloud QR Relay. Guests scan on 4G/5G without downloading any app. For Rooms, you can set category-wise extra markups (+₹) so room menus automatically display and bill room-service pricing.',
  },
  {
    q: 'How fast can I upload my restaurant menu into FoodNex?',
    a: 'Using the built-in AI Menu Import (JSON) tool inside Products, you copy our ChatGPT prompt, upload your menu PDF or photos, and paste the JSON output to import all categories, items, veg/non-veg tags, and Half/Full variants in one click.',
  },
  {
    q: 'Can FoodNex send bills directly on WhatsApp without opening a browser?',
    a: 'Yes. Once you link your store WhatsApp number inside FoodNex Settings, you can send itemized bills directly from the checkout screen or Order History without external browser redirects.',
  },
  {
    q: 'Which thermal printers and payment methods are supported?',
    a: 'FoodNex supports standard 58mm and 80mm ESC/POS USB/LAN thermal printers, Cash, Card, and Dynamic UPI QR codes generated automatically with your store VPA and bill amount.',
  },
  {
    q: 'Is my restaurant billing data safe during software updates?',
    a: 'Yes. All customer orders, menus, and settings stay stored locally on your Windows PC with forward-compatible database migrations and optional backup/restore safeguards.',
  },
];

export default function HomePage() {
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.a,
      },
    })),
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <Navbar />
      <DemoBookingModal />

      <main className="flex-1">
        {/* Hero Section (Blue + White) */}
        <section className="relative overflow-hidden bg-gradient-to-b from-blue-50/80 via-white to-white pt-12 pb-16 sm:pt-16 sm:pb-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
              <div className="lg:col-span-6 space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-bold text-[#2563EB]">
                  <Zap className="h-3.5 w-3.5" />
                  Smart Restaurant &amp; Hotel OS · By Vayunex Solution
                </div>

                <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight text-[#111D4A] leading-[1.1]">
                  Restaurant POS that works{' '}
                  <span className="text-[#2563EB]">offline</span>, orders on{' '}
                  <span className="text-[#1D4ED8]">4G/5G QR</span> &amp; bills in seconds.
                </h1>

                <p className="text-base sm:text-lg leading-relaxed text-slate-600 max-w-xl">
                  Built for Indian &amp; global cafes, dine-in restaurants, cloud kitchens, and
                  hotels. Get ESC/POS thermal billing, Dynamic UPI QR, Table &amp; Room QR
                  ordering, AI Menu Import, KDS, and Direct WhatsApp Bills in one desktop app.
                </p>

                <div className="flex flex-wrap items-center gap-3.5 pt-1">
                  <Link
                    href="/download/"
                    className="inline-flex items-center gap-2.5 rounded-2xl bg-[#2563EB] px-6 py-4 text-sm sm:text-base font-bold text-white shadow-lg shadow-blue-600/25 hover:bg-[#1D4ED8] transition-all"
                  >
                    <Download className="h-5 w-5" />
                    Download Windows Setup (.exe)
                  </Link>
                  <BookDemoButton className="inline-flex items-center gap-2 rounded-2xl border border-blue-200 bg-white px-6 py-4 text-sm sm:text-base font-bold text-[#111D4A] hover:border-blue-300 hover:bg-blue-50/60 transition-colors cursor-pointer">
                    <CalendarCheck className="h-4 w-4 text-[#2563EB]" />
                    Book Free Demo
                  </BookDemoButton>
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-semibold text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-blue-600" /> Windows 10 / 11 (64-bit)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-blue-600" /> Works Without Internet
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-blue-600" /> Local Data Ownership
                  </span>
                </div>
              </div>

              <div className="lg:col-span-6">
                <HeroInteractivePreview />
              </div>
            </div>
          </div>
        </section>

        {/* Interactive POS Module Suite */}
        <section id="modules" className="bg-blue-50/40 py-16 sm:py-24 border-y border-blue-100/80">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-widest text-[#2563EB]">
                Complete Hospitality Stack
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#111D4A]">
                Everything your counter, kitchen &amp; guests need — in one OS
              </h2>
              <p className="text-slate-600">
                Click any module below to explore how FoodNex streamlines daily operations from
                menu setup to final WhatsApp bill.
              </p>
            </div>

            <ModuleSuiteTabs />
          </div>
        </section>

        {/* Tables + Hotel Rooms 4G/5G QR Spotlight */}
        <section id="cloud-qr" className="py-16 sm:py-24 bg-[#111D4A] text-white">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 items-center">
              <div className="lg:col-span-5 space-y-5">
                <div className="inline-flex items-center gap-2 rounded-full bg-blue-500/20 border border-blue-400/30 px-3.5 py-1 text-xs font-bold text-blue-200">
                  <QrCode className="h-3.5 w-3.5" />
                  Tables + Hotel Rooms
                </div>
                <h2 className="text-3xl sm:text-4xl font-extrabold leading-tight">
                  One QR system for Dining Tables &amp; Room Service
                </h2>
                <p className="text-blue-100/90 leading-relaxed">
                  Whether a guest sits at Table T1 or orders from Room 101, they scan and order on
                  4G/5G mobile data. Set automatic category-wise room markups (+₹) without
                  maintaining duplicate menus.
                </p>
                <div className="pt-2 flex flex-wrap gap-3">
                  <Link
                    href="/download/"
                    className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-3 text-sm font-bold text-white hover:bg-[#1D4ED8] transition-colors"
                  >
                    Try Cloud Ordering <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-3 hover:bg-white/10 transition-colors">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-xs font-extrabold">
                    01
                  </span>
                  <h3 className="text-base font-bold">Scan on 4G / 5G</h3>
                  <p className="text-xs leading-relaxed text-blue-100/80">
                    Guest scans table or room QR. Room menus automatically apply your category
                    markup (+₹) and show Room Service header.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-3 hover:bg-white/10 transition-colors">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-400 text-xs font-extrabold text-[#111D4A]">
                    02
                  </span>
                  <h3 className="text-base font-bold">Counter Voice Alert</h3>
                  <p className="text-xs leading-relaxed text-blue-100/80">
                    POS rings &amp; announces &ldquo;Room 101 · New Order!&rdquo;. Staff picks prep
                    time (5m–30m) or unaccepted orders auto-cancel in 3m.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-3 hover:bg-white/10 transition-colors">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-400 text-xs font-extrabold text-[#111D4A]">
                    03
                  </span>
                  <h3 className="text-base font-bold">UPI &amp; WhatsApp Bill</h3>
                  <p className="text-xs leading-relaxed text-blue-100/80">
                    Repeat orders merge into the active unpaid bill. Guest pays via Dynamic UPI QR
                    or counter and gets the bill on WhatsApp.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Outlet Types */}
        <section id="outlets" className="py-16 sm:py-24 bg-white">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-12">
            <div className="text-center max-w-2xl mx-auto space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-widest text-[#2563EB]">
                Built for Every Format
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#111D4A]">
                Tailored workflows across cafes, restaurants &amp; hotels
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {OUTLET_TYPES.map((o) => {
                const Icon = o.icon;
                return (
                  <div
                    key={o.title}
                    className="rounded-2xl border border-slate-200 bg-white p-6 hover:border-blue-300 hover:shadow-lg hover:shadow-blue-900/5 transition-all space-y-3"
                  >
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-lg font-bold text-[#111D4A]">{o.title}</h3>
                    <p className="text-sm leading-relaxed text-slate-600">{o.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Plans */}
        <section id="pricing" className="py-16 sm:py-24 bg-blue-50/40 border-y border-blue-100/80">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-12">
            <div className="text-center max-w-2xl mx-auto space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-widest text-[#2563EB]">
                Simple Licensing
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#111D4A]">
                Start free on Windows, scale when ready
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {PLANS.map((plan) => (
                <div
                  key={plan.name}
                  className={`rounded-3xl p-7 flex flex-col justify-between ${
                    plan.featured
                      ? 'bg-[#111D4A] text-white shadow-2xl shadow-blue-900/20 ring-2 ring-[#2563EB]'
                      : 'bg-white border border-slate-200 text-slate-900'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xl font-extrabold">{plan.name}</h3>
                      <span
                        className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                          plan.featured
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-blue-50 text-[#2563EB]'
                        }`}
                      >
                        {plan.tag}
                      </span>
                    </div>
                    <div>
                      <div className="text-2xl font-black">{plan.price}</div>
                      <p
                        className={`text-xs mt-1 ${
                          plan.featured ? 'text-blue-200' : 'text-slate-500'
                        }`}
                      >
                        {plan.sub}
                      </p>
                    </div>
                    <ul className="space-y-2.5 pt-2">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5 text-sm">
                          <CheckCircle2
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              plan.featured ? 'text-sky-400' : 'text-[#2563EB]'
                            }`}
                          />
                          <span className={plan.featured ? 'text-blue-100' : 'text-slate-600'}>
                            {feat}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-8">
                    {plan.type === 'link' ? (
                      <Link
                        href={plan.href}
                        className="block w-full rounded-xl bg-[#111D4A] py-3 text-center text-sm font-bold text-white hover:bg-[#1e2f6d] transition-colors"
                      >
                        {plan.cta}
                      </Link>
                    ) : (
                      <BookDemoButton
                        className={`block w-full rounded-xl py-3 text-center text-sm font-bold transition-colors cursor-pointer ${
                          plan.featured
                            ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                            : 'bg-[#111D4A] text-white hover:bg-[#1e2f6d]'
                        }`}
                      >
                        {plan.cta}
                      </BookDemoButton>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* AEO / GEO FAQ */}
        <section id="faq" className="py-16 sm:py-24 bg-white">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-10">
            <div className="text-center space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-widest text-[#2563EB]">
                Frequently Asked Questions
              </p>
              <h2 className="text-3xl font-extrabold text-[#111D4A]">
                Clear answers about FoodNex POS
              </h2>
            </div>

            <div className="space-y-3">
              {FAQS.map((item) => (
                <details
                  key={item.q}
                  className="group rounded-2xl border border-slate-200 bg-blue-50/20 p-5 open:bg-white open:border-blue-200 open:shadow-sm transition-all"
                >
                  <summary className="cursor-pointer list-none flex items-center justify-between gap-4 font-bold text-[#111D4A]">
                    <span>{item.q}</span>
                    <span className="text-[#2563EB] group-open:rotate-45 transition-transform text-xl leading-none">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">{item.a}</p>
                </details>
              ))}
            </div>

            {/* Bottom CTA Banner */}
            <div className="rounded-3xl bg-gradient-to-r from-[#111D4A] via-[#172554] to-[#1D4ED8] p-8 sm:p-10 text-white flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xl shadow-blue-900/15">
              <div className="space-y-2 text-center sm:text-left">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                  <ShieldCheck className="h-4 w-4" />
                  Ready in Minutes
                </div>
                <h3 className="text-2xl font-extrabold">
                  Upgrade your restaurant counter with FoodNex today
                </h3>
                <p className="text-sm text-blue-100">
                  Download the Windows setup or book a live guided demo directly with our team.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <BookDemoButton className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#111D4A] hover:bg-blue-50 transition-colors cursor-pointer">
                  <CalendarCheck className="h-4 w-4 text-[#2563EB]" />
                  Book Demo
                </BookDemoButton>
                <Link
                  href="/download/"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-3 text-sm font-bold text-white border border-blue-400/40 hover:bg-[#1D4ED8] transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Download .EXE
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
