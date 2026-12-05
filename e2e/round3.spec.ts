/**
 * Runde 3 (4/12): dashboard med skjul og to butikker, kampagnetabellen på Annoncer, lange tabeller (5.000 syntetiske ordrer) med sider,
 * mobilbredder og brugerrejser med målt antal klik, tid og fejl. Alle tal er opdigtede (eksempeldata).
 */
import { expect, test as base, type Page } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';
import { cardMenu, setView } from './period.ts';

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

const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth), page.url()).toBeLessThanOrEqual(0);
const names = (page: Page) => page.locator('[data-test="kpi-grid"] .kc-name').allInnerTexts();

/** Tæller rigtige brugerklik (ikke programmatiske) fra siden er åbnet, så en rejse kan måles. */
async function countClicks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Reflect.set(window, '__klik', 0);
    document.addEventListener('click', (e) => { if (e.isTrusted) Reflect.set(window, '__klik', Number(Reflect.get(window, '__klik')) + 1); }, true);
  });
}
const clicksSoFar = (page: Page) => page.evaluate(() => Number(Reflect.get(window, '__klik') ?? 0));

test.describe('dashboard: tilpas, skjul, gendan og to butikker', () => {
  test('skjul og vis igen, bibliotek, gendan standard; valget gemmes pr. butik', async ({ page }) => {
    await page.goto('./#/');
    const before = await names(page);
    await page.getByRole('button', { name: 'Tilpas' }).click();
    await cardMenu(page, 'orders', 'hide');
    await expect(page.locator('[data-test="saved"]')).toContainText('Ordrer er skjult');
    // Mens man redigerer, ses det skjulte kort dæmpet med en knap til at vise det igen; biblioteket siger det samme.
    await expect(page.locator('li[data-metric="orders"].is-hidden')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Vis Ordrer igen' })).toBeVisible();
    await page.getByRole('button', { name: 'Færdig' }).click();
    await expect(page.locator('li[data-metric="orders"]')).toHaveCount(0);
    await page.reload();
    expect(await names(page)).toEqual(before.filter((n) => n !== 'Ordrer'));
    await page.getByRole('button', { name: 'Tilpas' }).click();
    await cardMenu(page, 'orders', 'hide');
    await page.getByRole('button', { name: 'Færdig' }).click();
    expect(await names(page)).toEqual(before);
    // Gendan standard efter at have flyttet og fjernet.
    await page.getByRole('button', { name: 'Tilpas' }).click();
    await cardMenu(page, 'orders', 'remove');
    await page.getByRole('button', { name: 'Nulstil til standard' }).click();
    await page.getByRole('button', { name: 'Færdig' }).click();
    expect(await names(page)).toEqual(before);
  });

  test('to butikker har hver sit dashboard og sine indstillinger; intet er hardcodet til én butik', async ({ page }) => {
    await page.goto('./#/');
    const first = await names(page);
    await page.goto('./#/indstillinger');
    await page.locator('[data-test="shop-select"]').click();
    await page.locator('[data-test="shop-select"]').locator('xpath=following-sibling::ul').locator('.sel-option', { hasText: 'Nordlys Kaffe' }).click();
    await expect(page.locator('[data-test="shop-banner"]')).toContainText('Nordlys Kaffe');
    await page.goto('./#/');
    const second = await names(page);
    expect(second).toHaveLength(3);
    expect(second.slice(0, 2)).toEqual(['Resultat før skat', 'Omsætning']);
    expect(second).not.toEqual(first);
    // Den anden butik har ingen MobilePay-regel og ingen kostpriser: det ses på Omkostninger, uden at den første butik røres.
    await page.goto('./#/omkostninger?sektion=gebyrer');
    await expect(page.locator('[data-test="fee-rules"]')).not.toContainText('MobilePay');
    // Ændring af den anden butiks kort påvirker ikke den første.
    await page.goto('./#/');
    await page.getByRole('button', { name: 'Tilpas' }).click();
    await cardMenu(page, 'sales', 'hide');
    await page.getByRole('button', { name: 'Færdig' }).click();
    await page.locator('[data-test="shop-banner"] button').click();
    await page.goto('./#/');
    expect(await names(page)).toEqual(first);
  });

  test('håndtag og værktøjer er mindst 44 px på mobil, og kortet ruller med fingeren uden for håndtaget', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./#/');
    await page.getByRole('button', { name: 'Tilpas' }).click();
    for (const selector of ['li[data-metric="sales"] .kc-grip', 'li[data-metric="sales"] .kc-menu']) {
      for (const el of await page.locator(selector).all()) {
        const box = (await el.boundingBox())!;
        expect(box.height, selector).toBeGreaterThanOrEqual(43.5);
        expect(box.width, selector).toBeGreaterThanOrEqual(43.5);
      }
    }
    // Kun håndtaget fanger træk (touch-action: none); resten af kortet lader browseren rulle.
    expect(await page.locator('li[data-metric="sales"] .kc-grip').evaluate((n) => getComputedStyle(n).touchAction)).toBe('none');
    expect(await page.locator('li[data-metric="sales"]').evaluate((n) => getComputedStyle(n).touchAction)).not.toBe('none');
    await noHorizontalScroll(page);
  });
});

test.describe('Annoncer: kampagnetabel', () => {
  test('standardkolonner, sortering, filtre, kolonnevalg, forklaring og datakilde', async ({ page, isMobile }) => {
    await page.goto('./#/meta');
    const host = page.locator('[data-test="meta-campaign-block"]');
    await expect(host.locator('[data-test="meta-table"] thead th button')).toHaveText([/^Forbrug/, 'Tilskrevet omsætning', 'ROAS', 'Køb', 'CPA']);
    // Overskrifterne er skjult på mobil (kort); sortering vælges da i "Sortér efter", som findes på alle bredder.
    const sortBy = async (id: string, label: string) => {
      if (isMobile) { await host.locator('[data-test="meta-sort-select"]').click(); await host.locator('[data-test="meta-sort-select"]').locator('xpath=following-sibling::ul').locator('.sel-option', { hasText: new RegExp(`^${label}`) }).click(); }
      else await host.locator(`[data-test="sort-${id}"]`).click();
    };
    await expect(host.locator('[data-test="meta-explain"]')).toContainText('platformsattribution');
    await expect(host.locator('[data-test="meta-explain"]')).toContainText('ikke butikkens salg');
    await expect(host.locator('[data-test="meta-source"]')).toContainText('Eksempeldata');
    await expect(host.locator('[data-test="meta-source"]')).toContainText('Annoncesæt og annoncer');
    // Ingen sum af tilskrevet omsætning: kampagnerne kan overlappe.
    await expect(host.locator('[data-test="meta-table"] tfoot')).toHaveCount(0);
    // Sortering begge veje med aria-sort.
    const spend = async () => (await host.locator('[data-test="meta-table"] tr[data-level="campaign"] td[data-column="spend"]').allInnerTexts()).map((t) => Number(/([\d.]+),/.exec(t)![1]!.replace(/\./g, '')));
    // Standard er størst først; et klik på den sorterede kolonne vender retningen.
    const standard = await spend();
    expect(standard).toEqual([...standard].sort((x, y) => y - x));
    await expect(host.locator('th[data-column="spend"]')).toHaveAttribute('aria-sort', 'descending');
    await host.locator(isMobile ? '[data-test="meta-sort-dir"]' : '[data-test="sort-spend"]').click();
    const asc = await spend();
    expect(asc).toEqual([...asc].sort((x, y) => x - y));
    await expect(host.locator('th[data-column="spend"]')).toHaveAttribute('aria-sort', 'ascending');
    await sortBy('roas', 'ROAS');
    await expect(host.locator('th[data-column="roas"]')).toHaveAttribute('aria-sort', /ascending|descending/);
    // Søgning og tom tilstand med vej videre.
    const rowsBefore = await host.locator('[data-test="meta-table"] tbody tr[data-level="campaign"]').count();
    expect(rowsBefore).toBeGreaterThan(1);
    await host.locator('[data-test="meta-search"]').fill((await host.locator('[data-test="meta-table"] tr[data-level="campaign"] .attr-name > span').first().innerText()).slice(0, 4));
    expect(await host.locator('[data-test="meta-table"] tbody tr[data-level="campaign"]').count()).toBeLessThanOrEqual(rowsBefore);
    await host.locator('[data-test="meta-search"]').fill('findes-ikke-xyz');
    await expect(host.locator('[data-test="meta-table-empty"]')).toContainText('Ingen kampagner passer');
    await host.locator('[data-test="meta-search"]').fill('');
    // Kolonnevalg: tilføj Andel af forbrug, gem, og standardkolonner kommer tilbage.
    await host.locator('[data-test="meta-columns"] summary').click();
    await host.getByLabel(/Andel af forbrug/).check();
    await expect(host.locator('th[data-column="share"]')).toHaveCount(1);
    await page.reload();
    await expect(host.locator('th[data-column="share"]')).toHaveCount(1);
    await host.locator('[data-test="meta-columns"] summary').click();
    await host.locator('[data-test="meta-columns-reset"]').click();
    await expect(host.locator('th[data-column="share"]')).toHaveCount(0);
  });

  test('tabellen kan læses uden vandret rulning på 320, 390 og 768', async ({ page }) => {
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./#/meta');
      await expect(page.locator('[data-test="meta-table"]')).toBeVisible();
      await noHorizontalScroll(page);
    }
  });
});

test.describe('lange tabeller: 5.000 syntetiske ordrer', () => {
  test('én side ad gangen, søgning og sortering, og siden bliver ved med at svare', async ({ page, isMobile }) => {
    // Opdigtet: de eksisterende ordrer gentages med nye numre og id, så der er mere end 5.000.
    await page.route('**/data.json', async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      const original = data.orders;
      const orders = [...original];
      for (let k = 1; orders.length < 5200; k++) for (const o of original) orders.push({ ...o, id: `${o.id}-x${k}`, number: o.number + k * 10_000 });
      await route.fulfill({ response, json: { ...data, orders } });
    });
    const started = Date.now();
    await page.goto('./#/ordrer?periode=egen&fra=2025-01-01&til=2026-11-22');
    await expect(page.locator('[data-test="pager"]')).toBeVisible({ timeout: 30_000 });
    const seconds = (Date.now() - started) / 1000;
    expect(await page.locator('table.orders tbody tr').count()).toBeLessThanOrEqual(50);
    await expect(page.locator('[data-test="page-status"]')).toContainText(/Viser 1-50 af 5\.\d{3}/);
    expect(seconds).toBeLessThan(20);
    await page.locator('[data-test="page-next"]').click();
    await expect(page.locator('[data-test="page-status"]')).toContainText('Viser 51-100');
    await expect(page.locator('[data-test="page-prev"]')).toBeEnabled();
    // Sortering starter forfra på side 1.
    if (isMobile) await page.locator('#sort').selectOption({ index: 2 });
    else await page.getByRole('button', { name: /Fortjeneste/ }).first().click();
    await expect(page.locator('[data-test="page-status"]')).toContainText('Viser 1-50');
    // Søgning på et ordrenummer finder ordren på tværs af alle sider.
    await page.locator('#search').fill('311042');
    await expect(page.locator('table.orders tbody tr')).toHaveCount(1);
    await noHorizontalScroll(page);
    test.info().annotations.push({ type: 'indlæsning af 5.000+ ordrer', description: `${seconds.toFixed(1)} s til første side` });
  });
});

test.describe('mobil og tablet: ingen vandret overflow', () => {
  for (const width of [320, 430, 768, 1024]) {
    test(`${width} px: centrale sider, og knapper kan røres`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const route of ['/', '/ordrer', '/produkter', '/meta', '/omkostninger', '/omkostninger?sektion=gebyrer', '/omkostninger?sektion=fragt', '/indstillinger', '/okonomi']) {
        await page.goto(`./#${route}`);
        await expect(page.locator('main h1').first()).toBeVisible();
        await noHorizontalScroll(page);
      }
      if (width <= 768) {
        await page.goto('./#/omkostninger');
        for (const button of await page.locator('main button.button:visible').all()) {
          const box = (await button.boundingBox())!;
          expect(box.height, await button.innerText()).toBeGreaterThanOrEqual(43.5);
        }
      }
    });
  }
});

test.describe('brugerrejser (målt: klik, tid, fejl)', () => {
  const report = (name: string, clicks: number, started: number) => test.info().annotations.push({ type: `rejse: ${name}`, description: `${clicks} klik, ${((Date.now() - started) / 1000).toFixed(1)} s` });
  const settlement = (page: Page) => page.getByRole('table', { name: 'Afregning' });
  const fee = async (page: Page, order: number) => { await page.goto(`./#/ordre/${order}`); return settlement(page).locator('tr', { hasText: /^Betalingsgebyr/ }).innerText(); };

  test('1. finde resultat før skat og bundlinjen', async ({ page }) => {
    await countClicks(page);
    const started = Date.now();
    await page.goto('./#/');
    await expect(page.locator('li[data-metric="profit"] .kc-name')).toHaveText('Resultat før skat');
    await expect(page.locator('li[data-metric="profit"] .kc-value')).toContainText('kr.');
    report('resultat før skat', await clicksSoFar(page), started);
    expect(await clicksSoFar(page)).toBe(0);
  });

  test('2. dette kvartal mod samme periode sidste år', async ({ page }) => {
    await countClicks(page);
    await page.goto('./#/');
    const started = Date.now();
    await setView(page, { period: 'dette-kvartal', compare: 'sidste-aar' });
    await expect(page.locator('#pv-period')).toContainText('Dette kvartal');
    report('dette kvartal mod sidste år', await clicksSoFar(page), started);
    expect(await clicksSoFar(page)).toBeLessThanOrEqual(6);
  });

  test('3. Q1 mod Q2', async ({ page }) => {
    await countClicks(page);
    await page.goto('./#/');
    const started = Date.now();
    await setView(page, { period: 'kvartal-1', year: 2026, compare: 'valgt', cmode: 'kvartal', cunit: 'kvartal-2', cyear: 2026 });
    await expect(page.locator('#pv-period')).toContainText('Q1 2026');
    await expect(page.locator('#pv-compare')).toContainText('Q2 2026');
    report('Q1 mod Q2', await clicksSoFar(page), started);
    expect(await clicksSoFar(page)).toBeLessThanOrEqual(8);
  });

  test('4. ændr MobilePay-gebyret fra en dato: gamle ordrer er uændrede, nye følger reglen', async ({ page }) => {
    await countClicks(page);
    const oldBefore = await fee(page, 995);
    const newBefore = await fee(page, 1075);
    await page.goto('./#/omkostninger?sektion=gebyrer');
    const started = Date.now();
    await page.getByRole('button', { name: /^Ny sats for MobilePay/ }).click();
    await page.locator('input[name="percent"]').fill('2,5');
    await page.locator('input[name="from"]').fill('2026-11-01');
    await expect(page.locator('[data-test="fee-impact"]')).toContainText('ændres ikke');
    await page.locator('[data-test="fee-save"]').click();
    await expect(page.locator('[data-test="write-status"]')).toContainText('gælder fra 1. nov. 2026');
    report('ændre MobilePay-gebyr', await clicksSoFar(page), started);
    expect(await fee(page, 995)).toBe(oldBefore);
    expect(await fee(page, 1075)).not.toBe(newBefore);
  });

  test('12. undersøg faldet i resultat: fra Overblik til de poster og ordrer, der forklarer det', async ({ page }) => {
    await countClicks(page);
    const started = Date.now();
    await page.goto('./#/');
    const why = page.locator('[data-test="q-why"]');
    await expect(why.locator('.pd-verdict')).toContainText('Resultat før skat');
    await why.locator('[data-test="finance-bridge"] button').first().click();
    await expect(page.locator('dialog.explain-dialog[open]')).toBeVisible();
    report('undersøg fald', await clicksSoFar(page), started);
    expect(await clicksSoFar(page)).toBeLessThanOrEqual(2);
  });

  test('5. historisk kostpris med gyldig-fra: perioden før er uændret', async ({ page }) => {
    await countClicks(page);
    const profit = async (to: string) => {
      await page.goto(`./#/?periode=egen&fra=2026-10-01&til=${to}`);
      return page.locator('li[data-metric="profit"] .kc-value').getAttribute('data-precise');
    };
    const before = await profit('2026-11-09');
    const after = await profit('2026-11-22');
    await page.goto('./#/omkostninger');
    const started = Date.now();
    await page.locator('[data-test="edit-hoodie"]').click();
    const editor = page.locator('[data-test="price-editor"]');
    await editor.locator('input[name="pris"]').fill('99,00');
    await editor.locator('input[name="fra"]').fill('2026-11-10');
    await editor.locator('[data-test="price-save"]').click();
    await expect(page.locator('[data-test="write-status"]')).toContainText('99,00 kr. fra 10. nov. 2026');
    report('historisk kostpris', await clicksSoFar(page), started);
    expect(await profit('2026-11-09')).toBe(before);
    expect(await profit('2026-11-22')).not.toBe(after);
  });

  test('6. Meta: ROAS og en kampagne', async ({ page, isMobile }) => {
    await countClicks(page);
    const started = Date.now();
    await page.goto('./#/meta');
    if (isMobile) { await page.locator('[data-test="meta-sort-select"]').click(); await page.locator('[data-test="meta-sort-select"]').locator('xpath=following-sibling::ul').locator('.sel-option', { hasText: /^ROAS/ }).click(); }
    else await page.locator('[data-test="sort-roas"]').click();
    await expect(page.locator('th[data-column="roas"]')).toHaveAttribute('aria-sort', /ascending|descending/);
    await expect(page.locator('[data-test="meta-table"] tbody tr').first().locator('td[data-column="roas"]')).toBeVisible();
    report('Meta ROAS og kampagne', await clicksSoFar(page), started);
    expect(await clicksSoFar(page)).toBeLessThanOrEqual(2);
  });

  test('7. omarranger dashboardet, og valget overlever', async ({ page }) => {
    await countClicks(page);
    await page.goto('./#/');
    const started = Date.now();
    await page.getByRole('button', { name: 'Tilpas' }).click();
    const second = (await names(page))[1]!;
    const id = await page.locator('[data-test="kpi-grid"] > li').nth(1).getAttribute('data-metric');
    await cardMenu(page, id!, 'earlier');
    await page.getByRole('button', { name: 'Færdig' }).click();
    report('omarrangere dashboard', await clicksSoFar(page), started);
    await page.reload();
    expect((await names(page))[0]).toBe(second);
  });

  test('8. find en enkelt ordre', async ({ page }) => {
    await countClicks(page);
    await page.goto('./#/ordrer');
    const started = Date.now();
    await page.locator('#search').fill('1042');
    await page.locator('table.orders tbody tr a').first().click();
    await expect(page.locator('main h1')).toContainText('#1042');
    report('finde en ordre', await clicksSoFar(page), started);
  });

  test('9. manglende kostpriser: se hvad der mangler og ret det', async ({ page }) => {
    await countClicks(page);
    await page.goto('./#/omkostninger');
    const started = Date.now();
    await expect(page.locator('[data-test="cost-status"]')).toContainText('mangler');
    await page.locator('[data-section-link="kostpriser"]').click();
    await page.locator('[data-test="edit-sweatshirt"]').click();
    await page.locator('[data-test="price-editor"] input[name="pris"]').fill('60,00');
    await page.locator('[data-test="price-save"]').click();
    await expect(page.locator('[data-test="write-status"]')).toContainText('Sweatshirt: 60,00 kr.');
    report('manglende kostpris', await clicksSoFar(page), started);
  });

  test('10. mobil: ordre og tilbage', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await countClicks(page);
    await page.goto('./#/ordrer');
    const started = Date.now();
    await page.locator('table.orders tbody tr a').first().click();
    await expect(page.locator('main h1')).toContainText('#');
    await page.goBack();
    await expect(page.locator('main h1').first()).toHaveText('Ordrer');
    await noHorizontalScroll(page);
    report('mobil: ordre og tilbage', await clicksSoFar(page), started);
  });

  test('11. anden butik med andre regler: gebyrer og kostpriser er hendes egne', async ({ page }) => {
    await countClicks(page);
    await page.goto('./#/indstillinger');
    const started = Date.now();
    await page.locator('[data-test="shop-select"]').click();
    await page.locator('[data-test="shop-select"]').locator('xpath=following-sibling::ul').locator('.sel-option', { hasText: 'Nordlys Kaffe' }).click();
    await page.goto('./#/omkostninger?sektion=gebyrer');
    await expect(page.locator('[data-test="fee-rules"]')).toContainText('Kort');
    await expect(page.locator('[data-test="fee-rules"]')).not.toContainText('MobilePay');
    report('anden butik', await clicksSoFar(page), started);
  });
});

test.describe('kanaltabellen: e-mail og annoncesæt/annoncer', () => {
  const kr = (text: string) => Number(/([0-9.]+)(?:,[0-9][0-9])? kr/.exec(text)![1]!.replace(/[.]/g, ""));

  test('e-mail viser omsætning (eksempeldata) men ikke ROAS; ikke forbundet er en selvstændig tilstand', async ({ page }) => {
    await page.goto('./#/');
    const row = page.locator('[data-test="attribution"] tr[data-key="Klaviyo"]');
    await expect(row).toBeVisible();
    await expect(row.locator('td[data-col="claimed"]')).toContainText('kr.');
    await expect(row.locator('td[data-col="roas"]')).toContainText('Ikke relevant');
    await expect(row.locator('td[data-col="spend"]')).toHaveText('–');
    // Uden forbindelse: ingen tal, en grund.
    await page.goto('./#/forbindelser');
    await page.locator('[data-test="email-toggle"]').click();
    await expect(page.locator('[data-test="email-connect"]')).toContainText('Ikke forbundet');
    await page.goto('./#/');
    const off = page.locator('[data-test="attribution"] tr[data-key="Klaviyo"]');
    await expect(off).toContainText('Ikke forbundet');
    await expect(off.locator('td[data-col="claimed"]')).toHaveText('–');
  });

  test('Meta folder ud til kampagner, annoncesæt og annoncer; en lukket forælder skjuler børnene', async ({ page }) => {
    await page.goto('./#/');
    const table = page.locator('[data-test="attribution"]');
    const toggle = (level: string) => table.locator(`button[data-test="attr-toggle"][data-level="${level}"]`);
    await expect(table.locator('tr[data-level="campaign"]:visible')).toHaveCount(0);
    await table.getByRole('button', { name: 'Vis kampagner for Meta' }).click();
    await expect(table.locator('tr[data-level="campaign"]:visible').first()).toBeVisible();
    await toggle('campaign').first().click();
    const sets = table.locator('tr[data-level="adset"]:visible');
    expect(await sets.count()).toBeGreaterThan(0);
    await toggle('adset').first().click();
    expect(await table.locator('tr[data-level="ad"]:visible').count()).toBeGreaterThan(0);
    // Summen af annoncerne under første annoncesæt er sættets forbrug.
    const adSet = table.locator('tr[data-level="adset"]').first();
    const parentKey = await adSet.getAttribute('data-key');
    const spendOf = async (r: ReturnType<typeof table.locator>) => kr(await r.locator('td').nth(0).innerText());
    const ads = table.locator(`tr[data-level="ad"][data-parent="${parentKey}"]`);
    let sum = 0;
    for (const ad of await ads.all()) sum += await spendOf(ad);
    expect(Math.abs(sum - await spendOf(adSet))).toBeLessThanOrEqual(await ads.count());
    // Luk Meta: alle niveauer under den forsvinder.
    await table.getByRole('button', { name: 'Skjul kampagner for Meta' }).click();
    await expect(table.locator('tr[data-parent]:visible')).toHaveCount(0);
  });

  test('Annoncer-siden: ÉN tabel, hvor kampagner folder ud til annoncesæt og annoncer, og beløbene går op', async ({ page }) => {
    await page.goto('./#/meta');
    await expect(page.locator('[data-test="meta-adsets"]')).toHaveCount(0);
    const table = page.locator('[data-test="meta-table"]');
    await expect(table.locator('tr[data-level="adset"]:visible')).toHaveCount(0);
    const ore = async (row: ReturnType<typeof table.locator>) => Math.round(Number((await row.locator('td[data-column="spend"]').innerText()).replace(/[^d,]/g, '').replace(',', '.')) * 100);
    await table.locator('tr[data-level="campaign"]').first().locator('button[data-test="attr-toggle"]').click();
    const campaign = table.locator('tr[data-level="campaign"]').first();
    const sets = table.locator(`tr[data-level="adset"][data-parent="${await campaign.getAttribute('data-key')}"]`);
    expect(await sets.count()).toBeGreaterThan(0);
    let sum = 0;
    for (const set of await sets.all()) sum += await ore(set);
    expect(sum).toBe(await ore(campaign));
    const set = sets.first();
    await set.locator('button[data-test="attr-toggle"]').click();
    const ads = table.locator(`tr[data-level="ad"][data-parent="${await set.getAttribute('data-key')}"]`);
    expect(await ads.count()).toBeGreaterThan(0);
    let adSum = 0;
    for (const ad of await ads.all()) adSum += await ore(ad);
    expect(adSum).toBe(await ore(set));
    // Luk kampagnen: alle niveauer under den skjules.
    await campaign.locator('button[data-test="attr-toggle"]').click();
    await expect(table.locator('tr[data-parent]:visible')).toHaveCount(0);
    await noHorizontalScroll(page);
  });
});

test('Økonomi: samme kvartal, to år viser samme dage som hovedværdi for et igangværende kvartal', async ({ page }) => {
  await page.goto('./#/okonomi');
  const row = page.locator('[data-test="quarter-compare"] tr[data-quarter="Q4"]');
  await expect(row.locator('[data-test="same-days"]')).toBeVisible();
  await expect(row.locator('[data-test="full-quarter"]')).toContainText('hele kvartalet');
  const main = Number((await row.locator('[data-test="same-days"]').innerText()).replace(/[^\d]/g, ''));
  const full = Number((await row.locator('[data-test="full-quarter"]').innerText()).replace(/[^\d]/g, ''));
  expect(main).toBeLessThan(full);
  // Q1 er afsluttet: ingen sekundær linje.
  await expect(page.locator('[data-test="quarter-compare"] tr[data-quarter="Q1"] [data-test="full-quarter"]')).toHaveCount(0);
});

test.describe('Omkostninger: fortryd', () => {
  test('en ny gebyrsats kan fortrydes, og ordrens gebyr vender tilbage', async ({ page }) => {
    const orderText = async (n: number) => { await page.goto(`./#/ordre/${n}`); return page.locator('main').innerText(); };
    const before = await orderText(1075);
    await page.goto('./#/omkostninger?sektion=gebyrer');
    await page.getByRole('button', { name: /^Ny sats for MobilePay/ }).click();
    await page.locator('input[name="percent"]').fill('2,5');
    await page.locator('input[name="from"]').fill('2026-11-01');
    await page.locator('[data-test="fee-save"]').click();
    const undo = page.locator('[data-test="saved"]').getByRole('button', { name: 'Fortryd' });
    await expect(undo).toBeVisible();
    await undo.click();
    await expect(page.locator('[data-test="write-status"]')).toContainText('fortrudt');
    expect(await orderText(1075)).toBe(before);
  });
});

test.describe('granskning 4/12: Overblik', () => {
  test('MER står i en egen række ekskl. moms, og kanalernes ROAS er mærket som platformens tal', async ({ page }) => {
    await page.goto('./#/');
    const card = page.locator('[data-test="attribution"]');
    await expect(card.locator('thead')).toContainText('ROAS');
    await expect(card.locator('thead th[title*="inkl. moms"]')).toHaveCount(1);
    await expect(card.locator('tfoot tr.attr-total td[data-col="roas"]')).toHaveText('–');
    const mer = card.locator('[data-test="attr-mer"]');
    await expect(mer).toContainText('MER (alle annoncer, ekskl. moms)');
    await expect(mer.locator('td[data-label="MER"]')).toHaveText(/^[0-9]+,[0-9][0-9]/);
    await card.locator('[data-test="attr-info"]').click();
    await expect(page.locator('[data-test="attr-info-pop"]')).toContainText('uden moms');
  });

  test('"Ikke tilskrevet" nævner ikke e-mail, når e-mail har egen række; datagrundlaget står ved periodeknappen', async ({ page }) => {
    await page.goto('./#/');
    await expect(page.locator('tr[data-key="rest"]')).not.toContainText('e-mail');
    await page.locator('[data-test="period-info"]').click();
    await expect(page.locator('[data-test="data-until"]')).toContainText('Data til og med 22. nov. 2026');
  });

  test('statussprog er ens og siger hvad der tælles; grafens boble vises kun ved hover eller piletaster', async ({ page, isMobile }) => {
    await page.goto('./#/');
    const status = await page.locator('.kc-status').evaluateAll((els) => els.map((e) => e.getAttribute('title') ?? ''));
    expect(await page.locator('.kc-status').first().innerText()).toMatch(/^(Foreløbigt|Indeholder skøn|Ukendt: .+)/);
    for (const t of status) expect(t).toMatch(/^(Foreløbigt: (\d+ omkostning(er)? mangler|salg holdt ude)|Indeholder skøn: \d+ omkostning(er)? skønnet|Ukendt: .+)$/);
    const tip = page.locator('.ac-chart .ac-tip').first();
    await expect(tip).toBeHidden();
    if (!isMobile) {
      const box = (await page.locator('.ac-chart svg').first().boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(tip).toBeVisible();
      await page.mouse.move(5, 5);
      await expect(tip).toBeHidden();
    }
  });

  test('Resultatet i "Hvad ændrede sig?" bruger samme begreb som broen: Resultat før skat (dækningsbidraget står som kontrol)', async ({ page }) => {
    await page.goto('./#/');
    await expect(page.locator('[data-test="q-why"] .pd-verdict')).toContainText(/Resultat før skat (steg|faldt)|Resultat før skat er det samme/);
    await expect(page.locator('[data-test="bridge-note"]')).toContainText('Dækningsbidraget');
  });

  test('Tilpas på mobil: "Færdig" er altid synlig over bundmenuen, og værktøjerne står i én række', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'kun mobil');
    await page.goto('./#/');
    await page.getByRole('button', { name: 'Tilpas' }).click();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
    const done = page.getByRole('button', { name: 'Færdig' });
    await expect(done).toBeInViewport();
    const [d, nav] = await Promise.all([done.boundingBox(), page.locator('nav').last().boundingBox()]);
    expect(d!.y + d!.height).toBeLessThanOrEqual(nav ? nav.y + 1 : 9999);
    const tools = page.locator('[data-test="kpi-grid"] .kc .kc-top').first();
    expect((await tools.boundingBox())!.height).toBeLessThan(70);
    await done.click();
    await expect(page.getByRole('button', { name: 'Tilpas' })).toBeVisible();
  });
});
