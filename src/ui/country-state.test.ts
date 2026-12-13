import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COUNTRY,
  defaultCountryFromLocale,
  parseHash,
  regionFromLocale,
  resolveSelection,
  withCountry,
} from './country-state.ts';

const available = ['CA', 'DE', 'US'];
const regions = (c: string) => (c === 'US' ? ['CA', 'WA'] : []);

describe('parseHash', () => {
  it('parses path and params', () => {
    const s = parseHash('#/compare?ids=a,b&country=US');
    expect(s.path).toBe('/compare');
    expect(s.params.get('country')).toBe('US');
  });
  it('defaults to / for empty hash', () => {
    expect(parseHash('').path).toBe('/');
    expect(parseHash('#').path).toBe('/');
    expect(parseHash('#/?country=DE').path).toBe('/');
  });
});

describe('withCountry', () => {
  it('serializes country and region', () => {
    expect(withCountry('', { country: 'us', region: 'WA' })).toBe('#/?country=US&region=WA');
  });
  it('keeps path and other params, drops region without country', () => {
    expect(withCountry('#/compare?ids=a&region=WA', { country: null, region: 'WA' })).toBe(
      '#/compare?ids=a&country=none',
    );
  });
  it('round-trips through resolveSelection', () => {
    const hash = withCountry('#/', { country: 'US', region: 'WA' });
    expect(resolveSelection(hash, [], available, regions)).toEqual({ country: 'US', region: 'WA' });
  });
});

describe('locale default', () => {
  it('extracts the region subtag', () => {
    expect(regionFromLocale('en-US')).toBe('US');
    expect(regionFromLocale('zh-Hant-tw')).toBe('TW');
    expect(regionFromLocale('en')).toBeNull();
    expect(regionFromLocale('es-419')).toBeNull();
  });
  it('picks the first language that matches available data', () => {
    expect(defaultCountryFromLocale(['fr-FR', 'de-DE', 'en-US'], available)).toBe('DE');
  });
  it('returns null when nothing matches', () => {
    expect(defaultCountryFromLocale(['fr-FR', 'en'], available)).toBeNull();
    expect(defaultCountryFromLocale([], available)).toBeNull();
  });
});

describe('resolveSelection', () => {
  it('uses the locale when the URL has no country', () => {
    expect(resolveSelection('#/', ['en-US'], available).country).toBe('US');
  });
  it('URL wins over locale', () => {
    expect(resolveSelection('#/?country=de', ['en-US'], available).country).toBe('DE');
  });
  it('country=none overrides the locale', () => {
    expect(resolveSelection('#/?country=none', ['en-US'], available).country).toBeNull();
  });
  it('ignores unknown country and falls back to locale, then none', () => {
    expect(resolveSelection('#/?country=ZZ', ['en-US'], available).country).toBe('US');
    expect(resolveSelection('#/?country=ZZ', ['fr-FR'], available).country).toBeNull();
  });
  it('ignores an unknown region', () => {
    expect(resolveSelection('#/?country=US&region=XX', [], available, regions).region).toBeNull();
  });
});

describe('hidden selector default (R12.4)', () => {
  it('defaults the country to US, which is an available country', () => {
    expect(DEFAULT_COUNTRY).toBe('US');
    expect(available).toContain(DEFAULT_COUNTRY);
  });
});
