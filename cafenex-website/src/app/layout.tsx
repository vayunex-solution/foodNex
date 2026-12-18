import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
});

const SITE_URL = 'https://foodnex.vayunexsolution.com';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'FoodNex POS — Smart Restaurant & Cafe POS Software | By Vayunex Solution',
    template: '%s | FoodNex by Vayunex Solution',
  },
  description:
    'FoodNex is an offline-first Restaurant & Hotel POS Software by Vayunex Solution. Built for Indian & global cafes, restaurants & hotels with Bina Internet Billing, Thermal Printing, Dynamic UPI QR, Mobile Table & Room QR Ordering, 1-Click Menu Setup, Instant Kitchen Alert, and Direct WhatsApp Billing.',
  keywords: [
    'FoodNex',
    'FoodNex POS',
    'restaurant POS software India',
    'cafe billing software Windows',
    'hotel room service QR ordering',
    'offline restaurant billing software',
    'QR code menu ordering system 4G 5G',
    'thermal receipt printer POS software',
    'UPI dynamic QR POS',
    'WhatsApp bill software for restaurant',
    'AI menu import POS',
    'Vayunex Solution',
  ],
  authors: [{ name: 'Vayunex Solution Private Limited', url: 'https://www.vayunexsolution.com' }],
  creator: 'Vayunex Solution Private Limited',
  publisher: 'Vayunex Solution Private Limited',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: SITE_URL,
    siteName: 'FoodNex POS',
    title: 'FoodNex — Smart Restaurant & Cafe Operating System | By Vayunex Solution',
    description:
      'Bina Internet Windows POS with Thermal Printing, Dynamic UPI QR, Mobile Table & Room QR Ordering, 1-Click Menu Setup, Instant Kitchen Alert & Direct WhatsApp Billing.',
    images: [{ url: '/icon-512.png', width: 512, height: 512, alt: 'FoodNex POS Logo' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FoodNex POS — By Vayunex Solution',
    description:
      'Offline-first Restaurant POS for Windows with Thermal Printing, UPI QR, Live Cloud QR Table & Room Ordering & WhatsApp Billing.',
    images: ['/icon-512.png'],
  },
  icons: {
    icon: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const schemaGraph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'Vayunex Solution Private Limited',
        url: 'https://www.vayunexsolution.com',
        email: 'contact@vayunexsolution.com',
        logo: `${SITE_URL}/icon-512.png`,
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Chandigarh / Mohali',
          addressCountry: 'IN',
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: 'FoodNex POS by Vayunex Solution',
        publisher: { '@id': `${SITE_URL}/#organization` },
      },
      {
        '@type': 'SoftwareApplication',
        name: 'FoodNex POS',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Windows 10, Windows 11 (64-bit)',
        softwareVersion: '3.14.13',
        description:
          'Bina Internet restaurant, cafe, and hotel room-service POS with thermal printing, dynamic UPI QR, Mobile QR ordering, 1-click menu setup, Instant Kitchen Alert, and direct WhatsApp billing.',
        author: { '@id': `${SITE_URL}/#organization` },
        downloadUrl: `${SITE_URL}/download/`,
        featureList: [
          'Bina Internet counter billing & GST reports',
          '58mm & 80mm thermal printing and KOT',
          'Mobile QR Table & Hotel Room Ordering with category markup',
          '1-Click Menu Setup from PDF or Photos',
          'Dynamic UPI QR payment generation',
          'Instant Kitchen Alert (KDS) and counter voice alerts',
          'Direct WhatsApp bill delivery',
          'Inventory and staff attendance tracking',
        ],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
          description: 'Free trial installer available for Windows 10/11',
        },
      },
    ],
  };

  return (
    <html lang="en">
      <body className={`${jakarta.className} bg-white text-slate-900 antialiased`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaGraph) }}
        />
        {children}
      </body>
    </html>
  );
}
