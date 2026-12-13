import { describe, expect, it } from 'vitest';
import { search } from './search.ts';
import { buildStore } from './store.ts';
import type { Alias, Substance } from './schema.ts';

const sub = (id: string, common_name: string, scientific_name: string | null = null): Substance => ({
  id,
  common_name,
  scientific_name,
  origin_type: null,
  is_psychoactive: null,
  summary: 's',
  brand_names: [],
  drug_class: [],
  medical_uses: [],
  key_warnings: [],
  source_section: '',
});

const alias = (id: string, substance_id: string, a: string, alias_type: Alias['alias_type'] = 'slang'): Alias => ({
  id,
  substance_id,
  alias: a,
  alias_type,
});

const store = buildStore({
  substances: [
    sub('psilocybin', 'Psilocybin', '4-phosphoryloxy-N,N-dimethyltryptamine'),
    sub('caffeine', 'Caffeine', '1,3,7-trimethylxanthine'),
    sub('cafe', 'Café Extract'),
  ],
  aliases: [alias('al_1', 'psilocybin', 'Shrooms'), alias('al_2', 'caffeine', 'Zoë Brew', 'brand')],
});

describe('search', () => {
  it('"shrooms" returns psilocybin with the matched alias', () => {
    const r = search(store, 'shrooms');
    expect(r).toHaveLength(1);
    expect(r[0].substance.id).toBe('psilocybin');
    expect(r[0].matchedAlias?.alias).toBe('Shrooms');
  });

  it('matches alias by substring and is case-insensitive', () => {
    expect(search(store, 'HROOM')[0].matchedAlias?.id).toBe('al_1');
  });

  it('matches common and scientific names without a matched alias', () => {
    const byName = search(store, 'psilo');
    expect(byName[0].matchedAlias).toBeNull();
    const bySci = search(store, 'trimethylxanthine');
    expect(bySci[0].substance.id).toBe('caffeine');
    expect(bySci[0].matchedAlias).toBeNull();
  });

  it('ignores diacritics in the query and the data', () => {
    expect(search(store, 'zoe')[0].substance.id).toBe('caffeine');
    expect(search(store, 'zoë')[0].matchedAlias?.id).toBe('al_2');
    expect(search(store, 'cafe').map((r) => r.substance.id)).toEqual(['cafe']);
    expect(search(store, 'café')[0].substance.id).toBe('cafe');
  });

  it('returns every substance for an empty or whitespace query', () => {
    expect(search(store, '')).toHaveLength(3);
    expect(search(store, '   ')).toHaveLength(3);
  });

  it('returns nothing when nothing matches', () => {
    expect(search(store, 'zzzz')).toEqual([]);
  });
});
