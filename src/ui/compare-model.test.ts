import { describe, expect, it } from 'vitest';
import { buildStore } from '../data/store.ts';
import { buildMatrix, compareHref, parseCompareRoute, withoutIds } from './compare-model.ts';
import { cellLabelHtml, matrixHtml, pairDetailHtml } from './compare.ts';

const sub = (id: string, name = id) => ({
  id,
  common_name: name,
  scientific_name: null,
  origin_type: null,
  is_psychoactive: null,
  summary: '',
  brand_names: [],
  drug_class: [],
  medical_uses: [],
  key_warnings: [],
  source_section: '',
});

const store = buildStore({
  substances: [sub('a'), sub('b'), sub('c'), sub('d', '<img src=x onerror=alert(1)>')] as never,
  sources: [{ id: 's1', title: 'T', publisher: 'P', url: 'https://example.org', last_reviewed_at: '2025-03-04' }] as never,
  interactions: [
    { id: 'i1', substance_a_id: 'a', substance_b_id: 'b', severity: 'major', notes: 'Bad <b>mix</b>', source_id: 's1' },
    { id: 'i2', substance_a_id: 'a', substance_b_id: 'c', severity: 'minor', notes: 'No source', source_id: 'missing' },
  ] as never,
});

describe('parseCompareRoute', () => {
  it('returns null for other routes', () => {
    expect(parseCompareRoute('')).toBeNull();
    expect(parseCompareRoute('#/s/a')).toBeNull();
  });
  it('parses, trims and de-duplicates ids', () => {
    expect(parseCompareRoute('#/compare?ids=a, b,,a,c&country=US')).toEqual({ ids: ['a', 'b', 'c'] });
  });
  it('gives an empty selection without ids', () => {
    expect(parseCompareRoute('#/compare')).toEqual({ ids: [] });
  });
});

describe('compareHref', () => {
  it('keeps the country query and sets ids', () => {
    expect(compareHref(['a', 'b'], '#/?country=US')).toBe('#/compare?country=US&ids=a%2Cb');
    expect(parseCompareRoute(compareHref(['a', 'b'], '#/?country=US'))).toEqual({ ids: ['a', 'b'] });
  });
  it('omits ids when empty and withoutIds strips them', () => {
    expect(compareHref([], '#/compare?ids=a&country=DE')).toBe('#/compare?country=DE');
    expect(withoutIds('#/compare?ids=a&country=DE')).toBe('#/compare?country=DE');
  });
});

describe('buildMatrix', () => {
  it('builds each unordered pair once', () => {
    const m = buildMatrix(store, ['a', 'b', 'c']);
    expect(m.pairs.map((p) => `${p.aId}${p.bId}`)).toEqual(['ab', 'ac', 'bc']);
  });
  it('is order independent for lookup', () => {
    const m = buildMatrix(store, ['b', 'a']);
    expect(m.pairs[0].cell).toMatchObject({ kind: 'interaction', severity: 'major' });
  });
  it('marks pairs without a record as no_data', () => {
    const m = buildMatrix(store, ['b', 'c']);
    expect(m.pairs[0].cell).toEqual({ kind: 'no_data' });
  });
  it('does not show a record whose source is unresolved', () => {
    const m = buildMatrix(store, ['a', 'c']);
    expect(m.pairs[0].cell).toEqual({ kind: 'unsourced' });
    expect(pairDetailHtml(m.pairs[0])).not.toContain('No source');
  });
  it('ignores unknown ids and yields no pairs for fewer than two', () => {
    const m = buildMatrix(store, ['a', 'zzz']);
    expect(m.ids).toEqual(['a']);
    expect(m.unknown).toEqual(['zzz']);
    expect(m.pairs).toEqual([]);
    expect(matrixHtml(m)).toBe('');
  });
});

describe('rendering', () => {
  it('shows severity as text and never "Safe" for missing data', () => {
    const m = buildMatrix(store, ['a', 'b', 'c']);
    expect(cellLabelHtml(m.pairs[0].cell)).toContain('Major');
    const nd = cellLabelHtml({ kind: 'no_data' });
    expect(nd).toContain('No data recorded');
    expect(matrixHtml(m).toLowerCase()).not.toContain('safe');
  });
  it('shows notes, source link and review date, escaped', () => {
    const html = pairDetailHtml(buildMatrix(store, ['a', 'b']).pairs[0]);
    expect(html).toContain('Bad &#60;b&#62;mix&#60;/b&#62;');
    expect(html).toContain('href="https://example.org"');
    expect(html).toContain('2025-03-04');
  });
  it('escapes substance names', () => {
    const html = matrixHtml(buildMatrix(store, ['a', 'd']));
    expect(html).not.toContain('<img');
  });
});
