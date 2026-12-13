import { describe, it, expect } from 'vitest';
import { validateTables, formatError, type Tables } from './validate';

const base = (): Tables => ({
  substances: [{ id: 'aspirin' }, { id: 'psilocybin' }, { id: 'warfarin' }],
  sources: [{ id: 's1' }],
  aliases: [{ id: 'al1', substance_id: 'psilocybin', alias: 'Shrooms' }],
  interactions: [
    { id: 'i1', substance_a_id: 'aspirin', substance_b_id: 'warfarin', source_id: 's1' },
  ],
});

describe('validateTables', () => {
  it('accepts consistent data', () => {
    expect(validateTables(base())).toEqual([]);
  });

  it('skips tables that are not loaded', () => {
    expect(validateTables({ substances: [{ id: 'a' }] })).toEqual([]);
  });

  it('reports duplicate ids with file, row, field', () => {
    const t = base();
    t.substances = [{ id: 'aspirin' }, { id: 'aspirin' }];
    const errs = validateTables(t).filter((e) => e.file === 'substances.csv');
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatchObject({ file: 'substances.csv', row: 3, field: 'id' });
  });

  it('reports a foreign key to a missing row', () => {
    const t = base();
    t.aliases = [{ id: 'al1', substance_id: 'nope', alias: 'x' }];
    const errs = validateTables(t);
    expect(errs).toEqual([
      expect.objectContaining({ file: 'aliases.csv', row: 2, field: 'substance_id' }),
    ]);
    expect(formatError(errs[0])).toContain('aliases.csv:2 [substance_id]');
  });

  it('checks every foreign key on interactions', () => {
    const t = base();
    t.interactions = [{ id: 'i1', substance_a_id: 'aspirin', substance_b_id: 'zzz', source_id: 'missing' }];
    const fields = validateTables(t).map((e) => e.field).sort();
    expect(fields).toEqual(['source_id', 'substance_b_id']);
  });

  it('rejects an alias that maps to two substances, case-insensitively', () => {
    const t = base();
    t.aliases = [
      { id: 'al1', substance_id: 'psilocybin', alias: 'Shrooms' },
      { id: 'al2', substance_id: 'aspirin', alias: ' shrooms ' },
    ];
    expect(validateTables(t)).toEqual([
      expect.objectContaining({ file: 'aliases.csv', row: 3, field: 'alias' }),
    ]);
  });

  it('allows the same alias repeated for one substance', () => {
    const t = base();
    t.aliases = [
      { id: 'al1', substance_id: 'psilocybin', alias: 'Shrooms' },
      { id: 'al2', substance_id: 'psilocybin', alias: 'shrooms' },
    ];
    expect(validateTables(t)).toEqual([]);
  });

  it('rejects an unsorted interaction pair', () => {
    const t = base();
    t.interactions = [{ id: 'i1', substance_a_id: 'warfarin', substance_b_id: 'aspirin', source_id: 's1' }];
    expect(validateTables(t)).toEqual([
      expect.objectContaining({ file: 'interactions.csv', row: 2, field: 'substance_b_id' }),
    ]);
  });

  it('rejects a duplicated interaction pair', () => {
    const t = base();
    t.interactions = [
      { id: 'i1', substance_a_id: 'aspirin', substance_b_id: 'warfarin', source_id: 's1' },
      { id: 'i2', substance_a_id: 'aspirin', substance_b_id: 'warfarin', source_id: 's1' },
    ];
    expect(validateTables(t)).toEqual([
      expect.objectContaining({ file: 'interactions.csv', row: 3, field: 'substance_a_id' }),
    ]);
  });
});
