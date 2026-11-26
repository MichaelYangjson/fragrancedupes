import { createFileRoute } from '@tanstack/react-router';

import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragranceTools } from '@/blocks/fragrance-pages';

export const Route = createFileRoute('/tools')({
  validateSearch: (search: Record<string, unknown>) => ({
    first: typeof search.first === 'string' ? search.first : undefined,
    second: typeof search.second === 'string' ? search.second : undefined,
  }),
  loader: async () => ({
    locale: getLocale(),
    ...(await getFragranceCatalog()),
  }),
  head: ({ loaderData }) => {
    const locale = loaderData?.locale ?? 'en';
    return fragranceHead({
      path: '/tools',
      title: m['fragrance.tools']({}, { locale }),
      description: m['fragrance.tools_intro']({}, { locale }),
      locale,
    });
  },
  component: ToolsPage,
});

function ToolsPage() {
  const { first, second } = Route.useSearch();
  const { products } = Route.useLoaderData();
  const selectedFirst =
    products.find(({ slug }) => slug === first)?.slug ??
    products[0]?.slug ??
    '';
  const selectedSecond =
    products.find(({ slug }) => slug === second)?.slug ??
    products[1]?.slug ??
    selectedFirst;
  return (
    <FragranceTools
      products={products}
      first={selectedFirst}
      second={selectedSecond}
    />
  );
}
