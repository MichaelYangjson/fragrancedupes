import type { Fragrance } from './fragrance-fields';

const originalAliases: Partial<Record<string, string>> = {
  'ambery-saffron': 'BR540 BR 540 MFK 巴卡拉红 540 红色巴卡拉',
  'woody-sandalwood': '檀香 33 檀香33',
  'woody-sage': '鼠尾草与海盐',
  'ambery-vanilla': 'YSL 黑鸦片',
  'citrus-ginger': '香奈儿蔚蓝',
  'floral-aldehydes': 'No 5 No5 N5 香奈儿五号',
};

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function searchFragrances<T extends Fragrance>(
  fragrances: readonly T[],
  query: string
): readonly T[] {
  if (!query.trim()) return fragrances;
  const normalized = normalize(query);
  if (!normalized) return [];

  const index = fragrances.map(
    (fragrance) =>
      [
        fragrance,
        normalize(
          [
            fragrance.name,
            fragrance.house,
            fragrance.alternative,
            originalAliases[fragrance.slug] ?? '',
            ...fragrance.notes,
            ...fragrance.notesZh,
          ].join(' ')
        ),
      ] as const
  );
  const find = (terms: string[]) =>
    index
      .filter(([, text]) => terms.every((term) => text.includes(term)))
      .map(([fragrance]) => fragrance);

  const direct = find(normalized.split(' '));
  if (direct.length) return direct;

  const withoutIntent = normalized
    .replace(/\b(?:dupes?|alternatives?|perfumes?|fragrances?)\b/g, '')
    .replace(/平替|香水/g, '')
    .trim();
  return withoutIntent ? find(withoutIntent.split(/\s+/)) : [];
}
