import { createFileRoute } from '@tanstack/react-router';
import {
  authenticateAdmin,
  checkSessionOrigin,
  requirePermission,
} from '@/server/admin/auth';
import { adminErrorResponse, readAdminJson } from '@/server/admin/execute';
import { AdminError } from '@/server/admin/types';

import {
  applyFragranceChange,
  listFragranceCatalog,
} from '@/modules/fragrance-catalog/service';
import { fragranceAdminAction } from '@/lib/fragrance-fields';
import { respData } from '@/lib/resp';

const headers = { 'Cache-Control': 'private, no-store' };

async function handle(request: Request) {
  try {
    const actor = await authenticateAdmin(request);
    requirePermission(actor, 'admin.fragrances.read');
    if (request.method === 'GET')
      return respData(await listFragranceCatalog(false), { headers });

    requirePermission(actor, 'admin.fragrances.write');
    checkSessionOrigin(request, actor);
    const change = fragranceAdminAction.parse(await readAdminJson(request));
    const { categories, products } = await listFragranceCatalog(false);
    switch (change.action) {
      case 'create-category':
      case 'edit-category': {
        const found = categories.some(
          ({ slug }) => slug === change.values.slug
        );
        if (change.action === 'create-category' && found)
          throw new AdminError('Category URL key already exists.', 409);
        if (change.action === 'edit-category' && !found)
          throw new AdminError('Category not found.', 404);
        break;
      }
      case 'create-product':
      case 'edit-product': {
        const found = products.some(({ slug }) => slug === change.values.slug);
        if (change.action === 'create-product' && found)
          throw new AdminError('Product URL key already exists.', 409);
        if (change.action === 'edit-product' && !found)
          throw new AdminError('Product not found.', 404);
        if (!categories.some(({ slug }) => slug === change.values.category))
          throw new AdminError('Category not found.', 400);
        break;
      }
      case 'publish':
        if (!products.some(({ slug }) => slug === change.slug))
          throw new AdminError('Product not found.', 404);
        break;
    }
    await applyFragranceChange(change);
    return respData(null, { headers });
  } catch (error) {
    const response = adminErrorResponse(error);
    response.headers.set('Cache-Control', headers['Cache-Control']);
    return response;
  }
}

export const Route = createFileRoute('/api/admin/fragrances')({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
});
