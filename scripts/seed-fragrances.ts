import { z } from 'zod';

import {
  fragranceCategoryFields,
  fragranceProductFields,
} from '../src/lib/fragrance-fields';
import { seedFragranceCatalog } from '../src/modules/fragrance-catalog/service';
import data from './data/fragrances.json';

const catalog = z
  .object({
    categories: z.array(fragranceCategoryFields),
    products: z.array(fragranceProductFields),
  })
  .parse(data);

await seedFragranceCatalog(catalog.categories, catalog.products);
console.log(
  `Seeded ${catalog.categories.length} fragrance categories and ${catalog.products.length} products (existing records preserved).`
);
