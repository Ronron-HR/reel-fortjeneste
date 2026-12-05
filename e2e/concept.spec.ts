/** Konceptsiderne, visionen og de rettede svagheder på det byggede eller udgivede produkt. */
import { expect, test as base, type Page } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';
import { chooseMetric } from './period.ts';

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

const CONCEPT = [['annoncer', 'Annoncer'], ['kunder', 'Kunder'], ['spoerg', 'Spørg dine tal'], ['dagsrapport', 'Daglig opsummering']] as const;

const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth), page.url()).toBeLessThanOrEqual(0);

test('hver konceptside er mærket øverst, nås fra "Koncepter" under tandhjulet eller "Mere" og læses i alle perioder uden vandret scroll', async ({ page, isMobile }) => {
  const opener = page.locator(isMobile ? '.menu-bottom summary' : '.gear summary');
  const menu = page.locator(isMobile ? '.menu-bottom .menu' : '.gear .menu');
  await page.goto('./#/noegletal?periode=30');
  await opener.click();
  await expect(menu).toContainText('Koncepter (demodata)');
  // Konceptsiderne er ikke i hovedmenuen.
  await expect(page.locator('.menu-top')).not.toContainText('Koncept');
  await page.keyboard.press('Escape');
  for (const [path, title] of CONCEPT) {
    await page.goto('./#/noegletal?periode=30');
    await opener.click();
    await menu.getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`#/${path}(\\?.*)?$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.locator('.concept-banner')).toContainText('Koncept · demodata');
    for (const query of ['', '?periode=facit', '?periode=egen&fra=2025-01-01&til=2025-01-02', '?periode=egen&fra=2026-11-15&til=2026-11-15']) {
      await page.goto(`./#/${path}${query}`);
      await expect(page.locator('.concept-banner')).toContainText('Koncept · demodata');
      for (const summary of await page.locator('main summary:visible').all()) await summary.click();
      await noHorizontalScroll(page);
      await expect(page.locator('main')).not.toContainText(/NaN|undefined|Siden kunne ikke vises/);
    }
  }
});

test('annoncer og kunder stemmer med overblikkets "Tilbage efter annoncer"', async ({ page }) => {
  await page.goto('./#/noegletal?periode=30&regnestykke=1');
  await expect(page.locator('[data-test="result"]')).toHaveText('6.016,41 kr.');
  await page.goto('./#/annoncer');
  await expect(page.locator('[data-test="after-ads"]')).toHaveText('6.016,41 kr.');
  await expect(page.locator('table.channel-profit tr.sum')).toContainText('−3.414,00 kr.');
  // TikTok er ikke koblet på: kortet har ingen tal.
  await expect(page.locator('[data-channel="TikTok"]')).toHaveText('TikTokIkke koblet på · planlagt');
  await page.goto('./#/kunder');
  await expect(page.locator('[data-test="customers-total"]')).toHaveText('6.016,41 kr.');
});

test('spørg dine tal: alle otte spørgsmål giver et svar med links, og intet kan skrives frit', async ({ page }) => {
  await page.goto('./#/spoerg');
  await expect(page.locator('.concept-banner')).toContainText('Eksempel: AI-assistent planlagt');
  await expect(page.locator('.reply')).toContainText('Fortjenesten faldt 677,51 kr. (10,6 %)');
  // Ingen indtastningsfelt, der foregiver funktion: kun en forklaring.
  await expect(page.locator('.ask-box input')).toHaveCount(0);
  await expect(page.locator('[data-test="ask-planned"]')).toContainText('Planlagt');
  const chips = page.locator('.chip');
  await expect(chips).toHaveCount(8);
  for (let i = 0; i < 8; i++) {
    await chips.nth(i).click();
    await expect(page.locator('.reply')).toHaveCount(i + 2);
    await expect(page.locator('.reply').last().getByRole('link').first()).toBeVisible();
  }
  await noHorizontalScroll(page);
  // 7 dage til og med 8. nov. har en anden retning end 30 dage; svaret følger tallene.
  await page.goto('./#/spoerg?periode=egen&fra=2026-09-24&til=2026-09-30');
  await expect(page.locator('.reply')).toContainText('kan ikke afgøres');
  await page.goto('./#/spoerg?spg=stop');
  await page.locator('.reply').getByRole('link', { name: 'Se annoncerne' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Annoncer');
});

test('daglig opsummering: dagens tal er de samme som i overblikkets graf, og intet kan sendes', async ({ page }) => {
  for (const [query, from] of [['', '2026-10-24'], ['?periode=7', '2026-11-16'], ['?periode=facit', '2026-11-02']] as const) {
    await page.goto(`./#/dagsrapport${query}`);
    await expect(page.getByRole('button', { name: 'Send til min telefon' })).toHaveCount(0);
    await expect(page.locator('[data-test="push-planned"]')).toContainText('planlagt');
    // Sidste dag, en dag med fast udgift og den første dag i perioden.
    for (const date of [await page.getByLabel('Vis dagen').inputValue(), from]) {
      await page.goto(`./#/dagsrapport${query}${query ? '&' : '?'}dag=${date}`);
      const fact = async (name: string) => (await page.locator(`[data-test="day-${name}"]`).innerText()).trim();
      const report = [await fact('sales'), await fact('expenses'), await fact('profit')];
      // Samme dag i det nye Overblik: grafens aflæsning (hele kroner) er dagsrapportens tal (faste udgifter fordelt jævnt på dagene).
      await page.evaluate(() => localStorage.setItem('reel-fortjeneste:kort', JSON.stringify({ ids: ['sales', 'costs', 'profit'], pinned: [], wide: [] })));
      await page.goto(`./#/${query || '?periode=30'}`);
      await page.reload();
      const whole = (text: string) => { const m = /(−?)([\d.]+),(\d\d)/.exec(text)!; return Math.round(Number(m[2]!.replace(/\./g, '') + '.' + m[3]) * (m[1] ? -1 : 1)); };
      const readout = async (id: string, key: 'Home' | 'End') => {
        await chooseMetric(page, id);
        await page.locator('.ac-svg').focus();
        await page.keyboard.press(key);
        return Number((await page.locator('.ac-read strong').first().innerText()).replace(/[^\d−-]/g, '').replace('−', '-'));
      };
      const key = date === from ? 'Home' : 'End';
      expect([await readout('sales', key), await readout('costs', key), await readout('profit', key)], `${query} ${date}`).toEqual(report.map(whole));
    }
  }
  await noHorizontalScroll(page);
});

test('visionen mærker alt, og "I dag" rummer kun det byggede', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: /Se visionen/ }).click();
  const column = (name: string) => page.getByRole('region', { name });
  await expect(column('I dag').locator('li .tag')).toHaveText(Array<string>(7).fill('Bygget'));
  await expect(column('I dag')).not.toContainText(/Shopify|Koncept/);
  await expect(column('Næste 3 måneder')).toContainText('aldrig kørt i en butik');
  for (const item of await page.locator('.roadmap li').all()) await expect(item.locator('.tag')).toHaveText(/^(Bygget|Planlagt|Koncept)$/);
  await noHorizontalScroll(page);
});

test('rabat og kostpris nævnes ved siden af den største årsag', async ({ page }) => {
  await page.goto('./#/ordre/1046');
  await expect(page.locator('[data-test="also"]')).toContainText('Rabat:');
  await page.goto('./#/ordre/1062');
  await expect(page.locator('[data-test="also"]')).toContainText('Høj kostpris:');
  await page.goto('./#/ordre/1056');
  await expect(page.locator('[data-test="also"]')).toHaveCount(0);
  await page.goto('./#/tab');
  await expect(page.locator('[data-also]')).toHaveCount(2);
});

test('lokal lagring er tydelig; indsigtskortene står side om side på mobil', async ({ page, isMobile }) => {
  await page.goto('./#/noegletal?periode=30');
  await expect(page.locator('.goal .local-note')).toHaveText('Gemmes kun i denne browser i demoen');
  await expect(page.locator('.checklist .local-note')).toBeVisible();
  const tops = await page.locator('.insights > *').evaluateAll((nodes) => nodes.map((n) => Math.round(n.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(isMobile ? 1 : 2);
  await page.goto('./#/indstillinger');
  await expect(page.locator('#maal .local-note, #advarsler .local-note')).toHaveCount(2);
});
