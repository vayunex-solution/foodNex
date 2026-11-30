import Link from 'next/link';
import {
  CheckCircle2,
  Download,
  Monitor,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  Users,
  WifiOff,
  MessageCircle,
  Zap,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';

const FEATURES = [
  {
    icon: WifiOff,
    title: '100% Offline-First POS',
    desc: 'Billing, KOT, and thermal printing never stop even if your Wi-Fi or broadband goes down.',
  },
  {
    icon: Printer,
    title: 'Thermal ESC/POS Printing',
    desc: 'Instant 58mm & 80mm receipt + KOT printing via USB, COM port, or LAN thermal printers.',
  },
  {
    icon: QrCode,
    title: 'Dynamic UPI QR Billing',
    desc: 'Exact bill amount pre-filled in UPI QR on checkout screen, Customer Display & printed bills.',
  },
  {
    icon: Smartphone,
    title: 'Live 4G/5G QR Table Menu',
    desc: 'Guests scan table QR on mobile data (no Wi-Fi password needed) and orders sync straight to your kitchen.',
  },
  {
    icon: MessageCircle,
    title: 'Direct WhatsApp Bills + CRM',
    desc: 'Send digital bills to walk-in customers on WhatsApp and automatically save their number for marketing.',
  },
  {
    icon: Monitor,
    title: 'Kitchen Display (KDS) & Waiter App',
    desc: 'Real-time order tickets on kitchen tablets and tableside waiter ordering over local Wi-Fi.',
  },
  {
    icon: Users,
    title: 'Staff Attendance & PIN Punch',
    desc: 'Track staff clock-in, clock-out, break adjustments, and export attendance logs for payroll.',
  },
  {
    icon: ShieldCheck,
    title: 'GST Ready & Safe Backups',
    desc: 'Full GST invoicing, X/Z cash close reports, and 1-click encrypted SQLite database backups.',
  },
];

const PLANS = [
  {
    name: 'Starter Desktop',
    price: 'Free Trial',
    period: '14 days full access',
    desc: 'Try FoodNex POS on your Windows counter PC with full offline billing & printing.',
    items: [
      'Full Windows POS (.exe)',
      'USB & LAN Thermal Printing',
      'Cash, Card & UPI Payments',
      'Dynamic UPI QR + Customer Display',
      'Staff Attendance & KDS',
    ],
    cta: 'Download Now',
    href: '/download/',
    highlighted: false,
  },
  {
    name: 'Pro Hybrid + Cloud QR',
    price: '₹999',
    period: 'per month / outlet',
    desc: 'Complete hybrid setup with live 4G/5G cPanel QR Menu, WhatsApp CRM & priority support.',
    items: [
      'Everything in Starter Desktop',
      'Live 4G/5G Cloud QR Table Menu',
      'Unique Outlet QR Storefront',
      'WhatsApp Bill & Marketing CRM',
      'Priority WhatsApp & Remote Support',
    ],
    cta: 'Get Pro License',
    href: 'mailto:contact@vayunexsolution.com?subject=FoodNex%20Pro%20License',
    highlighted: true,
  },
  {
    name: 'Enterprise / Multi-Outlet',
    price: 'Custom',
    period: 'White-label & custom domain',
    desc: 'Custom branding, multiple outlets, and dedicated Vayunex cloud relay setup.',
    items: [
      'Multi-Outlet License Control',
      'Custom Domain QR Menu',
      'Dedicated cPanel Cloud Relay',
      'Custom Printer & GST Templates',
      'Dedicated Account Manager',
    ],
    cta: 'Contact Vayunex',
    href: 'mailto:contact@vayunexsolution.com?subject=FoodNex%20Enterprise',
    highlighted: false,
  },
];

const FAQS = [
  {
    q: 'Does FoodNex work without internet?',
    a: 'Yes! FoodNex is offline-first. All billing, thermal printing, KDS, and staff attendance work 100% locally on your Windows PC with zero internet dependency.',
  },
  {
    q: 'Can guests order from table QR without our cafe Wi-Fi password?',
    a: 'Yes! With FoodNex Cloud QR Relay enabled in Settings, guests scan the table QR on their own 4G/5G mobile data and orders arrive directly in your kitchen.',
  },
  {
    q: 'Which thermal printers are supported?',
    a: 'Any 58mm or 80mm ESC/POS thermal printer connected via USB, COM port, or Ethernet/LAN IP works out of the box.',
  },
  {
    q: 'Can I save customer WhatsApp numbers for marketing?',
    a: 'Yes! Right after payment, enter the customer phone number to send their bill on WhatsApp and automatically save their contact in your Customers CRM.',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#111D4A] via-[#162761] to-[#1e3580] text-white">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
            <div className="max-w-3xl space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-xs font-medium text-blue-100">
                <Zap className="h-3.5 w-3.5 text-amber-300" />
                Version 3.14.12 · Windows 10/11 + Live Cloud QR
              </div>

              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl leading-tight">
                Smart Offline-First POS for Cafes &amp; Restaurants
              </h1>

              <p className="text-lg text-blue-100/90 sm:text-xl leading-relaxed">
                Bill faster with thermal ESC/POS printing, Dynamic UPI QR, Live 4G/5G Table QR
                Ordering, Kitchen Display (KDS), Staff Attendance, and Direct WhatsApp Receipts —
                engineered by <strong>Vayunex Solution</strong>.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link
                  href="/download/"
                  className="inline-flex items-center gap-2.5 rounded-xl bg-white px-6 py-3.5 text-base font-bold text-[#111D4A] shadow-lg hover:bg-blue-50 transition-colors"
                >
                  <Download className="h-5 w-5" />
                  Download for Windows (.exe)
                </Link>
                <a
                  href="#features"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-6 py-3.5 text-base font-semibold text-white hover:bg-white/20 transition-colors"
                >
                  Explore Features
                </a>
              </div>

              <p className="text-xs text-blue-200/80">
                Windows 10 / 11 (64-bit) · 130 MB Installer · Built-in SQLite Database · No external
                dependencies required
              </p>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
            <h2 className="text-3xl font-bold tracking-tight text-[#111D4A] sm:text-4xl">
              Everything Your Cafe Needs in One Place
            </h2>
            <p className="text-slate-600">
              Built for busy Indian cafes, bakeries, QSRs, and dine-in restaurants.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <article
                  key={f.title}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#111D4A]/10 text-[#111D4A]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{f.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.desc}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* Hybrid Cloud QR Highlight */}
        <section id="cloud-qr" className="bg-white border-y border-slate-200">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 items-center">
              <div className="space-y-4">
                <span className="inline-block rounded-lg bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                  Hybrid Cloud + Desktop Architecture
                </span>
                <h2 className="text-3xl font-bold text-[#111D4A]">
                  Local Reliability + Live 4G/5G QR Ordering
                </h2>
                <p className="text-slate-600 leading-relaxed">
                  Guests do not need your cafe Wi-Fi password anymore. Each outlet gets a dedicated
                  live QR menu link hosted via Vayunex Cloud Relay. Orders placed on mobile data
                  appear automatically on your counter POS &amp; Kitchen Display.
                </p>
                <ul className="space-y-2.5 pt-2 text-sm text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    Unique Store ID per outlet — menus &amp; orders never mix
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    Works on both Local Wi-Fi and Public 4G/5G automatically
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    Dynamic UPI QR built right into the guest order screen
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 space-y-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  How It Works
                </div>
                <div className="space-y-3 text-sm">
                  <div className="rounded-xl bg-white p-4 border border-slate-200">
                    <strong className="text-[#111D4A]">1. Counter PC (.exe):</strong> Runs
                    offline-first billing, thermal printer &amp; KDS.
                  </div>
                  <div className="rounded-xl bg-white p-4 border border-slate-200">
                    <strong className="text-[#111D4A]">2. Guest Phone (4G/5G):</strong> Scans table
                    QR, views live menu &amp; places order.
                  </div>
                  <div className="rounded-xl bg-white p-4 border border-slate-200">
                    <strong className="text-[#111D4A]">3. Auto Sync (15s):</strong> Order lands in
                    your Kitchen Display &amp; POS automatically.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
            <h2 className="text-3xl font-bold tracking-tight text-[#111D4A] sm:text-4xl">
              Simple, Transparent Pricing
            </h2>
            <p className="text-slate-600">Start free on your counter PC. Upgrade anytime.</p>
          </div>

          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`rounded-2xl p-7 flex flex-col justify-between ${
                  plan.highlighted
                    ? 'bg-[#111D4A] text-white shadow-xl ring-2 ring-[#111D4A]'
                    : 'bg-white text-slate-900 border border-slate-200 shadow-sm'
                }`}
              >
                <div>
                  <h3 className="text-lg font-bold">{plan.name}</h3>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold">{plan.price}</span>
                    <span
                      className={`text-xs ${plan.highlighted ? 'text-blue-200' : 'text-slate-500'}`}
                    >
                      {plan.period}
                    </span>
                  </div>
                  <p
                    className={`mt-3 text-sm ${
                      plan.highlighted ? 'text-blue-100' : 'text-slate-600'
                    }`}
                  >
                    {plan.desc}
                  </p>
                  <ul className="mt-6 space-y-2.5 text-sm">
                    {plan.items.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <CheckCircle2
                          className={`h-4 w-4 shrink-0 ${
                            plan.highlighted ? 'text-emerald-300' : 'text-emerald-600'
                          }`}
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={plan.href}
                  className={`mt-8 block w-full rounded-xl py-3 text-center text-sm font-bold transition-colors ${
                    plan.highlighted
                      ? 'bg-white text-[#111D4A] hover:bg-blue-50'
                      : 'bg-[#111D4A] text-white hover:bg-[#1a2b6d]'
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="bg-white border-t border-slate-200">
          <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
            <h2 className="text-2xl font-bold text-[#111D4A] text-center mb-10">
              Frequently Asked Questions
            </h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {FAQS.map((faq) => (
                <div key={faq.q} className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                  <h3 className="font-bold text-slate-900 text-sm">{faq.q}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{faq.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
