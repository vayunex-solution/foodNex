import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

const SITE_URL = 'https://foodnex.vayunexsolution.com';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'FoodNex POS — Offline-First Cafe & Restaurant POS Software | Vayunex Solution',
    template: '%s | FoodNex POS by Vayunex Solution',
  },
  description:
    'FoodNex is an offline-first Windows POS & Restaurant Management Software by Vayunex Solution. Features thermal ESC/POS printing, dynamic UPI QR, live 4G/5G QR table ordering, KDS, staff attendance, and WhatsApp billing.',
  keywords: [
    'FoodNex POS',
    'restaurant POS software India',
    'cafe billing software Windows',
    'offline POS software',
    'thermal receipt printer POS',
    'UPI QR POS billing',
    'QR table ordering system',
    'Vayunex Solution',
  ],
  authors: [{ name: 'Vayunex Solution Private Limited', url: 'https://www.vayunexsolution.com' }],
  creator: 'Vayunex Solution Private Limited',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: SITE_URL,
    siteName: 'FoodNex POS',
    title: 'FoodNex POS — Smart Cafe & Restaurant Billing Software',
    description:
      'Fast offline-first Windows POS with thermal printing, UPI Dynamic QR, live Cloud QR table ordering, KDS, WhatsApp receipts & staff attendance.',
    images: [{ url: '/icon-512.png', width: 512, height: 512, alt: 'FoodNex POS Logo' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FoodNex POS by Vayunex Solution',
    description:
      'Offline-first Cafe & Restaurant POS for Windows with Thermal Printing, UPI QR, Live Cloud QR Menu & WhatsApp Billing.',
    images: ['/icon-512.png'],
  },
  icons: {
    icon: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'FoodNex POS',
    operatingSystem: 'Windows 10, Windows 11 (64-bit)',
    applicationCategory: 'BusinessApplication',
    softwareVersion: '3.14.12',
    author: {
      '@type': 'Organization',
      name: 'Vayunex Solution Private Limited',
      url: 'https://www.vayunexsolution.com',
    },
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'INR',
    },
  };

  return (
    <html lang="en">
      <body className={`${inter.className} bg-slate-50 text-slate-900 antialiased`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
      </body>
    </html>
  );
}
