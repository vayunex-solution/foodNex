import Link from 'next/link';
import { Download, Mail } from 'lucide-react';

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="bg-[#0F172A] px-4 py-1.5 text-center text-[11px] font-medium text-slate-200">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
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
          <a href="#modules" className="hover:text-[#E11D48] transition-colors">
            POS Modules
          </a>
          <a href="#cloud-qr" className="hover:text-[#E11D48] transition-colors">
            Tables &amp; Rooms QR
          </a>
          <a href="#outlets" className="hover:text-[#E11D48] transition-colors">
            Outlet Types
          </a>
          <a href="#pricing" className="hover:text-[#E11D48] transition-colors">
            Plans
          </a>
          <a href="#faq" className="hover:text-[#E11D48] transition-colors">
            FAQ
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <a
            href="mailto:contact@vayunexsolution.com?subject=FoodNex%20Live%20Demo%20Request"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-slate-400 hover:bg-slate-50 transition-colors"
          >
            <Mail className="h-4 w-4 text-slate-600" />
            Book Demo
          </a>
          <Link
            href="/download/"
            className="inline-flex items-center gap-2 rounded-xl bg-[#E11D48] px-4 py-2 text-sm font-bold text-white shadow-sm shadow-rose-500/20 hover:bg-[#BE123C] transition-colors"
          >
            <Download className="h-4 w-4" />
            Download .EXE
          </Link>
        </div>
      </div>
    </header>
  );
}
