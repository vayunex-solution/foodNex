import Link from 'next/link';
import { ArrowLeft, ExternalLink, Mail, Phone, ShieldCheck } from 'lucide-react';

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-background text-foreground px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="FoodNex" className="h-12 w-12 rounded-xl" />
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-brand" />
                <span className="text-xs font-semibold uppercase tracking-wider text-brand">
                  Vayunex Solution Legal Center
                </span>
              </div>
              <h1 className="text-2xl font-bold">Privacy Policy</h1>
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
              href="https://www.vayunexsolution.com/privacy-policy/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
            >
              Live Policy <ExternalLink size={12} />
            </a>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
          <strong className="text-foreground">Legal Compliance:</strong> Drafted in compliance with
          the Information Technology Act, 2000 (IT Act), the Information Technology (Reasonable
          Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011,
          and the Digital Personal Data Protection Act, 2023 (DPDP Act) of India.
        </div>

        <article className="space-y-6 text-sm leading-relaxed text-muted-foreground">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              1. Introduction &amp; Vayunex Product Ecosystem Coverage
            </h2>
            <p>
              Welcome to <strong className="text-foreground">Vayunex Solution</strong> (&quot;Company&quot;,
              &quot;we&quot;, &quot;our&quot;, &quot;us&quot;), a technology company headquartered in
              Chandigarh / Mohali, India. This Privacy Policy governs <strong className="text-foreground">FoodNex POS</strong>{' '}
              and forms part of the Vayunex Solution Legal Center covering our product ecosystem:
              FoodNex (Cafe &amp; Restaurant Operating System), PayNex, InventoryNex, Jwelnex ERP,
              SocialNex, and SchoolDost.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              2. Offline-First Local Storage Architecture
            </h2>
            <p>
              FoodNex POS operates offline-first. Store menus, orders, bills, KOT logs, thermal
              printer settings, staff accounts, shift attendance logs, and local backups reside in
              the store&apos;s own local SQLite database on the merchant terminal. We do not sell,
              rent, or harvest merchant customer or billing data.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              3. Information Processed &amp; Optional Integrations
            </h2>
            <ul className="list-disc space-y-1.5 ps-5">
              <li>
                <strong className="text-foreground">Store &amp; Billing Configuration:</strong> Business
                name, tax registration (GSTIN/VAT), address, configured UPI VPA / Payee Name for
                dynamic QR display, and table QR self-ordering tokens.
              </li>
              <li>
                <strong className="text-foreground">Staff Access &amp; Attendance:</strong> Staff names,
                roles, hashed passwords/PINs, and shift clock-in/clock-out timestamps stored locally
                for operational accountability.
              </li>
              <li>
                <strong className="text-foreground">Guest Self-Ordering &amp; Receipts:</strong> Optional
                guest names, customer phone numbers, and order notes collected solely to fulfill
                restaurant service, print bills, or send optional receipts when enabled by the store.
              </li>
              <li>
                <strong className="text-foreground">Optional Cloud / Google Drive / WhatsApp:</strong>{' '}
                Run only when explicitly configured by an authorized store administrator.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              4. Data Security, Retention &amp; Your Rights (DPDP Act, 2023)
            </h2>
            <p>
              Passwords and staff PINs are cryptographically hashed; LAN HTTPS certificates and role-based
              access controls protect endpoints. As a Data Principal under India&apos;s DPDP Act, 2023,
              you have the right to access, correct, or erase personal data and seek grievance redressal
              directly with the store owner or Vayunex Solution.
            </p>
          </section>

          <section className="space-y-2 rounded-xl border border-border bg-card p-5">
            <h2 className="text-base font-semibold text-foreground">
              5. Grievance Officer &amp; Contact Information
            </h2>
            <p>
              <strong className="text-foreground">Vayunex Solution Private Limited</strong> —
              Chandigarh / Mohali, India
            </p>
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
              <Link href="/terms" className="text-brand hover:underline">
                View Terms &amp; Conditions
              </Link>
            </div>
          </section>
        </article>
      </div>
    </main>
  );
}
