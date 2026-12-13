import type { Store } from '../data/store.ts';
import { normalizeText } from '../data/store.ts';
import type { Effect, Interaction, SubstanceEffect } from '../data/schema.ts';
import { parseHash, serializeHash } from './country-state.ts';
import { NOT_RECORDED_TEXT, legalLabel, roleLabel } from './table-model.ts';

/**
 * Pure view-model and routing for the detail view (R6, R11.2). No DOM access.
 * A fact row is only included when its source resolves. Rows without one are counted, never shown.
 */

// ---- routing ----

export type Route = { view: 'list' } | { view: 'detail'; id: string };

/** `#/s/<id>?country=US` -> detail route. Anything else is the list. */
export function parseRoute(hash: string): Route {
  const { path } = parseHash(hash);
  const m = /^\/s\/([^/]+)\/?$/.exec(path);
  if (!m) return { view: 'list' };
  try {
    return { view: 'detail', id: decodeURIComponent(m[1]) };
  } catch {
    return { view: 'list' };
  }
}

/** Detail URL for a substance. Keeps the query string (country, region) of `currentHash`. */
export function detailHref(id: string, currentHash = ''): string {
  const { params } = parseHash(currentHash);
  return serializeHash({ path: `/s/${encodeURIComponent(id)}`, params });
}

/** List URL that keeps the query string of `currentHash`. */
export function listHref(currentHash = ''): string {
  const { params } = parseHash(currentHash);
  return serializeHash({ path: '/', params });
}

// ---- model ----

export interface SourceRef {
  id: string;
  title: string;
  publisher: string;
  /** Only http(s) URLs are kept; anything else is dropped so it can never become a link. */
  url: string | null;
  last_reviewed_at: string;
}

export function resolveSource(store: Store, id: string): SourceRef | null {
  const s = store.sourceById.get(id);
  if (!s) return null;
  const url = /^https?:\/\//i.test(s.url) ? s.url : null;
  return { id: s.id, title: s.title, publisher: s.publisher, url, last_reviewed_at: s.last_reviewed_at };
}

/** Adds a resolved source once. Unresolvable sources are dropped. */
function addSource(list: SourceRef[], src: SourceRef | null): void {
  if (src && !list.some((x) => x.id === src.id)) list.push(src);
}

export interface MedicalUseItem {
  name: string;
  /** Evidence label, or null for uses that only exist in the course notes. */
  evidence: string | null;
  /** Linked sources. Empty means no linked source yet. */
  sources: SourceRef[];
  /** True when the use comes from the substance's course notes, not from a sourced row. */
  fromNotes: boolean;
}
export interface LegalItem {
  country: string;
  region: string | null;
  schedule_label: string;
  status: string;
  /** True when this row is for the selected country. */
  selected: boolean;
  source: SourceRef;
}
export interface EffectItem {
  name: string;
  likelihood: string;
  /** Raw likelihood value, or null when not recorded. Used by the effect chart. */
  likelihood_value: SubstanceEffect['likelihood'] | null;
  /** Linked sources. Empty means no linked source yet. */
  sources: SourceRef[];
}
export interface EffectGroup {
  type: Effect['effect_type'];
  label: string;
  items: EffectItem[];
}
export interface InteractionItem {
  otherId: string;
  otherName: string;
  severity: Interaction['severity'];
  notes: string;
  source: SourceRef;
}
export interface Section<T> {
  items: T[];
  /** Rows left out because their source is missing. */
  hidden: number;
}

export interface DetailModel {
  id: string;
  name: string;
  scientific_name: string | null;
  origin: string | null;
  psychoactive: string;
  summary: string | null;
  /** Where the summary text came from. It has no linked source, so the view labels it. */
  summary_origin: string | null;
  brands: string[];
  aliases: { alias: string; type: string }[];
  categories: string[];
  medicalUses: { items: MedicalUseItem[] };
  legal: Section<LegalItem>;
  effects: { groups: EffectGroup[] };
  interactions: Section<InteractionItem>;
}

export const effectTypeOrder: Effect['effect_type'][] = ['desired', 'neutral', 'side_effect', 'risk'];
export const effectTypeLabels: Record<Effect['effect_type'], string> = {
  desired: 'Desired effects',
  neutral: 'Neutral effects',
  side_effect: 'Side effects',
  risk: 'Risks',
};
const likelihoodLabels: Record<NonNullable<SubstanceEffect['likelihood']>, string> = {
  rare: 'Rare',
  uncommon: 'Uncommon',
  common: 'Common',
  very_common: 'Very common',
};
const severityRank: Record<Interaction['severity'], number> = { major: 0, moderate: 1, minor: 2 };

export const likelihoodLabel = (l: SubstanceEffect['likelihood'] | undefined) =>
  l ? likelihoodLabels[l] : NOT_RECORDED_TEXT;

/** Builds the detail model, or null when the id is unknown. */
export function buildDetail(store: Store, id: string, country: string | null = null): DetailModel | null {
  const s = store.substanceById.get(id);
  if (!s) return null;
  const sel = country?.toUpperCase() ?? null;

  const aliases = [...store.aliasIndex.values()]
    .filter((a) => a.substance_id === id)
    .map((a) => ({ alias: a.alias, type: a.alias_type }))
    .sort((a, b) => a.alias.localeCompare(b.alias));

  const categories = (store.categoriesBySubstance.get(id) ?? []).map((c) => c.name);

  // Medical uses: sourced rows (merged per use), then notes-only uses with no linked source
  const useMap = new Map<string, MedicalUseItem>();
  for (const u of store.medicalUsesBySubstance.get(id) ?? []) {
    const name = store.medicalUseById.get(u.medical_use_id)?.name;
    if (!name) continue;
    const key = normalizeText(name);
    let item = useMap.get(key);
    if (!item) {
      item = { name, evidence: roleLabel(u.evidence_status === 'none' ? null : u.evidence_status), sources: [], fromNotes: false };
      useMap.set(key, item);
    }
    addSource(item.sources, resolveSource(store, u.source_id));
  }
  for (const n of s.medical_uses) {
    const key = normalizeText(n);
    if (!useMap.has(key)) useMap.set(key, { name: n, evidence: null, sources: [], fromNotes: true });
  }
  const uses = [...useMap.values()];

  // Legal status
  const legal: LegalItem[] = [];
  let legalHidden = 0;
  for (const rows of store.legalBySubstanceAndCountry.values()) {
    for (const l of rows) {
      if (l.substance_id !== id) continue;
      const source = resolveSource(store, l.source_id);
      if (!source) legalHidden++;
      else {
        legal.push({
          country: l.country_code,
          region: l.region_code,
          schedule_label: l.schedule_label,
          status: legalLabel(l.status),
          selected: sel !== null && l.country_code.toUpperCase() === sel,
          source,
        });
      }
    }
  }
  legal.sort(
    (a, b) =>
      Number(b.selected) - Number(a.selected) ||
      a.country.localeCompare(b.country) ||
      (a.region ?? '').localeCompare(b.region ?? ''),
  );

  // Effects, grouped by effect_type. Rows for the same effect are merged and their sources collected.
  const effectMap = new Map<string, { type: Effect['effect_type']; item: EffectItem }>();
  for (const se of store.effectsBySubstance.get(id) ?? []) {
    const effect = store.effectById.get(se.effect_id);
    if (!effect) continue;
    let entry = effectMap.get(effect.id);
    if (!entry) {
      entry = {
        type: effect.effect_type,
        item: { name: effect.name, likelihood: likelihoodLabel(se.likelihood), likelihood_value: se.likelihood ?? null, sources: [] },
      };
      effectMap.set(effect.id, entry);
    }
    addSource(entry.item.sources, resolveSource(store, se.source_id));
  }
  const byType = new Map<Effect['effect_type'], EffectItem[]>();
  for (const { type, item } of effectMap.values()) {
    const list = byType.get(type) ?? [];
    list.push(item);
    byType.set(type, list);
  }
  const groups = effectTypeOrder
    .filter((t) => byType.has(t))
    .map((t) => ({
      type: t,
      label: effectTypeLabels[t],
      items: byType.get(t)!.sort((a, b) => a.name.localeCompare(b.name)),
    }));

  // Interactions, most severe first
  const interactions: InteractionItem[] = [];
  let interactionsHidden = 0;
  for (const i of store.interactionsBySubstance.get(id) ?? []) {
    const source = resolveSource(store, i.source_id);
    const otherId = i.substance_a_id === id ? i.substance_b_id : i.substance_a_id;
    if (!source) {
      interactionsHidden++;
      continue;
    }
    interactions.push({
      otherId,
      otherName: store.substanceById.get(otherId)?.common_name ?? otherId,
      severity: i.severity,
      notes: i.notes,
      source,
    });
  }
  interactions.sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || a.otherName.localeCompare(b.otherName));

  return {
    id: s.id,
    name: s.common_name,
    scientific_name: s.scientific_name,
    origin: s.origin_type ? s.origin_type.replace(/_/g, ' ') : null,
    psychoactive: s.is_psychoactive === null ? NOT_RECORDED_TEXT : s.is_psychoactive ? 'Yes' : 'No',
    summary: s.summary || null,
    summary_origin: s.source_section ? `Course notes, section: ${s.source_section}` : 'Course notes',
    brands: s.brand_names,
    aliases,
    categories: categories.length ? categories : s.drug_class,
    medicalUses: { items: uses },
    legal: { items: legal, hidden: legalHidden },
    effects: { groups },
    interactions: { items: interactions, hidden: interactionsHidden },
  };
}
