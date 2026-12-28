'use client';

import { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { BookDemoButton } from '@/components/DemoBookingModal';

export function PricingSection() {
  const [billing, setBilling] = useState<'yearly' | 'monthly'>('yearly');
  const isYearly = billing === 'yearly';

  return (
    <section id="plans" className="py-16 lg:py-24 bg-slate-50 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mx-auto text-center mb-8 flex flex-col gap-3">
          <span className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
            <Sparkles className="h-3.5 w-3.5" />
            Launch Offer — Save up to 38% on Annual Plans
          </span>
          <h2 className="text-3xl lg:text-[44px] lg:leading-[52px] font-extrabold text-[#111D4A]">
            Simple, Profit-First Pricing
          </h2>
          <p className="text-base sm:text-lg text-slate-600">
            Start with a <strong>7-Day Free Trial</strong>. Less than ₹28/day to stop staff theft,
            run offline billing, and automate QR + WhatsApp orders.
          </p>
        </div>

        {/* Monthly / Yearly Toggle — Yearly Recommended */}
        <div className="flex flex-col items-center gap-2 mb-10">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs">
            <button
              type="button"
              onClick={() => setBilling('monthly')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                !isYearly
                  ? 'bg-[#111D4A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#111D4A]'
              }`}
            >
              Monthly Billing
            </button>
            <button
              type="button"
              onClick={() => setBilling('yearly')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer ${
                isYearly
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#111D4A]'
              }`}
            >
              Yearly Billing
              <span
                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                  isYearly ? 'bg-emerald-400 text-[#0B1437]' : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                Recommended • Best Value
              </span>
            </button>
          </div>
          <p className="text-xs font-medium text-emerald-700">
            {isYearly
              ? 'Yearly saves you ₹2,000–₹5,000 + priority WhatsApp setup included!'
              : 'Tip: Switch to Yearly to save up to ₹5,000 (just ₹833/mo on Pro).'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
          {/* 7-Day Free Trial */}
          <article className="h-full bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-6">
            <div className="flex flex-col gap-4">
              <div>
                <h3 className="text-xl font-bold text-[#111D4A]">7-Day Free Trial</h3>
                <p className="text-xs text-slate-500 mt-0.5">Test everything live at your counter</p>
                <p className="text-3xl font-extrabold text-[#111D4A] mt-3">
                  ₹0 <span className="text-sm font-normal text-slate-600">/ 7 days</span>
                </p>
                <p className="text-xs font-medium text-emerald-700 mt-1">
                  Zero risk • No card required
                </p>
              </div>
              <ul className="flex flex-col gap-2 pt-3 border-t border-slate-200 text-sm text-[#111D4A]">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> Full Setup on Your PC
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> Auto-starts after Setup
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> 1 POS Terminal
                </li>
              </ul>
            </div>
            <BookDemoButton className="w-full py-2.5 px-4 rounded-[10px] border border-[#2563EB] bg-white hover:bg-[#EFF6FF] text-[#2563EB] text-center text-sm font-semibold transition-colors cursor-pointer">
              Start 7-Day Free Trial
            </BookDemoButton>
          </article>

          {/* Starter POS */}
          <article className="h-full bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-6">
            <div className="flex flex-col gap-4">
              <div>
                <h3 className="text-xl font-bold text-[#111D4A]">Starter POS</h3>
                <p className="text-xs text-slate-500 mt-0.5">Best for Tea Stalls &amp; Solo Cafes</p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-base font-semibold text-slate-400 line-through">
                    {isYearly ? '₹7,999' : '₹799'}
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                    {isYearly ? 'Save 38%' : 'Save ₹200'}
                  </span>
                </div>
                <p className="text-3xl font-extrabold text-[#111D4A] mt-0.5">
                  {isYearly ? '₹4,999' : '₹599'}{' '}
                  <span className="text-sm font-normal text-slate-600">
                    {isYearly ? '/ year' : '/ month'}
                  </span>
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {isYearly ? 'Just ₹416/month • Billed yearly' : 'Or ₹4,999/yr (Save ₹2,189)'}
                </p>
              </div>
              <ul className="flex flex-col gap-2 pt-3 border-t border-slate-200 text-sm text-[#111D4A]">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> Bina Internet Billing, GST &amp; KOT
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> KDS + Inventory + 1-Click CA Report
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> 1 Billing PC ({isYearly ? '+₹2,499/yr' : '+₹299/mo'} Extra PC)
                </li>
              </ul>
            </div>
            <BookDemoButton className="w-full py-2.5 px-4 rounded-[10px] border border-[#2563EB] bg-white hover:bg-[#EFF6FF] text-[#2563EB] text-center text-sm font-semibold transition-colors cursor-pointer">
              Choose Starter
            </BookDemoButton>
          </article>

          {/* Pro + QR + WA (BEST SELLER / RECOMMENDED) */}
          <article className="h-full bg-[#111D4A] text-white border-2 border-[#2563EB] rounded-2xl p-6 flex flex-col justify-between gap-6 shadow-xl relative">
            <div className="flex flex-col gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-xl font-bold text-white">Pro + QR + WA</h3>
                  <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-[#2563EB] text-white shrink-0">
                    Best Seller
                  </span>
                </div>
                <p className="text-xs text-blue-200 mt-0.5">Most Popular for Cafes &amp; Restaurants</p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-base font-semibold text-blue-300/70 line-through">
                    {isYearly ? '₹12,000' : '₹1,299'}
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-400 text-[#0B1437]">
                    {isYearly ? 'Save ₹2,001' : 'Save ₹300'}
                  </span>
                </div>
                <p className="text-3xl font-extrabold text-white mt-0.5">
                  {isYearly ? '₹9,999' : '₹999'}{' '}
                  <span className="text-sm font-normal text-blue-200">
                    {isYearly ? '/ year' : '/ month'}
                  </span>
                </p>
                <p className="text-xs text-emerald-300 font-medium mt-1">
                  {isYearly ? 'Only ₹833/month (Just ₹27/day!)' : 'Or ₹9,999/yr (Save ₹1,989/yr)'}
                </p>
              </div>
              <ul className="flex flex-col gap-2 pt-3 border-t border-[#23326B] text-sm text-white">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" /> Mobile QR Ordering (No Login + Anti-Fake PIN)
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" /> WhatsApp Bills &amp; Day-End Owner Summary
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" /> Waiter Call + KDS + Theft Audit Log
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" /> 1 Billing PC ({isYearly ? '+₹2,499/yr' : '+₹299/mo'} Extra PC)
                </li>
              </ul>
            </div>
            <BookDemoButton className="w-full py-3 px-4 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer">
              Book Free Live Setup
            </BookDemoButton>
          </article>

          {/* Enterprise Hotel */}
          <article className="h-full bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-6">
            <div className="flex flex-col gap-4">
              <div>
                <h3 className="text-xl font-bold text-[#111D4A]">Enterprise Hotel</h3>
                <p className="text-xs text-slate-500 mt-0.5">Hotels, Resorts &amp; Office Complexes</p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-base font-semibold text-slate-400 line-through">
                    {isYearly ? '₹19,999' : '₹1,999'}
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                    {isYearly ? 'Save ₹5,000' : 'Save ₹500'}
                  </span>
                </div>
                <p className="text-3xl font-extrabold text-[#111D4A] mt-0.5">
                  {isYearly ? '₹14,999' : '₹1,499'}{' '}
                  <span className="text-sm font-normal text-slate-600">
                    {isYearly ? '/ year' : '/ month'}
                  </span>
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {isYearly ? 'Just ₹1,249/month • Billed yearly' : 'Or ₹14,999/yr (Save ₹2,989/yr)'}
                </p>
              </div>
              <ul className="flex flex-col gap-2 pt-3 border-t border-slate-200 text-sm text-[#111D4A]">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> Hotel Room &amp; Office Cabin QR + Markup (+₹)
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> All Pro + Multi-User Phone Isolation
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> Auto Cloud Backup + Priority Support
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#2563EB] shrink-0" /> 1 Billing PC ({isYearly ? '+₹2,499/yr' : '+₹299/mo'} Extra PC)
                </li>
              </ul>
            </div>
            <BookDemoButton className="w-full py-2.5 px-4 rounded-[10px] border border-[#2563EB] bg-white hover:bg-[#EFF6FF] text-[#2563EB] text-center text-sm font-semibold transition-colors cursor-pointer">
              Request Enterprise
            </BookDemoButton>
          </article>
        </div>

        <div className="mt-10 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100/80 text-xs font-bold uppercase text-[#111D4A]">
              <tr>
                <th className="px-5 py-3.5">Module / Feature</th>
                <th className="px-4 py-3.5 text-center">7-Day Trial</th>
                <th className="px-4 py-3.5 text-center">
                  Starter ({isYearly ? '₹4,999/yr' : '₹599/mo'})
                </th>
                <th className="px-4 py-3.5 text-center">
                  Pro ({isYearly ? '₹9,999/yr' : '₹999/mo'})
                </th>
                <th className="px-4 py-3.5 text-center">
                  Enterprise ({isYearly ? '₹14,999/yr' : '₹1,499/mo'})
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              {[
                ['Bina Internet Billing, GST & Thermal KOT', 'Plan-Matched', '✓', '✓', '✓'],
                ['Instant Kitchen Alert (KDS) & Voice Callout', 'Plan-Matched', '✓', '✓', '✓'],
                ['Inventory, CA Excel Report & 1-Click Menu Setup', 'Plan-Matched', '✓', '✓', '✓'],
                ['Mobile QR Ordering (No Login + Anti-Fake PIN)', 'If Pro/Ent', '—', '✓', '✓'],
                ['Direct WhatsApp Bills & Day-End Owner Summary', 'If Pro/Ent', '—', '✓', '✓'],
                ['Auto Cloud Backup & 1-Click Restore', 'If Pro/Ent', '✓', '✓', '✓'],
                ['Hotel Rooms & Office Cabins QR + Markup (+₹)', 'If Enterprise', '—', '—', '✓'],
                ['Base Terminals (Extra PC: ₹2,499/yr or ₹299/mo)', '1 PC', '1 PC', '1 PC', '1 PC'],
              ].map(([feat, t, s, p, e]) => (
                <tr key={feat} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-medium text-[#111D4A]">{feat}</td>
                  <td className="px-4 py-3 text-center font-semibold text-[#2563EB]">{t}</td>
                  <td className="px-4 py-3 text-center">{s}</td>
                  <td className="px-4 py-3 text-center font-semibold text-[#111D4A]">{p}</td>
                  <td className="px-4 py-3 text-center">{e}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
