import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'Terms of Service for FoodNex POS by Vayunex Solution Private Limited.',
  alternates: { canonical: '/terms/' },
};

export default function TermsPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto max-w-3xl w-full px-4 py-14 sm:px-6 space-y-6">
        <h1 className="text-3xl font-bold text-[#111D4A]">Terms of Service</h1>
        <p className="text-sm text-slate-500">
          Vayunex Solution Private Limited · Applicable under Indian Contract Act, 1872
        </p>
        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          <p>
            By downloading or using FoodNex POS, you agree to use the software in compliance with
            applicable local tax, GST, and commercial regulations.
          </p>
          <p>
            FoodNex is built on the open-source FoodNex core (MIT License) with proprietary
            extensions, branding, and cloud relay services provided by Vayunex Solution Private
            Limited.
          </p>
          <p>
            Support &amp; licensing inquiries:{' '}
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
