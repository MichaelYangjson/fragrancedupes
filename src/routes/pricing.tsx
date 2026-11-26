import { createFileRoute } from '@tanstack/react-router';

import { fragranceHead } from '@/lib/fragrance-seo';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { FragrancePricing } from '@/blocks/fragrance-site';

import '@/styles/fragrance.css';

export const Route = createFileRoute('/pricing')({
  loader: () => {
    const locale = getLocale();
    return {
      locale,
      title: m['landing.pricing.title']({}, { locale }),
      description: m['landing.pricing.description']({}, { locale }),
    };
  },
  head: ({ loaderData }) =>
    loaderData
      ? fragranceHead({ ...loaderData, path: '/pricing', noIndex: true })
      : {},
  component: FragrancePricing,
});
