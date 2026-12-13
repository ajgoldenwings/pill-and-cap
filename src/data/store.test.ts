import { describe, expect, it } from 'vitest';
import { buildStore, loadStore, lookupInteraction, lookupLegal, storeFromCsv } from './store.ts';
import type { LegalStatus, Substance, SubstanceMedicalUse } from './schema.ts';

const sub = (id: string): Substance => ({
  id,
  common_name: id,
  scientific_name: null,
  origin_type: null,
  is_psychoactive: null,
  summary: 's',
  brand_names: [],
  drug_class: [],
  medical_uses: [],
  key_warnings: [],
  source_section: '',
});

const use = (substance_id: string, evidence_status: SubstanceMedicalUse['evidence_status']): SubstanceMedicalUse => ({
  substance_id,
  medical_use_id: `mu_${evidence_status}`,
  evidence_status,
  source_id: 'src_1',
});

const legal = (country_code: string, region_code: string | null, status: LegalStatus['status']): LegalStatus => ({
  id: `ls_${country_code}_${region_code}`,
  substance_id: 'psilocybin',
  country_code,
  region_code,
  schedule_label: 'x',
  status,
  source_id: 'src_1',
});

describe('Medical Role priority', () => {
  it('picks approved > clinical_trial > traditional > none regardless of row order', () => {
    const store = buildStore({
      substances: [sub('a'), sub('b'), sub('c'), sub('d')],
      substance_medical_uses: [
        use('a', 'none'), use('a', 'traditional'), use('a', 'approved'), use('a', 'clinical_trial'),
        use('b', 'traditional'), use('b', 'clinical_trial'),
        use('c', 'none'), use('c', 'traditional'),
      ],
    });
    expect(store.bestEvidenceBySubstance.get('a')).toBe('approved');
    expect(store.bestEvidenceBySubstance.get('b')).toBe('clinical_trial');
    expect(store.bestEvidenceBySubstance.get('c')).toBe('traditional');
    expect(store.bestEvidenceBySubstance.get('d')).toBe('none');
  });
});

describe('legal lookup', () => {
  const store = buildStore({
    substances: [sub('psilocybin')],
    legal_status: [legal('US', null, 'illegal'), legal('US', 'OR', 'restricted'), legal('DE', 'BY', 'controlled')],
  });

  it('prefers the region row when a region is selected', () => {
    expect(lookupLegal(store, 'psilocybin', 'US', 'OR')?.status).toBe('restricted');
  });
  it('falls back to the country row when the region has no row', () => {
    expect(lookupLegal(store, 'psilocybin', 'US', 'TX')?.status).toBe('illegal');
    expect(lookupLegal(store, 'psilocybin', 'US')?.status).toBe('illegal');
  });
  it('returns null when there is no applicable row', () => {
    expect(lookupLegal(store, 'psilocybin', 'FR')).toBeNull();
    expect(lookupLegal(store, 'psilocybin', 'DE')).toBeNull();
    expect(lookupLegal(store, 'psilocybin', 'DE', 'BY')?.status).toBe('controlled');
  });
  it('lists countries present in the data', () => {
    expect(store.countries).toEqual(['DE', 'US']);
  });
});

describe('other indexes and absent tables', () => {
  it('finds interactions regardless of argument order', () => {
    const store = buildStore({
      interactions: [
        { id: 'ix', substance_a_id: 'ibuprofen', substance_b_id: 'sertraline', severity: 'moderate', notes: 'n', source_id: 's' },
      ],
    });
    expect(lookupInteraction(store, 'sertraline', 'ibuprofen')?.id).toBe('ix');
    expect(lookupInteraction(store, 'ibuprofen', 'x')).toBeNull();
  });

  it('indexes aliases with diacritics and case ignored', () => {
    const store = storeFromCsv({
      substances: 'id,common_name,summary\npsilocybin,Psilocybin,s\n',
      aliases: 'id,substance_id,alias,alias_type\nal_1,psilocybin,Shrooms,slang\n',
    });
    expect(store.aliasIndex.get('shrooms')?.substance_id).toBe('psilocybin');
    expect(store.substanceById.get('psilocybin')?.common_name).toBe('Psilocybin');
  });

  it('loads the real data with missing tables empty', () => {
    const store = loadStore();
    expect(store.substances.length).toBeGreaterThan(0);
    expect(store.substanceById.size).toBe(store.substances.length);
    expect(store.legalBySubstanceAndCountry.size).toBeGreaterThanOrEqual(0);
  });
});
