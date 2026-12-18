'use client';

import Link from 'next/link';
import { ArrowUp, CalendarCheck, MessageCircle } from 'lucide-react';
import { openFoodnexDemoModal } from '@/components/DemoBookingModal';

export function Footer() {
  return (
    <footer className="bg-[#0B1437] text-white border-t border-[#23326B] pt-16 pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 pb-14 border-b border-[#23326B]">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <img src="/logo.png" alt="FoodNex" className="h-9 w-9 rounded-lg bg-white p-1" />
              <span className="text-xl font-bold text-white">FoodNex</span>
            </div>
            <p className="text-[13px] leading-5 text-slate-400">
              Offline-first Restaurant, Cafe, and Hotel Room-Service Operating System engineered by
              Vayunex Solution.
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            <h3 className="text-[13px] font-semibold text-white uppercase tracking-wide">
              Product
            </h3>
            <a
              href="#pos-modules"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              POS &amp; Thermal Billing
            </a>
            <a
              href="#qr-spotlight"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              Mobile QR (Tables &amp; Rooms)
            </a>
            <a
              href="#pos-modules"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              1-Click Menu Setup
            </a>
            <a
              href="#plans"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              Licensing &amp; Plans
            </a>
          </div>

          <div className="flex flex-col gap-2.5">
            <h3 className="text-[13px] font-semibold text-white uppercase tracking-wide">
              Outlet Formats
            </h3>
            <a
              href="#outlet-types"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              Dine-In Restaurants
            </a>
            <a
              href="#outlet-types"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              Hotels &amp; Guest Rooms
            </a>
            <a
              href="#outlet-types"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              Cafes &amp; Bakeries
            </a>
            <a
              href="#outlet-types"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              Cloud Kitchens &amp; Chains
            </a>
          </div>

          <div className="flex flex-col gap-2.5">
            <h3 className="text-[13px] font-semibold text-white uppercase tracking-wide">
              Legal &amp; Support
            </h3>
            <a
              href="mailto:contact@vayunexsolution.com"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              contact@vayunexsolution.com
            </a>
            <p className="text-[13px] text-slate-400">Chandigarh / Mohali, India</p>
            <Link
              href="/privacy-policy/"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms/"
              className="text-[13px] text-slate-400 hover:text-white transition-colors"
            >
              Terms of Service
            </Link>
            <Link
              href="/download/"
              className="text-[13px] text-blue-200 hover:text-white transition-colors font-medium"
            >
              Windows Setup (.exe)
            </Link>
          </div>
        </div>

        {/* Giant Centered Shimmer Wordmark */}
        <div className="py-12 flex flex-col items-center justify-center text-center select-none overflow-hidden">
          <div
            className="tracking-tight wordmark-shimmer"
            style={{ fontSize: 'clamp(3.25rem, 10vw, 7.5rem)', lineHeight: 1.05, fontWeight: 800 }}
          >
            FoodNex
          </div>
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.35em] mt-3">
            BY VAYUNEX SOLUTION
          </p>
        </div>

        <div className="pt-6 border-t border-[#23326B] flex flex-col sm:flex-row items-center justify-between gap-3 text-center">
          <p className="text-[13px] text-slate-400">© 2026 Vayunex Solution. All Rights Reserved.</p>
          <p className="text-[13px] text-slate-400">Engineered in India</p>
        </div>
      </div>

      {/* FLOATING BOTTOM-RIGHT WHATSAPP + BOOK DEMO + BACK-TO-TOP */}
      <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2">
        <a
          href="https://wa.me/918307271155?text=Hi%20Vayunex%20Team%2C%20I%20want%20a%20live%20demo%20%26%2010-Min%20Free%20Setup%20for%20FoodNex%20POS."
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg text-[13px] font-semibold transition-colors"
        >
          <MessageCircle className="h-4 w-4" />
          <span>WhatsApp</span>
        </a>
        <button
          type="button"
          onClick={openFoodnexDemoModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-lg text-[13px] font-semibold transition-colors cursor-pointer"
        >
          <CalendarCheck className="h-4 w-4" />
          <span>Book Demo</span>
        </button>
        <a
          href="#top"
          aria-label="Back to top"
          className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#111D4A] hover:bg-[#2563EB] text-white border border-[#23326B] shadow-lg transition-colors"
        >
          <ArrowUp className="h-5 w-5" />
        </a>
      </div>
    </footer>
  );
}
