import { expect, test, type Page } from '@playwright/test';

// Requirements: R9 (responsive), R10 (theme follows OS, no toggle).

const WIDTHS = [320, 768, 1280];

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const ACCENT = { light: rgb('#1f6f8b'), dark: rgb('#5bb3d0') };

async function open(page: Page) {
  await page.goto('/');
  await page.locator('.tabulator-row').first().waitFor();
  await page.locator('#class-chart').waitFor();
  await page.waitForTimeout(1500); // let Chart.js finish its animation
}

const bg = (page: Page, sel: string) =>
  page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);

/** True when the chart canvas contains at least one pixel exactly matching the color. */
const canvasHas = (page: Page, color: number[]) =>
  page.locator('#class-chart').evaluate((c: HTMLCanvasElement, [r, g, b]) => {
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === r && data[i + 1] === g && data[i + 2] === b && data[i + 3] === 255) return true;
    }
    return false;
  }, color);

test.describe('responsive layout (R9)', () => {
  for (const width of WIDTHS) {
    test(`no horizontal page scroll at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });
  }
});

test.describe('theme follows the OS (R10)', () => {
  test('dark emulation changes the computed background', async ({ browser }) => {
    const light = await browser.newPage({ colorScheme: 'light' });
    const dark = await browser.newPage({ colorScheme: 'dark' });
    await open(light);
    await open(dark);
    const [lightBg, darkBg] = [await bg(light, 'body'), await bg(dark, 'body')];
    expect(lightBg).not.toBe(darkBg);
    expect(lightBg).toBe('rgb(246, 248, 250)');
    expect(darkBg).toBe('rgb(15, 21, 27)');
    await light.close();
    await dark.close();
  });

  test('runtime scheme change updates page, table and chart', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await open(page);
    const before = { page: await bg(page, 'body'), table: await bg(page, '.tabulator') };
    await expect.poll(() => canvasHas(page, ACCENT.light)).toBe(true);

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => bg(page, 'body')).toBe('rgb(15, 21, 27)');
    await expect.poll(() => bg(page, '.tabulator')).not.toBe(before.table);
    await expect.poll(() => canvasHas(page, ACCENT.dark)).toBe(true);
    expect(await canvasHas(page, ACCENT.light)).toBe(false);

    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(() => bg(page, 'body')).toBe(before.page);
    await expect.poll(() => bg(page, '.tabulator')).toBe(before.table);
    await expect.poll(() => canvasHas(page, ACCENT.light)).toBe(true);
  });

  test('there is no theme toggle', async ({ page }) => {
    await open(page);
    const toggles = page.locator(
      [
        '[id*="theme" i]',
        '[class*="theme" i]',
        '[class*="dark-mode" i]',
        '[data-theme-toggle]',
        '[aria-label*="theme" i]',
        '[aria-label*="dark mode" i]',
        '[title*="theme" i]',
      ].join(','),
    );
    await expect(toggles).toHaveCount(0);
    await expect(page.getByRole('button', { name: /theme|dark|light mode/i })).toHaveCount(0);
    await expect(page.getByRole('switch')).toHaveCount(0);
    // The theme choice is never persisted.
    const stored = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
    expect(stored.filter((k) => /theme|dark|color/i.test(k))).toEqual([]);
  });
});

test.describe('revision 2 (R12)', () => {
  test('country selector is absent and a seeded detail page lists medical uses and effects', async ({ page }) => {
    await page.goto('/');
    await page.locator('.tabulator-row').first().waitFor();
    await expect(page.locator('#country-selector, .country-selector')).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: /country/i })).toHaveCount(0);
    await expect(page.locator('.tabulator-col[tabulator-field="legal_status"]')).toHaveCount(0);

    await page.goto('/#/s/methotrexate');
    await page.locator('.detail-title').waitFor();
    const uses = page.locator('section[aria-labelledby="d-uses"]');
    await expect(uses.locator('h2')).toHaveText('Medical uses');
    await expect(uses.locator('li').first()).toBeVisible();
    await expect(uses).toContainText('Leukemia');
    const effects = page.locator('section[aria-labelledby="d-effects"]');
    await expect(effects.locator('h2')).toHaveText('Effects');
    await expect(effects.locator('li').first()).toBeVisible();
  });

  test('seeded medical uses all have a source and a Medical Role is shown for every substance (R15)', async ({ page }) => {
    await page.goto('/#/s/methotrexate');
    await page.locator('.detail-title').waitFor();
    const uses = page.locator('section[aria-labelledby="d-uses"]');
    await expect(uses).toContainText('Leukemia');
    await expect(uses.getByText('No linked source yet')).toHaveCount(0);
    await page.goto('/');
    await page.locator('.tabulator-row').first().waitFor();
    await expect(page.locator('.tabulator-row .tabulator-cell[tabulator-field="role"]', { hasText: 'Not recorded' })).toHaveCount(0);
  });
  test('unsourced items show their label on hover, press and keyboard, and Escape closes it', async ({ page }) => {
    // No seeded use is unsourced any more, so add one using the same markup the detail view renders.
    await page.goto('/#/s/methotrexate');
    await page.locator('.detail-title').waitFor();
    const uses = page.locator('section[aria-labelledby="d-uses"]');
    await uses.locator('ul.inline-list').evaluate((ul) => {
      const li = document.createElement('li');
      li.innerHTML =
        '<span class="tip-wrap"><button type="button" class="unsourced" aria-expanded="false" aria-describedby="t-test" data-tip>Test use</button><span class="tip" id="t-test" role="tooltip">No linked source yet</span></span>';
      ul.append(li);
    });
    const btn = page.locator('button.unsourced').first();
    expect(await page.locator('button.unsourced').count()).toBeGreaterThan(0);
    const tip = btn.locator('xpath=following-sibling::*[@role="tooltip"]');
    await expect(tip).toBeHidden();
    await btn.click();
    await expect(tip).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await btn.focus();
    await page.keyboard.press('Enter');
    await expect(tip).toBeVisible();
  });
});

test.describe('table header and filters (R13)', () => {
  test('filter popover, clear option, search in Name header, Clear all, title link', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.locator('.tabulator-row').first().waitFor();
    await expect(page.locator('.tabulator-header-filter')).toHaveCount(0);
    await expect(page.locator('header.top input')).toHaveCount(0);

    const total = await page.locator('.tabulator-row').count();
    const clearAll = page.getByRole('button', { name: 'Clear all filters' });
    await expect(clearAll).toBeDisabled();

    // Filter popover: open, Escape closes, option filters, "All" restores.
    const originBtn = page.getByRole('button', { name: 'Filter Origin' });
    await originBtn.click();
    await expect(originBtn).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(originBtn).toHaveAttribute('aria-expanded', 'false');
    await originBtn.click();
    const pop = page.locator('.filter-pop');
    await pop.locator('.filter-opt').nth(1).click();
    await expect(pop).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Filter Origin, active/ })).toBeVisible();
    await expect(page.locator('.filter-badge:visible')).toHaveText('1');
    await expect(clearAll).toBeEnabled();
    expect(await page.locator('.tabulator-row').count()).toBeLessThan(total);
    // Sorting did not change by clicking the filter button.
    await expect(page.locator('.tabulator-col[tabulator-field="origin"]')).toHaveAttribute('aria-sort', 'none');

    await page.getByRole('button', { name: /^Filter Origin/ }).click();
    await page.locator('.filter-opt', { hasText: 'All' }).click();
    await expect(page.locator('.tabulator-row')).toHaveCount(total);
    await expect(clearAll).toBeDisabled();

    // Outside click closes.
    await originBtn.click();
    await page.locator('footer').click();
    await expect(page.locator('.filter-pop')).toHaveCount(0);

    // Search in Name header, then Clear all.
    await expect(page.getByRole('searchbox', { name: /Search substances/ })).toHaveCount(0);
    const searchBtn = page.getByRole('button', { name: 'Search Name' });
    await searchBtn.click();
    await expect(searchBtn).toHaveAttribute('aria-expanded', 'true');
    const search = page.getByRole('searchbox', { name: /Search substances/ });
    await search.fill('ibuprofen');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('searchbox', { name: /Search substances/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Search Name, active' })).toBeVisible();
    await expect(page.locator('.tabulator-row')).toHaveCount(1);
    await expect(page.locator('.tabulator-col[tabulator-field="name"]')).toHaveAttribute('aria-sort', 'ascending');
    await clearAll.click();
    await page.getByRole('button', { name: 'Search Name' }).click();
    await expect(search).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(page.locator('.tabulator-row')).toHaveCount(total);
    await expect(clearAll).toBeDisabled();

    // Compare is a navbar menu item, absent from the list body, and marked current on its page.
    const nav = page.getByRole('navigation', { name: 'Main' });
    const compare = nav.getByRole('link', { name: 'Compare interactions' });
    await expect(page.locator('#list-view').getByRole('link', { name: 'Compare interactions' })).toHaveCount(0);
    await expect(compare).not.toHaveAttribute('aria-current', 'page');
    await compare.click();
    await expect(page.locator('#compare-view')).toBeVisible();
    await expect(compare).toHaveAttribute('aria-current', 'page');
    // Title links to the list view.
    await page.getByRole('link', { name: 'Pill & Cap' }).click();
    await expect(page.locator('#list-view')).toBeVisible();
    expect(new URL(page.url()).hash).toBe('#/');
  });
});
