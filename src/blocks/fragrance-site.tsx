import { useLocation } from '@tanstack/react-router';
import { ArrowUpRight } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { envConfigs } from '@/config';
import { m } from '@/paraglide/messages.js';
import { getLocale, localizeHref } from '@/paraglide/runtime.js';

export function FragranceHeader() {
  const otherLocale = getLocale() === 'zh' ? 'en' : 'zh';
  const { pathname, searchStr, hash } = useLocation();
  const localizedHref = localizeHref(
    pathname + searchStr + (hash ? `#${hash}` : ''),
    { locale: otherLocale }
  );
  return (
    <header className="scent-header scent-wrap">
      <Link href="/" className="scent-brand">
        <img src={envConfigs.app_logo} alt="" width="34" height="34" />
        {envConfigs.app_name}
      </Link>
      <nav aria-label={m['fragrance.navigation']()}>
        <Link href="/shop/fragrance">{m['fragrance.browse_all']()}</Link>
        <Link href="/collections">{m['fragrance.collections']()}</Link>
        <Link href="/tools">{m['fragrance.tools']()}</Link>
        <Link href="/saved">{m['fragrance.saved']()}</Link>
        <a href={localizedHref} hrefLang={otherLocale} lang={otherLocale}>
          {otherLocale === 'zh' ? '中文' : 'English'}
        </a>
      </nav>
    </header>
  );
}

export function FragranceFooter() {
  return (
    <footer className="scent-footer scent-wrap">
      <Link href="/" className="scent-brand">
        {envConfigs.app_name}
      </Link>
      <div>
        <Link href="/blog">{m['fragrance.guides']()}</Link>
        <Link href="/about">{m['fragrance.about']()}</Link>
        <Link href="/contact">{m['fragrance.contact']()}</Link>
        <Link href="/affiliate-disclosure">{m['fragrance.disclosure']()}</Link>
        <Link href="/privacy-policy">{m['landing.footer.privacy']()}</Link>
        <Link href="/terms-of-service">{m['landing.footer.terms']()}</Link>
      </div>
    </footer>
  );
}

export function FragrancePricing() {
  return (
    <div className="scent-page">
      <FragranceHeader />
      <main className="scent-price scent-wrap">
        <h1>{m['landing.pricing.title']()}</h1>
        <p>{m['landing.pricing.description']()}</p>
        <div className="scent-price-card">
          <h2>{m['fragrance.free']()}</h2>
          <p className="scent-price-value">$0</p>
          <p>{m['fragrance.free_details']()}</p>
          <Link href="/" className="scent-button">
            {m['fragrance.explore']()} <ArrowUpRight size={17} aria-hidden />
          </Link>
        </div>
      </main>
      <FragranceFooter />
    </div>
  );
}
