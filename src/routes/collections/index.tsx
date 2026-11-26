import { createFileRoute } from '@tanstack/react-router';

import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragranceCollections } from '@/blocks/fragrance-pages';

export const Route = createFileRoute('/collections/')({
  loader: async () => ({
    locale: getLocale(),
    ...(await getFragranceCatalog()),
  }),
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    return fragranceHead({
      path: '/collections',
      title: m['fragrance.collections']({}, { locale }),
      description: m['fragrance.collections_intro']({}, { locale }),
      locale,
    });
  },
  component: CatalogPage,
});

function CatalogPage() {
  const data = Route.useLoaderData();
  return <FragranceCollections products={data.products} />;
}
