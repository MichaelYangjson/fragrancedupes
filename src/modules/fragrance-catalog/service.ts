import { asc, eq } from 'drizzle-orm';

import { db } from '@/core/db';
import { envConfigs } from '@/config';
import { fragranceCategory, fragranceProduct } from '@/config/db/schema';
import {
  fragranceContent,
  type AdminFragrance,
  type Fragrance,
  type FragranceAdminChange,
  type FragranceCategory,
} from '@/lib/fragrance-fields';

export async function listFragranceCatalog(publishedOnly = true) {
  const [categories, rows]: [
    FragranceCategory[],
    (typeof fragranceProduct.$inferSelect)[],
  ] = await Promise.all([
    db()
      .select()
      .from(fragranceCategory)
      .orderBy(asc(fragranceCategory.sort), asc(fragranceCategory.slug)),
    db()
      .select()
      .from(fragranceProduct)
      .where(publishedOnly ? eq(fragranceProduct.published, true) : undefined)
      .orderBy(asc(fragranceProduct.sort), asc(fragranceProduct.slug)),
  ]);
  const products = rows.map(({ payload, ...row }): AdminFragrance => ({
    ...row,
    ...fragranceContent.parse(JSON.parse(payload)),
  }));
  return { categories, products };
}

function productRow({ slug, category, sort, ...content }: Fragrance) {
  return {
    slug,
    category,
    sort,
    payload: JSON.stringify(fragranceContent.parse(content)),
  };
}

export async function applyFragranceChange(change: FragranceAdminChange) {
  const database = db();
  switch (change.action) {
    case 'create-product':
      await database.insert(fragranceProduct).values(productRow(change.values));
      break;
    case 'edit-product': {
      const { slug, ...row } = productRow(change.values);
      await database
        .update(fragranceProduct)
        .set(row)
        .where(eq(fragranceProduct.slug, slug));
      break;
    }
    case 'publish':
      await database
        .update(fragranceProduct)
        .set({ published: change.published })
        .where(eq(fragranceProduct.slug, change.slug));
      break;
    case 'create-category':
      await database.insert(fragranceCategory).values(change.values);
      break;
    case 'edit-category': {
      const { slug, ...row } = change.values;
      await database
        .update(fragranceCategory)
        .set(row)
        .where(eq(fragranceCategory.slug, slug));
      break;
    }
  }
}

export async function seedFragranceCatalog(
  categories: FragranceCategory[],
  products: Fragrance[]
) {
  const database = db();
  for (const category of categories) {
    const query = database.insert(fragranceCategory).values(category);
    if (envConfigs.database_provider === 'mysql')
      await query.onDuplicateKeyUpdate({
        set: { slug: fragranceCategory.slug },
      });
    else await query.onConflictDoNothing();
  }
  for (const product of products) {
    const query = database
      .insert(fragranceProduct)
      .values({ ...productRow(product), published: true });
    if (envConfigs.database_provider === 'mysql')
      await query.onDuplicateKeyUpdate({
        set: { slug: fragranceProduct.slug },
      });
    else await query.onConflictDoNothing();
  }
}
