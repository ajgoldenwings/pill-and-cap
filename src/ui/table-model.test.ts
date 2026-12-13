import { describe, expect, it } from 'vitest';
import { buildStore } from '../data/store.ts';
import type { Substance } from '../data/schema.ts';
import {
  buildRows,
  compareRole,
  formatClasses,
  formatLegal,
  formatName,
  formatOrigin,
  formatRole,
} from './table-model.ts';

const sub = (id: string, over: Partial<Substance> = {}): Substance => ({
  id,
  common_name: id[0].toUpperCase() + id.slice(1),
  scientific_name: null,
  origin_type: null,
  is_psychoactive: null,
  summary: 's',
  brand_names: [],
  drug_class: [],
  medical_uses: [],
  key_warnings: [],
  source_section: '',
  ...over,
});

const store = buildStore({
  substances: [sub('psilocybin', { origin_type: 'fungal' }), sub('aspirin', { drug_class: ['NSAID'] })],
  categories: [{ id: 'psychedelic', name: 'Psychedelic', description: null }],
  substance_categories: [{ substance_id: 'psilocybin', category_id: 'psychedelic' }],
  substance_medical_uses: [
    { substance_id: 'psilocybin', medical_use_id: 'a', evidence_status: 'traditional', source_id: 's1' },
    { substance_id: 'psilocybin', medical_use_id: 'b', evidence_status: 'clinical_trial', source_id: 's1' },
  ],
  legal_status: [
    { id: 'l1', substance_id: 'psilocybin', country_code: 'US', region_code: null, schedule_label: 'Schedule I', status: 'illegal', source_id: 's1' },
  ],
});

describe('buildRows', () => {
  it('joins categories, best role and legal status for the selected country', () => {
    const r = buildRows(store, 'US').find((x) => x.id === 'psilocybin')!;
    expect(r.classes).toEqual(['Psychedelic']);
    expect(r.role).toBe('clinical_trial');
    expect(r.legal).toBe('illegal');
    expect(r.legal_label).toBe('Schedule I');
  });

  it('has no legal status without a country or for a country with no row', () => {
    expect(buildRows(store).every((r) => r.legal === null)).toBe(true);
    expect(buildRows(store, 'DE').every((r) => r.legal === null)).toBe(true);
  });

  it('falls back to drug_class and leaves role null when nothing is recorded', () => {
    const r = buildRows(store).find((x) => x.id === 'aspirin')!;
    expect(r.classes).toEqual(['NSAID']);
    expect(r.role).toBeNull();
    expect(r.origin).toBeNull();
  });
});

describe('formatters', () => {
  it('shows "Not recorded" for blanks', () => {
    expect(formatOrigin(null)).toContain('Not recorded');
    expect(formatClasses([])).toContain('Not recorded');
    expect(formatRole(null)).toContain('Not recorded');
  });

  it('shows "No data" with an icon when legal status is missing', () => {
    const html = formatLegal(null);
    expect(html).toContain('No data');
    expect(html).toContain('aria-hidden="true"');
  });

  it('badges carry both an icon and text', () => {
    for (const html of [formatRole('approved'), formatLegal('illegal', 'Schedule I'), formatClasses(['NSAID'])]) {
      expect(html).toMatch(/<span aria-hidden="true">[^<]+<\/span>/);
      expect(html.replace(/<[^>]+>/g, '').replace(/[^A-Za-z]/g, '').length).toBeGreaterThan(3);
    }
    expect(formatLegal('illegal', 'Schedule I')).toContain('Illegal');
    expect(formatLegal('illegal', 'Schedule I')).toContain('Schedule I');
  });

  it('escapes HTML in data', () => {
    expect(formatName('<b>x</b>', ['a&b'])).not.toContain('<b>');
    expect(formatClasses(['<i>'])).not.toContain('<i>');
  });

  it('sorts by evidence priority with blanks last', () => {
    const sorted = ['traditional', null, 'approved'].sort((a, b) => compareRole(a as never, b as never));
    expect(sorted).toEqual(['approved', 'traditional', null]);
  });
});

describe('legal summary without a country (R5.4)', () => {
  it('summarizes statuses across countries and is null with no rows', async () => {
    const { buildStore } = await import('../data/store.ts');
    const { summarizeLegal, formatLegal } = await import('./table-model.ts');
    const mk = (id: string, country_code: string, status: string) =>
      ({ id, substance_id: 'x', country_code, region_code: null, schedule_label: null, status, source_id: 's' }) as never;
    const store = buildStore({
      substances: [{ id: 'x' } as never],
      legal_status: [mk('1', 'US', 'illegal'), mk('2', 'DE', 'illegal'), mk('3', 'CA', 'prescription')],
    });
    expect(summarizeLegal(store, 'x')).toBe('Prescription in 1, Illegal in 2 countries');
    expect(summarizeLegal(store, 'nope')).toBeNull();
    expect(formatLegal(null, null, 'Illegal in 2 countries')).toContain('Illegal in 2 countries');
    expect(formatLegal(null)).toContain('No data');
  });
});
