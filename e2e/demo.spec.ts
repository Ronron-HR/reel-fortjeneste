/** Brugerrejser på det byggede eller udgivede produkt (afsnit 7). */
import { expect, test as base, type Page } from '@playwright/test';
import type { Dataset } from '@reel/engine';

// Enhver konsolfejl, sidefejl eller fejlet forespørgsel fælder testen.
const test = base.extend<{ problems: string[] }>({
  problems: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
    await use(problems);
    expect(problems).toEqual([]);
  }, { auto: true }],
});

const periodResult = (page: Page) => page.locator('[data-test="result"]');
const afterFixed = (page: Page) => page.locator('[data-test="after-fixed"]');
const orderResult = (page: Page) => page.locator('[data-test="order-result"]');
const demoData = async (page: Page) => (await (await page.request.get('data.json')).json()) as Dataset;

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `vandret scroll på ${page.url()}`).toBeLessThanOrEqual(0);
}

test('åbner uden login på de seneste 30 dage, og "Vis regneeksempel" viser facit', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('Demobutik · fiktive data')).toBeVisible();
  await expect(page.getByRole('link', { name: '30 dage' })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByText('24. okt. til 22. nov. 2026.')).toBeVisible();
  await page.getByRole('link', { name: 'Vis regneeksempel' }).click();
  await expect(periodResult(page)).toHaveText('199,00 kr.');
  await expect(afterFixed(page)).toHaveText('119,00 kr.');
  await expect(page.getByText('Før faste udgifter · margin 25,5 %')).toBeVisible();
  await expect(page.getByText('Fordelt 120,00 kr. · ufordelt 30,00 kr.')).toBeVisible();
  await expect(page.getByText('4 af 4 linjer · 0 uden kostpris')).toBeVisible();
  await expect(page.getByText('Annoncer på dage uden salg: 7. nov. 30,00 kr.')).toBeVisible();
  await noHorizontalScroll(page);
});

test('direkte link til en ordre virker, også efter genindlæsning', async ({ page }) => {
  await page.goto('#/ordre/1042');
  await expect(orderResult(page)).toContainText('129,00 kr.');
  await expect(page.getByText('Bekræftet gratis')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ordre #1042' })).toBeVisible();
  await expect(orderResult(page)).toContainText('Margin 43,0 %');
});

test('linjefordelingen på #1041 vises', async ({ page }) => {
  await page.goto('#/ordre/1041');
  const table = page.locator('table.allocation');
  for (const text of ['14,12', '32,94', '94,12', '31,18', '17,06', '15,88', '37,06', '105,88', '28,82', '12,94']) {
    await expect(table).toContainText(text);
  }
  await expect(orderResult(page)).toContainText('30,00 kr.');
  await expect(orderResult(page)).toContainText('Margin 15,0 %');
  await noHorizontalScroll(page);
});

test('fragt 39 → 59 på #1042 slår igennem i ordre, produkt og periode, og nulstilling genskaber facit', async ({ page }) => {
  await page.goto('#/ordre/1042?periode=facit');
  await page.getByLabel('Prøv en anden fragtomkostning').fill('59');
  await expect(orderResult(page)).toContainText('109,00 kr.');
  await expect(orderResult(page)).toContainText('Simuleret');
  await expect(page.getByRole('status').filter({ hasText: '#1042: 59,00 kr.' })).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Overblik' }).click();
  await expect(periodResult(page)).toContainText('179,00 kr.');
  await expect(periodResult(page)).toContainText('Simuleret');
  await expect(afterFixed(page)).toContainText('99,00 kr.');

  await page.getByRole('navigation').getByRole('link', { name: 'Produkter' }).click();
  await expect(page.getByRole('row', { name: /Hoodie/ })).toContainText('109,00 kr.');
  await expect(page.getByRole('row', { name: /Hoodie/ })).toContainText('Simuleret');
  await expect(page.getByRole('row', { name: /T-shirt/ })).toContainText('70,00 kr.');
  await expect(page.getByRole('row', { name: /T-shirt/ })).not.toContainText('Simuleret');

  await page.reload();
  await expect(page.getByRole('row', { name: /Hoodie/ })).toContainText('109,00 kr.');

  await page.goto('#/ordre/1043?periode=facit');
  await expect(orderResult(page)).toContainText('70,00 kr.');
  await expect(orderResult(page)).not.toContainText('Simuleret');

  await page.goto('#/ordre/1042?periode=facit');
  await expect(page.getByLabel('Prøv en anden fragtomkostning')).toHaveValue('59,00');
  await page.getByRole('button', { name: 'Nulstil', exact: true }).click();
  await expect(orderResult(page)).toContainText('129,00 kr.');
  await page.reload();
  await expect(orderResult(page)).toContainText('129,00 kr.');
  await expect(page.getByText('Simuleret')).toHaveCount(0);
  await page.goto('#/?periode=facit');
  await expect(periodResult(page)).toHaveText('199,00 kr.');
  await expect(afterFixed(page)).toHaveText('119,00 kr.');
});

test('scenariet kan nulstilles fra overblikket, og ugyldig indtastning ændrer intet', async ({ page }) => {
  await page.goto('#/ordre/1042?periode=facit');
  const input = page.getByLabel('Prøv en anden fragtomkostning');
  await input.fill('-5');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(orderResult(page)).toContainText('129,00 kr.');
  await input.fill('200');
  await expect(orderResult(page)).toContainText('−32,00 kr. · tab');
  await page.goto('#/?periode=facit');
  await page.getByRole('button', { name: 'Nulstil scenarie' }).click();
  await expect(periodResult(page)).toHaveText('199,00 kr.');
});

test('virker, selv om browseren ikke tillader lagring', async ({ page }) => {
  await page.addInitScript(() => {
    for (const method of ['getItem', 'setItem'] as const) {
      Storage.prototype[method] = () => { throw new Error('blokeret'); };
    }
  });
  await page.goto('#/ordre/1042?periode=facit');
  await page.getByLabel('Prøv en anden fragtomkostning').fill('59');
  await expect(orderResult(page)).toContainText('109,00 kr.');
});

test('søgning med og uden #, tomt resultat og ryd søgning', async ({ page }) => {
  await page.goto('#/ordrer?periode=7');
  const search = page.getByLabel('Søg ordrenummer');
  for (const text of ['1042', '#1042']) {
    await search.fill(text);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.getByRole('link', { name: '#1042' })).toBeVisible();
  }
  await page.reload();
  await expect(search).toHaveValue('#1042');
  await search.fill('9999');
  await expect(page.getByText('Ingen ordrer matcher')).toBeVisible();
  await page.getByRole('button', { name: 'Ryd søgning' }).click();
  await expect(search).toHaveValue('');
  await expect(page.locator('tbody tr').nth(3)).toBeVisible();
});

test('sortering efter lavest bidrag og tilbage-navigation', async ({ page }) => {
  await page.goto('#/ordrer?periode=facit');
  // toHaveText venter på, at listen er tegnet.
  const numbers = page.locator('tbody tr td:first-child');
  await expect(numbers).toHaveText(['#1041', '#1043', '#1042']);
  await page.getByLabel('Sortering').selectOption('hoejest');
  await expect(numbers).toHaveText(['#1042', '#1043', '#1041']);
  await page.getByRole('link', { name: '#1043' }).click();
  await expect(page.getByRole('heading', { name: 'Ordre #1043' })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Sortering')).toHaveValue('hoejest');
  await expect(numbers).toHaveText(['#1042', '#1043', '#1041']);
});

test('periodeskift opdaterer hele visningen, også egen og ugyldig periode', async ({ page }) => {
  await page.goto('./');
  const thirty = await periodResult(page).innerText();
  await page.getByRole('link', { name: '7 dage' }).click();
  await expect(page.getByText('16. nov. til 22. nov. 2026.')).toBeVisible();
  await expect(periodResult(page)).not.toHaveText(thirty);
  await page.getByRole('link', { name: 'Egen periode' }).click();
  await page.getByLabel('Fra').fill('2026-11-07');
  await page.getByLabel('Til').fill('2026-11-07');
  await page.getByRole('button', { name: 'Vis periode' }).click();
  await expect(periodResult(page)).toHaveText('−30,00 kr. · tab');
  await expect(page.getByText('Ingen ordrer i perioden. Udgifterne tæller stadig.')).toBeVisible();
  await page.getByLabel('Fra').fill('2026-11-20');
  await page.getByRole('button', { name: 'Vis periode' }).click();
  await expect(page.getByRole('alert')).toContainText('Ugyldig periode');
  await expect(periodResult(page)).toHaveCount(0);
  await page.goto('#/?periode=egen&fra=2025-01-01&til=2025-01-31');
  await expect(page.getByText('Ingen ordrer i perioden', { exact: true })).toBeVisible();
});

test('produkter viser forskellen på omsætning og bidrag, og ordrerne bag tallene', async ({ page }) => {
  await page.goto('#/produkter');
  await expect(page.getByRole('row', { name: /T-shirt/ })).toContainText('Højeste omsætning');
  await expect(page.getByRole('row', { name: /Hoodie/ })).toContainText('Højeste bidrag');
  await noHorizontalScroll(page);
  await page.getByRole('link', { name: 'Facitperiode' }).click();
  await expect(page.getByRole('row', { name: /Strømper/ })).toContainText('17,06 kr.');
  await expect(page.getByRole('row', { name: /Kasket/ })).toContainText('12,94 kr.');
  await page.getByRole('link', { name: 'Hoodie', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hoodie' })).toBeVisible();
  await expect(page.getByRole('link', { name: '#1042' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Produkter' })).toBeVisible();
});

test('refusion vises som tidslinje med datoer', async ({ page }) => {
  const order = (await demoData(page)).orders.find((o) => o.refunds.length > 0)!;
  await page.goto(`#/ordre/${order.number}`);
  const timeline = page.locator('.timeline');
  await expect(timeline).toContainText('12. nov. 2026');
  await expect(timeline).toContainText('19. nov. 2026');
  await expect(timeline).toContainText('Kostpris tilbageført.');
  await expect(timeline).toContainText('Kostpris ikke tilbageført.');
  await noHorizontalScroll(page);
});

test('manglende kostpris vises som mangler og aldrig som fortjeneste', async ({ page }) => {
  const order = (await demoData(page)).orders.find((o) => o.lines.some((l) => l.unitCost.ore === null))!;
  await page.goto('./');
  await expect(page.getByText('Ufuldstændigt: 1 linje uden kostpris')).toBeVisible();
  await page.goto(`#/ordre/${order.number}`);
  await expect(page.getByRole('row', { name: /Kostpris, Sweatshirt/ })).toContainText('Mangler');
  await expect(page.getByRole('row', { name: /Kostpris, Sweatshirt/ })).not.toContainText('0,00');
  await expect(page.getByText('Salg med manglende omkostning, ikke regnet med')).toBeVisible();
  await noHorizontalScroll(page);
  await page.goto('#/produkter');
  await expect(page.getByRole('row', { name: /Sweatshirt/ })).toContainText('Kostpris mangler på 1 linje');
});

test('alle visninger kan læses uden vandret scroll', async ({ page }) => {
  for (const path of ['', '#/?periode=facit', '#/?periode=egen', '#/ordrer', '#/ordre/1041', '#/produkter', '#/produkt/t-shirt', '#/ordre/9', '#/ordre/1042']) {
    await page.goto(`./${path}`);
    await expect(page.locator('main h1, main .state').first()).toBeVisible();
    await noHorizontalScroll(page);
  }
});

test('ukendte adresser har forklarende tilstande', async ({ page }) => {
  await page.goto('#/ordre/9');
  await expect(page.getByText('Ordren findes ikke')).toBeVisible();
  await page.goto('#/produkt/%zz');
  await expect(page.getByText('Produktet findes ikke')).toBeVisible();
  await page.goto('#/andet');
  await expect(page.getByText('Siden findes ikke')).toBeVisible();
});

base('viser loading og fejl, og kan prøve igen', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let calls = 0;
  await page.route('**/data.json', async (route) => {
    if (++calls > 1) return route.continue();
    await held;
    await route.fulfill({ status: 500, body: 'fejl' });
  });
  await page.goto('./');
  await expect(page.getByText('Henter demodata…')).toBeVisible();
  release();
  await expect(page.getByRole('alert')).toContainText('Demodata kunne ikke hentes.');
  await page.getByRole('button', { name: 'Prøv igen' }).click();
  await expect(page.getByRole('heading', { name: 'Overblik' })).toBeVisible();
});
