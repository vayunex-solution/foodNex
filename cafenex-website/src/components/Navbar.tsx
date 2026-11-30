import Link from 'next/link';
import { Download } from 'lucide-react';

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <img src="/brand-logo.png" alt="FoodNex — Smart Restaurant OS" className="h-10 w-auto rounded-lg" />
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
          <a href="#features" className="hover:text-[#111D4A] transition-colors">
            Features
          </a>
          <a href="#cloud-qr" className="hover:text-[#111D4A] transition-colors">
            Live QR Menu
          </a>
          <a href="#pricing" className="hover:text-[#111D4A] transition-colors">
            Pricing
          </a>
          <a href="#faq" className="hover:text-[#111D4A] transition-colors">
            FAQ
          </a>
        </nav>

        <div className="flex items-center gap-3">
          <Link
            href="/download/"
            className="inline-flex items-center gap-2 rounded-xl bg-[#111D4A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#1a2b6d] transition-colors"
          >
            <Download className="h-4 w-4" />
            Download .EXE
          </Link>
        </div>
      </div>
    </header>
  );
}
