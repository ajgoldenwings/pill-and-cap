import { describe, expect, it } from 'vitest';
import { buildStore } from '../data/store.ts';
import { buildDetail, detailHref, listHref, parseRoute, resolveSource } from './detail-model.ts';
import { renderDetail, renderNotFound, sourceHtml } from './detail.ts';

const sub = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  common_name: id[0].toUpperCase() + id.slice(1),
  scientific_name: null,
  origin_type: null,
  is_psychoactive: null,
  summary: 'A summary.',
  brand_names: [],
  drug_class: [],
  medical_uses: [],
  key_warnings: [],
  source_section: 'Section A',
  ...extra,
});
const src = (id: string, url = 'https://example.org/a') => ({
  id,
  title: `Title ${id}`,
  publisher: 'Pub',
  url,
  last_reviewed_at: '2025-01-02',
});

const store = buildStore({
  substances: [sub('psilocybin'), sub('sertraline', { medical_uses: ['Depression', 'Panic disorder'] }), sub('blank')] as never,
  aliases: [{ id: 'al_1', substance_id: 'psilocybin', alias: 'Shrooms', alias_type: 'slang' }],
  sources: [src('s1'), src('s2', 'javascript:alert(1)'), src('s3', 'https://example.org/c')] as never,
  medical_uses: [{ id: 'mu1', name: 'Depression' }],
  substance_medical_uses: [
    { substance_id: 'sertraline', medical_use_id: 'mu1', evidence_status: 'approved', source_id: 's1' },
    { substance_id: 'sertraline', medical_use_id: 'mu1', evidence_status: 'approved', source_id: 's3' },
    { substance_id: 'sertraline', medical_use_id: 'mu1', evidence_status: 'approved', source_id: 'missing' },
  ],
  legal_status: [
    { id: 'l1', substance_id: 'psilocybin', country_code: 'US', region_code: null, schedule_label: 'Schedule I', status: 'illegal', source_id: 's1' },
    { id: 'l2', substance_id: 'psilocybin', country_code: 'DE', region_code: null, schedule_label: 'Anlage I', status: 'controlled', source_id: 's1' },
  ],
  effects: [
    { id: 'e1', name: 'Nausea', effect_type: 'side_effect' },
    { id: 'e2', name: 'Euphoria', effect_type: 'desired' },
    { id: 'e3', name: 'Seizure', effect_type: 'risk' },
  ],
  substance_effects: [
    { substance_id: 'psilocybin', effect_id: 'e1', likelihood: 'common', source_id: 's1' },
    { substance_id: 'psilocybin', effect_id: 'e2', likelihood: null, source_id: 's1' },
    { substance_id: 'psilocybin', effect_id: 'e2', likelihood: null, source_id: 'missing' },
    { substance_id: 'psilocybin', effect_id: 'e3', likelihood: 'rare', source_id: 'missing' },
  ],
  interactions: [
    { id: 'i1', substance_a_id: 'psilocybin', substance_b_id: 'sertraline', severity: 'major', notes: '<b>bad</b>', source_id: 's1' },
  ],
});

describe('routing', () => {
  it('parses detail and list hashes', () => {
    expect(parseRoute('#/s/psilocybin')).toEqual({ view: 'detail', id: 'psilocybin' });
    expect(parseRoute('#/s/psilocybin?country=US')).toEqual({ view: 'detail', id: 'psilocybin' });
    expect(parseRoute('#/')).toEqual({ view: 'list' });
    expect(parseRoute('')).toEqual({ view: 'list' });
    expect(parseRoute('#/s/%E0%A4%A')).toEqual({ view: 'list' });
  });
  it('keeps the country query when linking to detail and back', () => {
    expect(detailHref('psilocybin', '#/?country=US&region=WA')).toBe('#/s/psilocybin?country=US&region=WA');
    expect(listHref('#/s/psilocybin?country=DE')).toBe('#/?country=DE');
    expect(detailHref('psilocybin')).toBe('#/s/psilocybin');
  });
});

describe('buildDetail', () => {
  it('returns null for an unknown id', () => {
    expect(buildDetail(store, 'nope')).toBeNull();
  });

  it('merges sources per use, drops unresolved ones, and keeps notes-only uses unsourced', () => {
    const m = buildDetail(store, 'sertraline')!;
    expect(m.medicalUses.items).toHaveLength(2);
    const dep = m.medicalUses.items.find((u) => u.name === 'Depression')!;
    expect(dep.evidence).toBe('Approved use');
    expect(dep.sources.map((x) => x.id)).toEqual(['s1', 's3']);
    expect(dep.fromNotes).toBe(false);
    const panic = m.medicalUses.items.find((u) => u.name === 'Panic disorder')!;
    expect(panic).toMatchObject({ sources: [], fromNotes: true, evidence: null });
  });

  it('keeps effects whose sources are missing, with no sources', () => {
    const g = buildDetail(store, 'psilocybin')!.effects.groups;
    const seizure = g.find((x) => x.type === 'risk')!.items[0];
    expect(seizure.sources).toEqual([]);
    expect(g.find((x) => x.type === 'desired')!.items[0].sources.map((x) => x.id)).toEqual(['s1']);
  });

  it('groups effects by type in a fixed order with Not recorded likelihood', () => {
    const g = buildDetail(store, 'psilocybin')!.effects.groups;
    expect(g.map((x) => x.type)).toEqual(['desired', 'side_effect', 'risk']);
    expect(g[0].items[0].likelihood).toBe('Not recorded');
    expect(g[1].items[0].likelihood).toBe('Common');
  });

  it('puts the selected country first in legal status', () => {
    const l = buildDetail(store, 'psilocybin', 'de')!.legal.items;
    expect(l.map((x) => x.country)).toEqual(['DE', 'US']);
    expect(l[0].selected).toBe(true);
    expect(buildDetail(store, 'psilocybin')!.legal.items.map((x) => x.country)).toEqual(['DE', 'US']);
  });

  it('lists interactions from both sides with the other substance name', () => {
    expect(buildDetail(store, 'sertraline')!.interactions.items[0]).toMatchObject({ otherId: 'psilocybin', otherName: 'Psilocybin', severity: 'major' });
    expect(buildDetail(store, 'psilocybin')!.interactions.items[0].otherId).toBe('sertraline');
  });

  it('includes aliases and handles blank fields and empty sections', () => {
    expect(buildDetail(store, 'psilocybin')!.aliases).toEqual([{ alias: 'Shrooms', type: 'slang' }]);
    const b = buildDetail(store, 'blank')!;
    expect(b.origin).toBeNull();
    expect(b.psychoactive).toBe('Not recorded');
    expect(b.legal.items).toEqual([]);
    expect(b.effects.groups).toEqual([]);
  });
});

describe('source handling', () => {
  it('drops non-http(s) URLs so they never become links', () => {
    expect(resolveSource(store, 's2')!.url).toBeNull();
    expect(resolveSource(store, 's1')!.url).toBe('https://example.org/a');
    expect(resolveSource(store, 'missing')).toBeNull();
  });
});

describe('rendering', () => {
  it('shows source link and last_reviewed_at on every fact and escapes HTML', () => {
    const html = renderDetail(buildDetail(store, 'psilocybin')!, '#/');
    expect(html).not.toContain('<b>bad</b>');
    expect(html).toContain('&#60;b&#62;bad&#60;/b&#62;');
    // legal x2, effects x2 (the risk has no source), interaction x1
    expect(html.match(/Last reviewed <time datetime="2025-01-02">/g)).toHaveLength(5);
    expect(html.match(/href="https:\/\/example.org\/a"/g)!.length).toBeGreaterThanOrEqual(5);
    expect(html).toContain('No linked source yet');
  });

  it('shows Not recorded and empty states', () => {
    const html = renderDetail(buildDetail(store, 'blank')!, '#/?country=US');
    expect(html).toContain('Not recorded');
    expect(html).toContain('No legal status recorded.');
    expect(html).toContain('No effects recorded.');
    expect(html).toContain('No interactions recorded. This does not mean');
    expect(html).toContain('href="#/?country=US"');
  });

  it('shows notes-only uses as unsourced and multi-source uses in a dropdown', () => {
    const html = renderDetail(buildDetail(store, 'sertraline')!, '#/');
    expect(html).toContain('Panic disorder');
    expect(html).toContain('role="tooltip">No linked source yet (course notes)</span>');
    expect(html).toMatch(/<button type="button" class="unsourced"[^>]*>Panic disorder<\/button>/);
    expect(html).toContain('<details class="source pop-details"><summary>2 sources</summary>');
    expect(html).toContain('href="https://example.org/c"');
    expect(html.match(/<details/g)).toHaveLength(1);
  });

  it('renders medical uses as one inline list with no visible unsourced label', () => {
    const html = renderDetail(buildDetail(store, 'sertraline')!, '#/');
    expect(html).toContain('<ul class="inline-list">');
    expect(html).not.toContain('<br>No linked source yet');
    expect(html).toContain('aria-expanded="false"');
  });

  it('renders a single source as a plain link, not a dropdown', () => {
    const html = renderDetail(buildDetail(store, 'psilocybin')!, '#/');
    expect(html).not.toContain('<details');
  });

  it('escapes ids and does not link unsafe source URLs', () => {
    expect(renderNotFound('"><script>', '#/')).not.toContain('<script>');
    const html = sourceHtml({ id: 'x', title: '<i>t</i>', publisher: 'p', url: null, last_reviewed_at: '2025-01-02' });
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('<i>');
  });
});
