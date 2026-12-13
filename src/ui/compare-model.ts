import type { Store } from '../data/store.ts';
import { lookupInteraction } from '../data/store.ts';
import type { Interaction } from '../data/schema.ts';
import { parseHash, serializeHash } from './country-state.ts';
import { resolveSource, type SourceRef } from './detail-model.ts';

/**
 * Pure routing and matrix logic for the interaction compare view (R8, R11.2). No DOM access.
 * Route: `#/compare?ids=a,b,c`. Other query params (country, region) are kept.
 */

export const NO_DATA_TEXT = 'No data recorded';
export const NO_SOURCE_TEXT = 'Not shown: no linked source';

// ---- routing ----

/** Ids from `#/compare?ids=a,b`, trimmed and de-duplicated in order. Null when the hash is not the compare route. */
export function parseCompareRoute(hash: string): { ids: string[] } | null {
  const { path, params } = parseHash(hash);
  if (!/^\/compare\/?$/.test(path)) return null;
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const raw of (params.get('ids') ?? '').split(',')) {
    const id = raw.trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return { ids };
}

/** Compare URL for `ids`. Keeps the other query params of `currentHash`. An empty selection omits `ids`. */
export function compareHref(ids: readonly string[], currentHash = ''): string {
  const { params } = parseHash(currentHash);
  if (ids.length) params.set('ids', ids.join(','));
  else params.delete('ids');
  return serializeHash({ path: '/compare', params });
}

/** The same hash without `ids`, for links that leave the compare view (list, detail). */
export function withoutIds(hash: string): string {
  const state = parseHash(hash);
  state.params.delete('ids');
  return serializeHash(state);
}

// ---- matrix ----

export type Severity = Interaction['severity'];

export type MatrixCell =
  | { kind: 'interaction'; severity: Severity; notes: string; source: SourceRef }
  /** A record exists but its source does not resolve, so it is not shown as fact. */
  | { kind: 'unsourced' }
  /** No record. Never to be read as "safe". */
  | { kind: 'no_data' };

export interface MatrixPair {
  aId: string;
  bId: string;
  aName: string;
  bName: string;
  cell: MatrixCell;
}

export interface Matrix {
  /** Selected ids that exist in the store, in selection order. */
  ids: string[];
  names: string[];
  /** Unknown ids from the URL that were ignored. */
  unknown: string[];
  /** Every unordered pair once: (0,1), (0,2), ..., (n-2,n-1). Empty when fewer than two are selected. */
  pairs: MatrixPair[];
}

export function buildMatrix(store: Store, requested: readonly string[]): Matrix {
  const ids: string[] = [];
  const unknown: string[] = [];
  for (const id of requested) {
    if (ids.includes(id) || unknown.includes(id)) continue;
    (store.substanceById.has(id) ? ids : unknown).push(id);
  }
  const names = ids.map((id) => store.substanceById.get(id)!.common_name);
  const pairs: MatrixPair[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      pairs.push({ aId: ids[i], bId: ids[j], aName: names[i], bName: names[j], cell: buildCell(store, ids[i], ids[j]) });
    }
  }
  return { ids, names, unknown, pairs };
}

function buildCell(store: Store, a: string, b: string): MatrixCell {
  const row = lookupInteraction(store, a, b);
  if (!row) return { kind: 'no_data' };
  const source = resolveSource(store, row.source_id);
  if (!source) return { kind: 'unsourced' };
  return { kind: 'interaction', severity: row.severity, notes: row.notes, source };
}

export const pairKeyOf = (aId: string, bId: string) => `${aId}|${bId}`;

export const severityLabel = (s: Severity) => s[0].toUpperCase() + s.slice(1);
