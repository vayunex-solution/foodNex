'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Send, X } from 'lucide-react';

const DEMO_API_URL = 'https://foodnex-adminx.vayunexsolution.com/api/public/demo-request';

export function openFoodnexDemoModal() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('open-foodnex-demo'));
  }
}

export function BookDemoButton({
  className = '',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button type="button" onClick={openFoodnexDemoModal} className={className}>
      {children}
    </button>
  );
}

export function DemoBookingModal() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [outletType, setOutletType] = useState('Cafe / Bakery');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onOpen = () => {
      setSubmitted(false);
      setError('');
      setOpen(true);
    };
    window.addEventListener('open-foodnex-demo', onOpen);
    return () => window.removeEventListener('open-foodnex-demo', onOpen);
  }, []);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(DEMO_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          business_name: businessName,
          phone,
          city,
          outlet_type: outletType,
          message,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit request');
      }
      setSubmitted(true);
      setName('');
      setBusinessName('');
      setPhone('');
      setCity('');
      setMessage('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-3xl border border-blue-100 bg-white p-6 sm:p-8 shadow-2xl">
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close modal"
          className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-5 w-5" />
        </button>

        {submitted ? (
          <div className="py-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h3 className="text-2xl font-extrabold text-[#111D4A]">Demo Request Received!</h3>
            <p className="text-sm text-slate-600 max-w-sm mx-auto">
              Thank you! Your enquiry has been sent to our team at{' '}
              <strong className="text-[#111D4A]">yashkr4748@gmail.com</strong>. We will call or
              WhatsApp you shortly.
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-xl bg-[#2563EB] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#1D4ED8]"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <span className="inline-block rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#2563EB]">
                Live Guided Walkthrough
              </span>
              <h3 className="mt-2 text-2xl font-extrabold text-[#111D4A]">
                Book Your Free FoodNex Demo
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Share your outlet details — our team will contact you with a live setup &amp; demo.
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Your Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Phone / WhatsApp *
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. +91 98765 43210"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Restaurant / Cafe Name *
                </label>
                <input
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. The Royal Food"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">City</label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Chandigarh"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Outlet Type</label>
              <select
                value={outletType}
                onChange={(e) => setOutletType(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
              >
                <option>Cafe / Bakery</option>
                <option>Dine-In Restaurant</option>
                <option>Hotel &amp; Room Service</option>
                <option>QSR / Fast Food</option>
                <option>Cloud Kitchen</option>
                <option>Multi-Outlet Chain</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Requirements / Message (Optional)
              </label>
              <textarea
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tables, Rooms QR, Thermal printer, WhatsApp billing..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-[#2563EB]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/20 hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors"
            >
              <Send className="h-4 w-4" />
              {submitting ? 'Sending Request...' : 'Submit Demo Request'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
