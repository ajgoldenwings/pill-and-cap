import type { Store } from '../data/store.ts';

/** Pure URL-state and locale logic for the country selector (R5.4, R5.5). No DOM access. */

export interface HashState {
  /** Route path, e.g. `/` or `/s/psilocybin`. */
  path: string;
  params: URLSearchParams;
}

/** Value written for an explicit "All countries" choice, so a shared link does not fall back to the locale default. */
export const NO_COUNTRY = 'none';

/** Splits `#/path?a=b` into path and params. An empty or malformed hash gives path `/`. */
export function parseHash(hash: string): HashState {
  const raw = hash.replace(/^#/, '');
  const q = raw.indexOf('?');
  const path = (q === -1 ? raw : raw.slice(0, q)) || '/';
  const params = new URLSearchParams(q === -1 ? '' : raw.slice(q + 1));
  return { path: path.startsWith('/') ? path : `/${path}`, params };
}

export function serializeHash(state: HashState): string {
  const qs = state.params.toString();
  return `#${state.path}${qs ? `?${qs}` : ''}`;
}

/** R12.4: country used while the country selector is hidden. */
export const DEFAULT_COUNTRY = 'US';

export interface CountrySelection {
  country: string | null;
  region: string | null;
}

/** Country codes are matched case-insensitively and normalized to upper case. */
const normCountry = (c: string) => c.trim().toUpperCase();

/**
 * Returns a new hash with the selection applied. Keeps the path and any other params.
 * A null country is written as `country=none`; the region is only kept when a country is set.
 */
export function withCountry(hash: string, sel: CountrySelection): string {
  const state = parseHash(hash);
  state.params.set('country', sel.country ? normCountry(sel.country) : NO_COUNTRY);
  if (sel.country && sel.region) state.params.set('region', sel.region);
  else state.params.delete('region');
  return serializeHash(state);
}

/** Region subtag of a BCP 47 tag: `en-US` -> `US`, `zh-Hant-TW` -> `TW`, `en` -> null. */
export function regionFromLocale(tag: string): string | null {
  const parts = tag.split(/[-_]/).slice(1);
  const region = parts.find((p) => /^[A-Za-z]{2}$/.test(p) || /^\d{3}$/.test(p));
  return region && /^[A-Za-z]{2}$/.test(region) ? region.toUpperCase() : null;
}

/** First browser language whose region is in `available`; otherwise null (R5.4). */
export function defaultCountryFromLocale(languages: readonly string[], available: readonly string[]): string | null {
  const set = new Set(available.map(normCountry));
  for (const tag of languages) {
    const region = regionFromLocale(tag);
    if (region && set.has(region)) return region;
  }
  return null;
}

/** Region codes with a legal row in the country, sorted. */
export function regionsForCountry(store: Store, country: string): string[] {
  const c = normCountry(country);
  const out = new Set<string>();
  for (const rows of store.legalBySubstanceAndCountry.values()) {
    for (const l of rows) if (normCountry(l.country_code) === c && l.region_code) out.add(l.region_code);
  }
  return [...out].sort();
}

/**
 * Initial selection. The URL wins (R5.5): `country=none` means none, a known code selects it.
 * Without a usable URL value, the browser locale is tried, then none.
 */
export function resolveSelection(
  hash: string,
  languages: readonly string[],
  available: readonly string[],
  regionsOf: (country: string) => readonly string[] = () => [],
): CountrySelection {
  const params = parseHash(hash).params;
  const raw = params.get('country');
  const known = new Set(available.map(normCountry));
  let country: string | null;
  if (raw !== null && raw.trim().toLowerCase() === NO_COUNTRY) country = null;
  else if (raw !== null && known.has(normCountry(raw))) country = normCountry(raw);
  else country = defaultCountryFromLocale(languages, available);

  let region: string | null = null;
  const rawRegion = params.get('region');
  if (country && rawRegion) {
    region = regionsOf(country).find((r) => r.toLowerCase() === rawRegion.toLowerCase()) ?? null;
  }
  return { country, region };
}
