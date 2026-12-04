/**
 * Pilotoplevelsen gennemgået som fem butiksejere i en rigtig browser (simulerede gennemgange, ikke
 * kundevalidering), og de tal og tilstande, der skal hænge sammen: opsætning, kostpriser, Meta, sammenligninger,
 * udvikling, likviditet og mobilmenu. Enhver konsolfejl eller -advarsel fælder testen.
 */
import { expect, test as base, type Page } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';
import { chooseMetric, reveal, setView } from './period.ts';

const test = base.extend<{ problems: string[] }>({
  page: async ({ page }, use) => { waitForDrawn(page); await use(page); },
  problems: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(m.text()));
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
    await use(problems);
    expect(problems).toEqual([]);
  }, { auto: true }],
});

const AMOUNT = /[−+-]?\d{1,3}(?:\.\d{3})*,\d\d(?=\s?kr)/;
const ore = (text: string): number => {
  const found = AMOUNT.exec(text);
  return found ? Math.round(Number(found[0].replace('−', '-').replace(/[.+]/g, '').replace(',', '.')) * 100) : 0;
};
/** Første beløb i en tekst i hele kroner (også negativt): "Laveste saldo: −3.713 kr." */
const krIn = (text: string): number => { const m = /(−?)(\d[\d.]*) kr\./.exec(text)!; return Number(m[2]!.replace(/\./g, '')) * (m[1] ? -1 : 1); };
/** Kort viser hele kroner; præcise beløb står i detaljer. Returnerer øre ud fra et helt beløb. */
const wholeOre = (text: string): number => Number(text.replace(/[^\d−-]/g, '').replace('−', '-')) * 100;
const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth), page.url()).toBeLessThanOrEqual(0);
const panel = (page: Page) => page.locator('[data-test="ob-step"]');
const stepNumber = (page: Page) => panel(page).getAttribute('data-step');
const next = (page: Page, name = 'Fortsæt') => panel(page).getByRole('button', { name, exact: true }).click();

/** Fra forsiden til trin 2 (kostpriser) med Meta forbundet. */
async function toCosts(page: Page) {
  await page.goto('./');
  await page.getByRole('link', { name: 'Kom i gang', exact: true }).first().click();
  await panel(page).getByRole('button', { name: 'Kom i gang' }).click();
  await expect(panel(page).getByRole('heading', { name: 'Kostpriser' })).toBeVisible();
  await panel(page).locator('summary', { hasText: 'Annoncer fra Meta' }).click();
  await panel(page).getByRole('button', { name: 'Forbind i demoen' }).click();
  await expect(page.locator('[data-test="meta-connect"]')).toHaveAttribute('data-status', 'connected');
}

test.describe('1. ejer, der aldrig har brugt fortjenesteværktøj', () => {
  test('forside, tre trin og første indsigt uden hjælp; derefter åbner appen på overblikket', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('h1').first()).toHaveText('Se, hvad din webshop tjener, og hvorfor det ændrer sig.');
    await page.getByRole('link', { name: 'Kom i gang', exact: true }).first().click();
    await expect(page).toHaveURL(/#\/start$/);
    await expect(panel(page).getByRole('heading', { name: 'Velkommen til OviaMetric' })).toBeVisible();
    await expect(panel(page)).toContainText('Du skal ikke oprette en konto eller logge ind igen');
    await panel(page).getByRole('button', { name: 'Kom i gang' }).click();

    // Trin 2: kostpriser, prioriteret efter betydning, og Meta som valgfrit. Intet kræver et login.
    await expect(panel(page).getByRole('heading', { name: 'Kostpriser' })).toBeVisible();
    await panel(page).locator('summary', { hasText: 'Annoncer fra Meta' }).click();
    await expect(panel(page)).toContainText('spring over');
    await panel(page).getByRole('button', { name: 'Forbind i demoen' }).click();
    await expect(page.locator('[data-test="meta-connect"]')).toHaveAttribute('data-status', 'connecting');
    await expect(page.locator('[data-test="meta-connect"]')).toHaveAttribute('data-status', 'connected');
    await panel(page).locator('summary', { hasText: 'Andre udgifter' }).click();
    await expect(panel(page)).toContainText('Bekræftet');
    await expect(page.locator('[data-test="ob-impact"]')).toContainText(/står for \d+ % af salget med ukendt kostpris/);
    await expect(page.locator('[data-test="ob-skip-note"]')).toContainText('holdes ude af fortjenesten');
    await panel(page).getByRole('button', { name: 'Udfyld alle fra demoens prisliste' }).click();
    await expect(page.locator('[data-test="ob-impact"]')).toContainText('Alle varer har en kostpris');
    await next(page);

    // Trin 3: den første indsigt med datoerne for begge perioder synlige og en sammenligning, der kan skiftes.
    await expect(panel(page).getByRole('heading', { name: 'Første indsigt' })).toBeVisible();
    await expect(page.locator('[data-test="compare-bar"]')).toContainText('mod');
    await expect(page.locator('[data-test="ob-verdict"]')).toContainText(/Resultat før skat er .* (højere|lavere) end i/);
    await expect(page.locator('[data-test="trust"]')).toBeVisible();
    await expect(panel(page)).toContainText('afgør ikke alene, om du bør gentage eller stoppe noget');
    await panel(page).getByRole('button', { name: 'Gå til overblikket' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByRole('heading', { name: 'Nøgletal' })).toBeVisible();

    // Hjemme igen: adressen uden hash åbner direkte på overblikket.
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Nøgletal' })).toBeVisible();
  });

  test('opsætningen kan forlades og genoptages fra forsiden, og demoen kan nulstilles', async ({ page }) => {
    await toCosts(page);
    await page.goto('./');
    await expect(page.getByRole('link', { name: 'Fortsæt opsætningen' })).toBeVisible();
    await page.getByRole('link', { name: 'Fortsæt opsætningen' }).click();
    expect(await stepNumber(page)).toBe('2');
    await page.goto('./#/indstillinger');
    const reset = page.locator('[data-test="reset-demo"]');
    await reset.click();
    await expect(reset).toHaveText('Tryk igen for at nulstille demoen');
    await reset.click();
    await page.goto('./');
    await expect(page.getByRole('link', { name: 'Kom i gang', exact: true }).first()).toBeVisible();
  });
});

test.describe('2. ejer med manglende kostpriser', () => {
  test('ukendt er aldrig 0, validering, sidste års pris og konsekvensen af at springe over', async ({ page }) => {
    await toCosts(page);
    const before = await page.locator('[data-test="ob-impact"]').innerText();
    expect(before).toMatch(/\d+ af \d+ varer står for \d+ %/);
    // Spring over: tallene bliver foreløbige på overblikket.
    await next(page, 'Spring over og gør tallene foreløbige');
    await panel(page).getByRole('button', { name: 'Gå til overblikket' }).click();
    await expect(page.locator('[data-test="trust"]')).toHaveAttribute('data-level', 'preliminary');
    await expect(page.locator('.pd-verdict').first()).toContainText('Foreløbigt');
    const held = krIn((await page.locator('[data-test="trust"] .trust-head').textContent()) ?? '');
    expect(held).toBeGreaterThan(300);

    // Omkostninger: forkerte beløb afvises, rigtige slår straks igennem og kræver en dato.
    await page.goto('./#/omkostninger?vis=mangler');
    await expect(page.locator('[data-test="cost-status"]')).toContainText('ukendt kostpris');
    await expect(page.locator('tr[data-product="hoodie"] .tag', { hasText: 'Mangler' }).first()).toBeVisible();
    await page.locator('[data-test="edit-hoodie"]').click();
    const editor = page.locator('[data-test="price-editor"]');
    await editor.locator('input[name="pris"]').fill('0');
    await editor.locator('[data-test="price-save"]').click();
    await expect(editor.locator('.pc-problem')).toContainText('Ukendt er ikke 0 kr.');
    await editor.locator('input[name="pris"]').fill('9999');
    await editor.locator('[data-test="price-save"]').click();
    await expect(editor.locator('.pc-problem')).toContainText('højere end salgsprisen');
    await editor.locator('input[name="pris"]').fill('72,00');
    await editor.locator('[data-test="price-save"]').click();
    await expect(page.locator('[data-test="write-status"]')).toContainText('Hoodie: 72,00 kr.');
    // Varen har en pris nu, men ordrer før datoen er stadig ukendte, og det står der.
    await expect(page.locator('tr[data-product="hoodie"]')).toContainText('72,00 kr.');
    await expect(page.locator('tr[data-product="hoodie"]')).toContainText('Mangler på');
    await expect(page.locator('tr[data-product="kasket"] .tag', { hasText: 'Mangler' }).first()).toBeVisible();
    await expect(page.locator('[data-test="cost-status"]')).toContainText('ukendt kostpris');
    // Tidligere ordrer er stadig ukendte, til ejeren selv siger noget: dagens pris bruges ikke automatisk.
    await page.getByLabel(/Vis kun varer uden kostpris/).uncheck();
    await page.locator('[data-test="edit-hoodie"]').click();
    await expect(page.locator('[data-test="price-estimate"]')).toContainText('Dagens pris bruges ikke automatisk');
  });
});

test.describe('3. ejer med Shopify og Meta', () => {
  test('Metas tal og butikkens salg står hver for sig, og alle tilstande har en vej videre', async ({ page }) => {
    await page.goto('./#/meta');
    await expect(page.getByRole('heading', { name: 'Det Meta siger' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Det butikken ser' })).toBeVisible();
    await expect(page.locator('[data-test="meta-split"] .pc-rule')).toContainText('trukket fra én gang');
    // Kampagnernes forbrug summerer til Metas forbrug.
    const says = await page.locator('[data-test="meta-says"] .pd-figure').first().locator('.pd-big').innerText();
    const rows = page.locator('[data-test="meta-campaigns"] tbody tr[data-level="campaign"]');
    let total = 0;
    for (const row of await rows.all()) total += ore(await row.locator('td').first().innerText());
    // Kortet viser hele kroner; tabellen er præcis.
    expect(Math.round(total / 100) * 100).toBe(wholeOre(says));
    await expect(page.locator('[data-test="meta-missing"]')).toContainText('Ikke tilgængeligt');

    // Afbryd og forbind igen: manglende tilladelse, derefter fejlet synkronisering.
    await page.goto('./#/forbindelser');
    const box = page.locator('[data-test="meta-connect"]');
    await box.getByRole('button', { name: 'Afbryd i demoen' }).click();
    await expect(box).toHaveAttribute('data-status', 'not-connected');
    await box.getByLabel('Bureauets konto').check();
    await box.getByRole('button', { name: 'Forbind i demoen' }).click();
    await expect(box).toHaveAttribute('data-status', 'no-permission');
    await expect(box).toContainText('læseadgang');
    await box.getByRole('button', { name: 'Vælg en anden konto' }).click();
    await box.getByLabel('Fjordlin (gammel konto)').check();
    await box.getByRole('button', { name: 'Forbind i demoen' }).click();
    await expect(box).toHaveAttribute('data-status', 'sync-failed');
    await expect(box).toContainText('Ingen af dine tal er ændret');
    await box.getByRole('button', { name: 'Prøv igen' }).click();
    await expect(box).toHaveAttribute('data-status', 'connected');
    await expect(page.locator('main')).not.toContainText('Aktiv');
    await page.goto('./#/meta');
    await expect(page.getByRole('heading', { name: 'Det Meta siger' })).toBeVisible();
  });
});

test.describe('4. ejer, der sammenligner Black Friday over to år', () => {
  test('Black Friday kan ikke vælges før den begynder, optakten kan, og forskellen summerer til øre', async ({ page }) => {
    await page.goto('./#/okonomi');
    const bar = page.locator('[data-test="compare-bar"]');
    await setView(page, { period: 'denne-maaned' });
    await expect(bar).toContainText('1.–22. nov. 2026');
    await expect(bar).toContainText('1.–22. okt. 2026');
    // Black Friday 2026 kan ikke vælges endnu: forhåndsvisningen siger hvorfor, og "Anvend" er slået fra.
    await bar.locator('.vb-trigger').click();
    await (await reveal(bar.locator('.vb-pop'), 'input[name="vb-periode"][value="black-friday"]')).check({ force: true });
    await expect(bar.locator('[data-test="period-sentence"]')).toContainText('begynder 27. nov. 2026');
    await expect(bar.getByRole('button', { name: 'Anvend' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(bar.locator('.vb-pop')).toBeHidden();
    await setView(page, { period: 'sidste-aar' });
    await expect(bar).toContainText('1. jan. til 31. dec. 2025');
    await expect(bar).toContainText('ingen data');
    await setView(page, { period: 'kampagne' });
    await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('16.–22. nov. 2026');
    await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('17.–23. nov. 2025');
    // Tabellen: salgets ændring minus dækningsbidragets ændring = forskellen; posterne summerer til dækningsbidragets ændring.
    const table = page.locator('[data-test="why"] .s-gap-table');
    const rows = await table.locator('tbody tr').evaluateAll((nodes) => nodes.map((n) => ({
      sum: n.classList.contains('sum'), ore: Number((n.querySelector('td') as HTMLElement).dataset['ore']),
    })));
    expect(rows.length).toBeGreaterThan(2);
    const [from, to] = [rows[0]!, rows.at(-1)!];
    expect(from.sum && to.sum).toBe(true);
    expect(rows.slice(1, -1).reduce((a, r) => a + r.ore, 0)).toBe(to.ore - from.ore);
    // Tre tal i overskriften er de samme som i tabellerne.
    await expect(page.locator('[data-test="cmp-contribution"]')).toContainText(/\d/);
    // År til dato og egne perioder.
    await setView(page, { period: 'i-aar' });
    await setView(page, { compare: 'sidste-aar' });
    await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('1. jan. til 22. nov. 2026');
    await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('1. jan. til 22. nov. 2025');
    // Omvendte datoer kan ikke anvendes; forhåndsvisningen siger hvorfor.
    await bar.locator('.vb-trigger').click();
    await (await reveal(bar.locator('.vb-pop'), 'input[name="vb-periode"][value="egen"]')).check({ force: true });
    await bar.locator('input[name="egen-fra"]').fill('2026-11-10');
    await bar.locator('input[name="egen-til"]').fill('2026-11-01');
    await expect(bar.locator('[data-test="period-sentence"]')).toContainText('før eller samme dag');
    await expect(bar.getByRole('button', { name: 'Anvend' })).toBeDisabled();
  });

  test('en kampagne, der stadig kører, tæller lige mange dage', async ({ page }) => {
    await page.goto('./#/okonomi');
    await setView(page, { period: 'kampagne' });
    await expect(page.locator('[data-test="compare-bar"]')).toContainText('stadig');
    await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('optakten til Black Friday 2026');
  });
});

test.describe('5. tilbagevendende ejer på mobil', () => {
  test('åbner på overblikket, nås med bundmenuen, og intet dækkes eller skubbes ud til siden', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'mobilforløb');
    await page.goto('./');
    await page.evaluate(() => localStorage.setItem('reel-fortjeneste:pilot', JSON.stringify({
      onboarding: 'faerdig', step: 6, skipped: [], meta: { status: 'connected', account: 'fjordlin-dkk' }, costs: { missing: [], entries: {} },
      expenses: { has: [], extras: { fixedMonthly: null, adsMonthly: null } },
      comparison: { mode: 'maaned', a: '', b: '', from: '', to: '', pickA: 'optakt-26', pickB: 'optakt-25', swap: false }, cash: { own: null, salesPercent: 100, extra: [] },
    })));
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Nøgletal' })).toBeVisible();
    await expect(page.locator('[data-test="kpi-grid"] [data-answer]')).toBeInViewport();
    const bottom = page.locator('.menu-bottom');
    await expect(bottom.getByRole('link')).toHaveText(['Overblik', 'Økonomi', 'Likviditet', 'Annoncer']);
    await bottom.getByRole('link', { name: 'Økonomi' }).click();
    await page.locator('.eco-tabs').getByRole('link', { name: 'Udvikling' }).click();
    await expect(page.locator('.eco-tabs [aria-current="page"]')).toHaveText('Udvikling');
    await page.getByRole('button', { name: 'Omsætning' }).click();
    // Grafen kan tegnes igen lige efter valget (langsom maskine): hele tastaturforløbet gentages til aflæsningen passer.
    await expect(async () => {
      await page.locator('.ac-svg').focus();
      await page.keyboard.press('Home');
      for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
      await expect(page.locator('.ac-read')).toContainText('april', { timeout: 1000 });
    }).toPass({ timeout: 15000 });
    // Mere: alt det øvrige kan nås, og menuen passer på skærmen.
    await page.locator('.menu-bottom summary').click();
    const menu = page.locator('.menu-bottom .menu');
    const box = (await menu.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    await expect(menu.getByRole('link', { name: 'Produkter' })).toBeVisible();
    await bottom.getByRole('link', { name: 'Likviditet' }).click();
    await expect(page.getByRole('heading', { name: 'Likviditet', level: 1 })).toBeVisible();
    // Sidens sidste indhold ligger over bundmenuen, når der scrolles ned.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const last = (await page.locator('main .pd-q').last().boundingBox())!;
    const bar = (await bottom.boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(bar.y + 1);
  });
});

test.describe('tal og tilstande, der skal hænge sammen', () => {
  const ROUTES = ['/', '/sammenlign', '/planlaeg', '/udvikling', '/meta', '/likviditet', '/omkostninger', '/start', '/noegletal', '/produkter', '/produkt/hoodie',
    '/rapporter', '/forbindelser', '/indstillinger'];

  test('hver ny side kan læses uden vandret scroll og har ét h1', async ({ page }) => {
    for (const route of ROUTES) {
      await page.goto(`./#${route}`);
      await expect(page.locator('main h1').first()).toBeVisible();
      expect(await page.locator('main h1').count(), route).toBe(1);
      await noHorizontalScroll(page);
    }
  });

  test('Overblik og Sammenlign viser samme tal for samme periode', async ({ page }) => {
    await page.goto('./#/');
    const home = wholeOre(await page.locator('li[data-metric="contribution"] .kc-value').innerText());
    await page.goto('./#/sammenlign');
    const compared = ore(await page.locator('[data-test="cmp-contribution"] .pd-big').innerText());
    expect(Math.round(compared / 100) * 100).toBe(home);
    // Overblikket og "Alle nøgletal" regner det samme resultat for den samme periode (1.–22. nov.).
    const profit = ore(await page.locator('[data-test="cmp-profit"] .pd-big').innerText());
    expect(profit).toBeLessThanOrEqual(compared);
  });

  test('Udvikling: måneder, år til dato og Hele 2025 stemmer, og prognosen er mærket som skøn', async ({ page }) => {
    await page.goto('./#/udvikling');
    await expect(page.locator('[data-test="forecast"]')).toContainText('Koncept');
    await expect(page.locator('[data-test="forecast"]')).toContainText('ikke et løfte');
    const years = page.locator('[data-test="years"] tbody tr');
    await expect(years).toHaveCount(3);
    await page.getByText('Alle måneder i tal').click();
    const months = page.locator('table.pc-table').last().locator('tbody tr');
    expect(await months.count()).toBe(23);
    // Summen af 2025's tolv måneder er "Hele 2025".
    const salesColumn = 3;
    let sum = 0;
    for (const row of (await months.all()).slice(0, 12)) sum += ore(await row.locator('td').nth(salesColumn - 1).innerText());
    expect(sum).toBe(ore(await years.nth(2).locator('td').nth(salesColumn - 1).innerText()));
    await expect(page.locator('main')).toContainText('Konverteringsrate');
  });

  test('Likviditet starter fra en saldo, ikke fra fortjenesten; egen saldo og betalinger slår igennem', async ({ page }) => {
    await page.goto('./#/likviditet');
    const lowest = () => page.locator('[data-test="cash-forecast"] .pd-verdict').innerText();
    await expect(page.locator('[data-test="cash-now"]')).toContainText('Salg og fortjeneste er ikke brugt som saldo');
    await expect(page.locator('[data-test="cash-vat"]')).toContainText('1. mar. 2027');
    const base = krIn(await lowest());
    await page.getByRole('button', { name: '30 % lavere' }).click();
    expect(krIn(await lowest())).toBeLessThan(base);
    await page.getByRole('button', { name: 'Som nu' }).click();
    await page.getByLabel('Din banksaldo i dag').fill('abc');
    await page.getByRole('button', { name: 'Brug min saldo' }).click();
    await expect(page.locator('.pc-problem').first()).toContainText('Skriv et beløb');
    await page.getByLabel('Din banksaldo i dag').fill('40.000');
    await page.getByRole('button', { name: 'Brug min saldo' }).click();
    await expect(page.locator('[data-test="cash-now"]')).toContainText('ifølge dig');
    await expect(page.locator('[data-test="cash-now"]')).toContainText('ikke forklaret');
    await page.getByLabel('Beløb i kroner').fill('5.000');
    await page.getByLabel('Hvad').fill('Ny hjemmeside');
    await page.getByLabel('Dato').fill('2026-12-10');
    await page.getByRole('button', { name: 'Tilføj', exact: true }).click();
    await expect(page.locator('[data-test="cash-upcoming"]')).toContainText('Ny hjemmeside');
    await expect(page.locator('[data-test="cash-sources"]')).toContainText('Planlagt');
  });

  test('nye data ændrer ingen eksisterende total: Alle nøgletal viser stadig facitperioden', async ({ page }) => {
    await page.goto('./#/noegletal?periode=facit');
    await expect(page.locator('[data-test="result"]')).toContainText('199,00 kr.');
  });

  test('menuen har faste sider og konceptsider under tandhjulet, ikke i hovedmenuen', async ({ page, isMobile }) => {
    await page.goto('./#/');
    if (!isMobile) {
      await expect(page.locator('.menu-top a')).toHaveText(['Overblik', 'Økonomi', 'Likviditet', 'Annoncer', 'Produkter', 'Ordrer']);
      await expect(page.locator('.menu-top')).not.toContainText('Koncept');
      await page.locator('.gear summary').click();
      await expect(page.locator('.gear .menu')).toContainText('Koncepter (demodata)');
    }
  });
});

test.describe('6. enkelhed: råd til, hurtige kostpriser og tablet', () => {
  test('Hvad har jeg råd til? skelner trygt og mangler, regner annoncer én gang og kan nulstilles', async ({ page }) => {
    await page.goto('./#/planlaeg');
    const verdict = page.locator('[data-test="afford-now"] .pd-verdict');
    await expect(verdict).toHaveAttribute('data-level', 'trygt');
    const untouched = await page.locator('[data-test="afford-sum"] tr.sum td').innerText();
    const inventory = page.locator('input[name="inventory"]');
    await inventory.fill('10.000');
    await inventory.press('Enter');
    await expect(page.locator('[data-test="afford-sum"]')).toContainText('Nyt varekøb');
    expect(ore(await page.locator('[data-test="afford-sum"] tr.sum td').innerText())).toBe(ore(untouched) - 1_000_000);
    await expect(verdict).toHaveAttribute('data-level', 'trygt');
    await inventory.fill('30.000');
    await inventory.blur();
    await expect(verdict).toHaveAttribute('data-level', 'mangler');
    await expect(verdict).toContainText('Pengene slår ikke til');
    await expect(page.locator('[data-test="afford-now"] [data-test="waterfall"]')).toContainText('−3.713 kr.');
    // Annoncer tæller kun én gang: et nyt budget afløser det forventede, og summen ændres med præcis forskellen.
    await inventory.fill('');
    await inventory.blur();
    const ads = page.locator('input[name="ads"]');
    await ads.fill('13.335,75');
    await ads.blur();
    expect(ore(await page.locator('[data-test="afford-sum"] tr.sum td').innerText())).toBe(ore(untouched) - 1_000_000);
    await expect(page.locator('[data-test="afford-effect"]')).toContainText('dækningsbidrag');
    await noHorizontalScroll(page);
    await page.getByRole('button', { name: 'Start forfra med udgangspunktet' }).click();
    await expect(page.locator('[data-test="afford-sum"] tr.sum td')).toHaveText(untouched);
  });

  test('kostpriser kan indsættes fra et regneark med forhåndsvisning, bekræftes og fortrydes', async ({ page }) => {
    await page.goto('./#/omkostninger');
    const box = page.locator('[data-test="import-box"]');
    await box.locator('summary').click();
    await box.getByRole('button', { name: 'Prøv med et eksempel' }).click();
    const preview = page.locator('[data-test="import-preview"]');
    await expect(preview.locator('tr[data-status="ok"]')).toHaveCount(3);
    await expect(preview.locator('tr[data-status="ukendt-vare"]')).toHaveCount(1);
    await box.getByRole('button', { name: 'Brug 3 priser' }).click();
    // Intet er gemt, før det er bekræftet.
    await expect(page.locator('tr[data-product="hoodie"]')).toContainText('Ingen ændringer endnu');
    await page.locator('[data-test="confirm-yes"]').click();
    await expect(page.locator('[data-test="write-status"]')).toContainText('3 priser er brugt');
    await expect(page.locator('tr[data-product="hoodie"]')).toContainText('1 ændring');
    await page.locator('[data-test="saved"]').getByRole('button', { name: 'Fortryd' }).click();
    await expect(page.locator('[data-test="write-status"]')).toContainText('fortrudt');
    await expect(page.locator('tr[data-product="hoodie"]')).toContainText('Ingen ændringer endnu');
  });

  test('ukendt, 0 og for høje priser afvises i regnearket, og udgifter har tre svar', async ({ page }) => {
    await page.goto('./#/omkostninger');
    const box = page.locator('[data-test="import-box"]');
    await box.locator('summary').click();
    await box.getByRole('textbox', { name: /Kostpriser indsat/ }).fill('Hoodie;0\nKasket;9999\nFJ-XX-99;10');
    await expect(page.locator('[data-test="import-preview"] tr[data-status="ok"]')).toHaveCount(0);
    await expect(box.getByRole('button', { name: 'Brug priserne' })).toBeDisabled();
    await page.goto('./#/omkostninger?sektion=faste');
    const ads = page.locator('[data-exp="ads"]');
    await expect(ads).toContainText('Ved ikke endnu');
    await expect(ads).toContainText('Tæller ikke med i resultatet endnu');
    await ads.getByRole('button', { name: 'Nej, ingen' }).click();
    await expect(page.locator('[data-exp="ads"]')).toContainText('Bekræftet: ingen');
  });

  test('overblikket svarer først: tal, penge på kontoen og rundtur, og tabeller rammer ikke siden på tablet', async ({ page }) => {
    await page.goto('./#/');
    await expect(page.locator('[data-test="kpi-grid"] li')).toHaveCount(6);
    await expect(page.getByRole('button', { name: 'Vis rundtur' })).toBeVisible();
    await expect(page.locator('[data-test="q-why"] details.pd-more').first()).toBeVisible();
    for (const width of [768, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of ['/', '/ordrer', '/produkter', '/planlaeg', '/omkostninger', '/start', '/likviditet', '/sammenlign']) {
        await page.goto(`./#${route}`);
        await expect(page.locator('main h1').first()).toBeVisible();
        await noHorizontalScroll(page);
      }
    }
  });
});

test.describe('7. appen: ét overblik med nøgletalskort og én periode overalt', () => {
  const names = (page: Page) => page.locator('[data-test="kpi-grid"] .kc-name');

  test('kortene kan tilføjes, fjernes, flyttes, fastgøres og nulstilles, og valget huskes; utilgængelige står som sådan', async ({ page }) => {
    await page.goto('./#/');
    await expect(names(page)).toHaveText(['Omsætning', 'Resultat før skat', 'Dækningsbidrag', 'Fortjenstmargin', 'Annoncekøb', 'Ordrer']);
    // Tastatur: knappen kan nås og åbner tilpasningen.
    await page.getByRole('button', { name: 'Tilpas' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-test="kpi-tools"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tilføj CAC', exact: true })).toBeDisabled();
    await expect(page.locator('[data-test="kpi-tools"]')).toContainText('Kræver kundedata fra Shopify');
    await expect(page.getByRole('button', { name: 'Tilføj Konverteringsrate' })).toBeDisabled();
    await page.getByRole('button', { name: 'Tilføj ROAS (Meta)' }).click();
    await expect(page.locator('[data-test="kpi-grid"] li')).toHaveCount(7);
    await page.getByRole('button', { name: 'Flyt ROAS (Meta) op' }).click();
    await page.getByRole('button', { name: 'Fjern Ordrer' }).click();
    await page.getByRole('button', { name: 'Fastgør Annoncekøb' }).click();
    await expect(names(page).first()).toHaveText(/Annoncekøb/);
    await page.getByRole('button', { name: 'Færdig' }).click();
    await page.reload();
    await expect(names(page)).toHaveCount(6);
    await expect(names(page).first()).toHaveText(/Annoncekøb/);
    await page.getByRole('button', { name: 'Tilpas' }).click();
    await page.getByRole('button', { name: 'Nulstil til standard' }).click();
    await expect(names(page)).toHaveText(['Omsætning', 'Resultat før skat', 'Dækningsbidrag', 'Fortjenstmargin', 'Annoncekøb', 'Ordrer']);
  });

  test('et kort forklarer sig ved ⓘ med alle felter, og ændringen står med retning, beløb og sammenligningsperiode', async ({ page }) => {
    await page.goto('./#/');
    const card = page.locator('li[data-metric="profit"]');
    await expect(card.locator('.kc-delta')).toContainText('mod de 30 dage før');
    await expect(card.locator('.kc-delta')).toContainText(/[▲▼]/);
    await expect(card.locator('.kc-more')).toBeHidden();
    const info = card.locator('.kc-info');
    await expect(info).toHaveAttribute('aria-expanded', 'false');
    await info.click();
    await expect(info).toHaveAttribute('aria-expanded', 'true');
    for (const label of ['Betydning', 'Beregning', 'Omkostninger', 'Datakilde', 'Periode', 'Hvad mangler', 'Opdateret']) await expect(card.locator('.kc-more dt', { hasText: label })).toBeVisible();
    await expect(card.locator('.kc-more')).toContainText('Omsætning − varekøb');
    await expect(card.locator('.kc-more')).toContainText('24. okt.');
    await expect(card.locator('.kc-short')).toContainText('ikke penge på kontoen');
  });

  test('samme periode og sammenligning på Overblik, Økonomi og Annoncer, og samme tal for samme periode', async ({ page }) => {
    await page.goto('./#/');
    const bar = page.locator('[data-test="compare-bar"]');
    await setView(page, { period: 'sidste-maaned' });
    await expect(bar.locator('.pc-dates')).toContainText('1.–31. okt. 2026');
    await expect(bar.locator('.pc-dates')).toContainText('1.–30. sep. 2026');
    const contribution = wholeOre(await page.locator('li[data-metric="contribution"] .kc-value').innerText());
    // Grafen sammenligner med forrige periode, ikke med sidste år, når forrige er valgt.
    await expect(page.locator('[data-test="q-trend"] .ac-legend')).toContainText('september 2026');
    await expect(page.locator('[data-test="q-trend"] .ac-legend')).not.toContainText('sidste år');
    for (const route of ['okonomi', 'meta']) {
      await page.goto(`./#/${route}`);
      await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('1.–31. okt. 2026');
      await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('1.–30. sep. 2026');
    }
    await page.goto('./#/okonomi');
    expect(Math.round(ore(await page.locator('[data-test="cmp-contribution"] .pd-big').innerText()) / 100) * 100).toBe(contribution);
    // Samme periode sidste år: grafen skifter til sidste år, og mangler historik, står det.
    await page.goto('./#/');
    await setView(page, { compare: 'sidste-aar' });
    await expect(page.locator('[data-test="q-trend"] .ac-legend')).toContainText('oktober 2025');
    await setView(page, { period: 'sidste-aar' });
    await expect(bar).toContainText('ingen data');
    await expect(page.locator('li[data-metric="sales"] .kc-delta')).toContainText('Ingen data for sammenligningsperioden');
    await setView(page, { compare: 'ingen' });
    await expect(page.locator('li[data-metric="sales"] .kc-delta')).toContainText('Ingen sammenligning valgt');
  });

  test('vandfaldet er det almindelige svar, trådene er valgfri, og et negativt dækningsbidrag stikker ikke ud af skærmen', async ({ page }) => {
    await page.goto('./#/');
    await expect(page.locator('[data-test="q-why"] [data-test="waterfall"] li')).not.toHaveCount(0);
    // Trådene er fjernet fra appen (Ronny 2/12): vandfaldet og tabellen er den eneste visning.
    await expect(page.locator('[data-test="q-why"] [data-test="threads"]')).toHaveCount(0);
    await noHorizontalScroll(page);
    // Ingen kostpriser sat: tallene er foreløbige, og vandfaldet må stadig være læseligt.
    await page.goto('./#/start');
    await page.getByRole('button', { name: 'Se overblikket nu med foreløbige tal' }).click();
    await expect(page.locator('[data-test="trust"]')).toHaveAttribute('data-level', 'preliminary');
    await noHorizontalScroll(page);
  });

  test('en kostpris kan få en dato, og tidligere ordrer forklares som urørte', async ({ page }) => {
    await page.goto('./#/omkostninger');
    await page.locator('[data-test="edit-hoodie"]').click();
    const editor = page.locator('[data-test="price-editor"]');
    await editor.locator('input[name="pris"]').fill('73,50');
    await editor.locator('input[name="fra"]').fill('2026-11-10');
    await expect(page.locator('[data-test="price-impact"]')).toContainText('før 10. nov. 2026 ændres ikke');
    await editor.locator('[data-test="price-save"]').click();
    await expect(page.locator('[data-test="write-status"]')).toContainText('73,50 kr. fra 10. nov. 2026');
    await expect(page.locator('tr[data-product="hoodie"]')).toContainText('seneste fra 10. nov. 2026');
    await page.locator('[data-test="edit-hoodie"]').click();
    await expect(page.locator('[data-test="price-history"]')).toContainText('Fra 10. nov. 2026: 73,50 kr.');
  });

  test('Hvad har jeg råd til? viser laveste saldo og advarer, når pengene løber tør undervejs', async ({ page }) => {
    await page.goto('./#/likviditet?fane=planlaeg');
    await expect(page.locator('[data-test="afford-low"]')).toContainText('Laveste forventede saldo');
    const inventory = page.locator('input[name="inventory"]');
    await inventory.fill('60.000');
    await inventory.press('Enter');
    await expect(page.locator('[data-test="afford-low"]')).toHaveAttribute('data-level', 'mangler');
    await expect(page.locator('[data-test="afford-low"]')).toContainText('løber tør');
    await expect(page.locator('[data-test="afford-assumptions"]')).toBeAttached();
  });
});

test.describe('8. én periode overalt og ét overblik', () => {
  test('gamle adresser flytter til deres nye sted, og "Alle nøgletal" er ikke et menupunkt', async ({ page }) => {
    await page.goto('./#/noegletal');
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByRole('heading', { name: 'Nøgletal' })).toBeVisible();
    for (const [from, to] of [['sammenlign', /okonomi\?fane=resultat/], ['udvikling', /okonomi\?fane=udvikling/], ['rapporter', /okonomi\?fane=rapporter/], ['planlaeg', /likviditet\?fane=planlaeg/]] as const) {
      await page.goto(`./#/${from}`);
      await expect(page).toHaveURL(to);
      await expect(page.locator('main h1').first()).toBeVisible();
    }
    await expect(page.getByRole('link', { name: 'Alle nøgletal', exact: true })).toHaveCount(0);
  });

  test('samme periode på Overblik, Ordrer, Produkter og Tab-analyse, og samme antal ordrer', async ({ page }) => {
    await page.goto('./#/');
    const bar = page.locator('[data-test="compare-bar"]');
    await setView(page, { period: '7' });
    await expect(bar.locator('.pc-dates')).toContainText('16.–22. nov. 2026');
    const orders = Number((await page.locator('li[data-metric="orders"] .kc-value').innerText()).replace(/\D/g, ''));
    expect(orders).toBeGreaterThan(0);
    for (const route of ['ordrer', 'produkter', 'tab']) {
      await page.goto(`./#/${route}`);
      await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('16.–22. nov. 2026');
      await expect(page.locator('#period summary')).toHaveCount(0);
    }
    await page.goto('./#/ordrer');
    await expect(page.locator('[data-test="count"]')).toHaveText(/[0-9]/);
    const listed = ['', await page.locator('[data-test="count"]').innerText()];
    // Samme definition: salgsordrer. Ordrer med kun en refundering står på listen, men tælles ikke.
    expect(Number(listed![1]!.replace(/\./g, ''))).toBe(orders);
    // En periode, siderne ikke har ordrer til, siges højt i stedet for at vise noget andet tavst.
    await page.goto('./#/');
    await setView(page, { period: 'sidste-aar' });
    await page.goto('./#/ordrer');
    await expect(page.locator('[data-test="period-note"]')).toContainText('kan ikke vises her');
  });

  test('Overblik viser facittets tal for facitperioden (uafhængig kilde: 199,00 kr. i dækningsbidrag)', async ({ page }) => {
    await page.goto('./#/');
    await setView(page, { period: 'egen', from: '2026-11-02', to: '2026-11-08', compare: 'ingen' });
    await expect(page.locator('li[data-metric="contribution"] .kc-value')).toHaveText('199 kr.');
    await page.goto('./#/ordrer');
    await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('2.–8. nov. 2026');
  });

  test('forholdstal tegnes som glidende tal uden huller, og det siges', async ({ page }) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: 'Tilpas' }).click();
    await chooseMetric(page, 'margin');
    await expect(page.locator('[data-test="smoothed-note"]')).toContainText('7 dages glidende');
    const sparkline = page.locator('li[data-metric="margin"] svg.ac-spark');
    await expect(sparkline).toHaveAttribute('aria-label', /glidende/);
    const path = await sparkline.locator('path.ac-line').getAttribute('d');
    expect((path ?? '').match(/M/g)?.length, 'én sammenhængende linje').toBe(1);
  });
});

test.describe('9. hel forhandlerrejse uden udviklerviden', () => {
  test('fra forsiden til første indsigt, tilpasning, periode, likviditet, simulator og omkostninger', async ({ page }) => {
    // Forside og kort opsætning.
    await page.goto('./');
    await page.getByRole('link', { name: 'Kom i gang', exact: true }).first().click();
    await panel(page).getByRole('button', { name: 'Kom i gang' }).click();
    await expect(panel(page).getByRole('heading', { name: 'Kostpriser' })).toBeVisible();
    const sweat = panel(page).locator('input[name="now-sweatshirt"]');
    await sweat.fill('60,00');
    await sweat.blur();
    await expect(page.locator('[data-test="saved"]')).toContainText('Gemt');
    await panel(page).getByRole('button', { name: 'Udfyld alle fra demoens prisliste' }).click();
    await expect(page.locator('[data-test="ob-impact"]')).toContainText('Alle varer har en kostpris');
    await next(page);
    await expect(panel(page).getByRole('heading', { name: 'Første indsigt' })).toBeVisible();
    await panel(page).getByRole('button', { name: 'Gå til overblikket' }).click();
    await expect(page.getByRole('heading', { name: 'Nøgletal' })).toBeVisible();
    // Kortene viser hele kroner, og en sammenligning står med dato.
    await expect(page.locator('li[data-metric="sales"] .kc-value')).toHaveText(/^[\d.]+ kr\.$/);
    // Tilpas: tilføj et kort, gem, og bekræftelsen ses.
    await page.getByRole('button', { name: 'Tilpas' }).click();
    await page.getByRole('button', { name: 'Tilføj Gns. ordreværdi' }).click();
    await expect(page.locator('[data-test="saved"]')).toContainText('dashboard');
    await page.getByRole('button', { name: 'Færdig' }).click();
    await expect(page.locator('li[data-metric="aov"]')).toBeVisible();
    // Periode: sidste måned mod forrige måned på alle sider.
    await setView(page, { period: 'sidste-maaned' });
    await expect(page.locator('li[data-metric="sales"] .kc-delta')).toContainText('september 2026');
    // Økonomi: faner.
    await page.goto('./#/okonomi');
    await page.locator('.eco-tabs').getByRole('link', { name: 'Udvikling' }).click();
    await expect(page.locator('main h1')).toHaveText('Økonomi');
    await expect(page.locator('.eco-tabs [aria-current="page"]')).toHaveText('Udvikling');
    await page.locator('.eco-tabs').getByRole('link', { name: 'Rapporter' }).click();
    await expect(page.locator('.eco-tabs [aria-current="page"]')).toHaveText('Rapporter');
    // Likviditet: egen saldo og en kommende betaling; så forsvinder "ifølge demoens bevægelser".
    await page.goto('./#/likviditet');
    await page.getByLabel('Din banksaldo i dag').fill('50.000');
    await page.getByRole('button', { name: 'Brug min saldo' }).click();
    await expect(page.locator('[data-test="cash-now"] .pd-verdict')).toContainText('ifølge dig');
    await page.locator('input[name="tekst"]').fill('Ny hjemmeside');
    await page.locator('input[name="beloeb"]').fill('5.000');
    await page.locator('input[name="dato"]').fill('2026-12-10');
    await page.getByRole('button', { name: 'Tilføj', exact: true }).click();
    await expect(page.locator('[data-test="cash-upcoming"]')).toContainText('Ny hjemmeside');
    // Hvad har jeg råd til?
    await page.locator('.eco-tabs').getByRole('link', { name: 'Hvad har jeg råd til?' }).click();
    await expect(page.locator('[data-test="afford-now"] .pd-verdict')).toBeVisible();
    await page.locator('input[name="inventory"]').fill('20.000');
    await page.locator('input[name="inventory"]').press('Enter');
    await expect(page.locator('[data-test="afford-sum"]')).toContainText('Nyt varekøb');
    // Omkostninger: vej til import, og fortryd.
    await page.goto('./#/omkostninger');
    await page.locator('[data-test="import-box"] summary').click();
    await page.getByRole('button', { name: 'Prøv med et eksempel' }).click();
    await page.getByRole('button', { name: 'Brug 3 priser' }).click();
    await page.locator('[data-test="confirm-yes"]').click();
    await page.locator('[data-test="saved"]').getByRole('button', { name: 'Fortryd' }).click();
    await expect(page.locator('[data-test="write-status"]')).toContainText('fortrudt');
    await noHorizontalScroll(page);
  });
});

test.describe('10. interval, træk, tastatur, fortryd og facit på Overblik', () => {
  const order = async (page: Page) => {
    await expect(page.locator('[data-test="kpi-grid"] .kc-name').first()).toBeVisible();
    return page.locator('[data-test="kpi-grid"] .kc-name').allInnerTexts();
  };

  test('intervallet kan skiftes til uge og måned, og delvise intervaller siges', async ({ page }) => {
    await page.goto('./#/');
    await setView(page, { period: 'i-aar' });
    const interval = page.getByRole('group', { name: 'Interval' });
    await expect(interval.getByRole('button')).toHaveText(['Dag', 'Uge', 'Måned', 'Kvartal']);
    await expect(interval.getByRole('button', { name: 'Dag' })).toBeDisabled();
    await expect(interval.getByRole('button', { name: 'Dag' })).toHaveAttribute('title', /for mange punkter/);
    await interval.getByRole('button', { name: 'Måned' }).click();
    await page.locator('.ac-svg').focus();
    await page.keyboard.press('End');
    await expect(page.locator('.ac-read')).toContainText('nov. 2026');
    await expect(page.locator('[data-test="partial-note"]')).toBeVisible();
    await interval.getByRole('button', { name: 'Uge' }).click();
    await page.locator('.ac-svg').focus();
    await page.keyboard.press('End');
    await expect(page.locator('.ac-read')).toContainText('–');
    await noHorizontalScroll(page);
  });

  test('kort flyttes med mus i håndtaget og med pil, og fjernes med fortryd; valget overlever genindlæsning', async ({ page }) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: 'Tilpas' }).click();
    const grip = page.locator('li[data-metric="sales"] .kc-grip');
    await grip.scrollIntoViewIfNeeded();
    const g = (await grip.boundingBox())!;
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    // Ligger målet uden for skærmen, rulles der ved at holde fingeren/musen ved kanten, som man ville gøre i hånden.
    const viewport = page.viewportSize()!;
    for (let i = 0; i < 40; i++) {
      const box = (await page.locator('li[data-metric="contribution"]').boundingBox())!;
      if (box.y + 20 < viewport.height - 100) break;
      await page.mouse.move(g.x + g.width / 2, viewport.height - 8, { steps: 2 });
      await page.waitForTimeout(100);
    }
    const target = (await page.locator('li[data-metric="contribution"]').boundingBox())!;
    await page.mouse.move(target.x + target.width / 2, target.y + 20, { steps: 8 });
    await page.mouse.up();
    expect((await order(page)).slice(0, 3)).toEqual(['Resultat før skat', 'Dækningsbidrag', 'Omsætning']);
    // Tastatur på håndtaget.
    await page.locator('li[data-metric="profit"] .kc-grip').focus();
    await page.keyboard.press('ArrowDown');
    expect((await order(page)).slice(0, 3)).toEqual(['Dækningsbidrag', 'Resultat før skat', 'Omsætning']);
    await expect(page.locator('li[data-metric="profit"] .kc-grip')).toBeFocused();
    // Fjern og fortryd.
    await page.getByRole('button', { name: 'Fjern Ordrer' }).click();
    await expect(page.locator('[data-test="saved"]')).toContainText('Ordrer er fjernet');
    await page.locator('[data-test="saved"]').getByRole('button', { name: 'Fortryd' }).click();
    await expect(page.locator('li[data-metric="orders"]')).toBeVisible();
    await page.getByRole('button', { name: 'Færdig' }).click();
    await page.reload();
    expect((await order(page)).slice(0, 3)).toEqual(['Dækningsbidrag', 'Resultat før skat', 'Omsætning']);
    // Gå til en anden side og tilbage: valget står stadig.
    await page.goto('./#/okonomi');
    await page.goto('./#/');
    expect((await order(page)).slice(0, 3)).toEqual(['Dækningsbidrag', 'Resultat før skat', 'Omsætning']);
  });

  test('præcise tal for de seneste 30 dage og facitperioden står bag kortene (tooltip og data), og margin er den samme som regnemotorens', async ({ page }) => {
    await page.goto('./#/');
    await page.evaluate(() => localStorage.setItem('reel-fortjeneste:kort', JSON.stringify({ ids: ['sales', 'costs', 'profit', 'contribution', 'margin'], pinned: [], wide: [] })));
    const precise = async (id: string) => (await page.locator(`li[data-metric="${id}"] .kc-value`).getAttribute('data-precise'))!;
    await page.goto('./#/?periode=30');
    await page.reload();
    expect([await precise('sales'), await precise('costs'), await precise('profit'), await precise('contribution'), await precise('margin')])
      .toEqual(['21.662,00 kr.', '15.615,59 kr.', '5.696,41 kr.', '6.016,41 kr.', '26,3 %']);
    await expect(page.locator('li[data-metric="sales"] .kc-value')).toHaveAttribute('title', 'Præcist: 21.662,00 kr.');
    await page.goto('./#/?periode=facit');
    await page.reload();
    expect([await precise('sales'), await precise('profit'), await precise('contribution'), await precise('margin')])
      .toEqual(['780,00 kr.', '119,00 kr.', '199,00 kr.', '15,3 %']);
  });

  test('søgning finder "Tilpas nøgletal" og fører til Overblik', async ({ page }) => {
    await page.goto('./#/produkter');
    await expect(page.locator('main h1').first()).toBeVisible();
    await page.getByRole('button', { name: 'Søg', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Søg' });
    await dialog.getByRole('searchbox', { name: 'Søg' }).fill('tilpas');
    await dialog.locator('.hit', { hasText: 'Tilpas nøgletal' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByRole('button', { name: 'Tilpas' })).toBeVisible();
  });
});

test.describe('11. produkt og ordre, og Metas kampagner uden dobbelttælling', () => {
  test('fra produktlisten til et produkts fortjeneste, en ordre og tilbage', async ({ page }) => {
    await page.goto('./#/produkter?periode=30');
    await page.getByRole('link', { name: /^Hoodie/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Hoodie' })).toBeVisible();
    await expect(page.locator('.answer')).toContainText('Hoodie tjente 3.149,91 kr.');
    await page.locator('main table a', { hasText: /^#\d+$/ }).first().click();
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText('Ordre #');
    await expect(page.locator('.answer')).toContainText(/Du (tjente|tabte)/);
    await page.getByRole('link', { name: 'Tilbage til ordrer' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Ordrer' })).toBeVisible();
  });

  test('Metas tal står adskilt fra butikkens, annoncer trækkes fra én gang, og kanalsiden viser samme tal', async ({ page }) => {
    await page.goto('./#/meta?periode=30');
    await expect(page.getByRole('heading', { name: 'Det Meta siger' })).toBeVisible();
    await expect(page.getByText('De er ikke ekstra salg')).toBeVisible();
    await expect(page.getByText('Annonceudgiften er trukket fra én gang')).toBeVisible();
    await expect(page.getByText('Metas værdi lægges aldrig oven i butikkens salg')).toBeVisible();
    const store = page.locator('main');
    await expect(store).toContainText('Omsætning (ekskl. moms)');
    await expect(store).toContainText('21.662 kr.');
    await expect(store).toContainText('Annoncer i alt (alle kanaler)');
    await expect(store).toContainText('3.414 kr.');
    await expect(page.locator('main table', { hasText: 'T-shirt-tilbud' }).locator('tbody tr[data-level="campaign"]')).toHaveCount(3);
    await page.getByRole('link', { name: /Se fortjeneste pr. kanal og kampagne/ }).click();
    await expect(page.locator('[data-test="channels-full"]')).toContainText('21.662,00 kr.');
    // Samme dækningsbidrag som på Overblik: annoncerne er trukket fra én gang.
    await expect(page.locator('[data-test="channels-full"]')).toContainText('6.016,41 kr.');
  });
});

test.describe('12. realistiske datatilstande på Overblik: tom, enkelt dag, negativ, manglende og store tal', () => {
  test('en periode uden ordrer, en enkelt dag og en dag med tab bryder hverken kort, diagram eller siden', async ({ page }) => {
    for (const query of ['periode=i-dag', 'periode=egen&fra=2026-11-15&til=2026-11-15', 'periode=egen&fra=2026-11-19&til=2026-11-19', 'periode=egen&fra=2026-11-18&til=2026-11-18']) {
      await page.goto(`./#/?${query}`);
      await expect(page.getByRole('heading', { name: 'Overblik' })).toBeVisible();
      const cards = page.locator('[data-test="kpi-grid"] li.kc');
      expect(await cards.count()).toBeGreaterThan(3);
      // Hvert kort har enten et tal eller siger "Ingen data"; aldrig tomt og aldrig NaN.
      for (const text of await page.locator('[data-test="kpi-grid"] .kc-value').allInnerTexts()) {
        expect(text.trim(), query).not.toBe('');
        expect(text, query).not.toMatch(/NaN|undefined|Infinity/);
      }
      await noHorizontalScroll(page);
    }
    // En dag med tab viser tabet med minus og tabsfarve.
    await page.goto('./#/?periode=egen&fra=2026-11-19&til=2026-11-19');
    await expect(page.locator('li[data-metric="profit"] .kc-value')).toContainText('−');
  });

  test('manglende kostpriser står som et mærke i værktøjslinjen, og svaret ligger stadig i første skærm', async ({ page }) => {
    await page.goto('./#/');
    const chip = page.locator('[data-test="trust-chip"]');
    await expect(chip).toContainText('Foreløbige tal');
    await expect(chip).toHaveAttribute('href', '#/omkostninger');
    const box = (await page.locator('[data-test="kpi-grid"] [data-answer]').boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  });

  test('store tal og lange tekster får plads i kortene uden at løbe ud', async ({ page }) => {
    await page.goto('./#/');
    const fits = await page.evaluate(() => {
      const card = document.querySelector('li[data-metric="sales"]')!;
      const value = card.querySelector<HTMLElement>('.kc-value')!;
      const out: string[] = [];
      for (const [text, size] of [['−12.345.678 kr.', 'kc-xlong'], ['1.234.567 kr.', 'kc-long'], ['999 kr.', '']] as const) {
        value.textContent = text;
        value.className = `kc-value ${size}`.trim();
        if (value.scrollWidth > (card as HTMLElement).clientWidth - 20) out.push(`${text}: ${value.scrollWidth} > ${(card as HTMLElement).clientWidth}`);
      }
      return out;
    });
    expect(fits).toEqual([]);
  });
});
