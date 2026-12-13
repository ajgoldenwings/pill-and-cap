import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCategoryChartData,
  buildEffectChartData,
  categoryTableHtml,
  effectTableHtml,
  effectChartSummary,
  hasEffectChartData,
  destroyAllThemedCharts,
  destroyThemedChart,
  liveChartCount,
  readChartColors,
  registerThemedChart,
} from './charts';

let vars: Record<string, string>;
let listeners: Array<() => void>;
const addEventListener = vi.fn((_: string, fn: () => void) => void listeners.push(fn));
const removeEventListener = vi.fn((_: string, fn: () => void) => {
  listeners = listeners.filter((l) => l !== fn);
});

const light = { '--text': ' #111 ', '--muted': '#222', '--border': '#333', '--accent': '#444', '--focus': '#555', '--badge-text': '#666' };
const dark = { '--text': '#eee', '--muted': '#ddd', '--border': '#ccc', '--accent': '#bbb', '--focus': '#aaa', '--badge-text': '#999' };

const fakeChart = () => ({ update: vi.fn(), destroy: vi.fn() });

beforeEach(() => {
  vars = { ...light };
  listeners = [];
  addEventListener.mockClear();
  removeEventListener.mockClear();
  vi.stubGlobal('document', { documentElement: {} });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (n: string) => vars[n] ?? '' }));
  vi.stubGlobal('matchMedia', () => ({ addEventListener, removeEventListener }));
});

afterEach(() => {
  destroyAllThemedCharts();
  vi.unstubAllGlobals();
});

describe('readChartColors', () => {
  it('reads trimmed values from CSS variables', () => {
    const c = readChartColors();
    expect(c.text).toBe('#111');
    expect(c.grid).toBe('#333');
    expect(c.series.slice(0, 3)).toEqual(['#444', '#555', '#666']);
  });
});

describe('theme updates', () => {
  it('applies colors on register and re-applies plus updates on scheme change', () => {
    const chart = fakeChart();
    const seen: string[] = [];
    registerThemedChart(chart, (_c, colors) => seen.push(colors.text));
    expect(seen).toEqual(['#111']);

    vars = { ...dark };
    listeners.forEach((l) => l());
    expect(seen).toEqual(['#111', '#eee']);
    expect(chart.update).toHaveBeenCalledTimes(2);
  });

  it('uses one shared listener and updates every live chart', () => {
    const a = fakeChart(), b = fakeChart();
    registerThemedChart(a, () => {});
    registerThemedChart(b, () => {});
    expect(addEventListener).toHaveBeenCalledTimes(1);
    a.update.mockClear();
    b.update.mockClear();
    listeners.forEach((l) => l());
    expect(a.update).toHaveBeenCalledTimes(1);
    expect(b.update).toHaveBeenCalledTimes(1);
  });
});

describe('cleanup', () => {
  it('destroy stops tracking, and the last one removes the listener', () => {
    const a = fakeChart(), b = fakeChart();
    registerThemedChart(a, () => {});
    registerThemedChart(b, () => {});
    destroyThemedChart(a);
    expect(a.destroy).toHaveBeenCalled();
    expect(liveChartCount()).toBe(1);
    expect(removeEventListener).not.toHaveBeenCalled();

    destroyThemedChart(b);
    expect(liveChartCount()).toBe(0);
    expect(removeEventListener).toHaveBeenCalledTimes(1);
    expect(listeners).toHaveLength(0);
  });
});

describe('buildEffectChartData', () => {
  const groups = [
    { type: 'desired' as const, label: 'Desired effects', items: [{ name: 'Pain relief', likelihood_value: 'very_common' as const }] },
    {
      type: 'side_effect' as const,
      label: 'Side effects',
      items: [
        { name: 'Nausea', likelihood_value: 'rare' as const },
        { name: 'Dizziness', likelihood_value: null },
      ],
    },
  ];

  it('maps likelihood to 1..4 with one dataset per effect_type', () => {
    const d = buildEffectChartData(groups);
    expect(d.labels).toEqual(['Pain relief', 'Nausea']);
    expect(d.datasets.map((x) => [x.type, x.data])).toEqual([
      ['desired', [4, null]],
      ['side_effect', [null, 1]],
    ]);
  });

  it('omits missing likelihood from the bars and lists it as unspecified', () => {
    const d = buildEffectChartData(groups);
    expect(d.unspecified).toEqual([{ name: 'Dizziness', type: 'side_effect', typeLabel: 'Side effects' }]);
    expect(effectChartSummary(d)).toContain('Unspecified likelihood, not plotted: Dizziness (Side effects)');
  });

  it('maps all four levels', () => {
    const items = (['rare', 'uncommon', 'common', 'very_common'] as const).map((l) => ({ name: l, likelihood_value: l }));
    const d = buildEffectChartData([{ type: 'risk', label: 'Risks', items }]);
    expect(d.datasets[0].data).toEqual([1, 2, 3, 4]);
  });

  it('is empty when there are no effects or none has a likelihood', () => {
    expect(hasEffectChartData(buildEffectChartData([]))).toBe(false);
    const d = buildEffectChartData([{ type: 'risk', label: 'Risks', items: [{ name: 'x', likelihood_value: null }] }]);
    expect(hasEffectChartData(d)).toBe(false);
    expect(d.datasets).toEqual([]);
    expect(d.unspecified).toHaveLength(1);
  });
});

describe('buildCategoryChartData', () => {
  const sub = (drug_class: string[]) => ({ drug_class }) as never;
  it('counts, sorts by count then name, and limits', () => {
    const rows = [sub(['b', 'a']), sub(['b']), sub(['c'])];
    expect(buildCategoryChartData(rows)).toEqual([
      { label: 'b', count: 2 },
      { label: 'a', count: 1 },
      { label: 'c', count: 1 },
    ]);
    expect(buildCategoryChartData(rows, 1)).toHaveLength(1);
  });
  it('returns nothing for no rows', () => {
    expect(buildCategoryChartData([])).toEqual([]);
  });
});

describe('hidden data table alternatives', () => {
  const groups = [
    {
      type: 'side_effect' as const,
      label: 'Side effects',
      items: [
        { name: 'Nausea <b>', likelihood_value: 'common' as const },
        { name: 'Headache', likelihood_value: null },
      ],
    },
  ];

  it('effect table lists plotted and unspecified rows, escaped, in an sr-only wrapper', () => {
    const html = effectTableHtml(buildEffectChartData(groups));
    expect(html).toContain('class="sr-only"');
    expect(html).toContain('Nausea &#60;b&#62;');
    expect(html).not.toContain('<b>');
    expect(html).toContain('<td>Common</td>');
    expect(html).toContain('<th scope="row">Headache</th><td>Side effects</td><td>Unspecified</td>');
  });

  it('category table escapes labels and shows counts', () => {
    const html = categoryTableHtml([{ label: 'A & B "x"', count: 3 }]);
    expect(html).toContain('class="sr-only"');
    expect(html).toContain('A &#38; B &#34;x&#34;');
    expect(html).toContain('<td>3</td>');
  });
});
