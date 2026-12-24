import { createFileRoute, notFound } from '@tanstack/react-router';

import { Link as GuideLink } from '@/core/i18n/navigation';
import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragranceCards } from '@/blocks/fragrance-cards';
import { CategoryLinks, FragrancePage } from '@/blocks/fragrance-pages';

export const Route = createFileRoute('/shop/fragrance/$category')({
  loader: async ({ params }) => {
    const { products, categories } = await getFragranceCatalog();
    const category = categories.find(({ slug }) => slug === params.category);
    if (!category) throw notFound();
    const locale = getLocale();
    const categoryName = locale === 'zh' ? category.labelZh : category.label;
    return {
      locale,
      path: `/shop/fragrance/${category.slug}`,
      categories,
      category,
      products: products.filter(
        (product) => product.category === category.slug
      ),
      title: m['fragrance.category_title'](
        { category: categoryName },
        { locale }
      ),
      description:
        category.slug === 'woody'
          ? m['fragrance.woody_intro']({}, { locale })
          : m['fragrance.category_intro'](
              { category: categoryName },
              { locale }
            ),
    };
  },
  head: ({ loaderData }) =>
    loaderData
      ? fragranceHead({ ...loaderData, noIndex: !loaderData.products.length })
      : {},
  component: CategoryPage,
});

function CategoryPage() {
  const { categories, category, products, title, description } =
    Route.useLoaderData();
  return (
    <FragrancePage title={title} description={description}>
      {category.slug === 'woody' && (
        <div className="my-5 flex flex-wrap gap-4 text-sm">
          <GuideLink
            className="underline underline-offset-4"
            href="/blog/woody-sandalwood-vs-fougere-oud"
          >
            {m['seo.read.0']()}
          </GuideLink>
          <GuideLink
            className="underline underline-offset-4"
            href="/blog/perfume-blotter-test"
          >
            {m['seo.read.1']()}
          </GuideLink>
          <GuideLink
            className="underline underline-offset-4"
            href="/blog/how-to-layer-woody-perfume"
          >
            {m['seo.read.2']()}
          </GuideLink>
        </div>
      )}
      <CategoryLinks categories={categories} current={category.slug} />
      {products.length ? (
        <FragranceCards products={products} />
      ) : (
        <p className="scent-empty">{m['fragrance.category_empty']()}</p>
      )}
    </FragrancePage>
  );
}
