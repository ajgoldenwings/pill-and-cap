import type { EvidenceStatus } from '../data/store.ts';
import { legalLabel, roleLabel, type LegalValue, type TableRow } from './table-model.ts';

/** Pure header-filter logic for the reference table (R3.2). No DOM access. */

/** Sentinel option for rows with no value in a column (Not recorded / No data). */
export const BLANK = '__blank__';

export interface FilterOption {
  value: string;
  label: string;
}

export interface ColumnFilters {
  origin: string;
  classes: string;
  role: string;
  legal: string;
}

export const emptyFilters = (): ColumnFilters => ({ origin: '', classes: '', role: '', legal: '' });

const originText = (o: string) => o.replace(/_/g, ' ');

const roleOptions: FilterOption[] = (['approved', 'clinical_trial', 'traditional'] as const).map((v) => ({
  value: v,
  label: roleLabel(v),
}));
const legalValues: LegalValue[] = ['otc', 'prescription', 'controlled', 'restricted', 'illegal'];

/** Options for each filter, built from the rows so only values that exist are offered. */
export function buildFilterOptions(rows: TableRow[]) {
  const origins = [...new Set(rows.map((r) => r.origin).filter((o): o is string => !!o))].sort();
  const classes = [...new Set(rows.flatMap((r) => r.classes))].sort((a, b) => a.localeCompare(b));
  const hasBlank = (f: (r: TableRow) => unknown) => rows.some((r) => !f(r) || (Array.isArray(f(r)) && !(f(r) as unknown[]).length));
  const withBlank = (opts: FilterOption[], label: string, blank: boolean) =>
    blank ? [...opts, { value: BLANK, label }] : opts;
  return {
    origin: withBlank(origins.map((o) => ({ value: o, label: originText(o) })), 'Not recorded', hasBlank((r) => r.origin)),
    classes: withBlank(classes.map((c) => ({ value: c, label: c })), 'Not recorded', hasBlank((r) => r.classes)),
    role: [...roleOptions, { value: BLANK, label: roleLabel(null) }],
    legal: [
      ...legalValues.map((v) => ({ value: v, label: legalLabel(v) })),
      { value: BLANK, label: legalLabel(null) },
    ],
  };
}

/** True when the row passes one column filter. An empty filter passes everything. */
export function matchesFilter(row: TableRow, key: keyof ColumnFilters, value: string): boolean {
  if (!value) return true;
  switch (key) {
    case 'origin':
      return value === BLANK ? row.origin === null : row.origin === value;
    case 'classes':
      return value === BLANK ? row.classes.length === 0 : row.classes.includes(value);
    case 'role':
      return value === BLANK ? row.role === null : (row.role as EvidenceStatus | null) === value;
    case 'legal':
      return value === BLANK ? row.legal === null : row.legal === value;
  }
}

/** Sets one column filter. The empty ("All") value clears it (R13.3). Returns a new object. */
export function setColumnFilter(filters: ColumnFilters, key: keyof ColumnFilters, value: string): ColumnFilters {
  return { ...filters, [key]: value || '' };
}

/** Number of columns with an active filter. */
export function activeFilterCount(filters: ColumnFilters): number {
  return Object.values(filters).filter((v) => v !== '').length;
}

/** True when any column filter or a non-blank search is active (R13.4). */
export function hasActiveFilters(filters: ColumnFilters, query: string): boolean {
  return activeFilterCount(filters) > 0 || query.trim() !== '';
}

/** True when the row passes every active column filter (AND). */
export function matchesAll(row: TableRow, filters: ColumnFilters): boolean {
  return (Object.keys(filters) as (keyof ColumnFilters)[]).every((k) => matchesFilter(row, k, filters[k]));
}
