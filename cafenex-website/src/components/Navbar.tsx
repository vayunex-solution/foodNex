'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, Download, Menu, X } from 'lucide-react';
import { BookDemoButton, openFoodnexDemoModal } from '@/components/DemoBookingModal';

const NAV_LINKS = [
  { href: '#pos-modules', label: 'POS Modules' },
  { href: '#qr-spotlight', label: 'Tables & Rooms QR' },
  { href: '#outlet-types', label: 'Outlet Types' },
  { href: '#plans', label: 'Plans' },
  { href: '#faq', label: 'FAQ' },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      {/* 1. TOP ANNOUNCEMENT BAR */}
      <div className="bg-[#0B1437] text-white border-b border-[#23326B] px-3 py-2">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-2 text-center">
          <span className="px-2 py-0.5 rounded-full bg-[#2563EB] text-white font-mono text-[11px] font-medium">
            v3.14.13
          </span>
          <p className="text-xs sm:text-[13px] font-medium text-white">
            FoodNex v3.14.13 · Offline-First POS + Anti-Fake QR Security + WhatsApp Auto-Fill
          </p>
        </div>
      </div>

      {/* 1B. STICKY NAVBAR */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 min-w-0 shrink-0">
            <img
              src="/brand-logo.png"
              alt="FoodNex — By Vayunex Solution"
              className="h-8 sm:h-10 w-auto rounded-md"
            />
          </Link>

          <nav
            aria-label="Primary Navigation"
            className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-slate-50 border border-slate-200"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="px-3.5 py-1.5 rounded-full text-[13px] font-semibold text-slate-600 hover:text-[#111D4A] hover:bg-white transition-colors"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <BookDemoButton className="hidden sm:inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] border border-[#2563EB] bg-white hover:bg-[#EFF6FF] text-[#2563EB] text-[13px] font-semibold transition-colors cursor-pointer">
              Book Free Demo
            </BookDemoButton>

            <a
              href="https://wa.me/918950026466?text=Hi%20FoodNex%20Team%2C%20I%20want%20to%20book%20a%2010-Min%20Free%20Live%20Setup%20for%20my%20restaurant."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-[13px] font-semibold transition-colors"
            >
              <CalendarCheck className="h-4 w-4" />
              <span>Book 10-Min Free Live Setup</span>
            </a>

            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="lg:hidden inline-flex items-center justify-center rounded-[10px] border border-slate-200 bg-white p-2 text-[#111D4A] hover:bg-slate-50"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2 shadow-lg">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="block rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[#111D4A] hover:bg-[#EFF6FF] hover:text-[#2563EB]"
              >
                {item.label}
              </a>
            ))}
            <div className="pt-2 grid grid-cols-2 gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  openFoodnexDemoModal();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2563EB] bg-[#EFF6FF] py-2.5 text-xs font-bold text-[#2563EB]"
              >
                <CalendarCheck className="h-4 w-4" />
                Book Demo
              </button>
              <a
                href="https://wa.me/918950026466?text=Hi%20FoodNex%20Team%2C%20I%20want%20to%20book%20a%2010-Min%20Free%20Live%20Setup%20for%20my%20restaurant."
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileOpen(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white"
              >
                <CalendarCheck className="h-4 w-4" />
                Free Live Setup
              </a>
            </div>
          </div>
        )}
      </header>
    </>
  );
}
