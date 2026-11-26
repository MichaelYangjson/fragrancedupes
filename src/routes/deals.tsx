import { createFileRoute } from '@tanstack/react-router';

import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragranceDeals } from '@/blocks/fragrance-pages';

export const Route = createFileRoute('/deals')({
  loader: async () => ({
    locale: getLocale(),
    ...(await getFragranceCatalog()),
  }),
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    return fragranceHead({
      path: '/deals',
      title: m['fragrance.deals']({}, { locale }),
      description: m['fragrance.deals_intro']({}, { locale }),
      locale,
      noIndex: true,
    });
  },
  component: CatalogPage,
});

function CatalogPage() {
  const data = Route.useLoaderData();
  return <FragranceDeals products={data.products} />;
}
