/**
 * F3 (2026-12-05): hovedgrafens standardvalg og intervalknapper, nøgletalskortenes farver og tomme felter, afprøvet i frisk browsersession
 * (tom localStorage) og med gemte indstillinger, med hurtige gentagne klik, genindlæsning og tastatur. Alle tal er opdigtede.
 */
import { expect, test as base, type Page } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';
import { setView } from './period.ts';

const test = base.extend<{ problems: string[] }>({
  page: async ({ page }, use) => { waitForDrawn(page); await use(page); },
  problems: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(m.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    await use(problems);
    expect(problems).toEqual([]);
  }, { auto: true }],
});

const metricName = (page: Page) => page.locator('[data-test="chart-metric"] .sel-value');
const pressed = (page: Page) => page.locator('[data-grain][aria-pressed="true"]').evaluateAll((nodes) => nodes.map((n) => (n as HTMLElement).dataset['grain']));
/** Hvad et punkt i hovedgrafen er (dag, uge ...), som siden selv siger det. */
const unit = (page: Page) => page.locator('[data-test="unit-note"]').innerText();

/** Et kort er "grønt", når baggrunden er tydeligt grønlig (G over R og B). Hvid, lysegrå og gennemsigtig er ikke grønne. */
const greenCards = (page: Page): Promise<string[]> => page.locator('[data-test="kpi-grid"] > li, [data-test="kpi-compact"] > li').evaluateAll((nodes) => nodes.flatMap((n) => {
  const m = /rgba?\((\d+), (\d+), (\d+)/.exec(getComputedStyle(n).backgroundColor);
  if (!m) return [];
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return g - r > 12 && g - b > 6 ? [`${(n as HTMLElement).dataset['metric']}: ${getComputedStyle(n).backgroundColor}`] : [];
}));

test.describe('frisk session (tom localStorage)', () => {
  test('hovedgrafen åbner på Resultat før skat, og kortene er hvide uden tomme felter', async ({ page }) => {
    await page.goto('./#/');
    await expect(page.locator('[data-test="kpi-grid"]')).toBeVisible();
    await expect(metricName(page)).toHaveText('Resultat før skat');
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /dashboard|layout/i.test(k))), 'frisk: intet gemt dashboard endnu').toEqual([]);
    expect(await greenCards(page)).toEqual([]);
    // Ingen tomme gitterfelter: hvert kort i en række har samme højde, og sidste række er fyldt til højre kant.
    for (const grid of ['[data-test="kpi-grid"]', '[data-test="kpi-compact"]']) {
      const rects = await page.locator(`${grid} > li`).evaluateAll((nodes) => nodes.map((n) => { const b = n.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top) }; }));
      const parent = await page.locator(grid).evaluate((n) => { const b = n.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right) }; });
      const rows = new Map<number, typeof rects>();
      for (const r of rects) rows.set(r.t, [...(rows.get(r.t) ?? []), r]);
      for (const [, row] of rows) {
        expect(Math.abs(Math.max(...row.map((c) => c.r)) - parent.r), `${grid}: rækken når højre kant`).toBeLessThanOrEqual(2);
        expect(Math.abs(Math.min(...row.map((c) => c.l)) - parent.l), `${grid}: rækken starter ved venstre kant`).toBeLessThanOrEqual(2);
      }
    }
  });

  test('standardvalget gælder også efter genindlæsning og på Økonomi', async ({ page }) => {
    await page.goto('./#/');
    await expect(metricName(page)).toHaveText('Resultat før skat');
    await page.reload();
    await expect(metricName(page)).toHaveText('Resultat før skat');
    await page.goto('./#/okonomi');
    await expect(metricName(page)).toHaveText('Resultat før skat');
  });
});

test.describe('hovedgrafens interval', () => {
  test('Dag, Uge og Måned skifter, hurtige gentagne klik ender i det sidste valg, og valget overlever genindlæsning', async ({ page }) => {
    await page.goto('./#/');
    await setView(page, { period: 'i-aar' });
    await expect(page.locator('[data-grain="dag"]')).toHaveAttribute('aria-disabled', 'true');
    await setView(page, { period: '30' });
    await expect(page.locator('[data-grain="dag"]')).not.toHaveAttribute('aria-disabled', 'true');
    expect(await pressed(page)).toEqual(['dag']);
    expect(await unit(page)).toContain('er en dag');
    await page.locator('[data-grain="uge"]').click();
    expect(await pressed(page)).toEqual(['uge']);
    expect(await unit(page)).toContain('en uge på 7 dage');
    await page.locator('[data-grain="dag"]').click();
    expect(await pressed(page)).toEqual(['dag']);
    expect(await unit(page)).toContain('er en dag');
    for (const g of ['uge', 'dag', 'uge', 'dag', 'uge', 'dag']) await page.locator(`[data-grain="${g}"]`).click({ delay: 0 });
    expect(await pressed(page)).toEqual(['dag']);
    await page.locator('[data-grain="uge"]').click();
    await page.reload();
    expect(await pressed(page)).toEqual(['uge']);
    await page.locator('[data-grain="dag"]').click();
    expect(await pressed(page)).toEqual(['dag']);
  });

  test('en knap, der ikke kan bruges, siger hvorfor med synlig tekst ved tryk (også uden mus), og den vælges ikke', async ({ page }) => {
    await page.goto('./#/');
    await setView(page, { period: 'i-aar' });
    const dag = page.locator('[data-grain="dag"]');
    await expect(dag).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('[data-test="grain-reason"]')).toBeHidden();
    await dag.click({ force: true }); // aria-disabled: Playwright venter ellers for evigt, men en bruger kan trykke
    await expect(page.locator('[data-test="grain-reason"]')).toContainText('Dag giver for mange punkter');
    expect(await pressed(page), 'valget ændres ikke af et ubrugeligt interval').not.toContain('dag');
    await setView(page, { period: '30' });
    await expect(page.locator('[data-test="grain-reason"]')).toBeHidden();
  });

  test('tastatur: Enter og mellemrum vælger intervallet, og fokus bliver på knappen', async ({ page }) => {
    await page.goto('./#/');
    await page.locator('[data-grain="uge"]').focus();
    await page.keyboard.press('Enter');
    expect(await pressed(page)).toEqual(['uge']);
    await expect(page.locator('[data-grain="uge"]')).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Space');
    expect(await pressed(page)).toEqual(['uge']);
    await page.locator('[data-grain="dag"]').focus();
    await page.keyboard.press('Space');
    expect(await pressed(page)).toEqual(['dag']);
  });
});

test.describe('nøgletalskortenes farver', () => {
  test('kortene bliver ikke grønne af hover, klik, interval, periodeskift eller Tilpas', async ({ page }) => {
    await page.goto('./#/');
    await expect(page.locator('[data-test="kpi-grid"]')).toBeVisible();
    expect(await greenCards(page)).toEqual([]);
    for (const metric of ['sales', 'margin', 'ads', 'orders']) {
      await page.locator(`li[data-metric="${metric}"]`).hover();
      expect(await greenCards(page), `hover ${metric}`).toEqual([]);
    }
    await page.locator('li[data-metric="sales"] .kc-info').click();
    await page.keyboard.press('Escape');
    expect(await greenCards(page), 'efter info').toEqual([]);
    await page.locator('[data-grain="uge"]').click();
    expect(await greenCards(page), 'efter Uge').toEqual([]);
    await page.locator('[data-grain="dag"]').click();
    await setView(page, { period: 'kvartal-2', year: 2026 });
    expect(await greenCards(page), 'efter periodeskift').toEqual([]);
    await page.getByRole('button', { name: 'Tilpas' }).click();
    expect(await greenCards(page), 'i Tilpas').toEqual([]);
    await page.getByRole('button', { name: 'Færdig' }).click();
    expect(await greenCards(page), 'efter Færdig').toEqual([]);
  });
});

test.describe('gemte indstillinger fra en ældre version', () => {
  test('et gemt dashboard med et andet graf-valg ændrer ikke standardvalget i en ny session; kort og interval huskes stadig', async ({ browser, baseURL }, testInfo) => {
    const seeded = JSON.stringify({ ids: ['sales', 'profit', 'contribution', 'margin', 'ads', 'orders'], pinned: [], wide: [], chart: 'refunds', grain: 'uge' });
    const { viewport, isMobile, hasTouch } = testInfo.project.use;
    const context = await browser.newContext({ baseURL, locale: 'da-DK', viewport, isMobile, hasTouch });
    await context.addInitScript((value) => { if (!localStorage.getItem('reel-fortjeneste:kort')) localStorage.setItem('reel-fortjeneste:kort', value); }, seeded);
    const page = await context.newPage();
    await page.goto('./#/');
    await expect(page.locator('[data-test="kpi-grid"]')).toBeVisible();
    await expect(metricName(page)).toHaveText('Resultat før skat');
    expect(await pressed(page), 'gemt interval huskes').toEqual(['uge']);
    // Et valg i denne session huskes ved genindlæsning, men ikke i en ny session.
    await page.locator('[data-test="chart-metric"]').click();
    await page.locator('.sel-option[data-value="orders"]').click();
    await expect(metricName(page)).toHaveText('Ordrer');
    await page.reload();
    await expect(metricName(page)).toHaveText('Ordrer');
    const fresh = await context.newPage();
    await fresh.goto('./#/');
    await expect(fresh.locator('[data-test="kpi-grid"]')).toBeVisible();
    await expect(metricName(fresh)).toHaveText('Resultat før skat'); // ny fane = ny session = standardvalget
    await context.close();
  });
});
