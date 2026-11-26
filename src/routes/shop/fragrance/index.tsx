import { createFileRoute } from '@tanstack/react-router';

import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragranceSearch } from '@/blocks/fragrance-pages';

export const Route = createFileRoute('/shop/fragrance/')({
  loader: async () => ({
    locale: getLocale(),
    ...(await getFragranceCatalog()),
  }),
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    return fragranceHead({
      path: '/shop/fragrance',
      title: m['fragrance.catalog_title']({}, { locale }),
      description: m['fragrance.shop_intro']({}, { locale }),
      locale,
    });
  },
  component: CatalogPage,
});

function CatalogPage() {
  const data = Route.useLoaderData();
  return (
    <FragranceSearch
      shop
      categories={data.categories}
      products={data.products}
    />
  );
}
