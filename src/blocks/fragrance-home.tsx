import { ArrowUp } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { searchFragrances } from '@/lib/fragrance-catalog';
import type { Fragrance } from '@/lib/fragrance-fields';
import { m } from '@/paraglide/messages.js';
import { getLocale, localizeHref } from '@/paraglide/runtime.js';
import { FragranceCards } from '@/blocks/fragrance-cards';
import { FragranceCollectionCards } from '@/blocks/fragrance-pages';
import { FragranceFooter, FragranceHeader } from '@/blocks/fragrance-site';

export function FragranceHome({
  query,
  products,
}: {
  query: string;
  products: Fragrance[];
}) {
  const isChinese = getLocale() === 'zh';
  const results = searchFragrances(products, query);
  const examples = [
    ...products.slice(0, 2).map(({ name }) => name),
    isChinese ? '香草' : 'Vanilla',
  ];
  const resultsHref = localizeHref('/#discover');

  return (
    <div className="scent-page scent-home">
      <FragranceHeader />
      <main>
        <section className="scent-hero" aria-labelledby="scent-title">
          <div className="scent-intro">
            <h1 id="scent-title">
              {m['fragrance.headline']()}{' '}
              <em>{m['fragrance.headline_accent']()}</em>
            </h1>
            <p className="scent-hero-description">{m['fragrance.intro']()}</p>
            <div className="scent-composer">
              <form
                className="scent-search"
                role="search"
                action={localizeHref('/search')}
                method="get"
              >
                <input
                  aria-label={m['fragrance.search_label']()}
                  placeholder={m['fragrance.placeholder']()}
                  type="search"
                  name="q"
                  key={query}
                  defaultValue={query}
                  maxLength={120}
                />
                <button
                  className="scent-submit"
                  type="submit"
                  aria-label={m['fragrance.search']()}
                >
                  <ArrowUp size={21} aria-hidden />
                </button>
              </form>
              <div className="scent-examples">
                {examples.map((example) => (
                  <a
                    key={example}
                    href={localizeHref(
                      `/search?${new URLSearchParams({ q: example })}`
                    )}
                  >
                    {example}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>

        <div className="scent-wrap">
          <section
            className="scent-discover"
            id="discover"
            aria-labelledby="scent-results"
          >
            <div className="scent-section-heading">
              <div aria-live="polite">
                <h2 id="scent-results">
                  {query
                    ? m['fragrance.results']({ query })
                    : m['fragrance.featured']()}
                </h2>
                <p>
                  {query
                    ? m['fragrance.result_count']({ count: results.length })
                    : m['fragrance.featured_description']()}
                </p>
              </div>
              {!query && (
                <Link href="/shop/fragrance" className="scent-reset">
                  {m['fragrance.browse_all']()}
                </Link>
              )}
              {query && (
                <a className="scent-reset" href={resultsHref}>
                  {m['fragrance.reset']()}
                </a>
              )}
            </div>
            {results.length ? (
              <FragranceCards
                products={query ? results : results.slice(0, 4)}
                heading="h3"
              />
            ) : (
              <p className="scent-empty">{m['fragrance.empty']()}</p>
            )}
          </section>
          <section
            className="scent-discover scent-editorial"
            aria-labelledby="scent-edits"
          >
            <div className="scent-section-heading">
              <div>
                <h2 id="scent-edits">{m['fragrance.collections']()}</h2>
                <p>{m['fragrance.collections_intro']()}</p>
              </div>
            </div>
            <FragranceCollectionCards products={products} />
          </section>
          <section className="scent-faq" aria-labelledby="scent-faq">
            <h2 id="scent-faq">{m['fragrance.faq']()}</h2>
            <div>
              <details>
                <summary>{m['fragrance.faq_dupe_question']()}</summary>
                <p>{m['fragrance.faq_dupe_answer']()}</p>
              </details>
              <details>
                <summary>{m['fragrance.faq_price_question']()}</summary>
                <p>{m['fragrance.faq_price_answer']()}</p>
              </details>
            </div>
            <Link
              className="scent-reset"
              href="/blog/how-to-choose-a-perfume-dupe"
            >
              {m['fragrance.choose_guide']()}
            </Link>
          </section>
        </div>
      </main>
      <FragranceFooter />
    </div>
  );
}
