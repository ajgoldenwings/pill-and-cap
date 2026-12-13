import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDataDir, validateDataPlugin, formatErrors } from '../../tools/validate-data.ts';

const dirs: string[] = [];
function dataDir(files: Record<string, string>) {
  const d = mkdtempSync(join(tmpdir(), 'pc-data-'));
  dirs.push(d);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(d, name), body);
  return d;
}
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const substances =
  'id,common_name,scientific_name,brand_names,drug_class,origin_type,is_psychoactive,medical_uses,key_warnings,summary,source_section\n' +
  'a,A,,,,,,,,Summary A,s\n' +
  'b,B,,,,,,,,Summary B,s\n';
const aliasesHeader = 'id,substance_id,alias,alias_type\n';

describe('validateDataDir', () => {
  it('passes the real ./data directory (R2.1)', () => {
    const real = fileURLToPath(new URL('../../data', import.meta.url));
    expect(validateDataDir(real)).toEqual([]);
  });

  it('reports file, row and field for a bad enum (R2.3)', () => {
    const d = dataDir({ 'substances.csv': substances.replace('a,A,,,,,,,,Summary A', 'a,A,,,,bogus,,,,Summary A') });
    const errs = validateDataDir(d);
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatchObject({ file: 'substances.csv', row: 2, field: 'origin_type' });
  });

  it('reports a missing foreign key with file, row and field (R2.2)', () => {
    const d = dataDir({
      'substances.csv': substances,
      'aliases.csv': aliasesHeader + 'x1,a,Ay,common\nx2,nope,Bee,slang\n',
    });
    const errs = validateDataDir(d);
    expect(errs).toEqual([
      expect.objectContaining({ file: 'aliases.csv', row: 3, field: 'substance_id' }),
    ]);
  });

  it('reports a case-insensitive alias mapped to two substances (R2.4)', () => {
    const d = dataDir({
      'substances.csv': substances,
      'aliases.csv': aliasesHeader + 'x1,a,Shroom,slang\nx2,b,shroom,slang\n',
    });
    const errs = validateDataDir(d);
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatchObject({ file: 'aliases.csv', row: 3, field: 'alias' });
  });

  it('flags a CSV with no schema', () => {
    const errs = validateDataDir(dataDir({ 'mystery.csv': 'id\n1\n' }));
    expect(errs[0]).toMatchObject({ file: 'mystery.csv' });
  });
});

describe('validateDataPlugin', () => {
  it('throws a message naming file, row and field on buildStart', () => {
    const d = dataDir({ 'substances.csv': substances.replace('b,B', 'a,B') });
    const plugin = validateDataPlugin(d);
    const hook = plugin.buildStart as () => void;
    expect(() => hook()).toThrowError(/substances\.csv:3 \[id\] duplicate id "a"/);
  });

  it('does not throw for valid data', () => {
    const plugin = validateDataPlugin(dataDir({ 'substances.csv': substances }));
    expect(() => (plugin.buildStart as () => void)()).not.toThrow();
    expect(formatErrors([])).toContain('0 errors');
  });
});
