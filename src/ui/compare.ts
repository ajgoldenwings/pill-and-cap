import type { Store } from '../data/store.ts';
import { esc } from './table-model.ts';
import { listHref } from './detail-model.ts';
import { sourceHtml } from './detail.ts';
import {
  NO_DATA_TEXT,
  NO_SOURCE_TEXT,
  buildMatrix,
  compareHref,
  pairKeyOf,
  parseCompareRoute,
  severityLabel,
  withoutIds,
  type Matrix,
  type MatrixCell,
  type MatrixPair,
} from './compare-model.ts';

const sevClass = { major: 'sev-major', moderate: 'sev-moderate', minor: 'sev-minor' } as const;
const sevIcon = { major: '⛔', moderate: '⚠', minor: 'ℹ' } as const;

/** Visible label for a cell: severity as text + icon + color, or the no-data / no-source text. */
export function cellLabelHtml(cell: MatrixCell): string {
  if (cell.kind === 'interaction') {
    return `<span class="sev ${sevClass[cell.severity]}"><span aria-hidden="true">${sevIcon[cell.severity]}</span> ${esc(severityLabel(cell.severity))}</span>`;
  }
  return `<span class="muted">${esc(cell.kind === 'no_data' ? NO_DATA_TEXT : NO_SOURCE_TEXT)}</span>`;
}

/** Notes and source panel for one pair. */
export function pairDetailHtml(p: MatrixPair): string {
  const title = `${esc(p.aName)} + ${esc(p.bName)}`;
  const c = p.cell;
  if (c.kind === 'interaction') {
    return `<h3>${title}</h3><p>${cellLabelHtml(c)}</p><p>${esc(c.notes)}</p><p>${sourceHtml(c.source)}</p>`;
  }
  if (c.kind === 'unsourced') {
    return `<h3>${title}</h3><p class="muted">${esc(NO_SOURCE_TEXT)}. A record exists but cannot be shown until its source is linked.</p>`;
  }
  return `<h3>${title}</h3><p class="muted">${esc(NO_DATA_TEXT)}. This does not mean the combination is safe.</p>`;
}

/** Matrix table HTML. Upper triangle only: each pair appears once. Every dynamic value is escaped. */
export function matrixHtml(m: Matrix): string {
  if (m.ids.length < 2) return '';
  const cols = m.ids.slice(1);
  const rows = m.ids.slice(0, -1);
  const head = cols.map((_, j) => `<th scope="col">${esc(m.names[j + 1])}</th>`).join('');
  const body = rows
    .map((_, i) => {
      const cells = cols
        .map((_, j) => {
          const col = j + 1;
          if (col <= i) return `<td class="matrix-blank"><span class="sr-only">Same pair shown above</span></td>`;
          const p = m.pairs.find((x) => x.aId === m.ids[i] && x.bId === m.ids[col])!;
          return `<td><button type="button" class="matrix-cell" data-pair="${esc(pairKeyOf(p.aId, p.bId))}" aria-label="${esc(`${p.aName} and ${p.bName}`)}: ${esc(cellText(p.cell))}. Show notes and source.">${cellLabelHtml(p.cell)}</button></td>`;
        })
        .join('');
      return `<tr><th scope="row">${esc(m.names[i])}</th>${cells}</tr>`;
    })
    .join('');
  return `<div class="matrix-scroll" role="region" aria-label="Pairwise interaction matrix" tabindex="0"><table class="matrix"><caption class="sr-only">Pairwise interactions between selected substances</caption><thead><tr><td></td>${head}</tr></thead><tbody>${body}</tbody></table></div><div id="compare-detail" class="compare-detail" aria-live="polite"><p class="muted">Select a cell to see notes and source.</p></div>`;
}

function cellText(c: MatrixCell): string {
  return c.kind === 'interaction' ? severityLabel(c.severity) : c.kind === 'no_data' ? NO_DATA_TEXT : NO_SOURCE_TEXT;
}

/** Checkbox list. Names are matched by the filter text; checked state follows `selected`. */
function pickerHtml(store: Store, selected: ReadonlySet<string>): string {
  const items = [...store.substances]
    .sort((a, b) => a.common_name.localeCompare(b.common_name))
    .map(
      (s) =>
        `<label class="pick" data-name="${esc(s.common_name.toLowerCase())}"><input type="checkbox" value="${esc(s.id)}"${selected.has(s.id) ? ' checked' : ''}> <span>${esc(s.common_name)}</span></label>`,
    )
    .join('');
  return `<fieldset class="picker"><legend>Substances to compare (select two or more)</legend><input type="search" id="compare-filter" aria-label="Filter substances" placeholder="Filter list" autocomplete="off"><div class="pick-list">${items}</div></fieldset>`;
}

function resultHtml(m: Matrix): string {
  const unknown = m.unknown.length
    ? `<p class="muted">Ignored unknown ids: ${esc(m.unknown.join(', '))}.</p>`
    : '';
  const body =
    m.ids.length < 2
      ? `<p class="empty">Select at least two substances to see their interactions.</p>`
      : matrixHtml(m);
  return `${unknown}${body}`;
}

/** Renders the compare view into `host` from the current hash. */
export function showCompare(host: HTMLElement, store: Store, hash: string): void {
  const route = parseCompareRoute(hash);
  const requested = route?.ids ?? [];
  let matrix = buildMatrix(store, requested);
  const back = listHref(withoutIds(hash));

  host.innerHTML = `<article class="detail compare"><p><a class="back" href="${esc(back)}" data-back>← All substances</a></p><h1 class="detail-title" tabindex="-1">Compare interactions</h1><p class="muted">Pairs without a record read “${esc(NO_DATA_TEXT)}”. That is not evidence of safety.</p>${pickerHtml(store, new Set(matrix.ids))}<div id="compare-result">${resultHtml(matrix)}</div></article>`;
  document.title = 'Compare interactions · Pill & Cap';

  const result = host.querySelector<HTMLElement>('#compare-result')!;
  const pairs = () => new Map(matrix.pairs.map((p) => [pairKeyOf(p.aId, p.bId), p]));

  host.querySelector('.pick-list')!.addEventListener('change', () => {
    const ids = [...host.querySelectorAll<HTMLInputElement>('.pick input:checked')].map((i) => i.value);
    matrix = buildMatrix(store, ids);
    result.innerHTML = resultHtml(matrix);
    // Update the URL without a hashchange, so the picker keeps focus. Keeps country and region.
    history.replaceState(null, '', compareHref(matrix.ids, location.hash));
  });

  host.querySelector<HTMLInputElement>('#compare-filter')!.addEventListener('input', (e) => {
    const q = (e.target as HTMLInputElement).value.trim().toLowerCase();
    for (const l of host.querySelectorAll<HTMLElement>('.pick')) l.hidden = q !== '' && !l.dataset.name!.includes(q);
  });

  result.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('button[data-pair]');
    if (!btn) return;
    const p = pairs().get(btn.dataset.pair!);
    if (!p) return;
    for (const b of result.querySelectorAll('button[data-pair]')) b.setAttribute('aria-pressed', String(b === btn));
    result.querySelector('#compare-detail')!.innerHTML = pairDetailHtml(p);
  });

  window.scrollTo(0, 0);
  host.querySelector<HTMLElement>('h1')?.focus();
}
