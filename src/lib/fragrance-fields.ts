import { z } from 'zod';

export const fragranceSlug = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const label = z.string().trim().min(1).max(160);
const description = z.string().trim().min(1).max(2000);
const httpsUrl = z.url({ protocol: /^https$/ }).max(2048);
const notes = z.array(label).min(1).max(12);
const sort = z.number().int().min(0).max(100000);

export const fragranceCategoryFields = z.object({
  slug: fragranceSlug,
  label,
  labelZh: label,
  sort,
});

export const fragranceContent = z.object({
  name: label,
  house: label,
  alternative: label,
  notes,
  notesZh: notes,
  description,
  descriptionZh: description,
  url: httpsUrl,
  image: z.union([
    httpsUrl,
    z.string().regex(/^\/imgs\/fragrances\/[a-z0-9-]+\.webp$/),
  ]),
});

export const fragranceProductFields = fragranceContent.extend({
  slug: fragranceSlug,
  category: fragranceSlug,
  sort,
});

export const fragranceAdminAction = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create-product'),
    values: fragranceProductFields,
  }),
  z.object({
    action: z.literal('edit-product'),
    values: fragranceProductFields,
  }),
  z.object({
    action: z.literal('publish'),
    slug: fragranceSlug,
    published: z.boolean(),
  }),
  z.object({
    action: z.literal('create-category'),
    values: fragranceCategoryFields,
  }),
  z.object({
    action: z.literal('edit-category'),
    values: fragranceCategoryFields,
  }),
]);

export type Fragrance = z.infer<typeof fragranceProductFields>;
export type FragranceCategory = z.infer<typeof fragranceCategoryFields>;
export type AdminFragrance = Fragrance & { published: boolean };
export type FragranceAdminChange = z.infer<typeof fragranceAdminAction>;
