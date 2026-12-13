import { describe, it, expect } from 'vitest';
import Papa from 'papaparse';
import csv from '@data/substances.csv?raw';
import {
  substanceSchema,
  aliasSchema,
  substanceMedicalUseSchema,
  legalStatusSchema,
  substanceEffectSchema,
  interactionSchema,
  sourceSchema,
  effectSchema,
  tableSchemas,
} from './schema';

describe('schemas', () => {
  it('defines all 11 tables', () => {
    expect(Object.keys(tableSchemas).sort()).toEqual(
      [
        'substances', 'aliases', 'categories', 'substance_categories', 'medical_uses',
        'substance_medical_uses', 'legal_status', 'effects', 'substance_effects',
        'interactions', 'sources',
      ].sort(),
    );
  });

  it('parses every row of data/substances.csv', () => {
    const { data } = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
    expect(data.length).toBeGreaterThan(0);
    data.forEach((row, i) => {
      const r = substanceSchema.safeParse(row);
      expect(r.success, `row ${i + 2} (${row.id}): ${r.success ? '' : r.error.message}`).toBe(true);
    });
  });

  it('allows blank scientific_name, origin_type, is_psychoactive and splits lists', () => {
    const r = substanceSchema.parse({
      id: 'methotrexate', common_name: 'Methotrexate', scientific_name: '', origin_type: '',
      is_psychoactive: '', summary: 's', brand_names: '', drug_class: 'A; B', medical_uses: '',
      key_warnings: '', source_section: 'X',
    });
    expect(r.scientific_name).toBeNull();
    expect(r.origin_type).toBeNull();
    expect(r.is_psychoactive).toBeNull();
    expect(r.drug_class).toEqual(['A', 'B']);
    expect(r.brand_names).toEqual([]);
  });

  it('parses is_psychoactive booleans and rejects bad origin_type', () => {
    const base = { id: 'x', common_name: 'X', summary: 's' };
    expect(substanceSchema.parse({ ...base, is_psychoactive: 'true' }).is_psychoactive).toBe(true);
    expect(substanceSchema.parse({ ...base, is_psychoactive: 'false' }).is_psychoactive).toBe(false);
    expect(substanceSchema.safeParse({ ...base, origin_type: 'mineral' }).success).toBe(false);
    expect(substanceSchema.safeParse({ ...base, origin_type: 'semi_synthetic' }).success).toBe(true);
  });

  it('enforces enums', () => {
    expect(aliasSchema.safeParse({ id: 'al_1', substance_id: 'a', alias: 'x', alias_type: 'nick' }).success).toBe(false);
    expect(aliasSchema.safeParse({ id: 'al_1', substance_id: 'a', alias: 'x', alias_type: 'slang' }).success).toBe(true);
    expect(effectSchema.safeParse({ id: 'e1', name: 'n', effect_type: 'bad' }).success).toBe(false);
    expect(
      substanceMedicalUseSchema.safeParse({ substance_id: 'a', medical_use_id: 'm', evidence_status: 'maybe', source_id: 's' }).success,
    ).toBe(false);
  });

  it('requires source_id on fact rows', () => {
    expect(
      substanceMedicalUseSchema.safeParse({ substance_id: 'a', medical_use_id: 'm', evidence_status: 'approved', source_id: '' }).success,
    ).toBe(false);
    expect(
      legalStatusSchema.safeParse({ id: 'l', substance_id: 'a', country_code: 'US', schedule_label: 'S1', status: 'illegal' }).success,
    ).toBe(false);
    expect(
      substanceEffectSchema.safeParse({ substance_id: 'a', effect_id: 'e', likelihood: 'rare' }).success,
    ).toBe(false);
    expect(
      interactionSchema.safeParse({ id: 'i', substance_a_id: 'a', substance_b_id: 'b', severity: 'minor', notes: 'n' }).success,
    ).toBe(false);
  });

  it('legal_status: optional region, normalized country, enum status', () => {
    const r = legalStatusSchema.parse({
      id: 'l', substance_id: 'a', country_code: 'us', region_code: '', schedule_label: 'Schedule I',
      status: 'illegal', source_id: 's',
    });
    expect(r.country_code).toBe('US');
    expect(r.region_code).toBeNull();
    expect(
      legalStatusSchema.safeParse({ id: 'l', substance_id: 'a', country_code: 'US', schedule_label: 'x', status: 'banned', source_id: 's' }).success,
    ).toBe(false);
  });

  it('substance_effects: likelihood optional but enum-checked', () => {
    const ok = { substance_id: 'a', effect_id: 'e', source_id: 's' };
    expect(substanceEffectSchema.parse({ ...ok, likelihood: '' }).likelihood).toBeNull();
    expect(substanceEffectSchema.safeParse({ ...ok, likelihood: 'often' }).success).toBe(false);
  });

  it('interactions: requires a sorted pair and valid severity', () => {
    const row = { id: 'i', substance_a_id: 'ibuprofen', substance_b_id: 'sertraline', severity: 'moderate', notes: 'n', source_id: 's' };
    expect(interactionSchema.safeParse(row).success).toBe(true);
    expect(interactionSchema.safeParse({ ...row, substance_a_id: 'sertraline', substance_b_id: 'ibuprofen' }).success).toBe(false);
    expect(interactionSchema.safeParse({ ...row, substance_b_id: 'ibuprofen' }).success).toBe(false);
    expect(interactionSchema.safeParse({ ...row, severity: 'severe' }).success).toBe(false);
  });

  it('sources: needs valid url and ISO date', () => {
    const row = { id: 's', title: 't', publisher: 'p', url: 'https://example.org/x', last_reviewed_at: '2025-01-31' };
    expect(sourceSchema.safeParse(row).success).toBe(true);
    expect(sourceSchema.safeParse({ ...row, url: 'not a url' }).success).toBe(false);
    expect(sourceSchema.safeParse({ ...row, last_reviewed_at: '31/01/2025' }).success).toBe(false);
  });
});
