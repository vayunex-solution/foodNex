'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Loader2, Lock } from 'lucide-react';

const GOOGLE_CLIENT_ID =
  '565079561662-54e962cufjo8q7qvubq309i67450td8k.apps.googleusercontent.com';
const TRACK_ENDPOINT = 'https://foodnex-adminx.vayunexsolution.com/api/public/download-track';
const EXE_PATH = '/downloads/foodnex-3.14.12-win-x64.exe';

export function DownloadGate() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [city, setCity] = useState('');
  const [googleVerified, setGoogleVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const handleGoogleCredential = useCallback((credential: string) => {
    try {
      const parts = credential.split('.');
      if (parts.length < 2) return;
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const jsonStr = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
          .join(''),
      );
      const payload = JSON.parse(jsonStr) as { name?: string; email?: string };
      if (payload.name) setName((prev) => prev || String(payload.name).trim());
      if (payload.email) setEmail(String(payload.email).trim().toLowerCase());
      setGoogleVerified(true);
      setError(null);
    } catch {
      // Ignore malformed token
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initGsi = () => {
      const win = window as unknown as {
        google?: {
          accounts?: {
            id?: {
              initialize: (cfg: { client_id: string; callback: (r: { credential: string }) => void }) => void;
              renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
            };
          };
        };
      };
      const gsi = win.google?.accounts?.id;
      if (!gsi || !googleBtnRef.current) return;
      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (res) => {
          if (res?.credential) handleGoogleCredential(res.credential);
        },
      });
      googleBtnRef.current.innerHTML = '';
      gsi.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        width: 300,
      });
    };

    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      initGsi();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.head.appendChild(script);
  }, [handleGoogleCredential]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanBiz = businessName.trim();
    if (!cleanName || !cleanPhone || cleanPhone.replace(/\D/g, '').length < 10 || !cleanBiz) {
      setError('Please enter your Name, Restaurant/Cafe Name, and 10-digit WhatsApp/Phone number.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(TRACK_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: email.trim(),
          phone: cleanPhone,
          business_name: cleanBiz,
          city: city.trim(),
          google_verified: googleVerified,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not verify details. Please try again.');
        return;
      }
      setUnlocked(true);
      const a = document.createElement('a');
      a.href = EXE_PATH;
      a.download = 'foodnex-3.14.12-win-x64.exe';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      setError('Network error connecting to FoodNex server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (unlocked) {
    return (
      <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/30 p-5 space-y-4">
        <div className="flex items-center gap-2 text-emerald-200 font-bold text-base">
          <CheckCircle2 className="h-5 w-5 text-emerald-300" />
          Download Unlocked! Your 7-Day Free Trial starts after Setup.
        </div>
        <a
          href={EXE_PATH}
          download
          className="inline-flex items-center gap-2.5 rounded-xl bg-white px-6 py-4 text-base font-bold text-[#111D4A] shadow-lg hover:bg-blue-50 transition-colors"
        >
          <Download className="h-5 w-5" />
          Download foodnex-3.14.12-win-x64.exe (~130 MB)
        </a>
        <p className="text-xs text-blue-200">
          If download didn&apos;t start automatically, click the button above.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl bg-white p-5 sm:p-6 text-slate-900 shadow-xl space-y-4 max-w-xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-extrabold text-[#111D4A]">
            <Lock className="h-4 w-4 text-[#2563EB]" />
            Verify Details to Download FoodNex (.exe)
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Includes automatic <strong>7-Day Free Trial</strong> upon setup.
          </p>
        </div>
      </div>

      <div className="flex flex-col items-center gap-1.5 rounded-xl bg-blue-50/60 border border-blue-100 p-3">
        <div ref={googleBtnRef} className="min-h-[40px]" />
        {googleVerified && email ? (
          <span className="text-xs font-semibold text-emerald-700">
            ✓ Google verified: {email}
          </span>
        ) : (
          <span className="text-[11px] text-slate-500">
            Continue with Google for instant email verification (or fill below)
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your Full Name *"
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#2563EB] focus:outline-none"
        />
        <input
          type="tel"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="WhatsApp / Mobile Number *"
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#2563EB] focus:outline-none"
        />
        <input
          type="text"
          required
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder="Restaurant / Cafe Name *"
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#2563EB] focus:outline-none"
        />
        <input
          type="text"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="City"
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#2563EB] focus:outline-none"
        />
      </div>
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Email / Gmail (optional)"
        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#2563EB] focus:outline-none"
      />

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-3.5 text-sm font-bold text-white shadow-md hover:bg-[#1D4ED8] disabled:opacity-60"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Unlocking Download...
          </>
        ) : (
          <>
            <Download className="h-4 w-4" /> Verify &amp; Download Windows Setup (.exe)
          </>
        )}
      </button>
    </form>
  );
}
