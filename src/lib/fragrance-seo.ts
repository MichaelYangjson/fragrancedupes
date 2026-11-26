import { envConfigs } from '@/config';
import { baseLocale, locales, localizeUrl } from '@/paraglide/runtime.js';

type Locale = (typeof locales)[number];

export function fragranceUrl(path: string, locale: Locale) {
  return localizeUrl(new URL(path, envConfigs.app_url), { locale }).href;
}

export function fragranceHead({
  path,
  title,
  description,
  locale,
  image = '/imgs/fragrance-hero.webp',
  noIndex = false,
}: {
  path: string;
  title: string;
  description: string;
  locale: Locale;
  image?: string;
  noIndex?: boolean;
}) {
  const canonical = fragranceUrl(path, locale);
  return {
    meta: [
      { title },
      { name: 'description', content: description },
      ...(noIndex ? [{ name: 'robots', content: 'noindex' }] : []),
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: envConfigs.app_name },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: canonical },
      {
        property: 'og:image',
        content: new URL(image, envConfigs.app_url).href,
      },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    links: noIndex
      ? []
      : [
          { rel: 'canonical', href: canonical },
          ...locales.map((loc) => ({
            rel: 'alternate',
            hrefLang: loc,
            href: fragranceUrl(path, loc),
          })),
          {
            rel: 'alternate',
            hrefLang: 'x-default',
            href: fragranceUrl(path, baseLocale),
          },
        ],
  };
}
