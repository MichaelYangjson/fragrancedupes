import { createFileRoute } from '@tanstack/react-router';

import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { SavedFragrances } from '@/blocks/fragrance-pages';

export const Route = createFileRoute('/saved')({
  loader: async () => ({
    locale: getLocale(),
    ...(await getFragranceCatalog()),
  }),
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    return fragranceHead({
      path: '/saved',
      title: m['fragrance.saved']({}, { locale }),
      description: m['fragrance.saved_intro']({}, { locale }),
      locale,
      noIndex: true,
    });
  },
  component: CatalogPage,
});

function CatalogPage() {
  const data = Route.useLoaderData();
  return <SavedFragrances products={data.products} />;
}
