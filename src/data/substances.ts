import Papa from 'papaparse';
import csv from '@data/substances.csv?raw';

export interface Substance {
  id: string;
  common_name: string;
  scientific_name: string | null;
  brand_names: string[];
  drug_class: string[];
  origin_type: string | null;
  is_psychoactive: boolean | null;
  medical_uses: string[];
  key_warnings: string[];
  summary: string;
  source_section: string;
}

const list = (v: string | undefined) =>
  (v ?? '').split(';').map((s) => s.trim()).filter(Boolean);
const blank = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

export function loadSubstances(): Substance[] {
  const { data } = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  return data.map((r) => ({
    id: r.id,
    common_name: r.common_name,
    scientific_name: blank(r.scientific_name),
    brand_names: list(r.brand_names),
    drug_class: list(r.drug_class),
    origin_type: blank(r.origin_type),
    is_psychoactive: blank(r.is_psychoactive) === null ? null : r.is_psychoactive.trim() === 'true',
    medical_uses: list(r.medical_uses),
    key_warnings: list(r.key_warnings),
    summary: r.summary,
    source_section: r.source_section,
  }));
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Returns the alias or field that matched, or null when nothing matches. */
export function matchSubstance(s: Substance, query: string): string | null {
  const q = norm(query.trim());
  if (!q) return '';
  if (norm(s.common_name).includes(q)) return '';
  const brand = s.brand_names.find((b) => norm(b).includes(q));
  if (brand) return brand;
  const cls = s.drug_class.find((c) => norm(c).includes(q));
  if (cls) return cls;
  const use = s.medical_uses.find((u) => norm(u).includes(q));
  return use ?? null;
}
