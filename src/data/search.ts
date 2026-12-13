import { normalizeText, type Store } from './store.ts';
import type { Alias, Substance } from './schema.ts';

export { normalizeText };

export interface SearchResult {
  substance: Substance;
  /** The alias that matched, only when the match came through an alias (R4.2). */
  matchedAlias: Alias | null;
}

/** Lower is better: 0 prefix, 1 substring, -1 no match. */
function score(haystack: string, query: string): number {
  if (haystack.startsWith(query)) return 0;
  return haystack.includes(query) ? 1 : -1;
}

/**
 * Searches common_name, scientific_name and aliases (R4.1).
 * Case-insensitive and diacritic-insensitive. An empty query returns every substance.
 * A name match wins over an alias match, so `matchedAlias` is set only when no name matched.
 * Results are ordered by prefix before substring, then by common_name.
 */
export function search(store: Store, query: string): SearchResult[] {
  const q = normalizeText(query);
  if (!q) return store.substances.map((substance) => ({ substance, matchedAlias: null }));

  const aliasesBySubstance = new Map<string, Alias[]>();
  for (const a of store.aliasIndex.values()) {
    const list = aliasesBySubstance.get(a.substance_id) ?? [];
    list.push(a);
    aliasesBySubstance.set(a.substance_id, list);
  }

  const hits: { result: SearchResult; rank: number }[] = [];
  for (const substance of store.substances) {
    const nameScores = [substance.common_name, substance.scientific_name ?? '']
      .map((t) => score(normalizeText(t), q))
      .filter((s) => s >= 0);
    if (nameScores.length) {
      hits.push({ result: { substance, matchedAlias: null }, rank: Math.min(...nameScores) });
      continue;
    }
    let best: { alias: Alias; rank: number } | null = null;
    for (const alias of aliasesBySubstance.get(substance.id) ?? []) {
      const s = score(normalizeText(alias.alias), q);
      if (s >= 0 && (!best || s < best.rank)) best = { alias, rank: s };
    }
    if (best) hits.push({ result: { substance, matchedAlias: best.alias }, rank: best.rank });
  }

  hits.sort(
    (a, b) => a.rank - b.rank || a.result.substance.common_name.localeCompare(b.result.substance.common_name),
  );
  return hits.map((h) => h.result);
}
