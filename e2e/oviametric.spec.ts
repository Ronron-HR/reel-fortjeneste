/** OviaMetric (arbejdsnavn): forsiden sektion 01-11 og det nye overblik. Beløbene er facit og phase2-testenes. */
import { expect, test as base, type Page } from '@playwright/test';

// Enhver konsolfejl, advarsel, sidefejl eller fejlet forespørgsel fælder testen.
const test = base.extend<{ problems: string[] }>({
  problems: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(m.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
    await use(problems);
    expect(problems).toEqual([]);
  }, { auto: true }],
});

const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth), page.url()).toBeLessThanOrEqual(0);
const open = async (page: Page) => {
  await page.goto('forside.html');
  await expect(page.locator('html[data-ready]')).toHaveCount(1);
};
const ore = (text: string) => Number(text.replace('−', '-').replace(/[^0-9-]/g, ''));

test('forsiden: sektionerne i handoff\'ets rækkefølge, faste krav og facittal, uden vandret scroll', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fortjeneste du kan stole på – til øre, med forklaring.');
  await expect(page.locator('main > section h2')).toHaveText([
    'Fra kilde til regnskabslinje', 'Sammenlign med det, der faktisk kan sammenlignes', 'Du solgte for 3.510,00 kr. mindre. Hvor meget kostede det?',
    'En god ROAS kan stadig koste penge', 'Det, der sælger mest, tjener ikke altid mest', 'Et regnskab, du kan åbne',
    'Et estimat skal ligne et estimat', 'Pris: flere måneder, ikke kun den travle', 'Tag beslutninger på det, du tjener. Ikke kun det, du sælger.',
  ]);
  await expect(page.locator('.kpi-profit .kpi-value')).toHaveText('5.696,41 kr.');
  await expect(page.locator('.kpi-margin .kpi-value')).toHaveText('26,3 %');
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/gratis(?! )|start gratis|ikke stiger i december/i);
  await expect(page.locator('main img')).toHaveCount(0);
  expect(await page.evaluate(() => [...document.querySelectorAll('body *')]
    .filter((e) => getComputedStyle(e).borderTopLeftRadius !== '0px' || /gradient/.test(getComputedStyle(e).backgroundImage)).length)).toBe(0);
  await noHorizontalScroll(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await noHorizontalScroll(page);
});

test('hero: faner med tastatur; det, der mangler, står som tekst og aldrig som 0', async ({ page }) => {
  await open(page);
  const value = page.locator('.kpi-sales .kpi-value');
  await expect(page.locator('#hero-line-text')).toContainText('11,3 % mindre i salg');
  await page.getByRole('tab', { name: '30 dage' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Black Week' })).toHaveAttribute('aria-selected', 'true');
  await expect(value).toHaveText('Ikke begyndt');
  await expect(page.locator('.kpi-profit .kpi-change')).toHaveText('mod 3.266,77 kr.');
  await page.getByRole('tab', { name: 'Oktober' }).click();
  await expect(value).toHaveText('27.212,00 kr.');
  await expect(page.locator('.kpi-sales .kpi-other')).toHaveText('mod ingen data');
  await expect(page.locator('.kpi-sales .kpi-change')).toHaveText('–');
  await page.getByRole('tab', { name: 'År til dato' }).click();
  await expect(value).toHaveText('Ingen data');
  await page.getByRole('tab', { name: '30 dage' }).click();
  await page.locator('#hero-metric').getByRole('button', { name: 'Dækningsbidrag' }).click();
  await expect(page.locator('#hero-chart .linechart')).toHaveAttribute('aria-label', /^Dækningsbidrag dag for dag/);
  const chart = page.locator('#hero-chart .linechart');
  await chart.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(chart.getByRole('status')).toContainText('21. nov. 2026');
  await expect(chart.getByRole('status')).toContainText('Forskel');
  await page.keyboard.press('Escape');
  await expect(chart.getByRole('status')).toBeHidden();
});

test('kilder: otte kilder til otte linjer, der med resten giver fortjenesten', async ({ page }) => {
  await open(page);
  const lines = page.locator('.flow-lines li .amount');
  await expect(lines).toHaveCount(8);
  const held = ore(await page.locator('.flow-total .held dd').innerText());
  const sum = (await lines.allTextContents()).reduce((a, t) => a + ore(t), held);
  expect(sum).toBe(569641);
  await page.locator('.flow-sources button', { hasText: 'Meta Ads' }).click();
  await expect(page.locator('.flow-lines li.current')).toContainText('Annoncer, Meta');
  await expect(page.locator('.stop-cycle')).toBeHidden();
});

test('kilder skifter selv, indtil man vælger, men ikke ved reduceret bevægelse', async ({ page }) => {
  await open(page);
  await page.locator('#kilder').scrollIntoViewIfNeeded();
  const current = page.locator('.flow-lines li.current');
  await expect(current).toContainText('Salg uden moms');
  await expect(current).toContainText('Varekøb', { timeout: 6000 });
  await page.getByRole('button', { name: 'Stop automatisk skift' }).click();
  await page.waitForTimeout(3600);
  await expect(current).toContainText('Varekøb');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.locator('#kilder').scrollIntoViewIfNeeded();
  await page.waitForTimeout(3600);
  await expect(current).toContainText('Salg uden moms');
  await expect(page.locator('.stop-cycle')).toBeHidden();
});

test('sammenligning: begivenheder tvinger "samme begivenhed", en række vælger grafen, mobil viser kun A', async ({ page, isMobile }) => {
  await open(page);
  const section = page.locator('#sammenligning');
  const mode = (name: string) => section.getByRole('button', { name, exact: true });
  await expect(section.locator('.period.a .period-value')).toHaveText('5.696,41 kr.');
  await expect(section.locator('.period.b .period-value')).toHaveText('6.685,41 kr.');
  await expect(section.locator('tbody tr')).toHaveCount(12);
  await mode('Optakt til Black Friday').click();
  await expect(mode('Samme begivenhed sidste år')).toHaveAttribute('aria-pressed', 'true');
  await expect(mode('Perioden før')).toHaveAttribute('aria-disabled', 'true');
  await mode('Perioden før').click({ force: true });
  await expect(mode('Samme begivenhed sidste år')).toHaveAttribute('aria-pressed', 'true');
  await expect(section.locator('.period.a .period-value')).toHaveText('1.139,12 kr.');
  await expect(section.locator('.period.b .period-value')).toHaveText('1.981,14 kr.');
  await mode('Black Week').click();
  await expect(section.locator('.period.a .period-value')).toHaveText('Ikke begyndt');
  await expect(section.locator('.warnings')).toContainText('A er ikke begyndt');
  await mode('Oktober').click();
  await expect(mode('Samme datoer sidste år')).toHaveAttribute('aria-pressed', 'true');
  await expect(section.locator('.period.b .period-value')).toHaveText('Ingen data');
  await section.getByRole('button', { name: 'Fragt', exact: true }).click();
  await expect(section.locator('.chart-title')).toHaveText('Fragt, dag for dag');
  await expect(section.locator('thead th.b')).toBeVisible({ visible: !isMobile });
  await expect(section.locator('thead th.change')).toBeVisible({ visible: !isMobile });
  await noHorizontalScroll(page);
});

test('bro, kanaler og produkter: valg viser forklaringen, og posterne summerer', async ({ page }) => {
  await open(page);
  const bridge = page.locator('#bro');
  const effects = await bridge.locator('.om-step button .om-value').allTextContents();
  expect(effects.reduce((a, t) => a + ore(t), 637392)).toBe(569641);
  await bridge.getByRole('button', { name: /Lavere varekøb/ }).click();
  await expect(bridge.locator('.bridge-effect')).toHaveText('+1.154,00 kr.');
  await bridge.getByRole('button', { name: 'Se posterne ned til ordrerne' }).click();
  await expect(page.getByRole('dialog').locator('.sum-total').first()).toContainText('7.213,00 kr.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const channels = page.locator('#annoncer');
  await channels.getByRole('button', { name: /^Meta/ }).click();
  await expect(channels.locator('.ratio-sentence')).toContainText('Annoncerne kostede mere end bidraget.');
  await channels.getByRole('button', { name: /^Google/ }).focus();
  await expect(channels.locator('.ratio-sentence')).toContainText('Annoncerne er betalt hjem.');
  await page.locator('.rank-column.sales button').first().focus();
  await expect(page.locator('.rank-note')).toContainText('T-shirt: nr. 1 i salg og nr. 2 i fortjeneste.');
});

test('resultatopgørelsen folder ud, underlinjerne summerer, og lukkede linjer kan ikke nås', async ({ page }) => {
  await open(page);
  const result = page.locator('#resultat');
  await expect(result.locator('.st-total .st-num.a')).toContainText('5.696,41 kr.');
  const rows = result.locator('.statement-front > ul > li');
  await expect(rows).toHaveCount(8);
  const amount = async (target: ReturnType<Page['locator']>) => ore((await target.innerText()).replace('i perioden', ''));
  let total = 0;
  for (let i = 0; i < 8; i++) {
    const row = rows.nth(i);
    await expect(row.locator('.st-parts')).toHaveAttribute('inert', '');
    const own = await amount(row.locator('button .st-num.a'));
    total += own;
    await row.locator('button').click();
    await expect(row.locator('button')).toHaveAttribute('aria-expanded', 'true');
    let sum = 0;
    for (const part of await row.locator('.st-parts li .st-num.a').all()) sum += ore(await part.textContent() ?? '');
    expect(sum, `linje ${i}`).toBe(own);
  }
  expect(total).toBe(569641);
  await noHorizontalScroll(page);
});

test('pris: princippet uden beløb; egne tal giver gennemsnittet, og ugyldigt input siges', async ({ page }) => {
  await open(page);
  const price = page.locator('#pris');
  await expect(price.locator('output')).toHaveText('113');
  await price.getByLabel(/^Måned 2/).fill('300');
  await expect(price.locator('output')).toHaveText('163');
  await price.getByLabel(/^Måned 2/).fill('mange');
  await expect(price.getByLabel(/^Måned 2/)).toHaveAttribute('aria-invalid', 'true');
  await expect(price.locator('output')).toHaveText('–');
  await expect(price).not.toContainText(/\bkr\b|kr\.|DKK|\/md/);
});

test('menuen: store menuer på computer, fuld skærm på mobil, og Esc lukker', async ({ page, isMobile }) => {
  await open(page);
  if (isMobile) {
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Menu' });
    await expect(sheet.locator('.om-logo')).toHaveCount(8);
    await noHorizontalScroll(page);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    return;
  }
  const product = page.getByRole('button', { name: 'Produkt', exact: true });
  await product.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#mega-produkt a[data-key]')).toHaveCount(9);
  await page.keyboard.press('Tab');
  await expect(page.locator('#mega-produkt a[data-key="overblik"]')).toBeFocused();
  await expect(page.locator('.mega-figure')).toHaveText('5.696,41 kr.');
  await page.keyboard.press('Escape');
  await expect(page.locator('#mega-produkt')).toBeHidden();
  await expect(product).toBeFocused();
  await page.getByRole('button', { name: 'Integrationer', exact: true }).hover();
  await expect(page.locator('#mega-integrationer .om-logo')).toHaveCount(8);
  await product.hover();
  await expect(page.locator('#mega-produkt')).toBeVisible();
  await page.mouse.move(700, 800);
  await expect(page.locator('#mega-produkt')).toBeHidden();
});

test('overblik har det nye design; de øvrige skærme er uændrede, og broen summerer', async ({ page, isMobile }) => {
  await page.goto('./#/noegletal?periode=30');
  await expect(page.locator('html.om')).toHaveCount(1);
  await expect(page.locator('.om-lockup').locator('visible=true')).toHaveText('OviaMetric');
  await expect(page.locator('[data-test="after-fixed"]')).toHaveText('5.696,41 kr.');
  const bridge = page.locator('[data-test="profit-bridge"]');
  const effects = await bridge.locator('.om-step button .om-value').allTextContents();
  expect(effects.reduce((a, t) => a + ore(t), 637392)).toBe(569641);
  await bridge.getByRole('button', { name: /Billigere fragt/ }).click();
  await expect(page.getByRole('dialog').locator('.sum-list .total')).toContainText('+804,00 kr.');
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu-bottom')).toBeVisible({ visible: !!isMobile });
  // Mobilgrænsen på Overblik er 1040 px.
  for (const [width, bottom] of [[1039, true], [1040, false], [1140, false]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator('.menu-bottom'), `${width}`).toBeVisible({ visible: bottom });
    await noHorizontalScroll(page);
  }
  await page.goto('./#/ordrer');
  await expect(page.locator('html.om')).toHaveCount(0);
  await expect(page.locator('.om-lockup').locator('visible=true')).toHaveCount(0);
  await expect(page.locator('.brand')).toHaveText('OviaMetric');
});

test('overblik: periode B kan skiftes til sidste år, og nøgletal og bro følger med', async ({ page }) => {
  await page.goto('./#/noegletal?periode=30');
  const bar = page.locator('[data-test="compare-bar"]');
  await expect(bar.getByRole('button', { name: 'Perioden før' })).toHaveAttribute('aria-pressed', 'true');
  await bar.getByRole('button', { name: 'Samme dage sidste år' }).click();
  await expect(page).toHaveURL(/mod=aar/);
  await expect(page.getByText('ændring mod 24. okt. til 22. nov. 2025')).toBeVisible();
  const effects = await page.locator('[data-test="profit-bridge"] .om-step button .om-value').allTextContents();
  expect(effects.reduce((a, t) => a + ore(t), 668541)).toBe(569641);
  await expect(page.locator('[data-test="after-fixed"]')).toHaveText('5.696,41 kr.');
  await noHorizontalScroll(page);
  await page.goto('./#/noegletal?periode=egen&fra=2026-09-24&til=2026-10-23&mod=aar');
  await expect(page.getByText('året før mangler data for hele perioden')).toBeVisible();
  await expect(page.locator('[data-test="profit-bridge"]')).toHaveCount(0);
});
