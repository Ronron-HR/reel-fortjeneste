/** Brugerrejser på det byggede eller udgivede produkt (afsnit 7 og redesignets acceptkrav). */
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
const settlement = (page: Page) => page.getByRole('table', { name: 'Afregning' });
const shippingInput = (page: Page) => page.getByRole('textbox', { name: 'Prøv en anden fragtomkostning' });
const demoData = async (page: Page) => (await (await page.request.get('data.json')).json()) as Dataset;
const menu = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name });
const row = (page: Page, name: RegExp) => page.getByRole('row', { name });
const details = (page: Page, name: string) => page.locator('summary', { hasText: name });

async function choosePeriod(page: Page, name: string) {
  await page.locator('#period summary').click();
  await page.locator('#period').getByRole('link', { name }).click();
}

async function editShipping(page: Page, value: string) {
  if (!(await shippingInput(page).isVisible())) {
    await settlement(page).getByRole('button', { name: /^Prøv en anden fragtomkostning\. Nu/ }).click();
  }
  await shippingInput(page).fill(value);
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `vandret scroll på ${page.url()}`).toBeLessThanOrEqual(0);
}

/** Svar-tallet skal kunne ses uden scroll, også over den faste bundmenu på mobil. */
async function answerOnFirstScreen(page: Page, selector = '[data-answer]') {
  const target = page.locator(selector).first();
  await expect(target).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const box = (await target.boundingBox())!;
  const bottomMenu = await page.locator('.menu-bottom').boundingBox();
  const floor = bottomMenu ? bottomMenu.y : page.viewportSize()!.height;
  expect(box.y, page.url()).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, `svaret på ${page.url()} ligger under første skærm`).toBeLessThanOrEqual(floor);
}

test('åbner uden login på de seneste 30 dage med svaret først', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('Demobutik · fiktive data')).toBeVisible();
  await expect(page.locator('#period summary')).toHaveText('30 dage');
  await expect(page.getByText('24. okt. til 22. nov. 2026', { exact: true })).toBeVisible();
  await expect(afterFixed(page)).toHaveText('5.902,58 kr.');
  await expect(page.getByText('Du beholder 21 kr. af hver 100 kr., kunderne betaler.')).toBeVisible();
  await expect(page.locator('[data-test="paid"]')).toHaveText('27.527,50 kr.');
  await expect(page.getByText('Det tal Shopify viser som salg')).toBeVisible();
  await expect(periodResult(page)).toHaveText('6.222,58 kr.');
  await expect(page.getByText('Ufuldstændigt: 1 linje uden kostpris')).toBeVisible();
  await expect(row(page, /^Kunderne betalte/)).toContainText('27.527,50 kr.');
  await expect(row(page, /^Kunderne betalte/)).toContainText('100,0 %');
  await expect(page.locator('.flow')).toHaveCount(1);
  // Regnestykket og fagudtrykkene er lukket, indtil man beder om dem.
  await expect(page.getByText('Bidrag før annoncer')).toBeHidden();
  await expect(page.getByText('Salg med manglende omkostning')).toBeHidden();
  await details(page, 'Se hele regnestykket').click();
  await expect(page.getByText('Salg med manglende omkostning, ikke regnet med')).toBeVisible();
  await expect(page.getByText('Datadækning: 98 %, 85 af 86 ordrelinjer har kostpris.')).toBeVisible();
});

test('"Vis regneeksempel" viser facit', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Vis regneeksempel' }).click();
  await expect(periodResult(page)).toHaveText('199,00 kr.');
  await expect(afterFixed(page)).toHaveText('119,00 kr.');
  await expect(page.locator('[data-test="paid"]')).toHaveText('975,00 kr.');
  await details(page, 'Se hele regnestykket').click();
  await expect(row(page, /^Margin \(af nettoomsætning\)/)).toContainText('25,5 %');
  await expect(row(page, /^Nettoomsætning/)).toContainText('780,00 kr.');
  await expect(row(page, /^Bidrag før annoncer/)).toContainText('349,00 kr.');
  await expect(row(page, /^Annoncer fordelt på ordrer/)).toContainText('−120,00 kr.');
  await expect(row(page, /^Annoncer på dage uden salg/)).toContainText('−30,00 kr.');
  await expect(page.getByText('Dage med annoncer og uden salg: 7. nov. 30,00 kr.')).toBeVisible();
  await expect(page.getByText('Datadækning')).toHaveCount(0);
  await noHorizontalScroll(page);
});

test('direkte link til en ordre virker, også efter genindlæsning', async ({ page }) => {
  await page.goto('#/ordre/1042');
  await expect(orderResult(page)).toContainText('Du tjente 129,00 kr.');
  await expect(page.getByText('Bekræftet gratis')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ordre #1042 · 4. nov.' })).toBeVisible();
  await expect(orderResult(page)).toContainText('af 375,00 kr. kunden betalte · margin 43,0 %');
});

test('linjefordelingen på #1041 ligger et klik væk', async ({ page }) => {
  await page.goto('#/ordre/1041');
  const table = page.locator('table.allocation');
  await expect(table).toBeHidden();
  await details(page, 'Se fordelingen på varer').click();
  for (const text of ['14,12', '32,94', '94,12', '31,18', '17,06', '15,88', '37,06', '105,88', '28,82', '12,94']) {
    await expect(table).toContainText(text);
  }
  await expect(orderResult(page)).toContainText('30,00 kr.');
  await expect(orderResult(page)).toContainText('margin 15,0 %');
  await noHorizontalScroll(page);
});

test('fragt 39 → 59 på #1042 slår igennem i ordre, produkt og periode, og nulstilling genskaber facit', async ({ page }) => {
  await page.goto('#/ordre/1042?periode=facit');
  await editShipping(page, '59');
  await expect(orderResult(page)).toContainText('109,00 kr.');
  await expect(orderResult(page)).toContainText('Simuleret');
  await expect(settlement(page)).toContainText('39,00 til 59,00 kr.');
  await expect(page.getByRole('status')).toContainText('Simulering aktiv');
  await shippingInput(page).press('Enter');

  await menu(page, 'Overblik').click();
  await expect(periodResult(page)).toContainText('179,00 kr.');
  await expect(periodResult(page)).toContainText('Simuleret');
  await expect(afterFixed(page)).toContainText('99,00 kr.');
  await expect(page.getByRole('status')).toContainText('Simulering aktiv');

  await menu(page, 'Produkter').click();
  await expect(row(page, /Hoodie/)).toContainText('109,00 kr.');
  await expect(row(page, /Hoodie/)).toContainText('Simuleret');
  await expect(row(page, /T-shirt/)).toContainText('70,00 kr.');
  await expect(row(page, /T-shirt/)).not.toContainText('Simuleret');

  await page.reload();
  await expect(row(page, /Hoodie/)).toContainText('109,00 kr.');

  await page.goto('#/ordre/1043?periode=facit');
  await expect(orderResult(page)).toContainText('70,00 kr.');
  await expect(orderResult(page)).not.toContainText('Simuleret');

  await page.goto('#/ordre/1042?periode=facit');
  await expect(orderResult(page)).toContainText('109,00 kr.');
  await expect(settlement(page)).toContainText('39,00 til 59,00 kr.');
  await settlement(page).getByRole('button', { name: 'Nulstil' }).click();
  await expect(orderResult(page)).toContainText('129,00 kr.');
  await expect(page.getByRole('status')).toHaveCount(0);
  await page.reload();
  await expect(orderResult(page)).toContainText('129,00 kr.');
  await expect(page.getByText('Simuleret', { exact: true })).toHaveCount(0);
  await page.goto('#/?periode=facit');
  await expect(periodResult(page)).toHaveText('199,00 kr.');
  await expect(afterFixed(page)).toHaveText('119,00 kr.');
});

test('simuleringen kan nulstilles fra topbaren, og ugyldig indtastning ændrer intet', async ({ page }) => {
  await page.goto('#/ordre/1042?periode=facit');
  await editShipping(page, '-5');
  await expect(shippingInput(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(orderResult(page)).toContainText('129,00 kr.');
  await editShipping(page, '200');
  await expect(orderResult(page)).toContainText('Du tabte 32,00 kr.');
  await expect(row(page, /^Fortjeneste på ordren/)).toContainText('−32,00 kr. · tab');
  await page.goto('#/?periode=facit');
  await page.getByRole('button', { name: 'Nulstil' }).click();
  await expect(periodResult(page)).toHaveText('199,00 kr.');
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('samme beløb som i data giver ingen simulering', async ({ page }) => {
  await page.goto('#/ordre/1042');
  await editShipping(page, '39');
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(orderResult(page)).toContainText('129,00 kr.');
});

test('virker, selv om browseren ikke tillader lagring', async ({ page }) => {
  await page.addInitScript(() => {
    for (const method of ['getItem', 'setItem'] as const) {
      Storage.prototype[method] = () => { throw new Error('blokeret'); };
    }
  });
  await page.goto('#/ordre/1042?periode=facit');
  await editShipping(page, '59');
  await expect(orderResult(page)).toContainText('109,00 kr.');
});

test('søgning med og uden #, tomt resultat og ryd søgning', async ({ page }) => {
  await page.goto('#/ordrer?periode=7');
  const search = page.getByRole('searchbox', { name: 'Søg ordrenummer' });
  const rows = page.locator('.list tbody tr');
  for (const text of ['1042', '#1042']) {
    await search.fill(text);
    await expect(rows).toHaveCount(1);
    await expect(page.getByRole('link', { name: '#1042' })).toBeVisible();
  }
  await page.reload();
  await expect(search).toHaveValue('#1042');
  await search.fill('9999');
  await expect(page.getByText('Ingen ordrer matcher')).toBeVisible();
  await page.getByRole('button', { name: 'Ryd søgning' }).click();
  await expect(search).toHaveValue('');
  await expect(rows.nth(3)).toBeVisible();
});

test('nyeste først, sortering, klikbar række og tilbage-navigation', async ({ page }) => {
  await page.goto('#/ordrer?periode=facit');
  // toHaveText venter på, at listen er tegnet.
  const numbers = page.locator('.list tbody td.c-ordre');
  await expect(numbers).toHaveText(['#1043', '#1042', '#1041']);
  await page.getByLabel('Sortering').selectOption('lavest');
  await expect(numbers).toHaveText(['#1041', '#1043', '#1042']);
  await page.getByLabel('Sortering').selectOption('hoejest');
  await expect(numbers).toHaveText(['#1042', '#1043', '#1041']);
  // Klik et vilkårligt sted i rækken.
  await page.locator('.list tbody tr', { hasText: '#1043' }).locator('td.c-fortjeneste').click();
  await expect(page.getByRole('heading', { name: 'Ordre #1043 · 6. nov.' })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Sortering')).toHaveValue('hoejest');
  await expect(numbers).toHaveText(['#1042', '#1043', '#1041']);
});

test('kolonneoverskrifter sorterer', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Kolonneoverskrifter vises ikke på mobil; her bruges sorteringsvalget.');
  await page.goto('#/ordrer?periode=facit');
  const numbers = page.locator('.list tbody td.c-ordre');
  await page.getByRole('button', { name: 'Fortjeneste' }).click();
  await expect(numbers).toHaveText(['#1042', '#1043', '#1041']);
  await page.getByRole('button', { name: 'Fortjeneste' }).click();
  await expect(numbers).toHaveText(['#1041', '#1043', '#1042']);
  await expect(page.getByRole('columnheader', { name: 'Fortjeneste' })).toHaveAttribute('aria-sort', 'ascending');
});

test('periodevælgeren i toppen opdaterer hele visningen, også egen og ugyldig periode', async ({ page }) => {
  await page.goto('./');
  const thirty = await afterFixed(page).innerText();
  await choosePeriod(page, '7 dage');
  await expect(page.getByText('16. nov. til 22. nov. 2026', { exact: true })).toBeVisible();
  await expect(afterFixed(page)).not.toHaveText(thirty);
  await menu(page, 'Ordrer').click();
  await expect(page.locator('#period summary')).toHaveText('7 dage');
  await menu(page, 'Overblik').click();

  const own = async (from: string, to: string) => {
    await page.locator('#period summary').click();
    await page.getByLabel('Fra').fill(from);
    await page.getByLabel('Til').fill(to);
    await page.getByRole('button', { name: 'Vis periode' }).click();
  };
  await own('2026-11-07', '2026-11-07');
  await expect(periodResult(page)).toHaveText('−30,00 kr. · tab');
  await expect(page.getByText('Ingen ordrer i perioden. Udgifterne tæller stadig.')).toBeVisible();
  await expect(page.getByText('Udgifterne var 30,00 kr. større end det, kunderne betalte.')).toBeVisible();
  await own('2026-11-20', '2026-11-07');
  await expect(page.getByRole('alert')).toContainText('Ugyldig periode');
  await expect(periodResult(page)).toHaveCount(0);
  await page.goto('#/?periode=egen&fra=2025-01-01&til=2025-01-31');
  await expect(page.getByText('Ingen ordrer i perioden', { exact: true })).toBeVisible();
});

test('periodemenuen lukker med Escape og passer på skærmen', async ({ page }) => {
  await page.goto('./');
  await page.locator('#period summary').click();
  await expect(page.locator('#period .menu')).toBeVisible();
  await noHorizontalScroll(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#period .menu')).toBeHidden();
});

test('"Kræver din opmærksomhed" linker til de relevante ordrer', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.attention li')).toHaveCount(3);
  await page.getByRole('link', { name: '10 ordrer gav tab' }).click();
  await expect(page.locator('.list tbody tr')).toHaveCount(10);
  for (const cell of await page.locator('.list tbody td.c-fortjeneste').allInnerTexts()) expect(cell).toContain('· tab');
  await page.goBack();
  await page.getByRole('link', { name: '203,00 kr. i annoncer på dage uden salg' }).click();
  await expect(row(page, /^7\. nov\./)).toContainText('30,00 kr.');
  await expect(row(page, /^15\. nov\./)).toContainText('173,00 kr.');
  await page.getByRole('button', { name: 'Vis alle ordrer' }).click();
  await expect(page.locator('.list tbody tr').nth(20)).toBeVisible();
});

test('"Tilføj kostpris" åbner feltet, regner ordren færdig og kan nulstilles', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: /1 ordre har salg, der ikke er regnet med, fordi kostprisen mangler \(350,00 kr\. uden moms\)/ }).click();
  const input = page.getByRole('textbox', { name: 'Tilføj kostpris, Sweatshirt' });
  await expect(input).toBeFocused();
  await expect(orderResult(page)).toContainText('Kostpris mangler');
  await expect(orderResult(page)).toContainText('−70,51 kr. · tab');
  await input.fill('160');
  await expect(orderResult(page)).toContainText('Du tjente 119,49 kr.');
  await expect(orderResult(page)).toContainText('Simuleret');
  await expect(settlement(page)).toContainText('Mangler til 160,00 kr.');
  await input.press('Enter');
  await menu(page, 'Overblik').click();
  await expect(page.locator('.attention li')).toHaveCount(2);
  await expect(page.getByText('Ufuldstændigt')).toHaveCount(0);
  await expect(afterFixed(page)).toContainText('Simuleret');
  await page.reload();
  await expect(page.locator('.attention li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Nulstil' }).click();
  await expect(page.locator('.attention li')).toHaveCount(3);
  await expect(afterFixed(page)).toHaveText('5.902,58 kr.');
});

test('produkter: én sætning, sortering og ordrerne bag tallene', async ({ page }) => {
  await page.goto('#/produkter');
  await expect(page.getByText('T-shirt sælger mest, men Hoodie tjener mest.')).toBeVisible();
  await expect(row(page, /T-shirt/)).toContainText('Højeste omsætning');
  await expect(row(page, /Hoodie/)).toContainText('Højeste fortjeneste');
  await expect(page.locator('.list tbody tr').first()).toContainText('Hoodie');
  await noHorizontalScroll(page);
  await choosePeriod(page, 'Facitperiode');
  await expect(page.locator('.list tbody td.c-produkt a')).toContainText(['Hoodie', 'T-shirt', 'Strømper', 'Kasket']);
  await expect(row(page, /Strømper/)).toContainText('17,06 kr.');
  await expect(row(page, /Kasket/)).toContainText('12,94 kr.');
  await row(page, /Hoodie/).locator('td.c-fortjeneste').click();
  await expect(page.getByRole('heading', { name: 'Hoodie' })).toBeVisible();
  await expect(page.getByText('Hoodie tjente 129,00 kr.')).toBeVisible();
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
  await expect(row(page, /^Kunden betalte efter refusion/)).toContainText('300,00 kr.');
  await noHorizontalScroll(page);
});

test('manglende kostpris vises som mangler og aldrig som fortjeneste', async ({ page }) => {
  const order = (await demoData(page)).orders.find((o) => o.lines.some((l) => l.unitCost.ore === null))!;
  await page.goto(`#/ordre/${order.number}`);
  await expect(row(page, /^Kostpris, Sweatshirt/)).toContainText('Mangler');
  await expect(row(page, /^Kostpris, Sweatshirt/)).not.toContainText('0,00');
  await expect(row(page, /^Salg uden moms, der regnes med/)).toContainText('350,00 kr. fra Sweatshirt er ikke med');
  await expect(row(page, /^Salg uden moms, der regnes med/)).toContainText('80,00 kr.');
  await expect(page.getByText('Salg med manglende omkostning')).toHaveCount(0);
  await noHorizontalScroll(page);
  await page.goto('#/produkter');
  await expect(row(page, /Sweatshirt/)).toContainText('Kostpris mangler på 1 linje');
});

test('kilder vises kun, når de er usædvanlige', async ({ page }) => {
  await page.goto('#/ordre/1041');
  await expect(settlement(page)).not.toContainText('Demodata');
  await expect(page.getByText('Alle tal er fiktive demodata', { exact: false })).toHaveCount(1);
});

const VIEWS = [
  '#/', '#/?periode=facit', '#/?periode=7', '#/ordrer', '#/ordrer?vis=tab', '#/ordrer?vis=uden-salg',
  '#/ordre/1041', '#/ordre/1042', '#/ordre/1056', '#/ordre/1071', '#/produkter', '#/produkt/hoodie', '#/produkt/t-shirt',
];

test('5-sekunderstest: hver skærms svar ses uden scroll', async ({ page }) => {
  for (const hash of VIEWS) {
    await page.goto(`./${hash}`);
    await page.reload();
    await answerOnFirstScreen(page);
  }
  await page.goto('./#/');
  await page.reload();
  await answerOnFirstScreen(page, '[data-test="paid"]');
  // Også mens en simulering fylder en linje i toppen.
  await page.goto('#/ordre/1042');
  await editShipping(page, '59');
  for (const hash of ['#/', '#/ordre/1042', '#/produkter']) {
    await page.goto(`./${hash}`);
    await page.reload();
    await answerOnFirstScreen(page);
  }
});

test('alle visninger kan læses uden vandret scroll, og menuen passer til skærmen', async ({ page, isMobile }) => {
  for (const hash of [...VIEWS, '#/ordrer?vis=mangler', '#/ordre/9']) {
    await page.goto(`./${hash}`);
    await expect(page.locator('main h1, main .state').first()).toBeVisible();
    await noHorizontalScroll(page);
    for (const summary of await page.locator('main summary').all()) await summary.click();
    await noHorizontalScroll(page);
  }
  await expect(page.locator('.menu-bottom')).toBeVisible({ visible: !!isMobile });
  await expect(page.locator('.menu-top')).toBeVisible({ visible: !isMobile });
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
