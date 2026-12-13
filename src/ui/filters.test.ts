import { describe, expect, it } from 'vitest';
import { compareClasses, compareRole, compareText, type TableRow } from './table-model.ts';
import {
  BLANK, activeFilterCount, buildFilterOptions, emptyFilters, hasActiveFilters, matchesAll, matchesFilter, setColumnFilter,
} from './filters.ts';

const row = (over: Partial<TableRow> = {}): TableRow => ({
  id: 'x', name: 'X', brand_names: [], origin: null, classes: [], role: null, legal: null, legal_label: null, ...over,
});

describe('sorters', () => {
  it('orders Medical Role approved > clinical_trial > traditional > none', () => {
    const roles: TableRow['role'][] = [null, 'traditional', 'approved', 'clinical_trial'];
    expect([...roles].sort(compareRole)).toEqual(['approved', 'clinical_trial', 'traditional', null]);
  });
  it('sorts text with blanks first and classes by first class', () => {
    expect(['b', null, 'a'].sort(compareText)).toEqual([null, 'a', 'b']);
    expect(compareClasses(['A', 'Z'], ['B'])).toBeLessThan(0);
    expect(compareClasses([], ['B'])).toBeLessThan(0);
  });
});

describe('filters', () => {
  it('passes everything when empty', () => {
    expect(matchesAll(row(), emptyFilters())).toBe(true);
  });
  it('matches each column', () => {
    expect(matchesFilter(row({ origin: 'fungal' }), 'origin', 'fungal')).toBe(true);
    expect(matchesFilter(row({ origin: 'plant' }), 'origin', 'fungal')).toBe(false);
    expect(matchesFilter(row({ classes: ['A', 'B'] }), 'classes', 'B')).toBe(true);
    expect(matchesFilter(row({ role: 'approved' }), 'role', 'traditional')).toBe(false);
    expect(matchesFilter(row({ legal: 'illegal' }), 'legal', 'illegal')).toBe(true);
  });
  it('BLANK matches only rows without a value', () => {
    expect(matchesFilter(row(), 'origin', BLANK)).toBe(true);
    expect(matchesFilter(row({ origin: 'plant' }), 'origin', BLANK)).toBe(false);
    expect(matchesFilter(row(), 'classes', BLANK)).toBe(true);
    expect(matchesFilter(row(), 'role', BLANK)).toBe(true);
    expect(matchesFilter(row(), 'legal', BLANK)).toBe(true);
  });
  it('combines filters with AND', () => {
    const r = row({ origin: 'plant', role: 'approved' });
    expect(matchesAll(r, { ...emptyFilters(), origin: 'plant', role: 'approved' })).toBe(true);
    expect(matchesAll(r, { ...emptyFilters(), origin: 'plant', role: 'traditional' })).toBe(false);
  });
  it('choosing the empty option clears a column filter and restores rows', () => {
    const rows = [row({ id: 'a', origin: 'plant' }), row({ id: 'b', origin: 'fungal' })];
    let f = setColumnFilter(emptyFilters(), 'origin', 'plant');
    expect(rows.filter((r) => matchesAll(r, f)).map((r) => r.id)).toEqual(['a']);
    f = setColumnFilter(f, 'origin', '');
    expect(f).toEqual(emptyFilters());
    expect(rows.filter((r) => matchesAll(r, f))).toHaveLength(2);
  });
  it('reports active filters for the Clear all button', () => {
    expect(hasActiveFilters(emptyFilters(), '  ')).toBe(false);
    expect(hasActiveFilters(emptyFilters(), 'asp')).toBe(true);
    const f = setColumnFilter(setColumnFilter(emptyFilters(), 'origin', 'plant'), 'role', BLANK);
    expect(hasActiveFilters(f, '')).toBe(true);
    expect(activeFilterCount(f)).toBe(2);
  });
  it('builds options from the data, adding a blank option only when needed', () => {
    const o = buildFilterOptions([row({ origin: 'plant', classes: ['B'] }), row({ origin: 'fungal', classes: ['A'] })]);
    expect(o.origin.map((x) => x.value)).toEqual(['fungal', 'plant']);
    expect(o.classes.map((x) => x.value)).toEqual(['A', 'B']);
    expect(buildFilterOptions([row()]).origin.at(-1)).toEqual({ value: BLANK, label: 'Not recorded' });
    expect(o.role.map((x) => x.value)).toContain(BLANK);
  });
});
