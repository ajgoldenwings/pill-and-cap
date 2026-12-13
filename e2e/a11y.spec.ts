import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Requirements: R9, R10 (WCAG 2.1 AA in both themes).

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

const VIEWS: { name: string; hash: string; ready: string }[] = [
  { name: 'list view', hash: '#/', ready: '.tabulator-row' },
  { name: 'detail page', hash: '#/s/methotrexate', ready: '.detail-title' },
  { name: 'compare view', hash: '#/compare?ids=methotrexate,ibuprofen,prednisone', ready: '#compare-view table' },
];

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.map((n) => `${n.target.join(' ')} :: ${n.failureSummary?.split('\n').slice(0, 3).join(' | ')}`),
  }));
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`axe, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    for (const view of VIEWS) {
      test(`${view.name} has no WCAG A/AA violations`, async ({ page }) => {
        await page.goto('/' + view.hash);
        await page.locator(view.ready).first().waitFor();
        await page.waitForTimeout(1500); // let chart animation finish
        expect(await violations(page)).toEqual([]);
      });
    }
  });
}
