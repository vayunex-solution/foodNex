import Link from 'next/link';
import { CalendarCheck, Download } from 'lucide-react';
import { BookDemoButton } from '@/components/DemoBookingModal';

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-blue-100/80 bg-white/95 backdrop-blur-md">
      <div className="bg-[#111D4A] px-4 py-1.5 text-center text-[11px] font-medium text-blue-100">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-sky-400 animate-pulse" />
          FoodNex v3.14.12 · Offline-First POS + 4G/5G Table &amp; Room QR Ordering + AI Menu Import
        </span>
      </div>
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <img
            src="/brand-logo.png"
            alt="FoodNex — Smart Restaurant OS"
            className="h-9 sm:h-10 w-auto rounded-lg"
          />
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-semibold text-slate-700 lg:flex">
          <a href="#modules" className="hover:text-[#2563EB] transition-colors">
            POS Modules
          </a>
          <a href="#cloud-qr" className="hover:text-[#2563EB] transition-colors">
            Tables &amp; Rooms QR
          </a>
          <a href="#outlets" className="hover:text-[#2563EB] transition-colors">
            Outlet Types
          </a>
          <a href="#pricing" className="hover:text-[#2563EB] transition-colors">
            Plans
          </a>
          <a href="#faq" className="hover:text-[#2563EB] transition-colors">
            FAQ
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <BookDemoButton className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2 text-sm font-semibold text-[#111D4A] hover:border-blue-300 hover:bg-blue-100/80 transition-colors cursor-pointer">
            <CalendarCheck className="h-4 w-4 text-[#2563EB]" />
            Book Demo
          </BookDemoButton>
          <Link
            href="/download/"
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white shadow-sm shadow-blue-600/25 hover:bg-[#1D4ED8] transition-colors"
          >
            <Download className="h-4 w-4" />
            Download .EXE
          </Link>
        </div>
      </div>
    </header>
  );
}
