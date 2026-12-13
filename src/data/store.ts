import Papa from 'papaparse';
import {
  tableSchemas,
  type Alias,
  type Category,
  type Effect,
  type Interaction,
  type MedicalUse,
  type Source,
  type SubstanceEffect,
  type LegalStatus,
  type Substance,
  type SubstanceCategory,
  type SubstanceMedicalUse,
  type TableName,
} from './schema.ts';

export type EvidenceStatus = SubstanceMedicalUse['evidence_status'];

/** Display priority for Medical Role (R3.3). Higher wins. */
export const evidencePriority: Record<EvidenceStatus, number> = {
  approved: 3,
  clinical_trial: 2,
  traditional: 1,
  none: 0,
};

/** Parsed rows per table. Any table may be absent. */
export interface RawTables {
  substances?: Substance[];
  aliases?: Alias[];
  categories?: Category[];
  substance_categories?: SubstanceCategory[];
  substance_medical_uses?: SubstanceMedicalUse[];
  legal_status?: LegalStatus[];
  interactions?: Interaction[];
  medical_uses?: MedicalUse[];
  effects?: Effect[];
  substance_effects?: SubstanceEffect[];
  sources?: Source[];
}

export interface Store {
  substances: Substance[];
  substanceById: Map<string, Substance>;
  /** Normalized alias text -> alias row. */
  aliasIndex: Map<string, Alias>;
  categoriesBySubstance: Map<string, Category[]>;
  /** Every substance has an entry; `none` when it has no medical-use rows. */
  bestEvidenceBySubstance: Map<string, EvidenceStatus>;
  /** Key: `legalKey(substanceId, countryCode)`. Rows include region-specific ones. */
  legalBySubstanceAndCountry: Map<string, LegalStatus[]>;
  /** Key: `pairKey(a, b)`. */
  interactionByPair: Map<string, Interaction>;
  /** Country codes present in legal_status, sorted. */
  countries: string[];
  sourceById: Map<string, Source>;
  medicalUseById: Map<string, MedicalUse>;
  effectById: Map<string, Effect>;
  medicalUsesBySubstance: Map<string, SubstanceMedicalUse[]>;
  effectsBySubstance: Map<string, SubstanceEffect[]>;
  /** Every interaction row that involves the substance, as either side. */
  interactionsBySubstance: Map<string, Interaction[]>;
}

function groupBy<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const list = m.get(key(r)) ?? [];
    list.push(r);
    m.set(key(r), list);
  }
  return m;
}

/** Lowercase and strip diacritics, matching the search normalization. */
export const normalizeText = (s: string) =>
  s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export const legalKey = (substanceId: string, country: string) =>
  `${substanceId}|${country.toUpperCase()}`;

/** Order-independent key for a substance pair. */
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function buildStore(t: RawTables): Store {
  const substances = t.substances ?? [];
  const substanceById = new Map(substances.map((s) => [s.id, s]));

  const aliasIndex = new Map<string, Alias>();
  for (const a of t.aliases ?? []) aliasIndex.set(normalizeText(a.alias), a);

  const categoryById = new Map((t.categories ?? []).map((c) => [c.id, c]));
  const categoriesBySubstance = new Map<string, Category[]>();
  for (const sc of t.substance_categories ?? []) {
    const cat = categoryById.get(sc.category_id);
    if (!cat) continue;
    const list = categoriesBySubstance.get(sc.substance_id) ?? [];
    list.push(cat);
    categoriesBySubstance.set(sc.substance_id, list);
  }

  const bestEvidenceBySubstance = new Map<string, EvidenceStatus>();
  for (const s of substances) bestEvidenceBySubstance.set(s.id, 'none');
  for (const u of t.substance_medical_uses ?? []) {
    const current = bestEvidenceBySubstance.get(u.substance_id) ?? 'none';
    if (evidencePriority[u.evidence_status] > evidencePriority[current]) {
      bestEvidenceBySubstance.set(u.substance_id, u.evidence_status);
    }
  }

  const legalBySubstanceAndCountry = new Map<string, LegalStatus[]>();
  const countries = new Set<string>();
  for (const l of t.legal_status ?? []) {
    const key = legalKey(l.substance_id, l.country_code);
    const list = legalBySubstanceAndCountry.get(key) ?? [];
    list.push(l);
    legalBySubstanceAndCountry.set(key, list);
    countries.add(l.country_code);
  }

  const interactionByPair = new Map<string, Interaction>();
  for (const i of t.interactions ?? []) {
    interactionByPair.set(pairKey(i.substance_a_id, i.substance_b_id), i);
  }

  const interactionsBySubstance = new Map<string, Interaction[]>();
  for (const i of t.interactions ?? []) {
    for (const id of new Set([i.substance_a_id, i.substance_b_id])) {
      const list = interactionsBySubstance.get(id) ?? [];
      list.push(i);
      interactionsBySubstance.set(id, list);
    }
  }

  return {
    sourceById: new Map((t.sources ?? []).map((x) => [x.id, x])),
    medicalUseById: new Map((t.medical_uses ?? []).map((x) => [x.id, x])),
    effectById: new Map((t.effects ?? []).map((x) => [x.id, x])),
    medicalUsesBySubstance: groupBy(t.substance_medical_uses ?? [], (r) => r.substance_id),
    effectsBySubstance: groupBy(t.substance_effects ?? [], (r) => r.substance_id),
    interactionsBySubstance,
    substances,
    substanceById,
    aliasIndex,
    categoriesBySubstance,
    bestEvidenceBySubstance,
    legalBySubstanceAndCountry,
    interactionByPair,
    countries: [...countries].sort(),
  };
}

/**
 * Legal status for a substance in a country (R5.2, R5.3).
 * With a region, prefers the row for that region. Otherwise (or when the region has no row)
 * uses the country-wide row (no region_code). Returns null when nothing applies, never a guess.
 */
export function lookupLegal(
  store: Store,
  substanceId: string,
  country: string,
  region?: string | null,
): LegalStatus | null {
  const rows = store.legalBySubstanceAndCountry.get(legalKey(substanceId, country));
  if (!rows) return null;
  if (region) {
    const r = region.toLowerCase();
    const regional = rows.find((l) => l.region_code?.toLowerCase() === r);
    if (regional) return regional;
  }
  return rows.find((l) => l.region_code === null) ?? null;
}

export function lookupInteraction(store: Store, a: string, b: string): Interaction | null {
  return store.interactionByPair.get(pairKey(a, b)) ?? null;
}

// ---- CSV loading ----

/** Parses one CSV text with its table schema. Throws with file and row on invalid data. */
export function parseTable<T extends TableName>(table: T, text: string): unknown[] {
  const schema = tableSchemas[table];
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: true,
  });
  return parsed.data.map((raw, i) => {
    const result = schema.safeParse(raw);
    if (!result.success) {
      const issue = result.error.issues[0];
      throw new Error(`${table}.csv row ${i + 2}, ${issue.path.join('.') || '(row)'}: ${issue.message}`);
    }
    return result.data;
  });
}

/** Builds a store from `{ tableName: csvText }`. Missing tables are empty. */
export function storeFromCsv(csvByTable: Partial<Record<TableName, string>>): Store {
  const tables: Record<string, unknown[]> = {};
  for (const name of Object.keys(tableSchemas) as TableName[]) {
    const text = csvByTable[name];
    if (text !== undefined) tables[name] = parseTable(name, text);
  }
  return buildStore(tables as RawTables);
}

const files = import.meta.glob('@data/*.csv', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;

/** Loads every `data/<table>.csv` that exists. Bundled at build time. */
export function loadStore(): Store {
  const csvByTable: Partial<Record<TableName, string>> = {};
  for (const [path, text] of Object.entries(files)) {
    const name = path.split('/').pop()!.replace(/\.csv$/, '');
    if (name in tableSchemas) csvByTable[name as TableName] = text;
  }
  return storeFromCsv(csvByTable);
}
