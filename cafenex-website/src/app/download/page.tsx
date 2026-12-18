import type { Metadata } from 'next';
import { CheckCircle2, ShieldAlert, Monitor } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { DownloadGate } from '@/components/DownloadGate';

export const metadata: Metadata = {
  title: 'Download FoodNex POS for Windows (.exe)',
  description:
    'Download the official FoodNex POS v3.14.13 Windows 64-bit installer (.exe). Offline-first cafe & restaurant billing software by Vayunex Solution.',
  alternates: { canonical: '/download/' },
};

export default function DownloadPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1 mx-auto max-w-4xl w-full px-4 py-16 sm:px-6 space-y-10">
        <div className="rounded-3xl bg-[#111D4A] p-8 sm:p-10 text-white shadow-xl space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
            <Monitor className="h-3.5 w-3.5" />
            Windows 10 / 11 (64-bit) · Latest Release
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold">
            Download FoodNex POS Setup (.exe)
          </h1>
          <p className="text-blue-100 max-w-2xl">
            Self-contained desktop installer — includes Bina Internet Billing, 58mm/80mm thermal
            printer support, UPI Dynamic QR, Instant Kitchen Alert, Staff Attendance &amp; Mobile QR Sync.
          </p>

          <div className="pt-2">
            <DownloadGate />
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#111D4A]">What&apos;s New in v3.14.13</h2>
            <span className="rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-semibold text-emerald-800">
              Latest Release · Dec 2026
            </span>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-slate-700 pt-1">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>QR Guest WhatsApp Number Auto-Fill on Bill Checkout Screen</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>Anti-Fake QR Table PIN (Auto-Rotate: Per Order / Daily / Weekly / Monthly)</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>1-Click QR Device Blocking &amp; Spam Order Rate-Limiting</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>Live License Plan Badge in POS Sidebar + 30s Real-Time Sync</span>
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#111D4A]">Previous Release · v3.14.12</h2>
            <span className="rounded-full bg-slate-200 px-3 py-0.5 text-xs font-semibold text-slate-700">
              Previous Release
            </span>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-slate-600 pt-1">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              <span>QR Menu Google Sign-In + WhatsApp Number Checkout &amp; History</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              <span>New Marketing &amp; Guest Audience Section (WhatsApp + Email + CSV)</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              <span>Rooms QR Ordering + Category-wise Room Menu Markup (+₹)</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              <span>1-Click Menu Setup &amp; CA Monthly GST Excel Export</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              <span>Direct WhatsApp Bill + Save All Table &amp; Room QRs as PDF</span>
            </li>
          </ul>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="text-lg font-bold text-[#111D4A]">Installation Steps</h2>
            <ol className="list-decimal list-inside space-y-2 text-sm text-slate-600">
              <li>Double-click the downloaded <code>foodnex-3.14.13-win-x64.exe</code> file.</li>
              <li>Click <strong>Install</strong> and allow UAC prompt for LAN firewall setup.</li>
              <li>Launch <strong>FoodNex</strong> from your Desktop shortcut.</li>
              <li>Complete the 6-step Setup Wizard (Store Name, Country = India, Owner Login).</li>
            </ol>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 space-y-3">
            <div className="flex items-center gap-2 text-amber-900 font-bold text-lg">
              <ShieldAlert className="h-5 w-5" />
              Windows SmartScreen Note
            </div>
            <p className="text-sm text-amber-800 leading-relaxed">
              If Windows Defender SmartScreen shows &ldquo;Windows protected your PC&rdquo; on first
              launch, click <strong>More info</strong> &rarr; <strong>Run anyway</strong> to proceed
              with installation.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
          <h2 className="text-lg font-bold text-[#111D4A]">System Requirements</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm text-slate-700 pt-1">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              Windows 10 or Windows 11 (64-bit)
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              4 GB RAM (8 GB recommended)
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              500 MB Free Disk Space
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
