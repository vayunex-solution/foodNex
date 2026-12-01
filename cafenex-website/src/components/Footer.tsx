'use client';

import Link from 'next/link';
import { ArrowUp, MessageCircle } from 'lucide-react';
import { openFoodnexDemoModal } from '@/components/DemoBookingModal';

export function Footer() {
  return (
    <footer className="relative border-t border-blue-100 bg-gradient-to-b from-white to-blue-50/40 overflow-hidden">
      <div className="mx-auto max-w-7xl px-4 pt-14 pb-8 sm:px-6">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="md:col-span-2 space-y-4">
            <img src="/brand-logo.png" alt="FoodNex" className="h-10 w-auto rounded-lg" />
            <p className="max-w-md text-sm leading-relaxed text-slate-600">
              Offline-first Restaurant, Cafe &amp; Hotel Room-Service Operating System engineered by{' '}
              <a
                href="https://www.vayunexsolution.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#111D4A] hover:underline"
              >
                Vayunex Solution Private Limited
              </a>
              . Built for fast billing, thermal printing, UPI payments, AI menu import, and 4G/5G
              cloud QR ordering.
            </p>
            <p className="text-xs text-slate-500">
              Official Downloads:{' '}
              <Link href="/download/" className="font-semibold text-[#2563EB] hover:underline">
                foodnex.vayunexsolution.com/download
              </Link>
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Product</h3>
            <ul className="mt-4 space-y-2.5 text-sm font-medium text-slate-600">
              <li>
                <Link href="/download/" className="hover:text-[#2563EB]">
                  Download Windows (.exe)
                </Link>
              </li>
              <li>
                <a href="#modules" className="hover:text-[#2563EB]">
                  POS Modules
                </a>
              </li>
              <li>
                <a href="#cloud-qr" className="hover:text-[#2563EB]">
                  4G/5G Table &amp; Room QR
                </a>
              </li>
              <li>
                <a href="#pricing" className="hover:text-[#2563EB]">
                  Plans &amp; Licensing
                </a>
              </li>
              <li>
                <a
                  href="https://www.vayunexsolution.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#2563EB]"
                >
                  All Products Overview →
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Legal &amp; Support
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm font-medium text-slate-600">
              <li>
                <Link href="/privacy-policy/" className="hover:text-[#2563EB]">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms/" className="hover:text-[#2563EB]">
                  Terms of Service
                </Link>
              </li>
              <li>
                <a href="mailto:contact@vayunexsolution.com" className="hover:text-[#2563EB]">
                  contact@vayunexsolution.com
                </a>
              </li>
              <li className="text-xs text-slate-500 pt-1">Chandigarh / Mohali, India</li>
            </ul>
          </div>
        </div>

        {/* Giant Animated Light-Sweep Watermark */}
        <div className="mt-14 mb-8 select-none text-center">
          <div className="animate-foodnex-shimmer bg-gradient-to-r from-blue-200 via-blue-500 via-50% to-indigo-200 bg-clip-text text-[14vw] sm:text-[11vw] lg:text-[128px] font-black leading-none tracking-tight text-transparent">
            FoodNex
          </div>
          <p className="mt-2 text-xs sm:text-sm font-bold uppercase tracking-[0.42em] text-blue-500/80">
            By Vayunex Solution
          </p>
        </div>

        <div className="border-t border-blue-100/80 pt-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Vayunex Solution. All Rights Reserved.</p>
          <p>Engineered in India</p>
        </div>
      </div>

      {/* Floating Back-to-Top + Demo Quick Button */}
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-center gap-2.5">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll to top"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[#111D4A] text-white shadow-lg hover:bg-[#2563EB] transition-colors cursor-pointer"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={openFoodnexDemoModal}
          aria-label="Book Demo"
          title="Book Free Demo"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-xl shadow-blue-600/30 hover:bg-[#1D4ED8] transition-colors cursor-pointer"
        >
          <MessageCircle className="h-6 w-6" />
        </button>
      </div>
    </footer>
  );
}
