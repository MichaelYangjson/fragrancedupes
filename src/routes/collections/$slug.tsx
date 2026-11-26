import { createFileRoute, notFound } from '@tanstack/react-router';

import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceCollections } from '@/lib/fragrance-collections';
import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragranceCards } from '@/blocks/fragrance-cards';
import { FragrancePage } from '@/blocks/fragrance-pages';

export const Route = createFileRoute('/collections/$slug')({
  loader: async ({ params }) => {
    const collection = fragranceCollections.find(
      ({ slug }) => slug === params.slug
    );
    if (!collection) throw notFound();
    const locale = getLocale();
    const index = locale === 'zh' ? 1 : 0;
    return {
      locale,
      path: `/collections/${collection.slug}`,
      products: (await getFragranceCatalog()).products.filter(({ category }) =>
        collection.categories.some((id) => id === category)
      ),
      title: collection.title[index],
      description: collection.text[index],
    };
  },
  head: ({ loaderData }) =>
    loaderData
      ? fragranceHead({ ...loaderData, noIndex: !loaderData.products.length })
      : {},
  component: CollectionPage,
});

function CollectionPage() {
  const { products, title, description } = Route.useLoaderData();
  return (
    <FragrancePage title={title} description={description}>
      {products.length ? (
        <FragranceCards products={products} />
      ) : (
        <p className="scent-empty">{m['fragrance.category_empty']()}</p>
      )}
    </FragrancePage>
  );
}
