import Link from 'next/link';
import {
  ArrowLeft,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  FileText,
  Sparkles,
} from 'lucide-react';

const VAYUNEX_PRODUCTS = [
  {
    name: 'FoodNex POS',
    tag: 'ACTIVE SYSTEM',
    desc: 'Offline-first cafe & restaurant POS with KOT, KDS, Thermal Printing, Dynamic UPI QR, Staff Attendance, and QR Self-Ordering.',
    url: 'https://www.vayunexsolution.com/products/',
  },
  {
    name: 'PayNex',
    tag: 'GST BILLING',
    desc: 'Smart GST invoicing, dynamic UPI links, and business financial infrastructure.',
    url: 'https://www.vayunexsolution.com/products/paynex/',
  },
  {
    name: 'InventoryNex',
    tag: 'STOCK CONTROL',
    desc: 'Real-time multi-warehouse stock control, reorder thresholds, and purchase workflows.',
    url: 'https://www.vayunexsolution.com/products/inventorynex/',
  },
  {
    name: 'Jwelnex ERP',
    tag: 'JEWELLERY ERP',
    desc: 'End-to-end retail and manufacturing ERP with RFID tray scanning & Karigar ledgers.',
    url: 'https://www.vayunexsolution.com/products/jwelnex/',
  },
];

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-background text-foreground px-4 py-10">
      <div className="mx-auto max-w-4xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
          <div className="flex items-center gap-4">
            <img src="/logo.png" alt="FoodNex Logo" className="h-16 w-16 rounded-2xl shadow-sm" />
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand">
                <Sparkles size={13} /> Vayunex Solution Private Limited
              </div>
              <h1 className="text-3xl font-bold tracking-tight">FoodNex POS</h1>
              <p className="text-sm text-muted-foreground">
                Smart Cafe &amp; Restaurant Operating System · Offline-First Desktop &amp; Web Suite
              </p>
            </div>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted"
          >
            <ArrowLeft size={14} /> Back to App
          </Link>
        </div>

        <section className="rounded-2xl border border-border bg-card p-6 space-y-3">
          <h2 className="text-lg font-semibold">About Vayunex Solution</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Headquartered in <strong className="text-foreground">Chandigarh / Mohali, India</strong>,
            Vayunex Solution engineers enterprise SaaS platforms, AI systems, cloud infrastructure, and
            industry-grade business software. <strong className="text-foreground">FoodNex</strong> is
            our flagship hospitality product built in the Vayunex <code className="rounded bg-muted px-1">-Nex</code>{' '}
            family alongside PayNex, InventoryNex, SocialNex, and Jwelnex ERP.
          </p>
          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <a
              href="https://www.vayunexsolution.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-lg border border-border p-3 hover:border-brand"
            >
              <Globe className="size-4 text-brand shrink-0" />
              <span className="truncate font-medium">vayunexsolution.com</span>
            </a>
            <a
              href="mailto:contact@vayunexsolution.com"
              className="flex items-center gap-2 rounded-lg border border-border p-3 hover:border-brand"
            >
              <Mail className="size-4 text-brand shrink-0" />
              <span className="truncate font-medium">contact@vayunexsolution.com</span>
            </a>
            <a
              href="tel:+918307271155"
              className="flex items-center gap-2 rounded-lg border border-border p-3 hover:border-brand"
            >
              <Phone className="size-4 text-brand shrink-0" />
              <span className="font-medium">+91 83072 71155</span>
            </a>
            <div className="flex items-center gap-2 rounded-lg border border-border p-3">
              <MapPin className="size-4 text-brand shrink-0" />
              <span className="font-medium">Chandigarh / Mohali, IN</span>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Vayunex Software Ecosystem</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {VAYUNEX_PRODUCTS.map((p) => (
              <a
                key={p.name}
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-foreground group-hover:text-brand">{p.name}</span>
                  <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand">
                    {p.tag}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{p.desc}</p>
                <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand">
                  Learn more <ExternalLink size={11} />
                </div>
              </a>
            ))}
          </div>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-muted/40 p-5 text-sm">
          <div className="text-xs text-muted-foreground">
            Legal &amp; Compliance (IT Act 2000 · DPDP Act 2023)
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
            <Link
              href="/privacy-policy"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 hover:border-brand"
            >
              <ShieldCheck size={14} className="text-brand" /> Privacy Policy
            </Link>
            <Link
              href="/terms"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 hover:border-brand"
            >
              <FileText size={14} className="text-brand" /> Terms &amp; Conditions
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
