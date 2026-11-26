import { ArrowUpRight, Bookmark } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import type { Fragrance } from '@/lib/fragrance-fields';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { useSavedFragrances } from '@/hooks/use-saved-fragrances';

export function SaveFragrance({ product }: { product: Fragrance }) {
  const { saved, toggle, ready } = useSavedFragrances();
  const selected = saved.includes(product.slug);
  return (
    <button
      className="scent-save"
      type="button"
      disabled={!ready}
      aria-pressed={selected}
      aria-label={m['fragrance.save_product']({ name: product.alternative })}
      onClick={() => toggle(product.slug)}
    >
      <Bookmark
        size={18}
        fill={selected ? 'currentColor' : 'none'}
        aria-hidden
      />
    </button>
  );
}

export function FragranceMerchantLink({
  product,
  placement,
}: {
  product: Fragrance;
  placement: 'detail' | 'deals';
}) {
  const retailer = new URL(product.url).hostname.replace(/^www\./, '');
  return (
    <a
      className={placement === 'detail' ? 'scent-button' : undefined}
      href={product.url}
      onClick={() => {
        const analytics = window as Window & {
          gtag?: (
            command: string,
            event: string,
            params: Record<string, string>
          ) => void;
        };
        analytics.gtag?.('event', 'fragrance_merchant_click', {
          fragrance_slug: product.slug,
          merchant_host: retailer,
          placement,
        });
      }}
    >
      {m['fragrance.view_merchant']({ retailer })}
      <ArrowUpRight size={17} aria-hidden />
    </a>
  );
}

export function FragranceCards({
  products,
  merchantLinks = false,
  heading = 'h2',
}: {
  products: readonly Fragrance[];
  merchantLinks?: boolean;
  heading?: 'h2' | 'h3';
}) {
  const isChinese = getLocale() === 'zh';
  const Heading = heading;
  return (
    <ul className="scent-grid">
      {products.map((product) => (
        <li key={product.slug} className="scent-card">
          <div className="scent-card-image">
            <Link
              href={`/product/${product.slug}`}
              tabIndex={-1}
              aria-hidden="true"
            >
              <img
                src={product.image}
                alt=""
                width="800"
                height="800"
                loading="lazy"
              />
            </Link>
            <SaveFragrance product={product} />
          </div>
          <div className="scent-card-body">
            <p className="scent-house">{product.house}</p>
            <Heading className="scent-card-title">
              <Link href={`/product/${product.slug}`}>{product.name}</Link>
            </Heading>
            <p className="scent-notes">
              {(isChinese ? product.notesZh : product.notes).join(' · ')}
            </p>
            <div className="scent-match">
              <p>{m['fragrance.alternative']()}</p>
              {merchantLinks ? (
                <>
                  <p>{product.alternative}</p>
                  <FragranceMerchantLink product={product} placement="deals" />
                </>
              ) : (
                <Link href={`/product/${product.slug}`}>
                  {product.alternative}
                </Link>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
