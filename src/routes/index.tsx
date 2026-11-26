import { createFileRoute } from '@tanstack/react-router';

import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragranceHome } from '@/blocks/fragrance-home';

import '@/styles/fragrance.css';

function HomePage() {
  const { q = '' } = Route.useSearch();
  return <FragranceHome query={q} products={Route.useLoaderData().products} />;
}

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>) => ({
    q:
      typeof search.q === 'string' || typeof search.q === 'number'
        ? String(search.q).slice(0, 120).trim() || undefined
        : undefined,
  }),
  loader: async () => ({
    locale: getLocale(),
    ...(await getFragranceCatalog()),
  }),
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    return fragranceHead({
      path: '/',
      title: m['common.metadata.title']({}, { locale }),
      description: m['common.metadata.description']({}, { locale }),
      locale,
    });
  },
  component: HomePage,
});
