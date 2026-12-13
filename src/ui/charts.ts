import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  type ChartConfiguration,
} from 'chart.js';
import type { Substance } from '../data/substances';
import { esc } from './table-model';

// Only the pieces the charts use are registered, so the rest of Chart.js is tree-shaken.
Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

export interface ChartColors {
  text: string;
  muted: string;
  grid: string;
  /** Series colors, in order. Read from the same CSS variables as the rest of the UI. */
  series: string[];
}

const SERIES_VARS = ['--accent', '--focus', '--badge-text', '--muted'] as const;

/** Read chart colors from the computed CSS variables on the root element. */
export function readChartColors(root: Element = document.documentElement): ChartColors {
  const style = getComputedStyle(root);
  const get = (name: string) => style.getPropertyValue(name).trim();
  return {
    text: get('--text'),
    muted: get('--muted'),
    grid: get('--border'),
    series: SERIES_VARS.map(get),
  };
}

/** Minimal chart surface the theme logic needs (satisfied by Chart.js). */
export interface ThemableChart {
  update(): void;
  destroy(): void;
}

type ApplyTheme<C extends ThemableChart> = (chart: C, colors: ChartColors) => void;

const live = new Map<ThemableChart, (colors: ChartColors) => void>();
let mql: MediaQueryList | null = null;

function refreshAll() {
  const colors = readChartColors();
  for (const [chart, apply] of live) {
    apply(colors);
    chart.update();
  }
}

function startListening() {
  if (mql) return;
  mql = matchMedia('(prefers-color-scheme: dark)');
  mql.addEventListener('change', refreshAll);
}

function stopListening() {
  if (!mql || live.size > 0) return;
  mql.removeEventListener('change', refreshAll);
  mql = null;
}

/**
 * Track a chart so it is re-themed (and updated) whenever the OS color scheme changes.
 * Applies the current colors immediately. Returns a function that untracks it.
 */
export function registerThemedChart<C extends ThemableChart>(chart: C, applyTheme: ApplyTheme<C>): () => void {
  const apply = (colors: ChartColors) => applyTheme(chart, colors);
  live.set(chart, apply);
  apply(readChartColors());
  chart.update();
  startListening();
  return () => unregisterThemedChart(chart);
}

export function unregisterThemedChart(chart: ThemableChart) {
  live.delete(chart);
  stopListening();
}

/** Destroy a chart and stop tracking it. */
export function destroyThemedChart(chart: ThemableChart) {
  unregisterThemedChart(chart);
  chart.destroy();
}

/** Destroy every tracked chart and remove the media query listener. */
export function destroyAllThemedCharts() {
  for (const chart of [...live.keys()]) destroyThemedChart(chart);
}

/** Number of charts currently tracked (for tests and diagnostics). */
export function liveChartCount() {
  return live.size;
}

/** Create a Chart.js chart whose colors follow the OS theme. */
export function createThemedChart(
  canvas: HTMLCanvasElement,
  config: ChartConfiguration,
  applyTheme: ApplyTheme<Chart> = applyBarTheme,
): Chart {
  const chart = new Chart(canvas, config);
  registerThemedChart(chart, applyTheme);
  return chart;
}

/** Default theme for single-series bar charts with category and linear axes. */
export function applyBarTheme(chart: Chart, colors: ChartColors) {
  chart.data.datasets.forEach((ds, i) => {
    ds.backgroundColor = colors.series[i % colors.series.length];
  });
  const horizontal = chart.options.indexAxis === 'y';
  chart.options.scales = {
    x: { ticks: { color: colors.text, precision: 0 }, grid: horizontal ? { color: colors.grid } : { display: false } },
    y: { ticks: { color: colors.text, precision: 0 }, grid: horizontal ? { display: false } : { color: colors.grid } },
  };
  const tooltip = chart.options.plugins?.tooltip;
  if (tooltip) tooltip.titleColor = tooltip.bodyColor = colors.text;
}

// ---- category counts (overview, R7.3) ----

export function classCounts(rows: Substance[]) {
  const counts = new Map<string, number>();
  for (const r of rows) for (const c of r.drug_class) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Top categories by substance count, ready to plot. */
export function buildCategoryChartData(rows: Substance[], limit = 12) {
  return classCounts(rows).slice(0, limit).map(([label, count]) => ({ label, count }));
}

export function categoryChartSummary(data: { label: string; count: number }[]) {
  return `Bar chart of substance counts by drug class. ${data.map((d) => `${d.label}: ${d.count}`).join('; ')}`;
}

/** Visually hidden table with the same data as the category chart (R7.4, R10.2). */
export function categoryTableHtml(data: { label: string; count: number }[], id = 'class-chart-table'): string {
  const rows = data.map((d) => `<tr><th scope="row">${esc(d.label)}</th><td>${d.count}</td></tr>`).join('');
  return `<div class="sr-only" id="${esc(id)}"><table><caption>Substance counts by drug class</caption><thead><tr><th scope="col">Drug class</th><th scope="col">Substances</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/** Category count chart. Returns null (and draws nothing) when there is no data. */
export function createCategoryChart(canvas: HTMLCanvasElement, rows: Substance[]): Chart | null {
  const data = buildCategoryChartData(rows);
  if (data.length === 0) return null;
  canvas.setAttribute('aria-label', categoryChartSummary(data));
  document.getElementById('class-chart-table')?.remove();
  (canvas.closest('.chart-wrap') ?? canvas).insertAdjacentHTML('afterend', categoryTableHtml(data));
  return createThemedChart(canvas, {
    type: 'bar',
    data: { labels: data.map((d) => d.label), datasets: [{ data: data.map((d) => d.count), label: 'Substances' }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
  });
}

/** Kept for existing callers. */
export const createClassChart = createCategoryChart;

// ---- effect likelihood (detail, R7.2) ----

type Likelihood = 'rare' | 'uncommon' | 'common' | 'very_common';
type EffectType = 'desired' | 'neutral' | 'side_effect' | 'risk';

export const LIKELIHOOD_VALUE: Record<Likelihood, number> = { rare: 1, uncommon: 2, common: 3, very_common: 4 };
export const LIKELIHOOD_TICKS: Record<number, string> = { 1: 'Rare', 2: 'Uncommon', 3: 'Common', 4: 'Very common' };

/** Structural input, satisfied by the detail model's effect groups. */
export interface EffectGroupInput {
  type: EffectType;
  label: string;
  items: { name: string; likelihood_value: Likelihood | null }[];
}

export interface EffectChartData {
  /** One entry per plotted effect, in group order. */
  labels: string[];
  /** One dataset per effect_type that has at least one plotted effect. `data` is parallel to `labels`; null where the effect is in another group. */
  datasets: { type: EffectType; label: string; data: (number | null)[] }[];
  /** Effects with no recorded likelihood. They are not plotted. */
  unspecified: { name: string; type: EffectType; typeLabel: string }[];
}

export function buildEffectChartData(groups: EffectGroupInput[]): EffectChartData {
  const plotted: { name: string; type: EffectType; value: number }[] = [];
  const unspecified: EffectChartData['unspecified'] = [];
  for (const g of groups) {
    for (const it of g.items) {
      if (it.likelihood_value) plotted.push({ name: it.name, type: g.type, value: LIKELIHOOD_VALUE[it.likelihood_value] });
      else unspecified.push({ name: it.name, type: g.type, typeLabel: g.label });
    }
  }
  const datasets = groups
    .filter((g) => plotted.some((p) => p.type === g.type))
    .map((g) => ({ type: g.type, label: g.label, data: plotted.map((p) => (p.type === g.type ? p.value : null)) }));
  return { labels: plotted.map((p) => p.name), datasets, unspecified };
}

export const hasEffectChartData = (d: EffectChartData) => d.labels.length > 0;

export function effectChartSummary(d: EffectChartData) {
  const parts = d.datasets.flatMap((ds) =>
    ds.data.flatMap((v, i) => (v === null ? [] : [`${d.labels[i]} (${ds.label}): ${LIKELIHOOD_TICKS[v]}`])),
  );
  let text = `Horizontal bar chart of effect likelihood, grouped by effect type. ${parts.join('; ')}.`;
  if (d.unspecified.length) text += ` Unspecified likelihood, not plotted: ${d.unspecified.map((u) => `${u.name} (${u.typeLabel})`).join('; ')}.`;
  return text;
}

/** Visually hidden table with every effect, including those with unspecified likelihood (R7.4, R10.2). */
export function effectTableHtml(d: EffectChartData): string {
  const typeOf = (ds: EffectChartData['datasets'][number], i: number) => (ds.data[i] === null ? null : ds);
  const plotted = d.labels.map((name, i) => {
    const ds = d.datasets.map((x) => typeOf(x, i)).find(Boolean)!;
    return `<tr><th scope="row">${esc(name)}</th><td>${esc(ds.label)}</td><td>${esc(LIKELIHOOD_TICKS[ds.data[i]!])}</td></tr>`;
  });
  const unspecified = d.unspecified.map(
    (u) => `<tr><th scope="row">${esc(u.name)}</th><td>${esc(u.typeLabel)}</td><td>Unspecified</td></tr>`,
  );
  return `<div class="sr-only"><table><caption>Effect likelihood by effect type</caption><thead><tr><th scope="col">Effect</th><th scope="col">Type</th><th scope="col">Likelihood</th></tr></thead><tbody>${[...plotted, ...unspecified].join('')}</tbody></table></div>`;
}

function applyEffectTheme(chart: Chart, colors: ChartColors) {
  applyBarTheme(chart, colors);
  chart.data.datasets.forEach((ds, i) => {
    ds.backgroundColor = colors.series[i % colors.series.length];
  });
  const scales = chart.options.scales!;
  scales.x = {
    ...scales.x,
    min: 0,
    max: 4,
    stacked: true,
    ticks: { color: colors.text, stepSize: 1, callback: (v) => LIKELIHOOD_TICKS[Number(v)] ?? '' },
  };
  scales.y = { ...scales.y, stacked: true };
  const legend = chart.options.plugins?.legend;
  if (legend) legend.labels = { ...legend.labels, color: colors.text };
}

/** Effect likelihood chart. Returns null (and draws nothing) when no effect has a likelihood. */
export function createEffectChart(canvas: HTMLCanvasElement, data: EffectChartData): Chart | null {
  if (!hasEffectChartData(data)) return null;
  canvas.setAttribute('aria-label', effectChartSummary(data));
  return createThemedChart(
    canvas,
    {
      type: 'bar',
      data: {
        labels: data.labels,
        datasets: data.datasets.map((d) => ({ label: d.label, data: d.data })),
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true },
          tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${LIKELIHOOD_TICKS[Number(c.parsed.x)] ?? ''}` } },
        },
      },
    },
    applyEffectTheme,
  );
}
