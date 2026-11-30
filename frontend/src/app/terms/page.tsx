import Link from 'next/link';
import { ArrowLeft, ExternalLink, FileText, Mail, Phone } from 'lucide-react';

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-background text-foreground px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="FoodNex" className="h-12 w-12 rounded-xl" />
            <div>
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-brand" />
                <span className="text-xs font-semibold uppercase tracking-wider text-brand">
                  Vayunex Solution Legal Center
                </span>
              </div>
              <h1 className="text-2xl font-bold">Terms &amp; Conditions</h1>
              <p className="text-xs text-muted-foreground">
                FoodNex POS · Vayunex Solution Private Limited · Last Updated: January 2025
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/about"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              <ArrowLeft size={14} /> About FoodNex
            </Link>
            <a
              href="https://www.vayunexsolution.com/terms/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
            >
              Live Terms <ExternalLink size={12} />
            </a>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
          <strong className="text-foreground">Legal Framework:</strong> Governed by the Indian
          Contract Act, 1872, Information Technology Act, 2000, Consumer Protection Act, 2019, and
          applicable laws of India.
        </div>

        <article className="space-y-6 text-sm leading-relaxed text-muted-foreground">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              1. Agreement to Terms &amp; Product Ecosystem
            </h2>
            <p>
              By installing, accessing, or using <strong className="text-foreground">FoodNex POS</strong>{' '}
              or any platform within the <strong className="text-foreground">Vayunex Solution</strong>{' '}
              product suite (including PayNex, InventoryNex, Jwelnex ERP, SocialNex, and SchoolDost),
              you agree to these Terms &amp; Conditions with{' '}
              <strong className="text-foreground">Vayunex Solution Private Limited</strong>.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              2. Store Responsibilities (Tax, UPI &amp; Backups)
            </h2>
            <ul className="list-disc space-y-1.5 ps-5">
              <li>
                Merchants are responsible for verifying configured GST/VAT rules, invoice numbering,
                and statutory compliance applicable to their jurisdiction.
              </li>
              <li>
                When enabling Dynamic UPI QR, the merchant is solely responsible for validating the
                configured UPI VPA (<code className="rounded bg-muted px-1">name@bank</code>) and
                confirming bank settlement before completing orders.
              </li>
              <li>
                Because FoodNex stores operational databases locally, merchants should maintain regular
                local or Google Drive backups and protect staff login credentials and Master PINs.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              3. Intellectual Property &amp; Acceptable Use
            </h2>
            <p>
              All FoodNex and Vayunex Solution brand marks, logos, UI assets, custom modules, and
              documentation remain the intellectual property of Vayunex Solution Private Limited, except
              where underlying open-source libraries carry their respective licenses.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              4. Limitation of Liability &amp; Governing Law
            </h2>
            <p>
              FoodNex is provided on an &quot;as-is&quot; basis. Vayunex Solution shall not be liable for
              indirect losses arising from local hardware failures, thermal printer outages, third-party
              UPI/payment provider downtime, or WhatsApp account restrictions. Disputes are subject to
              the jurisdiction of competent courts in Chandigarh / Mohali, India.
            </p>
          </section>

          <section className="space-y-2 rounded-xl border border-border bg-card p-5">
            <h2 className="text-base font-semibold text-foreground">5. Contact Vayunex Solution</h2>
            <div className="flex flex-wrap gap-4 pt-1 text-xs">
              <a
                href="mailto:contact@vayunexsolution.com"
                className="inline-flex items-center gap-1.5 text-brand hover:underline"
              >
                <Mail size={14} /> contact@vayunexsolution.com
              </a>
              <a
                href="tel:+918307271155"
                className="inline-flex items-center gap-1.5 text-brand hover:underline"
              >
                <Phone size={14} /> +91 83072 71155
              </a>
              <Link href="/privacy-policy" className="text-brand hover:underline">
                View Privacy Policy
              </Link>
            </div>
          </section>
        </article>
      </div>
    </main>
  );
}
