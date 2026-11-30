import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://foodnex.vayunexsolution.com';
  const lastModified = new Date();
  return [
    { url: `${baseUrl}/`, lastModified, changeFrequency: 'weekly', priority: 1.0 },
    { url: `${baseUrl}/download/`, lastModified, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${baseUrl}/privacy-policy/`, lastModified, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${baseUrl}/terms/`, lastModified, changeFrequency: 'monthly', priority: 0.4 },
  ];
}
