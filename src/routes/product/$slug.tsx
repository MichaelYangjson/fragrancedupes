import { createFileRoute, notFound } from '@tanstack/react-router';

import { envConfigs } from '@/config';
import { getFragranceCatalog } from '@/lib/fragrance-catalog-fn';
import { fragranceHead, fragranceUrl } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragranceProduct } from '@/blocks/fragrance-pages';

export const Route = createFileRoute('/product/$slug')({
  loader: async ({ params }) => {
    const { products, categories } = await getFragranceCatalog();
    const product = products.find(({ slug }) => slug === params.slug);
    if (!product) throw notFound();
    const category = categories.find(({ slug }) => slug === product.category);
    const related = products
      .filter(
        ({ slug, category }) =>
          slug !== product.slug && category === product.category
      )
      .slice(0, 3);
    return { product, category, related, locale: getLocale() };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { product, category, locale } = loaderData;
    const path = `/product/${product.slug}`;
    const preview = fragranceHead({
      path,
      title: m['fragrance.product_meta_title'](
        {
          name: product.name,
          alternative: product.alternative,
          site: envConfigs.app_name,
        },
        { locale }
      ),
      description: m['fragrance.product_meta_description'](
        {
          name: product.name,
          alternative: product.alternative,
          notes: (locale === 'zh' ? product.notesZh : product.notes)
            .slice(0, 3)
            .join(locale === 'zh' ? '、' : ', '),
        },
        { locale }
      ),
      locale,
      image: product.image,
    });
    const crumbs = [
      {
        name: m['fragrance.category_all']({}, { locale }),
        item: fragranceUrl('/shop/fragrance', locale),
      },
      ...(category
        ? [
            {
              name: locale === 'zh' ? category.labelZh : category.label,
              item: fragranceUrl(`/shop/fragrance/${category.slug}`, locale),
            },
          ]
        : []),
      { name: product.name, item: fragranceUrl(path, locale) },
    ];
    const breadcrumb = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        ...crumb,
      })),
    };
    return {
      ...preview,
      scripts: [
        {
          type: 'application/ld+json',
          children: JSON.stringify(breadcrumb).replace(/</g, '\\u003c'),
        },
      ],
    };
  },
  component: ProductPage,
});

function ProductPage() {
  const { product, category, related } = Route.useLoaderData();
  return (
    <FragranceProduct product={product} category={category} related={related} />
  );
}
