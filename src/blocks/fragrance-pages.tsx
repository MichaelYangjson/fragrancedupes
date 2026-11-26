import type { ReactNode } from 'react';

import { Link } from '@/core/i18n/navigation';
import { searchFragrances } from '@/lib/fragrance-catalog';
import { fragranceCollections } from '@/lib/fragrance-collections';
import type { Fragrance, FragranceCategory } from '@/lib/fragrance-fields';
import { m } from '@/paraglide/messages.js';
import { getLocale, localizeHref } from '@/paraglide/runtime.js';
import { useSavedFragrances } from '@/hooks/use-saved-fragrances';
import {
  FragranceCards,
  FragranceMerchantLink,
  SaveFragrance,
} from '@/blocks/fragrance-cards';
import { FragranceFooter, FragranceHeader } from '@/blocks/fragrance-site';

import '@/styles/fragrance.css';

export function FragrancePage({
  title,
  description,
  children,
  breadcrumb,
}: {
  title: string;
  description: string;
  children: ReactNode;
  breadcrumb?: ReactNode;
}) {
  return (
    <div className="scent-page">
      <FragranceHeader />
      <main className="scent-wrap scent-inner">
        {breadcrumb}
        <h1>{title}</h1>
        <p className="scent-lead">{description}</p>
        {children}
      </main>
      <FragranceFooter />
    </div>
  );
}

export function FragranceSearch({
  query = '',
  shop = false,
  products,
  categories = [],
}: {
  query?: string;
  shop?: boolean;
  products: readonly Fragrance[];
  categories?: FragranceCategory[];
}) {
  const results = searchFragrances(products, query);
  return (
    <FragrancePage
      title={shop ? m['fragrance.browse_all']() : m['fragrance.search_title']()}
      description={
        shop ? m['fragrance.shop_intro']() : m['fragrance.search_intro']()
      }
    >
      <form
        action={localizeHref('/search')}
        className="scent-inner-search"
        role="search"
      >
        <input
          type="search"
          name="q"
          defaultValue={query}
          maxLength={120}
          aria-label={m['fragrance.search_label']()}
          placeholder={m['fragrance.placeholder']()}
        />
        <button className="scent-button" type="submit">
          {m['fragrance.search']()}
        </button>
      </form>
      {categories.length > 0 && <CategoryLinks categories={categories} />}
      {!shop && query && (
        <h2 className="scent-result-heading">
          {m['fragrance.results']({ query }) +
            ' · ' +
            m['fragrance.result_count']({ count: results.length })}
        </h2>
      )}
      {results.length ? (
        <FragranceCards products={results} heading={query ? 'h3' : 'h2'} />
      ) : (
        <div className="scent-empty">
          <p>{m['fragrance.empty']()}</p>
          <Link className="scent-reset" href="/shop/fragrance">
            {m['fragrance.browse_all']()}
          </Link>
        </div>
      )}
    </FragrancePage>
  );
}

export function FragranceProduct({
  product,
  category,
  related,
}: {
  product: Fragrance;
  category?: FragranceCategory;
  related: Fragrance[];
}) {
  const chinese = getLocale() === 'zh';
  const categoryName = chinese ? category?.labelZh : category?.label;
  const breadcrumb = (
    <nav className="scent-breadcrumb" aria-label={m['fragrance.breadcrumb']()}>
      <Link href="/shop/fragrance">{m['fragrance.category_all']()}</Link>
      {category && (
        <>
          <span aria-hidden> / </span>
          <Link href={`/shop/fragrance/${category.slug}`}>{categoryName}</Link>
        </>
      )}
    </nav>
  );

  return (
    <FragrancePage
      title={m['fragrance.product_title']({ name: product.name })}
      description={product.house}
      breadcrumb={breadcrumb}
    >
      <div className="scent-product">
        <img
          src={product.image}
          alt={product.alternative}
          width="800"
          height="800"
        />
        <section className="scent-product-copy">
          <p className="scent-house">{m['fragrance.alternative']()}</p>
          <h2>{product.alternative}</h2>
          <p>{chinese ? product.descriptionZh : product.description}</p>
          <h3>{m['fragrance.notes']()}</h3>
          <ul className="scent-note-list">
            {(chinese ? product.notesZh : product.notes).map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          <div className="scent-product-actions">
            <FragranceMerchantLink product={product} placement="detail" />
            <SaveFragrance product={product} />
          </div>
          <p className="scent-merchant-info">
            {m['fragrance.merchant_info']()}{' '}
            <Link href="/affiliate-disclosure">
              {m['fragrance.disclosure']()}
            </Link>
          </p>
          {related[0] && (
            <Link
              className="scent-reset"
              href={`/tools?first=${product.slug}&second=${related[0].slug}`}
            >
              {m['fragrance.compare_with']({ name: related[0].alternative })}
            </Link>
          )}
        </section>
      </div>
      {related.length > 0 && (
        <section className="scent-related" aria-labelledby="related-fragrances">
          <h2 id="related-fragrances">{m['fragrance.related']()}</h2>
          <FragranceCards products={related} heading="h3" />
        </section>
      )}
    </FragrancePage>
  );
}

export function FragranceCollections({ products }: { products: Fragrance[] }) {
  return (
    <FragrancePage
      title={m['fragrance.collections']()}
      description={m['fragrance.collections_intro']()}
    >
      <FragranceCollectionCards products={products} />
    </FragrancePage>
  );
}

export function FragranceCollectionCards({
  products,
}: {
  products: Fragrance[];
}) {
  const localeIndex = getLocale() === 'zh' ? 1 : 0;
  return (
    <div className="scent-collection-grid">
      {fragranceCollections.map((collection) => {
        const featured = products.find(({ category }) =>
          collection.categories.some((id) => id === category)
        );
        if (!featured) return null;
        return (
          <Link
            className="scent-collection"
            href={`/collections/${collection.slug}`}
            key={collection.slug}
          >
            <img
              src={featured.image}
              alt=""
              width="800"
              height="800"
              loading="lazy"
            />
            <span>
              <strong>{collection.title[localeIndex]}</strong>
              {collection.text[localeIndex]}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

export function SavedFragrances({ products }: { products: Fragrance[] }) {
  const { saved } = useSavedFragrances();
  const matches = products.filter((product) => saved.includes(product.slug));
  return (
    <FragrancePage
      title={m['fragrance.saved']()}
      description={m['fragrance.saved_intro']()}
    >
      {matches.length ? (
        <FragranceCards products={matches} />
      ) : (
        <Link className="scent-button" href="/shop/fragrance">
          {m['fragrance.browse_all']()}
        </Link>
      )}
    </FragrancePage>
  );
}

export function FragranceTools({
  first,
  second,
  products,
}: {
  first: string;
  second: string;
  products: Fragrance[];
}) {
  const compared = [...new Set([first, second])]
    .map((slug) => products.find((product) => product.slug === slug))
    .filter((product) => product !== undefined);
  const chinese = getLocale() === 'zh';
  return (
    <FragrancePage
      title={m['fragrance.tools']()}
      description={m['fragrance.tools_intro']()}
    >
      {products.length === 0 ? (
        <p className="scent-empty">{m['fragrance.category_empty']()}</p>
      ) : (
        <form action={localizeHref('/tools')} className="scent-compare-fields">
          {[
            {
              name: 'first',
              value: first,
              label: m['fragrance.compare_first'](),
            },
            {
              name: 'second',
              value: second,
              label: m['fragrance.compare_second'](),
            },
          ].map(({ name, value, label }) => (
            <label key={name}>
              {label}
              <select key={value} name={name} defaultValue={value}>
                {products.map((product) => (
                  <option key={product.slug} value={product.slug}>
                    {product.alternative}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button className="scent-button" type="submit">
            {m['fragrance.tools']()}
          </button>
        </form>
      )}
      {products.length > 1 && first === second && (
        <p className="scent-lead">{m['fragrance.compare_distinct']()}</p>
      )}
      {compared.length > 0 && (
        <div className="scent-compare-results">
          <table>
            <thead>
              <tr>
                <th scope="col">{m['fragrance.comparison']()}</th>
                {compared.map((product) => (
                  <th key={product.slug} scope="col">
                    <Link href={`/product/${product.slug}`}>
                      {product.alternative}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{m['fragrance.inspiration']()}</th>
                {compared.map((product) => (
                  <td key={product.slug}>
                    {product.name} · {product.house}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">{m['fragrance.notes']()}</th>
                {compared.map((product) => (
                  <td key={product.slug}>
                    {(chinese ? product.notesZh : product.notes).join(' · ')}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">{m['fragrance.scent_profile']()}</th>
                {compared.map((product) => (
                  <td key={product.slug}>
                    {chinese ? product.descriptionZh : product.description}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </FragrancePage>
  );
}

export function FragranceDeals({ products }: { products: Fragrance[] }) {
  return (
    <FragrancePage
      title={m['fragrance.deals']()}
      description={m['fragrance.deals_intro']()}
    >
      <FragranceCards products={products} merchantLinks />
    </FragrancePage>
  );
}

export function CategoryLinks({
  categories,
  current,
}: {
  categories: FragranceCategory[];
  current?: string;
}) {
  const isChinese = getLocale() === 'zh';
  return (
    <nav
      className="scent-category-links"
      aria-label={m['fragrance.categories']()}
    >
      <Link href="/shop/fragrance" aria-current={current ? undefined : 'page'}>
        {m['fragrance.category_all']()}
      </Link>
      {categories.map(({ slug, label, labelZh }) => (
        <Link
          key={slug}
          href={`/shop/fragrance/${slug}`}
          aria-current={current === slug ? 'page' : undefined}
        >
          {isChinese ? labelZh : label}
        </Link>
      ))}
    </nav>
  );
}
