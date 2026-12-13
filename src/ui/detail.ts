import type { Store } from '../data/store.ts';
import { esc, notRecordedHtml } from './table-model.ts';
import {
  buildDetail,
  listHref,
  type DetailModel,
  type MedicalUseItem,
  type Section,
  type SourceRef,
} from './detail-model.ts';
import { DEFAULT_COUNTRY, parseHash } from './country-state.ts';
import type { Chart } from 'chart.js';
import {
  buildEffectChartData,
  createEffectChart,
  destroyThemedChart,
  effectChartSummary,
  effectTableHtml,
  hasEffectChartData,
} from './charts.ts';

const orNotRecorded = (v: string | null | undefined) => (v ? esc(v) : notRecordedHtml());

/** Source title (linked when the URL is http/https), publisher, and review date. */
export function sourceHtml(s: SourceRef): string {
  const title = s.url
    ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>`
    : esc(s.title);
  return `<span class="source">Source: ${title}, ${esc(s.publisher)}. Last reviewed <time datetime="${esc(s.last_reviewed_at)}">${esc(s.last_reviewed_at)}</time></span>`;
}

/** Link to one source plus its review date, for the multi-source dropdown. */
function sourceItemHtml(s: SourceRef): string {
  const title = s.url
    ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>`
    : esc(s.title);
  return `${title}, ${esc(s.publisher)}. Last reviewed <time datetime="${esc(s.last_reviewed_at)}">${esc(s.last_reviewed_at)}</time>`;
}

/**
 * Sources for one fact. None: the unsourced label. One: a source link. Several: a dropdown
 * (<details>) listing each source with its review date.
 */
export function sourcesHtml(sources: SourceRef[], unsourcedLabel: string): string {
  if (sources.length === 0) return `<span class="source muted">${esc(unsourcedLabel)}</span>`;
  if (sources.length === 1) return sourceHtml(sources[0]);
  return multiSourceHtml(sources);
}

function multiSourceHtml(sources: SourceRef[]): string {
  return `<details class="source pop-details"><summary>${sources.length} sources</summary><ul class="fact-list pop">${sources
    .map((s) => `<li>${sourceItemHtml(s)}</li>`)
    .join('')}</ul></details>`;
}

let tipCounter = 0;

/**
 * A focusable item with a dotted underline whose "no linked source" text shows on hover and on
 * press, tap, Enter or Space. Escape closes it. The text is also in a visually-hidden-until-open
 * element tied to the button with aria-describedby, so it never relies on color or hover alone.
 */
export function unsourcedItemHtml(name: string, label: string): string {
  const id = `tip-${++tipCounter}`;
  return `<span class="tip-wrap"><button type="button" class="unsourced" aria-expanded="false" aria-describedby="${id}" data-tip>${esc(name)}</button><span class="tip" id="${id}" role="tooltip">${esc(label)}</span></span>`;
}

/** One medical use for the inline comma-separated list. */
export function medicalUseHtml(u: MedicalUseItem): string {
  const badge = u.evidence ? ` <span class="badge">${esc(u.evidence)}</span>` : '';
  if (u.sources.length === 0) {
    return `${unsourcedItemHtml(u.name, u.fromNotes ? 'No linked source yet (course notes)' : 'No linked source yet')}${badge}`;
  }
  if (u.sources.length === 1) {
    const s = u.sources[0];
    const full = `${s.title}, ${s.publisher}. Last reviewed ${s.last_reviewed_at}`;
    const link = s.url
      ? ` <a class="src-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" title="${esc(full)}" aria-label="source: ${esc(full)}">source</a>`
      : ` <span class="source" title="${esc(full)}">source: ${esc(s.title)}</span>`;
    return `<strong>${esc(u.name)}</strong>${badge}${link}`;
  }
  return `<strong>${esc(u.name)}</strong>${badge} ${multiSourceHtml(u.sources)}`;
}

function closeTips(host: ParentNode, except: Element | null = null): void {
  host.querySelectorAll('.tip-wrap.open').forEach((w) => {
    if (w === except) return;
    w.classList.remove('open');
    w.querySelector('[data-tip]')?.setAttribute('aria-expanded', 'false');
  });
}

const wired = new WeakSet<HTMLElement>();

/** Click/tap/keyboard toggling, outside-click and Escape closing for tips and source dropdowns. */
function wireTips(host: HTMLElement): void {
  if (wired.has(host)) return;
  wired.add(host);
  host.addEventListener('click', (e) => {
    const t = e.target as Element;
    const btn = t.closest<HTMLElement>('[data-tip]');
    const wrap = btn?.closest<HTMLElement>('.tip-wrap') ?? null;
    closeTips(host, wrap);
    host.querySelectorAll<HTMLDetailsElement>('details.pop-details[open]').forEach((d) => {
      if (!d.contains(t)) d.open = false;
    });
    if (!btn || !wrap) return;
    const open = wrap.classList.toggle('open');
    wrap.classList.remove('dismissed');
    btn.setAttribute('aria-expanded', String(open));
    const tip = wrap.querySelector<HTMLElement>('.tip');
    if (open && tip) {
      tip.style.left = '0px';
      const r = tip.getBoundingClientRect();
      const over = r.right - (document.documentElement.clientWidth - 8);
      if (over > 0) tip.style.left = `${-over}px`;
    }
  });
  host.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    let focusTo: HTMLElement | null = null;
    host.querySelectorAll<HTMLElement>('.tip-wrap').forEach((w) => {
      if (w.classList.contains('open') || w.matches(':hover')) {
        w.classList.remove('open');
        w.classList.add('dismissed');
        const b = w.querySelector<HTMLElement>('[data-tip]');
        b?.setAttribute('aria-expanded', 'false');
        if (w.contains(document.activeElement)) focusTo = b;
      }
    });
    host.querySelectorAll<HTMLDetailsElement>('details.pop-details[open]').forEach((d) => {
      d.open = false;
      if (d.contains(document.activeElement)) focusTo = d.querySelector('summary');
    });
    (focusTo as HTMLElement | null)?.focus();
  });
  host.addEventListener('mouseout', (e) => {
    const w = (e.target as Element).closest('.tip-wrap.dismissed');
    if (w && !w.contains(e.relatedTarget as Node | null)) w.classList.remove('dismissed');
  });
}

const sevClass = { major: 'sev-major', moderate: 'sev-moderate', minor: 'sev-minor' } as const;
const sevIcon = { major: '⛔', moderate: '⚠', minor: 'ℹ' } as const;

const hiddenNote = (n: number) =>
  n > 0
    ? `<p class="muted">${n} ${n === 1 ? 'entry is' : 'entries are'} not shown because ${n === 1 ? 'it has' : 'they have'} no linked source.</p>`
    : '';

const empty = (what: string) => `<p class="empty">${esc(what)}</p>`;

function section(id: string, title: string, body: string): string {
  return `<section class="detail-section" aria-labelledby="d-${id}"><h2 id="d-${id}">${esc(title)}</h2>${body}</section>`;
}

const list = (items: string[]) => `<ul class="fact-list">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

function factList<T>(sec: Section<T>, emptyText: string, row: (t: T) => string): string {
  const body = sec.items.length ? list(sec.items.map(row)) : empty(emptyText);
  return body + hiddenNote(sec.hidden);
}

/** Canvas for the effect likelihood chart, or an empty string (empty state) when nothing can be plotted. */
function effectChartHtml(m: DetailModel): string {
  const data = buildEffectChartData(m.effects.groups);
  if (!hasEffectChartData(data)) return '';
  const height = Math.max(160, data.labels.length * 30 + 90);
  const note = data.unspecified.length
    ? `<p class="muted">Likelihood unspecified (not plotted): ${esc(data.unspecified.map((u) => u.name).join(', '))}.</p>`
    : '';
  return `<div class="chart-wrap" style="height:${height}px"><canvas id="effect-chart" role="img" aria-label="${esc(effectChartSummary(data))}"></canvas></div>${effectTableHtml(data)}${note}`;
}

let detailCharts: Chart[] = [];

/** Destroy charts created by the detail view. Call on every route change. */
export function disposeDetailCharts(): void {
  for (const c of detailCharts) destroyThemedChart(c);
  detailCharts = [];
}

/** Full detail HTML for a model. Every dynamic value is escaped. */
export function renderDetail(m: DetailModel, backHref: string): string {
  const parts: string[] = [];

  parts.push(
    `<p><a class="back" href="${esc(backHref)}" data-back>← All substances</a></p>`,
    `<h1 class="detail-title">${esc(m.name)}</h1>`,
  );

  parts.push(
    section(
      'summary',
      'Summary',
      (m.summary
        ? `<p>${esc(m.summary)}</p><p class="muted">No linked source yet. From: ${esc(m.summary_origin ?? 'notes')}.</p>`
        : empty('No summary recorded.')) +
        `<dl class="facts"><dt>Origin</dt><dd>${orNotRecorded(m.origin)}</dd><dt>Psychoactive</dt><dd>${esc(m.psychoactive)}</dd></dl>`,
    ),
  );

  const names =
    `<dl class="facts"><dt>Common name</dt><dd>${esc(m.name)}</dd>` +
    `<dt>Scientific name</dt><dd>${orNotRecorded(m.scientific_name)}</dd>` +
    `<dt>Brand names</dt><dd>${m.brands.length ? esc(m.brands.join(', ')) : notRecordedHtml()}</dd>` +
    `<dt>Aliases</dt><dd>${m.aliases.length ? esc(m.aliases.map((a) => `${a.alias} (${a.type})`).join(', ')) : notRecordedHtml()}</dd></dl>`;
  parts.push(section('names', 'Names and aliases', names));

  parts.push(
    section(
      'categories',
      'Categories',
      m.categories.length
        ? `<p>${m.categories.map((c) => `<span class="badge"><span aria-hidden="true">◆</span> ${esc(c)}</span>`).join(' ')}</p>`
        : empty('No categories recorded.'),
    ),
  );

  parts.push(
    section(
      'uses',
      'Medical uses',
      m.medicalUses.items.length
        ? `<ul class="inline-list">${m.medicalUses.items.map((u) => `<li>${medicalUseHtml(u)}</li>`).join('')}</ul>`
        : empty('No medical uses recorded.'),
    ),
  );

  parts.push(
    section(
      'legal',
      'Legal status by country',
      factList(m.legal, 'No legal status recorded.', (l) =>
        `<strong>${esc(l.country)}${l.region ? ` / ${esc(l.region)}` : ''}</strong>${l.selected ? ' <span class="badge">Selected country</span>' : ''}: ${esc(l.status)} (${esc(l.schedule_label)})<br>${sourceHtml(l.source)}`,
      ),
    ),
  );

  const effects = m.effects.groups.length
    ? m.effects.groups
        .map(
          (g) =>
            `<h3>${esc(g.label)}</h3>${list(
              g.items.map(
                (e) =>
                  `${e.sources.length === 0 ? unsourcedItemHtml(e.name, 'No linked source yet') : `<strong>${esc(e.name)}</strong>`} <span class="muted">Likelihood: ${esc(e.likelihood)}</span>${e.sources.length ? `<br>${sourcesHtml(e.sources, '')}` : ''}`,
              ),
            )}`,
        )
        .join('')
    : empty('No effects recorded.');
  parts.push(section('effects', 'Effects', effectChartHtml(m) + effects));

  parts.push(
    section(
      'interactions',
      'Interactions',
      factList(m.interactions, 'No interactions recorded. This does not mean the combination is safe.', (i) =>
        `<span class="sev ${sevClass[i.severity]}"><span aria-hidden="true">${sevIcon[i.severity]}</span> ${esc(i.severity[0].toUpperCase() + i.severity.slice(1))}</span> with <a href="#/s/${encodeURIComponent(i.otherId)}" data-detail="${esc(i.otherId)}">${esc(i.otherName)}</a>: ${esc(i.notes)}<br>${sourceHtml(i.source)}`,
      ),
    ),
  );

  return `<article class="detail">${parts.join('')}</article>`;
}

export function renderNotFound(id: string, backHref: string): string {
  return `<article class="detail"><p><a class="back" href="${esc(backHref)}" data-back>← All substances</a></p><h1>Substance not found</h1><p class="empty">No substance with id “${esc(id)}” exists.</p></article>`;
}

/** Renders the detail view for `id` into `host`. The country comes from the hash query. */
export function showDetail(host: HTMLElement, store: Store, id: string, hash: string): void {
  const country = parseHash(hash).params.get('country');
  const m = buildDetail(store, id, country === null ? DEFAULT_COUNTRY : country !== 'none' ? country : null);
  const back = listHref(hash);
  disposeDetailCharts();
  wireTips(host);
  host.innerHTML = m ? renderDetail(m, back) : renderNotFound(id, back);
  const canvas = host.querySelector<HTMLCanvasElement>('#effect-chart');
  if (m && canvas) {
    const chart = createEffectChart(canvas, buildEffectChartData(m.effects.groups));
    if (chart) detailCharts.push(chart);
  }
  document.title = m ? `${m.name} · Pill & Cap` : 'Not found · Pill & Cap';
  window.scrollTo(0, 0);
  host.querySelector<HTMLElement>('h1')?.setAttribute('tabindex', '-1');
  host.querySelector<HTMLElement>('h1')?.focus();
}
