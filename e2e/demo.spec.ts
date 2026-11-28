/** Brugerrejser på det byggede eller udgivede produkt (afsnit 7 og redesignets acceptkrav). */
import { expect, test as base, type Locator, type Page } from '@playwright/test';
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
const figure = (page: Page, name: string) => page.locator(`[data-test="${name}"]`);
const card = (page: Page, label: string) => page.locator('.kpi', { has: page.locator('dt', { hasText: label }) });
/** Et menupunkt. Ligger det under tandhjulet eller "Mere", åbnes menuen først. */
const menu = (page: Page, name: string) => ({
  async click() {
    const direct = page.getByRole('navigation').getByRole('link', { name, exact: true }).locator('visible=true');
    if (await direct.count() === 0) await page.locator('.gear summary, .rest summary').locator('visible=true').click();
    await page.getByRole('link', { name, exact: true }).locator('visible=true').first().click();
  },
});
const row = (page: Page, name: RegExp) => page.getByRole('row', { name });
const details = (page: Page, name: string) => page.locator('summary', { hasText: name });

const drawn = (page: Page, selector: string) => expect(page.locator(`${selector} canvas[data-drawn="true"]`).first()).toBeVisible();

/** Antal pixels på lærredet i nærheden af en farve. */
async function paint(page: Page, selector: string, token: string) {
  return page.locator(selector).first().evaluate((canvas, name) => {
    const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim().slice(1);
    const want = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const node = canvas as HTMLCanvasElement;
    const pixels = node.getContext('2d')!.getImageData(0, 0, node.width, node.height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3]! > 200 && want.every((v, c) => Math.abs(pixels[i + c]! - v) < 12)) count++;
    }
    return count;
  }, token);
}

/** Lægger elementet midt på skærmen, så et tryk ikke rammer den faste top eller bundmenu. */
async function centred(target: Locator) {
  await target.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  return (await target.boundingBox())!;
}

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

test('åbner uden login på de seneste 30 dage med fire nøgletal og sammenligning', async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('Demobutik · fiktive data')).toBeVisible();
  await expect(page.locator('#period summary')).toHaveText('30 dage');
  await expect(page.locator('.kpi dt')).toHaveText(['Reel fortjeneste', 'Profitmargin', 'Salg uden moms', 'Udgifter i alt']);
  await expect(afterFixed(page)).toHaveText('5.696,41 kr.');
  await expect(figure(page, 'margin')).toHaveText('26,3 %');
  await expect(figure(page, 'sales')).toHaveText('21.662,00 kr.');
  await expect(figure(page, 'expenses')).toHaveText('15.615,59 kr.');
  await expect(page.getByText('24. okt. til 22. nov. 2026 · ændring mod 24. sep. til 23. okt. 2026')).toBeVisible();
  // Farven viser, om ændringen er god: faldende udgifter er grønne.
  await expect(card(page, 'Reel fortjeneste').locator('.badge.bad')).toHaveText('ned 10,6 %');
  await expect(card(page, 'Profitmargin').locator('.badge.good')).toHaveText('op 1,0 pp');
  await expect(card(page, 'Salg uden moms').locator('.badge.bad')).toHaveText('ned 13,9 %');
  await expect(card(page, 'Udgifter i alt').locator('.badge.good')).toHaveText('ned 16,9 %');
  await expect(page.locator('.kpi .spark')).toHaveCount(4);
  await expect(page.getByText('Ufuldstændigt: 1 linje uden kostpris')).toBeVisible();
  await expect(page.locator('.footnote')).toHaveText(
    'Kunderne betalte 27.527,50 kr. Heraf er 450,00 kr. senere refunderet. Momsen af resten er 5.415,50 kr.');
  await expect(card(page, 'Profitmargin')).toContainText('27,8 % før faste udgifter');
  await expect(page.getByText('Det tal Shopify viser som salg')).toHaveCount(0);
  await expect(page.getByText('Du beholder')).toHaveCount(0);
  // Regnestykket og fagudtrykkene er lukket, indtil man beder om dem.
  await expect(periodResult(page)).toHaveText('6.016,41 kr.');
  await expect(page.getByText('Bidrag før annoncer')).toBeHidden();
  await expect(page.getByText('Salg med manglende omkostning')).toBeHidden();
  await details(page, 'Se hele regnestykket').click();
  await expect(page.getByText('Salg med manglende omkostning, ikke regnet med')).toBeVisible();
  await expect(row(page, /^Profitmargin \(reel fortjeneste/)).toContainText('26,3 %');
  const quality = page.locator('[data-test="data-quality"]');
  await expect(quality.locator('.legend li')).toHaveText(['Faktisk 295', 'Skøn 66', 'Mangler 1']);
  await expect(quality).toContainText('85 af 86 ordrelinjer har kostpris.');
});

test('vandfaldet går fra salg uden moms til reel fortjeneste', async ({ page, isMobile }) => {
  await page.goto('./#/');
  const chart = page.getByRole('list', { name: 'Fra salg uden moms til reel fortjeneste' });
  await expect(chart.locator('.name')).toHaveText(['Salg uden moms', 'Varekøb', 'Fragt', 'Gebyrer, emballage, pluk/pak',
    'Annoncer', 'Faste udgifter', 'Ikke regnet med', 'Reel fortjeneste']);
  await expect(chart.locator('.value')).toHaveText(['21.662,00 kr.', '−7.213,00 kr.', '−2.958,00 kr.', '−1.710,59 kr.',
    '−3.414,00 kr.', '−320,00 kr.', '−350,00 kr.', '5.696,41 kr.']);
  // Vandret trappe på desktop, liste med vandrette søjler på mobil.
  await expect(page.locator('.waterfall')).toHaveAttribute('data-orientation', isMobile ? 'horizontal' : 'vertical');
  await drawn(page, '.canvas.fall');
  for (const color of ['--cost-goods', '--cost-shipping', '--cost-fees', '--cost-ads', '--cost-fixed', '--positive']) {
    await expect.poll(() => paint(page, '.canvas.fall canvas', color), { message: color }).toBeGreaterThan(20);
  }
});

test('vandfaldene har tooltip ved mus, tryk og tastatur', async ({ page, isMobile }) => {
  await page.goto('./#/');
  const fall = page.locator('.waterfall').first();
  await fall.scrollIntoViewIfNeeded();
  await drawn(page, '.canvas.fall');
  await page.waitForTimeout(350);
  const box = await centred(fall.locator('canvas'));
  // Anden søjle (varekøb): midt i det andet felt, vandret på mobil og lodret på desktop.
  const point = isMobile
    ? { x: box.x + box.width / 2, y: box.y + ((box.height - 24) / 8) * 1.5 }
    : { x: box.x + 60 + ((box.width - 60) / 8) * 1.5, y: box.y + box.height / 2 };
  if (isMobile) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.move(point.x, point.y);
  const tooltip = fall.getByRole('status');
  await expect(tooltip).toContainText('Varekøb');
  await expect(tooltip).toContainText('Beløb−7.213,00 kr.');
  await expect(tooltip).toContainText('Andel af salg uden moms33,3 %');
  await expect(tooltip).toContainText('Tilbage herefter14.449,00 kr.');
  await noHorizontalScroll(page);
  await fall.focus();
  await page.keyboard.press('ArrowRight');
  await expect(tooltip).toContainText('Fragt');
  await page.keyboard.press('Escape');
  await expect(tooltip).toBeHidden();

  await page.goto('#/ordre/1042');
  const mini = page.locator('.waterfall.mini');
  await drawn(page, '.canvas.mini-fall');
  await mini.focus();
  await page.keyboard.press('ArrowRight');
  await expect(mini.getByRole('status')).toContainText('Betalt');
  await page.keyboard.press('ArrowRight');
  await expect(mini.getByRole('status')).toContainText('Beløb−75,00 kr.');
});

test('graf pr. dag: søjler, tabsdage, tooltip med mus, tryk og tastatur', async ({ page, isMobile }) => {
  await page.goto('./#/');
  const chart = page.locator('.chart');
  await chart.scrollIntoViewIfNeeded();
  await drawn(page, '.canvas.daily');
  const rows = chart.locator('[data-test="daily"] tbody tr');
  await expect(rows).toHaveCount(30);
  const profits = await rows.locator('td:nth-of-type(4)').allTextContents();
  expect(profits.filter((t) => t.startsWith('−')).length).toBeGreaterThan(0);
  // Linjen er grøn over nul og rød under.
  await expect.poll(() => paint(page, '.canvas.daily canvas', '--positive')).toBeGreaterThan(50);
  await expect.poll(() => paint(page, '.canvas.daily canvas', '--negative')).toBeGreaterThan(20);

  const tooltip = chart.getByRole('status');
  await expect(tooltip).toBeHidden();
  await page.waitForTimeout(350);
  const box = await centred(chart.locator('canvas').first());
  const axis = isMobile ? 52 : 60;
  // 15. november er dag nr. 23 af 30.
  const point = { x: box.x + axis + ((box.width - axis) / 30) * 22.5, y: box.y + box.height / 2 };
  if (isMobile) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.move(point.x, point.y);
  await expect(tooltip).toContainText('15. nov. 2026');
  await expect(tooltip).toContainText('Salg uden moms0,00 kr.');
  // 173,00 kr. i annoncer plus dagens andel af de faste udgifter, 10,66 kr.
  await expect(tooltip).toContainText('Udgifter183,66 kr.');
  await expect(tooltip).toContainText('Fortjeneste−183,66 kr. · tab');
  await expect(tooltip).toContainText('Margin–');
  await noHorizontalScroll(page);

  await chart.locator('.plot').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tooltip).toContainText('16. nov. 2026');
  await page.keyboard.press('Escape');
  await expect(tooltip).toBeHidden();
});

test('linjen kan skiftes til profitmargin, med egen akse, og valget holder efter genindlæsning', async ({ page }) => {
  await page.goto('./#/');
  const chart = page.locator('.chart');
  await expect(chart.locator('canvas')).toHaveCount(1);
  await chart.getByRole('button', { name: 'Profitmargin i %' }).click();
  await expect(chart.getByRole('button', { name: 'Profitmargin i %' })).toHaveAttribute('aria-pressed', 'true');
  // Margin og salg får hver sit felt, så de to skalaer ikke deler akse.
  await expect(chart.locator('canvas')).toHaveCount(2);
  await drawn(page, '.canvas.daily-margin');
  await drawn(page, '.canvas.daily-sales');
  await page.reload();
  await expect(chart.locator('canvas')).toHaveCount(2);
  await noHorizontalScroll(page);
  await chart.getByRole('button', { name: 'Fortjeneste i kr.' }).click();
  await expect(chart.locator('canvas')).toHaveCount(1);
});

test('fodnoten nævner kun refusion, når der er en, og skelner ældre salg', async ({ page }) => {
  await page.goto('#/?periode=facit');
  await expect(page.locator('.footnote')).toHaveText('Kunderne betalte 975,00 kr. Momsen heraf er 195,00 kr.');
  await page.goto('#/?periode=7');
  await expect(page.locator('.footnote')).toContainText('Der er refunderet 450,00 kr. for salg fra før perioden. Momsen efter refusion er');
});

test('uden fuld historik vises ingen sammenligning', async ({ page }) => {
  await page.goto('#/?periode=egen&fra=2026-10-01&til=2026-10-30');
  await expect(page.locator('.badge')).toHaveText(Array(4).fill('Intet at sammenligne'));
  await expect(page.getByText('historikken rækker ikke til en forrige periode')).toBeVisible();
});

test('"Vis regneeksempel" viser facit', async ({ page }) => {
  await page.goto('./#/');
  await page.getByRole('link', { name: 'Vis regneeksempel' }).click();
  await expect(periodResult(page)).toHaveText('199,00 kr.');
  await expect(afterFixed(page)).toHaveText('119,00 kr.');
  await expect(figure(page, 'margin')).toHaveText('15,3 %');
  await expect(card(page, 'Profitmargin')).toContainText('25,5 % før faste udgifter');
  await expect(figure(page, 'sales')).toHaveText('780,00 kr.');
  await expect(figure(page, 'paid')).toHaveText('975,00 kr.');
  await details(page, 'Se hele regnestykket').click();
  await expect(row(page, /^Profitmargin \(reel fortjeneste/)).toContainText('15,3 %');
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
  await page.getByRole('button', { name: 'Fortjeneste', exact: true }).click();
  await expect(numbers).toHaveText(['#1042', '#1043', '#1041']);
  await page.getByRole('button', { name: 'Fortjeneste', exact: true }).click();
  await expect(numbers).toHaveText(['#1041', '#1043', '#1042']);
  await expect(page.getByRole('columnheader', { name: 'Fortjeneste' })).toHaveAttribute('aria-sort', 'ascending');
});

test('periodevælgeren i toppen opdaterer hele visningen, også egen og ugyldig periode', async ({ page }) => {
  await page.goto('./#/');
  const thirty = await afterFixed(page).innerText();
  await choosePeriod(page, '7 dage');
  await expect(page.getByText('16. nov. til 22. nov. 2026 · ændring mod 9. nov. til 15. nov. 2026')).toBeVisible();
  await expect(afterFixed(page)).not.toHaveText(thirty);
  await menu(page, 'Ordrer').click();
  await expect(page.locator('#period summary')).toHaveText('7 dage');
  await menu(page, 'Overblik').click();

  const own = async (from: string, to: string) => {
    await page.locator('#period summary').click();
    await page.getByLabel('Fra', { exact: true }).fill(from);
    await page.getByLabel('Til', { exact: true }).fill(to);
    await page.getByRole('button', { name: 'Vis periode' }).click();
  };
  await own('2026-11-07', '2026-11-07');
  await expect(periodResult(page)).toHaveText('−30,00 kr. · tab');
  await expect(page.getByText('Ingen ordrer i perioden. Udgifterne tæller stadig.')).toBeVisible();
  await expect(page.locator('.waterfall li.result .value')).toHaveText('−30,00 kr.');
  await own('2026-11-20', '2026-11-07');
  await expect(page.getByRole('alert')).toContainText('Ugyldig periode');
  await expect(periodResult(page)).toHaveCount(0);
  await page.goto('#/?periode=egen&fra=2025-01-01&til=2025-01-31');
  await expect(page.getByText('Ingen ordrer i perioden', { exact: true })).toBeVisible();
});

test('periodemenuen lukker med Escape og passer på skærmen', async ({ page }) => {
  await page.goto('./#/');
  await page.locator('#period summary').click();
  await expect(page.locator('#period .menu')).toBeVisible();
  await noHorizontalScroll(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#period .menu')).toBeHidden();
});

test('"Kræver din opmærksomhed" linker til de relevante ordrer', async ({ page }) => {
  await page.goto('./#/');
  await expect(page.locator('.attention li')).toHaveCount(3);
  await page.getByRole('link', { name: '10 ordrer gav tab' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tab-analyse');
  await page.getByRole('link', { name: 'Se alle tabsordrer i listen' }).click();
  await expect(page.locator('.list tbody tr')).toHaveCount(10);
  for (const cell of await page.locator('.list tbody td.c-fortjeneste').allInnerTexts()) expect(cell).toContain('· tab');
  await page.goBack();
  await page.goBack();
  await page.getByRole('link', { name: '203,00 kr. i annoncer på dage uden salg' }).click();
  await expect(row(page, /^7\. nov\./)).toContainText('30,00 kr.');
  await expect(row(page, /^15\. nov\./)).toContainText('173,00 kr.');
  await page.getByRole('button', { name: 'Vis alle ordrer' }).click();
  await expect(page.locator('.list tbody tr').nth(20)).toBeVisible();
});

test('"Tilføj kostpris" åbner feltet, regner ordren færdig og kan nulstilles', async ({ page }) => {
  await page.goto('./#/');
  await page.getByRole('link', { name: /1 ordre har salg, der ikke er regnet med, fordi kostprisen mangler \(350,00 kr\. uden moms\)/ }).click();
  const input = page.getByRole('textbox', { name: 'Tilføj kostpris, Sweatshirt' });
  await expect(input).toBeFocused();
  await expect(orderResult(page)).toContainText('Kostpris mangler');
  await expect(orderResult(page)).toContainText('−70,52 kr. · tab');
  await input.fill('160');
  await expect(orderResult(page)).toContainText('Du tjente 119,48 kr.');
  await expect(orderResult(page)).toContainText('Simuleret');
  await expect(settlement(page)).toContainText('Mangler til 160,00 kr.');
  await input.press('Enter');
  await menu(page, 'Overblik').click();
  const simulatedCost = page.getByRole('link', { name: /Kostprisen på 1 linje er tilføjet af dig Simuleret/ });
  await expect(simulatedCost).toBeVisible();
  await expect(page.getByText('Ufuldstændigt')).toHaveCount(0);
  await expect(afterFixed(page)).toContainText('Simuleret');
  await expect(figure(page, 'margin')).toContainText('Simuleret');
  await page.reload();
  await expect(simulatedCost).toBeVisible();
  await page.getByRole('button', { name: 'Nulstil' }).click();
  await expect(page.locator('.attention li')).toHaveCount(3);
  await expect(afterFixed(page)).toHaveText('5.696,41 kr.');
});

test('tre nøgletal over ordrerne, og farver for overskud og tab', async ({ page }) => {
  await page.goto('#/ordrer?periode=facit');
  await expect(figure(page, 'count')).toHaveText('3');
  await expect(figure(page, 'average')).toHaveText('76,33 kr.');
  await expect(figure(page, 'losses')).toHaveText('0');
  await choosePeriod(page, '30 dage');
  await expect(figure(page, 'count')).toHaveText('69');
  await expect(figure(page, 'losses')).toHaveText('10');
  const loss = page.locator('.list tbody tr', { hasText: '#1062' });
  await expect(loss.locator('td.c-fortjeneste .loss')).toHaveText('−12,92 kr. · tab');
  await expect(loss.locator('td.c-margin .loss')).toHaveText('−10,8 %');
  await expect(page.locator('.list tbody tr', { hasText: '#1081' }).locator('td.c-margin .gain')).toHaveText('18,6 %');
  await expect(page.locator('.list tbody tr', { hasText: '#1071' }).locator('.gain, .loss')).toHaveCount(0);
});

test('ordresiden har et lille vandfald ved siden af svaret', async ({ page }) => {
  await page.goto('#/ordre/1042');
  const chart = page.getByRole('list', { name: 'Fra kundens betaling til fortjeneste' });
  await expect(chart.locator('.name')).toHaveText(['Betalt', 'Moms', 'Udgifter', 'Tilbage']);
  await expect(chart.locator('.value')).toHaveText(['375,00', '−75,00', '−171,00', '129,00']);
  await drawn(page, '.canvas.mini-fall');
  await expect(page.locator('.headline.gain')).toHaveText('Du tjente 129,00 kr.');
  await editShipping(page, '200');
  await expect(chart.locator('.value')).toHaveText(['375,00', '−75,00', '−332,00', '−32,00']);
  await expect(page.locator('.headline.loss')).toContainText('Du tabte 32,00 kr.');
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
  await expect(page.locator('.list tbody td.c-margin')).toHaveText(['43,0 %', '25,0 %', '18,1 %', '12,2 %']);
  await expect(page.locator('canvas.mini-bar[data-drawn="true"]')).toHaveCount(4);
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
  '#/', '#/?periode=facit', '#/?graf=margin', '#/?periode=7', '#/ordrer', '#/ordrer?vis=tab', '#/ordrer?vis=uden-salg',
  '#/ordre/1041', '#/ordre/1042', '#/ordre/1056', '#/ordre/1071', '#/produkter', '#/produkt/hoodie', '#/produkt/t-shirt',
  '#/ordrer?fragt=DAO', '#/produkter?fragt=GLS', '#/forbindelser', '#/tab', '#/tab?periode=facit',
];

test('5-sekunderstest: hver skærms svar ses uden scroll', async ({ page }) => {
  for (const hash of VIEWS) {
    await page.goto(`./${hash}`);
    await page.reload();
    await answerOnFirstScreen(page);
  }
  // Alle fire nøgletal og deres ændring ses uden scroll.
  await page.goto('./#/');
  await page.reload();
  for (const name of ['after-fixed', 'margin', 'sales', 'expenses']) await answerOnFirstScreen(page, `[data-test="${name}"]`);
  for (let i = 0; i < 4; i++) await answerOnFirstScreen(page, `.kpi:nth-of-type(${i + 1}) .badge`);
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

test('startsiden viser før og efter fra demobutikken, og tallene passer med overblikket', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Shopify viser hvad du sælger. Reel fortjeneste viser hvad du tjener.');
  const line = page.locator('.compare-line');
  await expect(line).toHaveText('Kunderne betalte: 27.527,50 kr. Reelt tilbage: 5.696,41 kr.');
  await expect(page.getByText('Fiktive data.', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('Demobutik · fiktive data')).toBeVisible();
  await expect(page.locator('.menu-top, .menu-bottom, #period summary').locator('visible=true')).toHaveCount(0);
  await answerOnFirstScreen(page);
  // Kun det, der findes i dag, er en grund. Resten står som "På vej".
  await expect(page.locator('.reason h3')).toHaveText(
    ['Dansk moms regnet rigtigt', 'Hele regnestykket pr. ordre', 'Ærlig om skøn og manglende data']);
  await expect(page.locator('.coming')).toContainText('På vej: MobilePay, Klarna, Shipmondo, e-conomic og drift i EU');
  await expect(page.locator('.reasons')).not.toContainText(/i EU|MobilePay/);
  await page.getByText('Hvor blev resten af?').click();
  await expect(page.locator('.where li')).toHaveCount(4);
  await noHorizontalScroll(page);

  await page.getByRole('link', { name: 'Se forbindelser' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Forbindelser');
  await page.goBack();
  await page.getByRole('link', { name: 'Se demoen' }).click();
  await expect(afterFixed(page)).toHaveText('5.696,41 kr.');
  await expect(figure(page, 'paid')).toHaveText('27.527,50 kr.');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Overblik' })).toBeVisible();
  await page.goBack();
  await expect(line).toBeVisible();
});

test('"Gå til demoen" springer startsiden over, og man kan vende tilbage', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Gå til demoen' }).click();
  await expect(page.getByRole('heading', { name: 'Overblik' })).toBeVisible();
  await page.getByRole('link', { name: 'Til startsiden' }).click();
  await expect(page.locator('.compare-line')).toBeVisible();
});

test('direkte links går uden om startsiden, også efter genindlæsning', async ({ page }) => {
  for (const hash of ['#/ordre/1042', '#/ordrer', '#/produkter', '#/forbindelser', '#/']) {
    await page.goto(`./${hash}`);
    await page.reload();
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(page.locator('.compare-line')).toHaveCount(0);
  }
  await page.goto('./#/ordre/1042');
  await page.reload();
  await expect(orderResult(page)).toContainText('129,00 kr.');
});

test('rundturen fremhæver otte elementer ét ad gangen', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Vis rundtur' }).click();
  const tour = page.getByRole('dialog');
  const expected: [string, string][] = [
    ['Reel fortjeneste og margin', '.kpi:nth-of-type(-n+2)'],
    ['Fra salg til fortjeneste', '[data-tour="fald"]'],
    ['Hvorfor tab?', '[data-tour="tab"]'],
    ['Ordren der gav tab', '[data-tour="svar"]'],
    ['Annoncer (koncept)', '[data-tour="annoncer"]'],
    ['Kunder (koncept)', '[data-tour="kunder"]'],
    ['Spørg dine tal (eksempel)', '[data-tour="spoerg"]'],
    ['Visionen', '[data-tour="vision"] h2'],
  ];
  for (const [i, [title, target]] of expected.entries()) {
    await expect(tour).toContainText(`Trin ${i + 1} af 8`);
    await expect(tour.getByRole('heading')).toHaveText(title);
    await expect(page.locator('.tour-spot')).toBeVisible();
    // Fremhævningen ligger om elementet, og elementet begynder på skærmen over kortet.
    await expect.poll(async () => {
      const spot = (await page.locator('.tour-spot').boundingBox())!;
      const first = (await page.locator(target).first().boundingBox())!;
      const card = (await tour.boundingBox())!;
      const overlapsCard = first.x + first.width > card.x && first.y + 40 > card.y;
      return Math.abs(spot.y + 6 - first.y) < 3 && Math.abs(spot.x + 6 - first.x) < 3 && first.y >= 0 && !overlapsCard;
    }, { message: title }).toBe(true);
    await noHorizontalScroll(page);
    if (title === 'Ordren der gav tab') {
      await expect(page).toHaveURL(/#\/ordre\/1056$/);
      // Man kan prøve prisen, mens rundturen er åben.
      await editShipping(page, '99');
      await expect(orderResult(page)).toContainText('Simuleret');
    }
    if (i < expected.length - 1) await tour.getByRole('button', { name: 'Næste' }).click();
  }
  await expect(page).toHaveURL(/#\/vision$/);
  await tour.getByRole('button', { name: 'Tilbage' }).click();
  await expect(tour).toContainText('Trin 7 af 8');
  await tour.getByRole('button', { name: 'Næste' }).click();
  await tour.getByRole('button', { name: 'Afslut' }).click();
  await expect(tour).toHaveCount(0);
  await expect(page.locator('.tour-spot')).toHaveCount(0);
});

test('rundturen kan lukkes når som helst: Luk, Escape og ved at gå et andet sted hen', async ({ page }) => {
  await page.goto('./#/?periode=facit');
  const open = () => page.getByRole('button', { name: 'Vis rundtur' }).click();
  const tour = page.getByRole('dialog');
  await open();
  // Rundturen vises altid på de seneste 30 dage.
  await expect(page.locator('#period summary')).toHaveText('30 dage');
  await tour.getByRole('button', { name: 'Luk' }).click();
  await expect(tour).toHaveCount(0);
  await open();
  await tour.getByRole('button', { name: 'Næste' }).click();
  await page.keyboard.press('Escape');
  await expect(tour).toHaveCount(0);
  await open();
  await menu(page, 'Produkter').click();
  await expect(tour).toHaveCount(0);
  await expect(page.locator('.tour-spot')).toHaveCount(0);
});

test('Forbindelser viser ærlig status uden logoer', async ({ page }) => {
  await page.goto('./#/');
  await menu(page, 'Forbindelser').click();
  const entry = (name: string) => page.locator('.connections li', { has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) });
  await expect(page.locator('.connections li strong')).toHaveText(['Shopify', 'Shipmondo', 'Webshipper', 'Vipps MobilePay',
    'Klarna', 'Meta', 'Google', 'TikTok', 'e-conomic', 'Dinero', 'Billy']);
  await expect(entry('Shopify').locator('.status')).toHaveText('Bygget · afventer test');
  for (const name of ['Meta', 'Google']) await expect(entry(name).locator('.status')).toHaveText('Demodata');
  for (const name of ['Shipmondo', 'Webshipper', 'Vipps MobilePay', 'Klarna', 'TikTok', 'e-conomic', 'Dinero', 'Billy']) {
    await expect(entry(name).locator('.status')).toHaveText('Planlagt');
  }
  await expect(page.locator('main img, main svg')).toHaveCount(0);
  await expect(page.locator('.headline')).toHaveText('Bygget til de systemer danske webshops bruger');
  await expect(page.getByText('1 bygget og afventer test, 2 med demodata, 8 planlagt.', { exact: false })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/\bAktiv\b/);
});

test('fragtfirma vises på ordren og kan filtreres på ordrer og produkter', async ({ page }) => {
  await page.goto('./#/ordre/1043');
  await expect(settlement(page)).toContainText('PostNord, pakke S (demodata)');
  await expect(settlement(page)).toContainText('−45,00 kr.');
  await page.goto('./#/ordrer');
  const select = page.getByLabel('Fragtfirma');
  let orders = 0;
  for (const carrier of ['GLS', 'PostNord', 'DAO']) {
    await select.selectOption(carrier);
    await expect(page.getByText(`kun ${carrier}`)).toBeVisible();
    await expect(page.locator('.list tbody td.c-fragt').first()).toHaveText(carrier);
    expect(new Set(await page.locator('.list tbody td.c-fragt').allTextContents())).toEqual(new Set([carrier]));
    orders += Number(await figure(page, 'count').innerText());
  }
  expect(orders).toBe(69);
  await page.reload();
  await expect(select).toHaveValue('DAO');
  await select.selectOption('');
  await expect(figure(page, 'count')).toHaveText('69');

  await page.goto('./#/produkter');
  const sold = async () => (await page.locator('.list tbody td.c-solgt .count').allTextContents()).reduce((a, t) => a + Number(t), 0);
  const all = await sold();
  let split = 0;
  for (const carrier of ['GLS', 'PostNord', 'DAO']) {
    await page.getByLabel('Fragtfirma').selectOption(carrier);
    await expect(page.getByText(`Kun ordrer sendt med ${carrier}. Fragtfirmaer er demodata.`)).toBeVisible();
    split += await sold();
  }
  expect(split).toBe(all);
});

test('topbaren har appnavn og en butiksvælger, der ikke er et dødt klik', async ({ page }) => {
  await page.goto('./#/ordrer');
  await expect(page.locator('.brand')).toHaveText('Reel fortjeneste');
  const store = page.locator('.store');
  await store.locator('summary').click();
  await expect(store).toContainText('Demobutik med fiktive data');
  await expect(store).toContainText('Der er kun én demobutik. Flere butikker er planlagt.');
  await noHorizontalScroll(page);
  await page.keyboard.press('Escape');
  await expect(store.locator('.menu')).toBeHidden();
  await store.locator('summary').click();
  await store.getByRole('link', { name: /Fjordlin/ }).click();
  await expect(store.locator('.menu')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Overblik' })).toBeVisible();
  // Kun én menu er åben ad gangen.
  await store.locator('summary').click();
  await page.locator('#period summary').click();
  await expect(store.locator('.menu')).toBeHidden();
});

test('topbarens dele ligger ikke oven i hinanden', async ({ page }) => {
  for (const hash of ['', '#/', '#/?periode=egen&fra=2026-11-02&til=2026-11-08', '#/?periode=facit']) {
    await page.goto(`./${hash}`);
    await page.reload();
    await expect(page.locator('main h1, .start h1').first()).toBeVisible();
    const boxes = await page.locator('.brand, .store summary, #period summary, .demo-mark, .skip-start, .menu-top, .gear summary')
      .locator('visible=true').evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().toJSON() as DOMRect));
    for (const [i, a] of boxes.entries()) {
      expect(a.right).toBeLessThanOrEqual(page.viewportSize()!.width);
      for (const b of boxes.slice(i + 1)) {
        const overlap = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        expect(overlap, `${hash}: to dele overlapper`).toBe(false);
      }
    }
  }
});

test('facitperioden viser ingen sammenligning, og regneeksemplet er en sekundær knap', async ({ page }) => {
  await page.goto('./#/');
  const example = page.getByRole('link', { name: 'Vis regneeksempel' });
  await expect(example).not.toHaveClass(/primary/);
  await expect(page.locator('.kpi .badge')).toHaveCount(4);
  await example.click();
  await expect(figure(page, 'margin')).toHaveText('15,3 %');
  await expect(page.locator('.badge')).toHaveCount(0);
  await expect(page.getByText('ændring mod')).toHaveCount(0);
  await expect(page.locator('.kpi .spark')).toHaveCount(4);
});

test('gebyrkortet siger forskellen i én sætning, og regnestykket viser gebyret pr. metode', async ({ page }) => {
  await page.goto('./#/');
  const fees = page.locator('[data-test="fee-insight"]');
  await expect(fees.locator('.headline')).toHaveText('MobilePay koster dig 4,82 kr. mere pr. ordre end kort.');
  await expect(fees).toContainText('Opdigtede satser');
  await expect(fees).toContainText('Gennemsnit af 21 MobilePay- og 34 kortordrer.');
  await details(page, 'Se hele regnestykket').click();
  const methods = page.locator('.statement tr.method');
  await expect(methods.locator('th')).toHaveText(['Heraf Kort, 34 ordrer', 'Heraf MobilePay, 21 ordrer', 'Heraf Klarna, 14 ordrer']);
  const ore = (await methods.locator('td').allTextContents()).reduce((a, t) => a + Number(t.replace(/[^0-9]/g, '')), 0);
  expect(ore).toBe(67859);
  await expect(row(page, /^Betalingsgebyrer \(heraf skøn\)/)).toContainText('−678,59 kr.');
  // Regneeksemplet har faktiske gebyrer, så der er intet at sammenligne.
  await page.goto('./#/?periode=facit');
  await expect(fees).toHaveCount(0);
  await page.goto('./#/ordre/1042');
  await expect(settlement(page)).toContainText('Kort (demodata)');
  await expect(row(page, /^Betalingsgebyr/)).toContainText('−7,00 kr.');
  await expect(settlement(page)).not.toContainText('Skøn');
});

test('annoncekortet viser salg pr. krone og grænsen, også i facitugen', async ({ page }) => {
  await page.goto('./#/');
  const ads = page.locator('[data-test="ads-efficiency"]');
  await expect(ads.locator('.headline')).toHaveText(
    'Dine annoncer giver 6,35 kr. i salg pr. krone. Under 2,30 kr. taber du penge på annoncerne.');
  await expect(ads).toContainText('I perioden ligger du over grænsen.');
  await page.goto('./#/?periode=facit');
  await expect(ads.locator('.headline')).toHaveText(
    'Dine annoncer giver 5,20 kr. i salg pr. krone. Under 2,23 kr. taber du penge på annoncerne.');
});

test('ordren med returfragt viser den, og gebyret er mærket skøn', async ({ page }) => {
  await page.goto('./#/ordre/1056');
  await expect(row(page, /^Returfragt/)).toContainText('−39,00 kr.');
  await expect(row(page, /^Betalingsgebyr/)).toContainText('Skøn');
  await expect(page.locator('.timeline')).toContainText('Returfragt: 39,00 kr.');
  await expect(orderResult(page)).toContainText('55,59 kr.');
});

test('ordresidens topkort har lidt tom plads', async ({ page }) => {
  await page.goto('./#/ordre/1042');
  const card = (await page.locator('.summary').boundingBox())!;
  const chart = (await page.locator('.summary .waterfall').boundingBox())!;
  const answer = (await page.locator('.summary .answer').boundingBox())!;
  expect(chart.height / card.height).toBeGreaterThan(page.viewportSize()!.width > 900 ? 0.8 : 0.5);
  expect(chart.width * chart.height + answer.width * answer.height).toBeGreaterThan(card.width * card.height * 0.6);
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
  await page.goto('./#/');
  await expect(page.getByText('Henter demodata…')).toBeVisible();
  release();
  await expect(page.getByRole('alert')).toContainText('Demodata kunne ikke hentes.');
  await page.getByRole('button', { name: 'Prøv igen' }).click();
  await expect(page.getByRole('heading', { name: 'Overblik' })).toBeVisible();
});

test('indstillinger: en regel udfylder kun det, data mangler, og kan nulstilles', async ({ page }) => {
  await page.goto('./#/indstillinger');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Indstillinger');
  await expect(page.locator('#period summary')).toHaveCount(0);
  await expect(page.getByText('Opdigtede satser').first()).toBeVisible();
  // Demodata har faktisk emballage, så en ny sats flytter ikke fortjenesten.
  await page.getByLabel('Emballage pr. ordre').fill('99');
  await page.getByRole('button', { name: 'Gem regler' }).click();
  await expect(page.getByText('Dine egne omkostningsregler')).toBeVisible();
  await menu(page, 'Overblik').click();
  await expect(afterFixed(page)).toHaveText('5.696,41 kr.');
  // En ny gebyrsats flytter kun de skønnede gebyrer; regneeksemplet står fast.
  await menu(page, 'Indstillinger').click();
  await page.getByLabel('MobilePay: procent').fill('');
  await page.getByLabel('MobilePay: fast beløb').fill('');
  await page.getByRole('button', { name: 'Gem regler' }).click();
  await expect(page.locator('[data-test="quality"]')).toContainText('45 skøn, 22 mangler');
  await menu(page, 'Overblik').click();
  await expect(page.locator('[data-test="fee-insight"]')).toContainText('ingen ordrer betalt med MobilePay med kendt gebyr');
  await expect(page.getByText('Ufuldstændigt: data mangler på 22 ordrer')).toBeVisible();
  await expect(page.locator('[data-test="ads-efficiency"]')).toContainText('Hvor grænsen går, kan ikke afgøres');
  await page.goto('./#/?periode=facit');
  await expect(afterFixed(page)).toHaveText('119,00 kr.');
  await menu(page, 'Indstillinger').click();
  await page.getByLabel('Emballage pr. ordre').fill('abc');
  await page.getByRole('button', { name: 'Gem regler' }).click();
  await expect(page.getByRole('alert')).toContainText('Emballage pr. ordre: skriv et tal som 12,50.');
  await page.getByRole('button', { name: 'Nulstil til demoens regler' }).click();
  await expect(page.getByLabel('Emballage pr. ordre')).toHaveValue('5,00');
  await expect(page.getByText('Dine egne omkostningsregler')).toHaveCount(0);
});


test('hver tabsordre forklarer tabet øverst; ordrer med overskud gør ikke', async ({ page }) => {
  await page.goto('./#/ordre/1056');
  const why = page.locator('.why');
  await expect(why).toHaveText(
    'Hvorfor tab? Refusionen på 450,00 kr. og returfragt (39,00 kr.) vendte en fortjeneste på 271,41 kr. til tab.');
  await answerOnFirstScreen(page);
  await page.goto('./#/ordre/1062');
  await expect(why).toContainText('Ordren er for lille: fragt, pakning og gebyr (61,90 kr.) æder over halvdelen');
  // Sætningen følger en simulering og forsvinder, når ordren ikke længere giver tab.
  await editShipping(page, '0');
  await expect(why).toHaveCount(0);
  await page.goto('./#/ordre/1042');
  await expect(why).toHaveCount(0);
});

test('overblikket viser mindste ordre med overskud, når der er ordrer nok', async ({ page }) => {
  await page.goto('./#/');
  const card = page.locator('[data-test="minimum-order"]');
  await expect(card).toContainText('mindst 175,45 kr. uden moms (219,32 kr. med moms)');
  await expect(card).toContainText('Gennemsnit af 68 ordrer');
  await page.goto('./#/?periode=facit');
  await expect(page.locator('[data-test="ads-efficiency"]')).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('tab-analysen grupperer tabene, og grupperne summerer til totalen', async ({ page }) => {
  await page.goto('./#/tab');
  await expect(page.locator('.answer .headline')).toHaveText('10 ordrer gav tab på 129,43 kr.');
  await expect(page.locator('[data-test="group-loss"]')).toHaveText(['73,84 kr.', '55,59 kr.']);
  await expect(page.locator('[data-test="group-count"]')).toHaveText(['9 ordrer', '1 ordre']);
  await expect(page.locator('[data-group="smaa"] .advice')).toContainText('Forslag Ordrer under 175,45 kr. uden moms giver i gennemsnit tab');
  await expect(page.locator('[data-group="refusion"] .advice')).toContainText('43 % af tabet');
  await expect(page.locator('[data-group="annoncer"]')).toHaveCount(0);
  await expect(page.locator('[data-group="mangler"]')).toContainText('Ikke talt med i tabet');
  await expect(page.locator('[data-test="minimum-order"]')).toContainText('175,45 kr.');
  await page.locator('[data-group="refusion"] summary').click();
  await page.locator('[data-group="refusion"] .orders-in-group a').click();
  await expect(page.locator('.why')).toBeVisible();
  await page.goto('./#/tab?periode=facit');
  await expect(page.locator('.answer .headline')).toHaveText('Ingen ordrer gav tab i perioden');
  await noHorizontalScroll(page);
});

test('forklar tallet: nøgletal åbner et panel med mening, regnestykke og link', async ({ page }) => {
  await page.goto('./#/');
  await page.getByRole('button', { name: 'Forklar Reel fortjeneste' }).click();
  const panel = page.getByRole('dialog', { name: 'Reel fortjeneste' });
  await expect(panel).toContainText('Det, du har tilbage af salget');
  await expect(panel.locator('.sum-list .total')).toContainText('5.696,41 kr.');
  await noHorizontalScroll(page);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await page.getByRole('button', { name: 'Forklar tallet: mindste ordre med overskud' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Se tabsordrerne' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tab-analyse');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (const hash of ['#/ordrer', '#/ordre/1042', '#/produkter', '#/produkt/hoodie', '#/indstillinger', '']) {
    await page.goto(`./${hash}`);
    await page.getByRole('button', { name: /^Forklar/ }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Luk' }).click();
  }
});

test('månedsmål: fremdrift og prognose mærket som skøn, gemt i browseren', async ({ page }) => {
  await page.goto('./#/');
  const card = page.locator('[data-test="goal"]');
  await expect(card).toContainText('Du har ikke sat et mål endnu');
  await expect(card.locator('[data-test="forecast"]')).toContainText('Skøn Med samme tempo ender november på ca.');
  await card.getByRole('link', { name: 'Sæt et månedsmål' }).click();
  await page.getByLabel('Fortjenestemål pr. måned (kr.)').fill('abc');
  await page.getByRole('button', { name: 'Gem mål' }).click();
  await expect(page.getByRole('alert').first()).toContainText('Skriv et beløb');
  await page.getByLabel('Fortjenestemål pr. måned (kr.)').fill('8.000');
  await page.getByRole('button', { name: 'Gem mål' }).click();
  await menu(page, 'Overblik').click();
  await expect(card.locator('.goal-line')).toContainText('af 8.000,00 kr.');
  await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow', /^\d+$/);
  await page.reload();
  await expect(card.locator('.goal-line')).toContainText('af 8.000,00 kr.');
  await page.goto('./#/?periode=facit');
  await expect(card.locator('.goal-line')).toContainText('af 8.000,00 kr.');
  await noHorizontalScroll(page);
});

test('advarsler: slås til i Indstillinger og vises med dato under "Kræver din opmærksomhed"', async ({ page }) => {
  await page.goto('./#/indstillinger?sektion=advarsler');
  await page.getByLabel('Profitmarginen er under').check();
  await page.getByLabel('Grænse for profitmargin i procent').fill('30');
  await page.getByLabel('Kostpris mangler på mindst').check();
  await page.getByLabel('Grænse for tab pr. ordre i kroner').fill('x');
  await page.getByRole('button', { name: 'Gem advarsler' }).click();
  await expect(page.locator('#advarsler [role="alert"]')).toContainText('Grænse for tab pr. ordre');
  await page.getByLabel('Grænse for tab pr. ordre i kroner').fill('50');
  await page.getByRole('button', { name: 'Gem advarsler' }).click();
  await expect(page.getByText('2 af 4 advarsler er slået til.')).toBeVisible();
  await menu(page, 'Overblik').click();
  const list = page.locator('.attention li');
  await expect(list).toHaveCount(5);
  await expect(list.nth(0)).toContainText('Advarsel: Profitmarginen er 26,3 %, under din grænse på 30,0 %');
  await expect(list.nth(0)).toContainText('Dato: 22. nov.');
  await expect(list.nth(1)).toContainText('Dato: 18. nov.');
  await noHorizontalScroll(page);
});

test('rapporter: forhåndsvisning af ugens mail, og intet kan sendes', async ({ page }) => {
  await page.goto('./#/rapporter');
  const mail = page.getByRole('article', { name: 'Forhåndsvisning af ugerapporten' });
  await expect(mail).toContainText('1.139,12 kr. tilbage');
  await expect(mail).toContainText('18,9 %');
  await expect(mail).toContainText('Fortjeneste op 3,5 %, margin ned 3,2 procentpoint');
  await expect(mail).toContainText('Ordre #1056');
  await expect(page.locator('[data-test="advice"]')).toContainText('Se hvilke produkter der returneres mest.');
  await expect(page.getByRole('button', { name: 'Send til mig' })).toBeDisabled();
  await expect(page.getByText('Kommer, når appen er i drift')).toBeVisible();
  await expect(page.locator('#period summary')).toHaveCount(0);
  await noHorizontalScroll(page);
});

test('produkter viser returandel og fortjeneste efter returer', async ({ page }) => {
  await page.goto('./#/produkter');
  await expect(page.getByRole('row', { name: /Hoodie/ }).locator('td.c-retur')).toContainText('%');
  await expect(page.locator('[data-test="return-insight"]')).toHaveCount(0);
  await page.goto('./#/produkt/hoodie');
  await expect(page.locator('.answer')).toContainText('returandel');
  await noHorizontalScroll(page);
});

test('navigation: fem sider og "Koncept" øverst, eller fire og "Mere"; resten ligger i en menu', async ({ page, isMobile }) => {
  await page.goto('./#/');
  if (isMobile) {
    await expect(page.locator('.menu-bottom > a')).toHaveText(['Overblik', 'Ordrer', 'Produkter', 'Tab-analyse']);
    await expect(page.locator('.menu-bottom summary')).toHaveText('Mere');
    await page.locator('.menu-bottom summary').click();
    await expect(page.locator('.menu-bottom .menu a')).toHaveText(['Rapporter', /^Koncept\s*Demodata$/, 'Vision', 'Forbindelser', 'Indstillinger']);
    await noHorizontalScroll(page);
    await page.locator('.menu-bottom .menu a', { hasText: 'Rapporter' }).click();
  } else {
    await expect(page.locator('.menu-top a')).toHaveText(['Overblik', 'Ordrer', 'Produkter', 'Tab-analyse', 'Rapporter', /^Koncept\s*Demodata$/]);
    await page.locator('.gear summary').click();
    await expect(page.locator('.gear .menu a')).toHaveText(['Indstillinger', 'Forbindelser']);
    await page.keyboard.press('Escape');
    await page.locator('.menu-top a', { hasText: 'Rapporter' }).click();
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rapporter');
  for (const width of [320, 700, 1024, 1141, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const hash of ['#/', '#/tab', '#/rapporter', '#/ordre/1056', '#/indstillinger']) {
      await page.goto(`./${hash}`);
      await expect(page.locator('main h1')).toBeVisible();
      await noHorizontalScroll(page);
    }
  }
});

test('kom i gang: fremdrift følger det, man gør, og listen kan lukkes for altid', async ({ page }) => {
  await page.goto('./#/');
  const list = page.getByRole('region', { name: 'Kom i gang' });
  const steps = list.locator('[data-test="steps"]');
  await expect(steps).toHaveText('0/4');
  await list.getByRole('link', { name: /Se hvorfor ordrer giver tab/ }).click();
  await menu(page, 'Overblik').click();
  await expect(steps).toHaveText('1/4');
  await list.getByRole('link', { name: /Tjek dine omkostningsregler/ }).click();
  // Siden skal være tegnet, før adressen skifter igen.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Indstillinger');
  await page.goto('./#/indstillinger?sektion=maal');
  await page.getByLabel('Fortjenestemål pr. måned (kr.)').fill('8000');
  await page.getByRole('button', { name: 'Gem mål' }).click();
  await page.getByLabel('Kostpris mangler på mindst').check();
  await page.getByRole('button', { name: 'Gem advarsler' }).click();
  await menu(page, 'Overblik').click();
  await expect(steps).toHaveText('4/4');
  await list.getByRole('button', { name: 'Luk kom i gang' }).click();
  await expect(list).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.kpi')).toHaveCount(4);
  await expect(list).toHaveCount(0);
});

test('søg overalt: Ctrl+K og søgeikonet finder ordrer, produkter, sider og nøgletal', async ({ page }) => {
  await page.goto('./#/');
  await expect(page.locator('.kpi')).toHaveCount(4);
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Søg' });
  await expect(dialog.locator('.hit')).toHaveCount(7);
  await dialog.getByRole('searchbox', { name: 'Søg' }).fill('1056');
  await expect(dialog.getByRole('status')).toHaveText('1 resultat');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('#1056');
  await page.getByRole('button', { name: 'Søg', exact: true }).click();
  await dialog.getByRole('searchbox').fill('hoodie');
  await page.keyboard.press('ArrowDown');
  await expect(dialog.locator('.hit').first()).toBeFocused();
  await dialog.locator('.hit', { hasText: /^Hoodie$/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hoodie');
  await page.getByRole('button', { name: 'Søg', exact: true }).click();
  await dialog.getByRole('searchbox').fill('margin');
  await noHorizontalScroll(page);
  await dialog.locator('.hit', { hasText: 'Profitmargin' }).click();
  await expect(page.getByRole('dialog', { name: 'Profitmargin' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await dialog.getByRole('searchbox').fill('qqqq');
  await expect(dialog.getByRole('status')).toHaveText('Intet matcher "qqqq"');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('alle sider har en tom tilstand, og en fejl giver aldrig en blank skærm', async ({ page }) => {
  const empty = 'periode=egen&fra=2025-01-01&til=2025-01-02';
  for (const path of ['', 'ordrer', 'produkter', 'tab']) {
    await page.goto(`./#/${path}?${empty}`);
    await expect(page.locator('main .state'), path).toContainText(/Ingen (ordrer|salg) i perioden/);
  }
  for (const hash of ['#/ordre/9999', '#/produkt/findes-ikke', '#/andet', '#/tab?periode=egen&fra=2026-11-02&til=2026-11-01']) {
    await page.goto(`./${hash}`);
    await expect(page.locator('main .state')).toBeVisible();
  }
  await page.goto('./#/rapporter');
  await expect(page.getByRole('article')).toBeVisible();
  await page.evaluate(() => {
    const real = window.matchMedia.bind(window);
    (window as unknown as { restore: () => void }).restore = () => { window.matchMedia = real; };
    window.matchMedia = () => { throw new Error('afprøvning af fejltilstand'); };
    location.hash = '#/';
  });
  await expect(page.getByRole('alert')).toContainText('Siden kunne ikke vises');
  await page.evaluate(() => (window as unknown as { restore: () => void }).restore());
  await page.getByRole('button', { name: 'Prøv igen' }).click();
  await expect(page.locator('.kpi')).toHaveCount(4);
});

test('tallene tæller kun op første gang efter indlæsning', async ({ page }) => {
  await page.goto('./#/');
  await expect(afterFixed(page)).toHaveText('5.696,41 kr.');
  await menu(page, 'Ordrer').click();
  await menu(page, 'Overblik').click();
  // Uden ventetid: tallet står færdigt med det samme.
  expect(await afterFixed(page).textContent()).toBe('5.696,41 kr.');
});

const STANDARD_KPIS = ['Reel fortjeneste', 'Profitmargin', 'Salg uden moms', 'Udgifter i alt'];
const EXTRA_KPIS = ['Salg pr. annoncekrone (MER)', 'Grænse for annoncer (break-even)', 'Efter varekøb (CM1)',
  'Efter fragt, gebyrer og pakning (CM2)', 'Efter annoncer (CM3)', 'Gennemsnitlig ordre', 'Fortjeneste pr. ordre'];

test('tilpas nøgletal: tilføj, flyt, fjern og nulstil med tryk og tastatur; valget huskes efter genindlæsning', async ({ page, isMobile }) => {
  // Et gammelt gemt valg fra de to tidligere tilstande må ikke betyde noget.
  await page.addInitScript(() => localStorage.setItem('reel-fortjeneste:tilstand', JSON.stringify('avanceret')));
  await page.goto('./#/?periode=facit');
  const labels = page.locator('.kpi dt');
  await expect(labels).toHaveText(STANDARD_KPIS);
  await expect(page.getByRole('button', { name: /^(Enkel|Avanceret)$/ })).toHaveCount(0);
  expect(await page.locator('main').innerText()).not.toMatch(/CM1|ROAS|MER\b/);
  const customise = page.getByRole('button', { name: 'Tilpas nøgletal' });
  const panel = page.getByRole('region', { name: 'Tilpas nøgletal' });
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  const press = async (name: string) => (isMobile ? button(name).tap() : button(name).click());

  await expect(panel).toHaveCount(0);
  await customise.click();
  await expect(panel.locator('.local-note')).toHaveText('Gemmes kun i denne browser i demoen');
  for (const name of EXTRA_KPIS) await press(`Tilføj ${name}`);
  await expect(labels).toHaveText([...STANDARD_KPIS, ...EXTRA_KPIS]);
  const value = (key: string) => page.locator(`[data-metric="${key}"] dd.value`);
  for (const [key, shown] of [['mer', '5,20'], ['breakeven', '2,23'], ['cm1', '543,00 kr.'], ['cm2', '349,00 kr.'],
    ['cm3', '199,00 kr.'], ['aov', '260,00 kr.'], ['perorder', '66,33 kr.'], ['after-fixed', '']] as const) {
    if (shown) await expect(value(key)).toHaveText(shown);
  }
  await expect(afterFixed(page)).toHaveText('119,00 kr.');
  // Hvert kort har "Forklar tallet".
  await expect(page.locator('.kpi .how button', { hasText: 'Forklar tallet' })).toHaveCount(11);
  await page.locator('[data-metric="cm2"] .how button').click();
  await expect(page.getByRole('dialog')).toContainText('dækningsbidrag 2');
  await page.keyboard.press('Escape');
  await noHorizontalScroll(page);

  // Tastatur: fokus bliver på knappen, så man kan fortsætte.
  await button('Flyt Salg uden moms op').focus();
  await page.keyboard.press('Enter');
  await expect(labels.nth(1)).toHaveText('Salg uden moms');
  await expect(button('Flyt Salg uden moms op')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(labels.first()).toHaveText('Salg uden moms');
  await expect(button('Flyt Salg uden moms ned')).toBeFocused();
  // Tryk: flyt ned og fjern.
  await press('Flyt Salg uden moms ned');
  await press('Fjern Udgifter i alt');
  const chosen = ['Reel fortjeneste', 'Salg uden moms', 'Profitmargin', ...EXTRA_KPIS];
  await expect(labels).toHaveText(chosen);
  await expect(button('Tilføj Udgifter i alt')).toBeVisible();

  await page.reload();
  await expect(labels).toHaveText(chosen);
  await expect(panel).toHaveCount(0);

  await customise.click();
  await press('Nulstil');
  await expect(labels).toHaveText(STANDARD_KPIS);
  await page.reload();
  await expect(labels).toHaveText(STANDARD_KPIS);

  // Uden kort er der en forklaring og en vej tilbage.
  await customise.click();
  for (const name of STANDARD_KPIS) await press(`Fjern ${name}`);
  await expect(page.getByText('Ingen nøgletal valgt')).toBeVisible();
  await page.locator('.key-figures .state').getByRole('button', { name: 'Nulstil' }).click();
  await expect(labels).toHaveText(STANDARD_KPIS);
});

test('sammenligning, kilder, annoncer pr. kanal og eksport af regnestykket kan nås fra overblikket', async ({ page }) => {
  await page.goto('./#/?periode=facit');
  await details(page, 'Sammenlign perioder').click();
  const compare = page.locator('[data-test="compare"]');
  await compare.getByLabel('Sammenlign med').selectOption('sidsteaar');
  await expect(compare.locator('tbody tr').first()).toContainText('Ingen data');
  await compare.getByLabel('Sammenlign med').selectOption('valg');
  await expect(compare.getByLabel('Fra')).toBeVisible();
  await expect(compare.locator('tbody tr').first()).not.toContainText('Ingen data');
  await details(page, 'Regnestykket med kilder').click();
  await expect(page.locator('table.sources tbody .src').first()).toBeVisible();
  await page.locator('[data-tool="eksport"]').click();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Regnestykket (CSV)' }).click();
  expect((await file).suggestedFilename()).toBe('reel-fortjeneste-regnestykke-2026-11-02-2026-11-08.csv');
  await noHorizontalScroll(page);
  await page.getByRole('link', { name: 'Se annoncerne pr. kanal' }).click();
  await expect(page.locator('[data-channel="Meta"]')).toContainText('1,87');
});

test('tabeller: filtre, kolonner, sortering, kilder og eksport er altid til rådighed, og kolonnevalget huskes', async ({ page }) => {
  await page.goto('./#/ordrer');
  const tool = (name: 'filtre' | 'kolonner' | 'eksport') => page.locator(`[data-tool="${name}"]`);
  const standard = ['Ordre', 'Dato', 'Varer', 'Fragtfirma', 'Kunden betalte', 'Fortjeneste', 'Margin'];
  await expect(page.locator('table.orders thead th')).toHaveText(standard);
  await expect(page.locator('main .src')).toHaveCount(0);
  await expect(page.getByLabel('Resultat')).toHaveCount(0);

  await tool('filtre').click();
  await page.getByLabel('Resultat').selectOption('tab');
  const rows = page.locator('main table tbody tr');
  await expect(rows).toHaveCount(10);
  await expect(tool('filtre')).toHaveText('Filtre (1)');

  await tool('kolonner').click();
  await expect(page.getByLabel('Resultat')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Annoncer' }).check();
  await page.getByRole('checkbox', { name: 'Emballage' }).check();
  const head = page.locator('table.wide-ordrer thead');
  await expect(head).toContainText('Emballage');
  await expect(page.locator('table.wide-ordrer tbody .src').first()).toBeVisible();
  await page.getByRole('checkbox', { name: 'Emballage' }).uncheck();
  await expect(head).not.toContainText('Emballage');
  await head.getByRole('button', { name: 'Annoncer' }).click();
  await expect(head.locator('th[aria-sort="descending"]')).toHaveText('Annoncer');
  await expect(rows).toHaveCount(10);
  await expect(page.getByText('Gemmes kun i denne browser i demoen')).toBeVisible();
  await noHorizontalScroll(page);

  await tool('eksport').click();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Ordrer (CSV)' }).click();
  expect((await file).suggestedFilename()).toBe('reel-fortjeneste-ordrer-2026-10-24-2026-11-22.csv');

  // Valget gælder efter genindlæsning, og "Nulstil kolonner" giver standarden igen.
  await page.reload();
  await expect(page.locator('table.wide-ordrer thead')).toContainText('Annoncer');
  await tool('kolonner').click();
  await page.getByRole('button', { name: 'Nulstil kolonner' }).click();
  await expect(page.locator('table.orders thead th')).toHaveText(standard);

  await menu(page, 'Produkter').click();
  await expect(page.locator('table.products thead th')).toHaveText(
    ['Produkt', 'Solgt', 'Salg uden moms', 'Fortjeneste efter returer', 'Returandel', 'Margin', 'Pr. stk.']);
  await tool('kolonner').click();
  await page.getByRole('checkbox', { name: 'Datagrundlag' }).check();
  await expect(page.locator('table.wide-produkter thead')).toContainText('Datagrundlag');
  await tool('filtre').click();
  await page.getByLabel('Produkt', { exact: true }).selectOption('hoodie');
  await expect(page.locator('table.wide-produkter tbody tr').first()).toContainText('Hoodie');
  await expect(tool('filtre')).toHaveText('Filtre (1)');
  await tool('eksport').click();
  const products = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Produkter (CSV)' }).click();
  expect((await products).suggestedFilename()).toContain('produkter');
  await noHorizontalScroll(page);

  await page.goto('./#/ordre/1056');
  await expect(settlement(page)).toBeVisible();
  await expect(settlement(page).locator('.src')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Vis kilde ved hvert tal' }).check();
  await expect(settlement(page).locator('.src').first()).toBeVisible();
  await expect(page).toHaveURL(/kilder=1/);
});

test('startsiden viser de tre stærkeste skærmbilleder med ærlig status', async ({ page }) => {
  await page.goto('./');
  const features = page.locator('.features li');
  await expect(features.locator('h3')).toHaveText(['Overblik', 'Hvorfor tab', 'Annoncer']);
  await expect(features.nth(1)).toContainText('planlagt i appen');
  await expect(features.nth(2)).toContainText('Koncept');
  for (const image of await features.locator('img').all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth)).toBe(760);
  }
  await noHorizontalScroll(page);
  await features.nth(1).getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tab-analyse');
});

test('uden tilvalg vises ingen fagudtryk uden forklaring', async ({ page }) => {
  const jargon = /\b(MER|ROAS|CM[123]|AOV|COGS|break-even)\b/i;
  for (const hash of ['', '#/', '#/?periode=facit', '#/ordrer', '#/ordre/1056', '#/produkter', '#/produkt/hoodie', '#/tab', '#/rapporter', '#/indstillinger', '#/forbindelser']) {
    await page.goto(`./${hash}`);
    await expect(page.locator('main h1, .start h1').first()).toBeVisible();
    const text = await page.locator('main').innerText();
    expect(text.match(jargon)?.[0], hash).toBeUndefined();
  }
  // "Bidrag" står kun med forklaring ved siden af.
  await page.goto('./#/?regnestykke=1');
  await expect(page.getByRole('row', { name: /Bidrag før annoncer/ })).toContainText('Tilbage efter vare, fragt, gebyr og pakning');
});

test('bundmenuen har højst fem punkter, og ingen menutekst brydes ved 320 px', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'bundmenuen findes kun på smalle skærme');
  await page.setViewportSize({ width: 320, height: 700 });
  const oneLine = async (selector: string) => {
    for (const text of await page.locator(selector).all()) {
      const fits = await text.evaluate((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const cell = node.closest('a, summary')!.getBoundingClientRect();
        const box = node.getBoundingClientRect();
        return range.getClientRects().length === 1 && box.left >= cell.left - 0.5 && box.right <= cell.right + 0.5;
      });
      expect(fits, `${await text.textContent()} brydes eller stikker ud`).toBe(true);
    }
  };
  // Beløbene på overblikket står også på én linje, og toppen fylder én række.
  await page.goto('./#/');
  for (const amount of await page.locator('.kpi .value .amount').all()) {
    expect((await amount.boundingBox())!.height, await amount.textContent() ?? '').toBeLessThan(45);
  }
  const tops = await page.locator('.brand, .store summary, #tools button, #period summary').locator('visible=true')
    .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().top + n.getBoundingClientRect().height / 2));
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(8);
  for (const hash of ['#/', '#/produkter', '#/annoncer', '#/vision']) {
    await page.goto(`./${hash}`);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('.menu-bottom > *')).toHaveCount(5);
    await oneLine('.menu-bottom > a > span, .menu-bottom summary > span');
    if (hash === '#/annoncer' || hash === '#/vision') await oneLine('.concept-tabs a > span');
    await page.locator('.menu-bottom summary').click();
    await oneLine('.menu-bottom .menu a > span');
    await noHorizontalScroll(page);
  }
});

test('rundtur og søgning følger de valgte nøgletal', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('reel-fortjeneste:noegletal', JSON.stringify(['cm3', 'sales'])));
  await page.goto('./');
  await page.getByRole('button', { name: 'Vis rundtur' }).click();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('Dine nøgletal');
  await expect(page.locator('.tour-spot')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Søg', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Søg' });
  await dialog.getByRole('searchbox', { name: 'Søg' }).fill('tilpas');
  await dialog.locator('.hit', { hasText: 'Tilpas nøgletal' }).click();
  await expect(page.getByRole('region', { name: 'Tilpas nøgletal' })).toBeVisible();
  await expect(page.locator('.kpi dt')).toHaveText(['Efter annoncer (CM3)', 'Salg uden moms']);
});
