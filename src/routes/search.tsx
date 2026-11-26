import { createFileRoute } from '@tanstack/react-router';

import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragranceSearch } from '@/blocks/fragrance-pages';

export const Route = createFileRoute('/search')({
  validateSearch: (search: Record<string, unknown>) => ({
    q:
      typeof search.q === 'string' || typeof search.q === 'number'
        ? String(search.q).slice(0, 120).trim()
        : '',
  }),
  loader: async () => ({
    locale: getLocale(),
    ...(await getFragranceCatalog()),
  }),
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    return fragranceHead({
      path: '/search',
      title: m['fragrance.search_title']({}, { locale }),
      description: m['fragrance.search_intro']({}, { locale }),
      locale,
      noIndex: true,
    });
  },
  component: SearchPage,
});

function SearchPage() {
  return (
    <FragranceSearch
      query={Route.useSearch().q}
      products={Route.useLoaderData().products}
    />
  );
}
