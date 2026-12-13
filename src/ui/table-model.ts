import { evidencePriority, legalKey, lookupLegal, type EvidenceStatus, type Store } from '../data/store.ts';
import type { LegalStatus } from '../data/schema.ts';

/** Pure row building and cell formatting for the reference table (R3.1, R3.3, R3.6). No DOM access. */

export type LegalValue = LegalStatus['status'];

export interface TableRow {
  id: string;
  name: string;
  brand_names: string[];
  origin: string | null;
  /** Effect class names. */
  classes: string[];
  /** Highest-priority evidence status, or null when nothing is recorded. */
  role: EvidenceStatus | null;
  /** Legal status in the selected country, or null for "No data". */
  legal: LegalValue | null;
  legal_label: string | null;
  /** Shown instead of "No data" when no country is selected: status counts across countries. */
  legal_summary?: string | null;
}

export const NOT_RECORDED_TEXT = 'Not recorded';
export const NO_DATA_TEXT = 'No data';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const notRecordedHtml = () => `<span class="muted">${NOT_RECORDED_TEXT}</span>`;

const legalOrder: LegalValue[] = ['otc', 'prescription', 'controlled', 'restricted', 'illegal'];

/**
 * Status counts across countries, e.g. "Illegal in 3, Prescription in 1 countries" (R5.4).
 * Counts one status per country (country-wide row if present, else the first row). Null when no rows exist.
 */
export function summarizeLegal(store: Store, substanceId: string): string | null {
  const counts = new Map<LegalValue, number>();
  for (const c of store.countries) {
    const rows = store.legalBySubstanceAndCountry.get(legalKey(substanceId, c));
    if (!rows?.length) continue;
    const status = (rows.find((l) => l.region_code === null) ?? rows[0]).status;
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  if (!counts.size) return null;
  const parts = legalOrder
    .filter((k) => counts.has(k))
    .map((k) => `${legalBadges[k].label} in ${counts.get(k)}`);
  return `${parts.join(', ')} ${[...counts.values()].reduce((a, b) => a + b, 0) === 1 ? 'country' : 'countries'}`;
}

/**
 * Builds one row per substance.
 * Effect class comes from category joins; when a substance has none, its `drug_class` list is used.
 * Medical Role is the best evidence status. `none` and "no rows" both show as not recorded.
 * Legal status is looked up for `country`; without a country or a matching row it is null ("No data").
 */
export function buildRows(store: Store, country: string | null = null, region: string | null = null): TableRow[] {
  return store.substances.map((s) => {
    const cats = (store.categoriesBySubstance.get(s.id) ?? []).map((c) => c.name);
    const best = store.bestEvidenceBySubstance.get(s.id) ?? 'none';
    const legal = country ? lookupLegal(store, s.id, country, region) : null;
    const summary = country ? null : summarizeLegal(store, s.id);
    return {
      id: s.id,
      name: s.common_name,
      brand_names: s.brand_names,
      origin: s.origin_type,
      classes: cats.length ? cats : s.drug_class,
      role: best === 'none' ? null : best,
      legal: legal?.status ?? null,
      legal_label: legal?.schedule_label ?? null,
      legal_summary: summary,
    };
  });
}

// ---- badges: always an icon plus text, never color alone ----

interface BadgeSpec {
  label: string;
  icon: string;
  cls: string;
}

const roleBadges: Record<Exclude<EvidenceStatus, 'none'>, BadgeSpec> = {
  approved: { label: 'Approved use', icon: '✔', cls: 'sev-minor' },
  clinical_trial: { label: 'Clinical trial', icon: '◔', cls: 'status-info' },
  traditional: { label: 'Traditional use', icon: '❦', cls: 'sev-moderate' },
};

const legalBadges: Record<LegalValue, BadgeSpec> = {
  otc: { label: 'Over the counter', icon: '✔', cls: 'sev-minor' },
  prescription: { label: 'Prescription', icon: '℞', cls: 'status-info' },
  controlled: { label: 'Controlled', icon: '⚠', cls: 'sev-moderate' },
  restricted: { label: 'Restricted', icon: '⚠', cls: 'sev-moderate' },
  illegal: { label: 'Illegal', icon: '⛔', cls: 'sev-major' },
};

const badge = (b: BadgeSpec, extra = '') =>
  `<span class="sev ${b.cls}"><span aria-hidden="true">${b.icon}</span> ${esc(b.label)}${extra}</span>`;

export const roleLabel = (r: EvidenceStatus | null) => (r && r !== 'none' ? roleBadges[r].label : NOT_RECORDED_TEXT);
export const legalLabel = (l: LegalValue | null) => (l ? legalBadges[l].label : NO_DATA_TEXT);

/** With an `id`, the name links to the detail view (`#/s/<id>`); main.ts keeps the country query on click. */
export function formatName(name: string, brands: string[], id?: string): string {
  if (!name) return notRecordedHtml();
  const b = brands.length ? ` <span class="muted">(${esc(brands.join(', '))})</span>` : '';
  const label = `<strong>${esc(name)}</strong>`;
  const linked = id ? `<a href="#/s/${encodeURIComponent(id)}" data-detail="${esc(id)}">${label}</a>` : label;
  return `${linked}${b}`;
}

export function formatOrigin(origin: string | null): string {
  return origin ? esc(origin.replace(/_/g, ' ')) : notRecordedHtml();
}

export function formatClasses(classes: string[]): string {
  if (!classes.length) return notRecordedHtml();
  return classes
    .map((c) => `<span class="badge"><span aria-hidden="true">◆</span> ${esc(c)}</span>`)
    .join(' ');
}

export function formatRole(role: EvidenceStatus | null): string {
  return role && role !== 'none' ? badge(roleBadges[role]) : notRecordedHtml();
}

export function formatLegal(
  legal: LegalValue | null,
  scheduleLabel: string | null = null,
  summary: string | null = null,
): string {
  if (!legal && summary) return `<span class="muted">${esc(summary)}</span>`;
  if (!legal) {
    return `<span class="sev status-nodata"><span aria-hidden="true">∅</span> ${NO_DATA_TEXT}</span>`;
  }
  const extra = scheduleLabel ? ` <span class="muted-in-badge">(${esc(scheduleLabel)})</span>` : '';
  return badge(legalBadges[legal], extra);
}

// ---- sorting ----

/** Medical Role sorts by evidence priority; blank sorts last when ascending. */
export const roleRank = (r: EvidenceStatus | null) => (r ? evidencePriority[r] : -1);

export const compareRole = (a: EvidenceStatus | null, b: EvidenceStatus | null) => roleRank(b) - roleRank(a);

export const compareText = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').localeCompare(b ?? '');

export const compareClasses = (a: string[], b: string[]) => compareText(a[0], b[0]);
