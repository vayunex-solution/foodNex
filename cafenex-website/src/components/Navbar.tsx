import Link from 'next/link';
import { Download } from 'lucide-react';
import { BookDemoButton } from '@/components/DemoBookingModal';

export function Navbar() {
  return (
    <>
      {/* 1. TOP ANNOUNCEMENT BAR */}
      <div className="bg-[#0B1437] text-white border-b border-[#23326B] px-4 py-2">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-2 text-center">
          <span className="px-2 py-0.5 rounded-full bg-[#2563EB] text-white font-mono text-xs font-medium">
            v3.14.12
          </span>
          <p className="text-[13px] font-medium text-white">
            FoodNex v3.14.12 · Offline-First POS + Mobile Table &amp; Room QR Ordering + AI Menu
            Import
          </p>
        </div>
      </div>

      {/* 1B. STICKY NAVBAR */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 min-w-0 shrink-0">
            <img
              src="/brand-logo.png"
              alt="FoodNex — By Vayunex Solution"
              className="h-9 sm:h-10 w-auto rounded-md"
            />
          </Link>

          <nav
            aria-label="Primary Navigation"
            className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-slate-50 border border-slate-200"
          >
            <a
              href="#pos-modules"
              className="px-3.5 py-1.5 rounded-full text-[13px] font-semibold text-slate-600 hover:text-[#111D4A] hover:bg-white transition-colors"
            >
              POS Modules
            </a>
            <a
              href="#qr-spotlight"
              className="px-3.5 py-1.5 rounded-full text-[13px] font-semibold text-slate-600 hover:text-[#111D4A] hover:bg-white transition-colors"
            >
              Tables &amp; Rooms QR
            </a>
            <a
              href="#outlet-types"
              className="px-3.5 py-1.5 rounded-full text-[13px] font-semibold text-slate-600 hover:text-[#111D4A] hover:bg-white transition-colors"
            >
              Outlet Types
            </a>
            <a
              href="#plans"
              className="px-3.5 py-1.5 rounded-full text-[13px] font-semibold text-slate-600 hover:text-[#111D4A] hover:bg-white transition-colors"
            >
              Plans
            </a>
            <a
              href="#faq"
              className="px-3.5 py-1.5 rounded-full text-[13px] font-semibold text-slate-600 hover:text-[#111D4A] hover:bg-white transition-colors"
            >
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <BookDemoButton className="hidden sm:inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] border border-[#2563EB] bg-white hover:bg-[#EFF6FF] text-[#2563EB] text-[13px] font-semibold transition-colors cursor-pointer">
              Book Free Demo
            </BookDemoButton>

            <Link
              href="/download/"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[13px] font-semibold transition-colors"
            >
              <Download className="h-4 w-4" />
              <span>Download .EXE</span>
            </Link>
          </div>
        </div>
      </header>
    </>
  );
}
