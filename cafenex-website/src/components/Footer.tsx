'use client';

import Link from 'next/link';
import { ArrowUp, MessageCircle } from 'lucide-react';

export function Footer() {
  return (
    <footer className="relative border-t border-slate-200 bg-gradient-to-b from-white to-slate-50 overflow-hidden">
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
              <Link href="/download/" className="font-semibold text-[#E11D48] hover:underline">
                foodnex.vayunexsolution.com/download
              </Link>
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Product</h3>
            <ul className="mt-4 space-y-2.5 text-sm font-medium text-slate-600">
              <li>
                <Link href="/download/" className="hover:text-[#111D4A]">
                  Download Windows (.exe)
                </Link>
              </li>
              <li>
                <a href="#modules" className="hover:text-[#111D4A]">
                  POS Modules
                </a>
              </li>
              <li>
                <a href="#cloud-qr" className="hover:text-[#111D4A]">
                  4G/5G Table &amp; Room QR
                </a>
              </li>
              <li>
                <a href="#pricing" className="hover:text-[#111D4A]">
                  Plans &amp; Licensing
                </a>
              </li>
              <li>
                <a
                  href="https://www.vayunexsolution.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#111D4A]"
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
                <Link href="/privacy-policy/" className="hover:text-[#111D4A]">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms/" className="hover:text-[#111D4A]">
                  Terms of Service
                </Link>
              </li>
              <li>
                <a href="mailto:contact@vayunexsolution.com" className="hover:text-[#111D4A]">
                  contact@vayunexsolution.com
                </a>
              </li>
              <li className="text-xs text-slate-500 pt-1">Chandigarh / Mohali, India</li>
            </ul>
          </div>
        </div>

        {/* Giant FoodNex By Vayunex Solution Watermark */}
        <div className="mt-14 mb-8 select-none text-center">
          <div className="bg-gradient-to-r from-indigo-200/80 via-indigo-400/75 to-violet-500/80 bg-clip-text text-[14vw] sm:text-[11vw] lg:text-[128px] font-black leading-none tracking-tight text-transparent">
            FoodNex
          </div>
          <p className="mt-2 text-xs sm:text-sm font-semibold uppercase tracking-[0.42em] text-indigo-400/90">
            By Vayunex Solution
          </p>
        </div>

        <div className="border-t border-slate-200/80 pt-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Vayunex Solution. All Rights Reserved.</p>
          <p>Engineered in India</p>
        </div>
      </div>

      {/* Floating Back-to-Top + Contact Action */}
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-center gap-2.5">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll to top"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg hover:bg-indigo-700 transition-colors"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
        <a
          href="mailto:contact@vayunexsolution.com?subject=FoodNex%20POS%20Enquiry"
          aria-label="Contact Vayunex Solution"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xl hover:bg-emerald-600 transition-colors"
        >
          <MessageCircle className="h-6 w-6" />
        </a>
      </div>
    </footer>
  );
}
