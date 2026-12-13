import type { TableName } from './schema';

/**
 * Cross-table checks (requirement R2): unique ids, foreign keys, alias uniqueness,
 * and sorted, unique interaction pairs. Input is the output of the per-table schemas.
 * Tables that are not provided yet are skipped, so the data can grow table by table.
 */

export interface ValidationError {
  /** CSV file, e.g. `aliases.csv`. */
  file: string;
  /** 1-based line number in the CSV file; the header is line 1, so the first data row is 2. */
  row: number;
  field: string;
  message: string;
}

type Row = Record<string, unknown>;
export type Tables = Partial<Record<TableName, readonly Row[]>>;

/** [table, field, referenced table, referenced field] */
const foreignKeys: ReadonlyArray<readonly [TableName, string, TableName]> = [
  ['aliases', 'substance_id', 'substances'],
  ['substance_categories', 'substance_id', 'substances'],
  ['substance_categories', 'category_id', 'categories'],
  ['substance_medical_uses', 'substance_id', 'substances'],
  ['substance_medical_uses', 'medical_use_id', 'medical_uses'],
  ['substance_medical_uses', 'source_id', 'sources'],
  ['legal_status', 'substance_id', 'substances'],
  ['legal_status', 'source_id', 'sources'],
  ['substance_effects', 'substance_id', 'substances'],
  ['substance_effects', 'effect_id', 'effects'],
  ['substance_effects', 'source_id', 'sources'],
  ['interactions', 'substance_a_id', 'substances'],
  ['interactions', 'substance_b_id', 'substances'],
  ['interactions', 'source_id', 'sources'],
];

const tablesWithId: readonly TableName[] = [
  'substances', 'aliases', 'categories', 'medical_uses', 'legal_status',
  'effects', 'interactions', 'sources',
];

const fileOf = (t: TableName) => `${t}.csv`;
const rowNo = (index: number) => index + 2;

export function validateTables(tables: Tables): ValidationError[] {
  const errors: ValidationError[] = [];
  const push = (t: TableName, index: number, field: string, message: string) =>
    errors.push({ file: fileOf(t), row: rowNo(index), field, message });

  // Unique ids
  for (const t of tablesWithId) {
    const rows = tables[t];
    if (!rows) continue;
    const seen = new Map<string, number>();
    rows.forEach((r, i) => {
      const id = String(r.id);
      const first = seen.get(id);
      if (first === undefined) seen.set(id, i);
      else push(t, i, 'id', `duplicate id "${id}" (first used on row ${rowNo(first)})`);
    });
  }

  // Foreign keys
  const idCache = new Map<TableName, Set<string>>();
  const idsOf = (t: TableName) => {
    let s = idCache.get(t);
    if (!s) {
      s = new Set((tables[t] ?? []).map((r) => String(r.id)));
      idCache.set(t, s);
    }
    return s;
  };
  for (const [table, field, target] of foreignKeys) {
    const rows = tables[table];
    // Skip when either side is not loaded yet.
    if (!rows || !tables[target]) continue;
    const ids = idsOf(target);
    rows.forEach((r, i) => {
      const v = String(r[field]);
      if (!ids.has(v)) push(table, i, field, `"${v}" does not exist in ${fileOf(target)} (id)`);
    });
  }

  // Aliases: one alias maps to exactly one substance, case-insensitively
  if (tables.aliases) {
    const seen = new Map<string, { substance: string; index: number }>();
    tables.aliases.forEach((r, i) => {
      const key = String(r.alias).trim().toLowerCase();
      const substance = String(r.substance_id);
      const first = seen.get(key);
      if (!first) seen.set(key, { substance, index: i });
      else if (first.substance !== substance) {
        push(
          'aliases', i, 'alias',
          `"${r.alias}" already maps to "${first.substance}" (row ${rowNo(first.index)}), cannot also map to "${substance}"`,
        );
      }
    });
  }

  // Interactions: sorted, and each pair stored once
  if (tables.interactions) {
    const seen = new Map<string, number>();
    tables.interactions.forEach((r, i) => {
      const a = String(r.substance_a_id);
      const b = String(r.substance_b_id);
      if (a >= b) {
        push(
          'interactions', i, 'substance_b_id',
          a === b
            ? `a substance cannot interact with itself ("${a}")`
            : `substance_a_id "${a}" must sort before substance_b_id "${b}"`,
        );
      }
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      const first = seen.get(key);
      if (first === undefined) seen.set(key, i);
      else push('interactions', i, 'substance_a_id', `duplicate pair "${a}" + "${b}" (first on row ${rowNo(first)})`);
    });
  }

  return errors;
}

/** Human-readable one-line form: `file:row field: message`. */
export const formatError = (e: ValidationError) => `${e.file}:${e.row} [${e.field}] ${e.message}`;
