import { createFileRoute, Outlet } from '@tanstack/react-router';
import { MDXProvider } from '@mdx-js/react';

import { FragranceFooter, FragranceHeader } from '@/blocks/fragrance-site';

import '@/styles/fragrance.css';

import { mdxComponents } from '@/components/mdx-components';

export const Route = createFileRoute('/(pages)')({
  component: PagesLayout,
});

function PagesLayout() {
  return (
    <div className="scent-page">
      <FragranceHeader />
      <main className="scent-wrap scent-inner scent-static">
        <MDXProvider components={mdxComponents}>
          <Outlet />
        </MDXProvider>
      </main>
      <FragranceFooter />
    </div>
  );
}
