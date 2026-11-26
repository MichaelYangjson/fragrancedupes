import { createServerFn } from '@tanstack/react-start';

export const getFragranceCatalog = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listFragranceCatalog } =
      await import('@/modules/fragrance-catalog/service');
    return listFragranceCatalog();
  }
);
