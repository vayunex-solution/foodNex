import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'Privacy Policy for FoodNex POS by Vayunex Solution Private Limited.',
  alternates: { canonical: '/privacy-policy/' },
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto max-w-3xl w-full px-4 py-14 sm:px-6 space-y-6">
        <h1 className="text-3xl font-bold text-[#111D4A]">Privacy Policy</h1>
        <p className="text-sm text-slate-500">
          Vayunex Solution Private Limited · Effective Date: 2025
        </p>
        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          <p>
            FoodNex POS is an offline-first software product developed by Vayunex Solution Private
            Limited. Your restaurant bills, menu items, staff records, and customer CRM numbers are
            stored locally on your own Windows computer in an SQLite database.
          </p>
          <p>
            Optional cloud features—such as Live Cloud QR Table Ordering or Google Drive Backups—are
            enabled only when explicitly configured by the store owner.
          </p>
          <p>
            For privacy inquiries under India&apos;s DPDP Act 2023 or IT Act 2000, contact{' '}
            <a href="mailto:contact@vayunexsolution.com" className="text-[#111D4A] underline">
              contact@vayunexsolution.com
            </a>
            .
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
