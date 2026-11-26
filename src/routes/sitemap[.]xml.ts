import { createFileRoute } from '@tanstack/react-router';

import { fragranceCollections } from '@/lib/fragrance-collections';
import { fragranceUrl } from '@/lib/fragrance-seo';
import { baseLocale, locales } from '@/paraglide/runtime.js';
import { getLocalPosts, mergePosts } from '@/content/posts';

const STATIC_PATHS = [
  '/',
  '/shop/fragrance',
  '/collections',
  '/tools',
  '/about',
  '/contact',
  '/affiliate-disclosure',
  '/blog',
  '/privacy-policy',
  '/terms-of-service',
];

type Entry = { path: string; lastModified?: string };

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function entryXml({ path, lastModified }: Entry) {
  const alternates = [
    ...locales.map((locale) => [locale, fragranceUrl(path, locale)]),
    ['x-default', fragranceUrl(path, baseLocale)],
  ]
    .map(
      ([locale, url]) =>
        `    <xhtml:link rel="alternate" hreflang="${locale}" href="${escapeXml(url)}"/>`
    )
    .join('\n');

  return locales.map((locale) =>
    [
      '  <url>',
      `    <loc>${escapeXml(fragranceUrl(path, locale))}</loc>`,
      alternates,
      lastModified ? `    <lastmod>${lastModified}</lastmod>` : null,
      '  </url>',
    ]
      .filter(Boolean)
      .join('\n')
  );
}

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: async () => {
        const entries: Entry[] = STATIC_PATHS.map((path) => ({ path }));
        const { listFragranceCatalog } =
          await import('@/modules/fragrance-catalog/service');
        const { products, categories } = await listFragranceCatalog();
        const populated = new Set(products.map(({ category }) => category));

        for (const { slug } of products)
          entries.push({ path: `/product/${slug}` });
        for (const { slug } of categories) {
          if (populated.has(slug))
            entries.push({ path: `/shop/fragrance/${slug}` });
        }
        for (const collection of fragranceCollections) {
          if (collection.categories.some((slug) => populated.has(slug))) {
            entries.push({ path: `/collections/${collection.slug}` });
          }
        }

        const { listPublishedArticles } =
          await import('@/modules/posts/service');
        const rows = await listPublishedArticles().catch(() => []);
        const posts = mergePosts(
          rows.map((row) => ({
            slug: row.slug,
            title: row.title || row.slug,
            description: row.description || '',
            createdAt: new Date(row.createdAt).toISOString(),
            source: 'db' as const,
          })),
          getLocalPosts(baseLocale)
        );
        for (const post of posts) {
          entries.push({
            path: `/blog/${encodeURIComponent(post.slug)}`,
            lastModified: post.createdAt,
          });
        }

        const xml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
          ...entries.flatMap(entryXml),
          '</urlset>',
          '',
        ].join('\n');

        return new Response(xml, {
          headers: { 'Content-Type': 'application/xml' },
        });
      },
    },
  },
});
