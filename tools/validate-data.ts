import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Papa from 'papaparse';
import type { Plugin } from 'vite';
import { tableSchemas, type TableName } from '../src/data/schema.ts';
import { validateTables, formatError, type ValidationError, type Tables } from '../src/data/validate.ts';

/**
 * Reads every top-level CSV in `dir`, validates each row against its Zod schema,
 * then runs the cross-table checks. Returns errors with file, row (CSV line, header = 1) and field.
 */
export function validateDataDir(dir: string): ValidationError[] {
  const errors: ValidationError[] = [];
  const tables: Tables = {};

  const files = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.csv'))
    .map((e) => e.name)
    .sort();

  for (const file of files) {
    const table = file.slice(0, -4) as TableName;
    const schema = (tableSchemas as Record<string, (typeof tableSchemas)[TableName]>)[table];
    if (!schema) {
      errors.push({ file, row: 1, field: '(file)', message: `no schema for table "${table}"` });
      continue;
    }

    const text = readFileSync(join(dir, file), 'utf8').replace(/^\uFEFF/, '');
    const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });

    for (const e of parsed.errors) {
      errors.push({ file, row: (e.row ?? 0) + 2, field: '(row)', message: e.message });
    }

    const rows: unknown[] = [];
    parsed.data.forEach((raw, i) => {
      const result = schema.safeParse(raw);
      if (result.success) {
        rows.push(result.data);
        return;
      }
      for (const issue of result.error.issues) {
        errors.push({
          file,
          row: i + 2,
          field: issue.path.length ? issue.path.join('.') : '(row)',
          message: issue.message,
        });
      }
    });
    // Cross-table checks need all rows, in file order, so keep only fully valid tables.
    if (rows.length === parsed.data.length) {
      (tables as Record<string, unknown>)[table] = rows;
    }
  }

  return [...errors, ...validateTables(tables)];
}

export function formatErrors(errors: ValidationError[]): string {
  return [`Data validation failed (${errors.length} error${errors.length === 1 ? '' : 's'}):`, ...errors.map((e) => `  ${formatError(e)}`)].join('\n');
}

/** Fails `vite build` and dev-server start when data is invalid. */
export function validateDataPlugin(dir: string): Plugin {
  const check = () => {
    const errors = validateDataDir(dir);
    if (errors.length) throw new Error(formatErrors(errors));
  };
  return {
    name: 'pill-and-cap:validate-data',
    buildStart: check,
  };
}
