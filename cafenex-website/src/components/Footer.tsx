import Link from 'next/link';

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <img src="/brand-logo.png" alt="FoodNex" className="h-10 w-auto rounded-lg" />
            </div>
            <p className="max-w-md text-sm text-slate-600">
              Offline-first Cafe &amp; Restaurant Operating System engineered by{' '}
              <a
                href="https://www.vayunexsolution.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#111D4A] hover:underline"
              >
                Vayunex Solution Private Limited
              </a>
              . Built for speed, thermal printing, UPI payments, and live QR ordering.
            </p>
            <p className="text-xs text-slate-400">
              Powered by Vayunex Solution · Built on open-source FoodNex technology (MIT License).
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Product
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <Link href="/download/" className="hover:text-[#111D4A]">
                  Download Windows (.exe)
                </Link>
              </li>
              <li>
                <a href="#features" className="hover:text-[#111D4A]">
                  Features
                </a>
              </li>
              <li>
                <a href="#pricing" className="hover:text-[#111D4A]">
                  Pricing
                </a>
              </li>
              <li>
                <a
                  href="https://www.vayunexsolution.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#111D4A]"
                >
                  Vayunex Ecosystem
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Legal &amp; Support
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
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
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-slate-100 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Vayunex Solution Private Limited. All rights reserved.</p>
          <p>Chandigarh / Mohali, India</p>
        </div>
      </div>
    </footer>
  );
}
