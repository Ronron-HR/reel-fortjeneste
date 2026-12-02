/** Nøgletalskortene på siden Regnskab i detaljer: samme kurve og højde, og en dag uden tal er et hul, ikke 0. (Tilpasning er flyttet til det nye Overblik; se pilot.spec.) */
import { expect, test as base, type Page } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';
import type { Dataset } from '@reel/engine';

// Enhver konsolfejl, sidefejl eller fejlet forespørgsel fælder testen.
const test = base.extend<{ problems: string[] }>({
  page: async ({ page }, use) => { waitForDrawn(page); await use(page); },
  problems: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
    await use(problems);
    expect(problems).toEqual([]);
  }, { auto: true }],
});


const card = (page: Page, key: string) => page.locator(`.kpi[data-metric="${key}"]`);
const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('alle kort har samme kurve og højde; en dag uden tal er et hul, ikke 0', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('reel-fortjeneste:noegletal', JSON.stringify(
    ['profit', 'margin', 'sales', 'expenses', 'mer', 'breakeven', 'cm1', 'cm2', 'cm3', 'aov', 'perorder'])));
  await page.goto('./#/noegletal?periode=30');
  await expect(page.locator('.kpi .spark canvas')).toHaveCount(11);
  const heights = await page.locator('.kpi').evaluateAll((nodes) => nodes.map((n) => Math.round(n.getBoundingClientRect().height)));
  expect(new Set(heights).size, heights.join(',')).toBe(1);

  const data = (await (await page.request.get('data.json')).json()) as Dataset;
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 9, 24 + i)).toISOString().slice(0, 10));
  const without = (has: (day: string) => boolean) => String(days.filter((d) => !has(d)).length);
  const sold = (day: string) => data.orders.some((o) => o.date === day);
  const advertised = (day: string) => data.adSpend.some((a) => a.date === day && a.ore > 0);
  const gaps = (key: string) => card(page, key).locator('.spark').getAttribute('data-gaps');
  expect(Number(without(sold))).toBeGreaterThan(0);
  expect(await gaps('aov')).toBe(without(sold));
  expect(await gaps('perorder')).toBe(without(sold));
  expect(await gaps('mer')).toBe(without((d) => sold(d) && advertised(d)));
  expect(await gaps('margin')).toBe(without(sold));
  expect(await gaps('cm3')).toBe('0');
  await noHorizontalScroll(page);
});

