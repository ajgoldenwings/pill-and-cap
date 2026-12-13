import type { Store } from '../data/store.ts';
import {
  parseHash,
  regionsForCountry,
  resolveSelection,
  withCountry,
  type CountrySelection,
} from './country-state.ts';

const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl
  ? new Intl.DisplayNames(['en'], { type: 'region' })
  : null;

const countryLabel = (code: string) => {
  let name: string | undefined;
  try {
    name = regionNames?.of(code);
  } catch {
    name = undefined;
  }
  return name && name !== code ? `${name} (${code})` : code;
};

/**
 * Country and optional region selectors. The selection lives in the hash query string
 * (`#/?country=US&region=WA`). Calls `onChange` for the initial state and every later change,
 * including back/forward navigation.
 */
export function createCountrySelector(
  host: HTMLElement,
  store: Store,
  onChange: (sel: CountrySelection) => void,
) {
  const countrySel = document.createElement('select');
  countrySel.id = 'country';
  countrySel.setAttribute('aria-label', 'Country for legal status');
  const regionSel = document.createElement('select');
  regionSel.id = 'region';
  regionSel.setAttribute('aria-label', 'Region for legal status');
  host.append(countrySel, regionSel);

  const addOption = (el: HTMLSelectElement, value: string, text: string) => {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    el.append(o);
  };
  addOption(countrySel, '', 'All countries');
  for (const c of store.countries) addOption(countrySel, c, countryLabel(c));

  const fillRegions = (country: string | null, region: string | null) => {
    regionSel.replaceChildren();
    addOption(regionSel, '', 'Whole country');
    const regions = country ? regionsForCountry(store, country) : [];
    for (const r of regions) addOption(regionSel, r, r);
    regionSel.hidden = regions.length === 0;
    regionSel.value = region ?? '';
  };

  const apply = (sel: CountrySelection) => {
    countrySel.value = sel.country ?? '';
    fillRegions(sel.country, sel.region);
    onChange(sel);
  };

  const fromHash = () =>
    resolveSelection(
      location.hash,
      navigator.languages?.length ? navigator.languages : [navigator.language],
      store.countries,
      (c) => regionsForCountry(store, c),
    );

  const read = (): CountrySelection => ({
    country: countrySel.value || null,
    region: regionSel.value || null,
  });

  const write = (sel: CountrySelection) => {
    const next = withCountry(location.hash, sel);
    if (next !== location.hash) history.pushState(null, '', next);
  };

  countrySel.addEventListener('change', () => {
    const sel = { country: countrySel.value || null, region: null };
    fillRegions(sel.country, null);
    write(sel);
    onChange(sel);
  });
  regionSel.addEventListener('change', () => {
    const sel = read();
    write(sel);
    onChange(sel);
  });
  // pushState does not fire hashchange; this handles back/forward and edited URLs.
  const onNav = () => apply(fromHash());
  window.addEventListener('popstate', onNav);
  window.addEventListener('hashchange', onNav);

  // Initial state. Persist a locale-derived default so the URL is shareable (R5.5).
  const initial = fromHash();
  if (parseHash(location.hash).params.get('country') === null) {
    history.replaceState(null, '', withCountry(location.hash, initial));
  }
  apply(initial);
}
