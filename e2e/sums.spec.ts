/**
 * Tal, der skal summere til hinanden, læst fra siderne, som brugeren ser dem. Hver kontrol regner
 * efter i hele øre; der er ingen afrundingsmargin.
 */
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';
import type { Dataset } from '@reel/engine';

const test = base.extend({
  page: async ({ page }, use) => { waitForDrawn(page); await use(page); },
});

// Gennemgangen er den samme i begge bredder; desktop er nok.
test.use({ contextOptions: { reducedMotion: 'reduce' } });
test.setTimeout(120_000);
test.skip(({ isMobile }) => isMobile, 'tallene afhænger ikke af skærmbredden');

const PERIODS = [
  '', 'periode=7', 'periode=facit', 'periode=egen&fra=2026-09-24&til=2026-11-22',
  // En dag med manglende kostpris, en refusionsdag og en dag uden salg.
  'periode=egen&fra=2026-11-18&til=2026-11-18', 'periode=egen&fra=2026-11-19&til=2026-11-19', 'periode=egen&fra=2026-11-15&til=2026-11-15',
];

const AMOUNT = /[−+-]?\d{1,3}(?:\.\d{3})*,\d\d(?=\s?kr)/;

/** Det første beløb i teksten, i hele øre. 0, når der intet beløb står. */
const ore = (text: string): number => {
  const found = AMOUNT.exec(text);
  return found ? Math.round(Number(found[0].replace('−', '-').replace(/[.+]/g, '').replace(',', '.')) * 100) : 0;
};
const sum = (values: number[]) => values.reduce((a, v) => a + v, 0);
const text = async (target: Locator) => (await target.innerText()).replace(/\s+/g, ' ').trim();

const open = async (page: Page, path: string, query: string, extra = '') => {
  // Det ældre overblik er en detaljevisning og nås kun med en udtrykkelig periode.
  const search = [path === '/noegletal' && !query ? 'periode=30' : query, extra].filter(Boolean).join('&');
  await page.goto(`./#${path}${search ? `?${search}` : ''}`);
  await expect(page.locator('main h1').first()).toBeVisible();
};

/** Tabellens rækker som tekster pr. celle, uanset om den vises som tabel eller kort. */
const cells = (table: Locator) => table.locator('tbody tr').evaluateAll((rows) => rows.map((r) =>
  [...r.children].map((c) => (c as HTMLElement).textContent!.replace(/\s+/g, ' ').trim())));
const headers = (table: Locator) => table.locator('thead th').allTextContents();
/** Kolonnen med den overskrift, i øre pr. række. */
/** Antal rækker med en tekst på tværs af alle sider. */
async function countAll(table: Locator, has: string): Promise<number> {
  const page = table.page();
  const prev = page.locator('[data-test="page-prev"]');
  const next = page.locator('[data-test="page-next"]');
  while (await prev.count() && await prev.isEnabled()) await prev.evaluate((b: HTMLElement) => b.click());
  let n = await table.locator('tbody tr', { hasText: has }).count();
  while (await next.count() && await next.isEnabled()) { await next.evaluate((b: HTMLElement) => b.click()); n += await table.locator('tbody tr', { hasText: has }).count(); }
  return n;
}

async function column(table: Locator, label: string): Promise<number[]> {
  const at = (await headers(table)).findIndex((h) => h.trim() === label);
  expect(at, `kolonnen ${label}`).toBeGreaterThanOrEqual(0);
  // Lange lister vises én side ad gangen: gå til første side og læg alle siders rækker sammen.
  const page = table.page();
  const prev = page.locator('[data-test="page-prev"]');
  const next = page.locator('[data-test="page-next"]');
  while (await prev.count() && await prev.isEnabled()) await prev.evaluate((b: HTMLElement) => b.click());
  const out = (await cells(table)).map((row) => ore(row[at]!));
  while (await next.count() && await next.isEnabled()) {
    await next.evaluate((b: HTMLElement) => b.click());
    out.push(...(await cells(table)).map((row) => ore(row[at]!)));
  }
  return out;
}

/** Overblikkets regnestykke: tallene alle andre sider holdes op mod. */
async function statement(page: Page, query: string) {
  await open(page, '/noegletal', query, 'regnestykke=1');
  const table = page.locator('table.statement');
  if (await table.count() === 0) return null;
  const rows = await table.locator('tr').evaluateAll((nodes) => nodes.map((n) => ({
    kind: n.className, label: n.querySelector('th')!.textContent!, value: n.querySelector('td')!.textContent!,
  })));
  const at = (start: string) => rows.findIndex((r) => r.label.startsWith(start));
  const value = (start: string) => ore(rows[at(start)]!.value);
  const between = (from: string, to: string) => rows.slice(at(from) + 1, at(to)).filter((r) => r.kind !== 'method').map((r) => ore(r.value));
  const net = value('Nettoomsætning');
  expect(value('Kunden betalte') + sum(between('Kunden betalte', 'Nettoomsætning')), `moms ${query}`).toBe(net);
  const before = value('Bidrag før annoncer');
  expect(net + sum(between('Nettoomsætning', 'Bidrag før annoncer')), `bidrag ${query}`).toBe(before);
  const result = value('Tilbage efter annoncer');
  expect(before + sum(between('Bidrag før annoncer', 'Tilbage efter annoncer')), `annoncer ${query}`).toBe(result);
  const profit = value('Efter faste udgifter');
  expect(result + value('Faste udgifter'), `faste ${query}`).toBe(profit);
  const methods = rows.filter((r) => r.kind === 'method').map((r) => ore(r.value));
  if (methods.length) expect(sum(methods), `gebyr pr. metode ${query}`).toBe(value('Betalingsgebyrer'));
  const heldOut = at('Salg med manglende') < 0 ? 0 : value('Salg med manglende');
  const ads = value('Annoncer fordelt') + value('Annoncer på dage');
  return { net, before, result, profit, heldOut: 0 - heldOut, ads: 0 - ads, adsUnallocated: 0 - value('Annoncer på dage'), paid: value('Kunden betalte') };
}

test('overblik: nøgletal, regnestykke, datagrundlag, kilder og valgfrie nøgletal', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('reel-fortjeneste:noegletal',
    JSON.stringify(['profit', 'margin', 'sales', 'expenses', 'cm2', 'cm3'])));
  for (const query of PERIODS) {
    const s = (await statement(page, query))!;
    const kpi = async (name: string) => ore(await text(page.locator(`[data-test="${name}"]`)));
    expect(await kpi('after-fixed'), query).toBe(s.profit);
    expect(await kpi('sales'), query).toBe(s.net);
    expect(await kpi('sales') - await kpi('expenses') - s.heldOut, `nøgletal ${query}`).toBe(await kpi('after-fixed'));
    const quality = page.locator('[data-test="data-quality"]');
    if (await quality.count()) {
      const parts = (await quality.locator('.legend li').allTextContents()).map((t) => Number(/\d+/.exec(t)![0]));
      const stated = /(?:af|Alle) (\d+)/.exec(await text(quality.locator('.headline')))![1];
      expect(sum(parts), `datagrundlag ${query}`).toBe(Number(stated));
    }

    await open(page, '/noegletal', query, 'kilder=1');
    const sources = await cells(page.locator('table.sources'));
    const amounts = sources.map((row) => ore(row[1]!));
    const sales = sources.findIndex((row) => row[0] === 'Omsætning (ekskl. moms)');
    expect(sum(amounts.slice(0, sales)), `kilder moms ${query}`).toBe(amounts[sales]);
    expect(sum(amounts.slice(sales, -1)), `kilder fortjeneste ${query}`).toBe(amounts.at(-1));
    expect(amounts.at(-1)).toBe(s.profit);
    const metric = async (key: string) => ore(await text(page.locator(`[data-metric="${key}"] dd.value`)));
    expect(await metric('cm2'), query).toBe(s.before);
    expect(await metric('cm3'), query).toBe(s.before - s.ads);
  }
});

test('hver ordre: afregningen og fordelingen på varer summerer', async ({ page }) => {
  const data = (await (await page.request.get('data.json')).json()) as Dataset;
  expect(data.orders.length).toBeGreaterThan(150);
  await open(page, '/ordre/1042', '');
  let allocations = 0;
  for (const { number } of data.orders) {
    await page.evaluate((n) => { location.hash = `#/ordre/${n}`; }, number);
    await expect(page.locator('main h1')).toContainText(`#${number} `);
    const rows = await page.getByRole('table', { name: 'Afregning' }).locator('tr').evaluateAll((nodes) => nodes.map((n) => ({
      kind: n.className, value: n.querySelector('td')?.textContent ?? '',
    })));
    const parts: number[] = [];
    const sums: number[] = [];
    for (const r of rows) {
      if (r.kind.includes('sum')) sums.push(ore(r.value));
      if (r.kind.includes('group')) continue;
      if (!r.kind.includes('sum')) parts.push(ore(r.value));
      else if (sums.length === 1) { expect(sum(parts), `#${number} betalt`).toBe(sums[0]); parts.length = 0; }
      else if (sums.length === 2) { expect(sums[0]! + sum(parts), `#${number} salg`).toBe(sums[1]); parts.length = 0; }
      else if (sums.length === 3) { expect(sum(parts), `#${number} udgifter`).toBe(sums[2]); parts.length = 0; }
    }
    expect(sums, `#${number}`).toHaveLength(4);
    expect(sums[1]! + sums[2]!, `#${number} fortjeneste`).toBe(sums[3]);
    const allocation = page.locator('table.allocation');
    if (await allocation.count()) {
      allocations++;
      const total = (await allocation.locator('tfoot tr > *').allTextContents()).slice(1).map(ore);
      const body = (await cells(allocation)).map((r) => r.slice(1).map(ore));
      expect(total, `#${number} fordeling`).toEqual(total.map((_, i) => sum(body.map((r) => r[i]!))));
    }
  }
  expect(allocations).toBeGreaterThan(10);
});

test('ordrer og produkter: listerne stemmer med overblikket', async ({ page }) => {
  for (const query of PERIODS) {
    const s = (await statement(page, query))!;
    await open(page, '/ordrer', query);
    const list = page.locator('table.orders');
    if (await list.count()) {
      const profits = await column(list, 'Fortjeneste');
      expect(sum(profits) - s.adsUnallocated, `ordreliste ${query}`).toBe(s.result);
      const stat = async (name: string) => text(page.locator(`[data-test="${name}"]`));
      // Antal ordrer = salgsordrer; ordrer med kun en refusion i perioden står på listen, men tælles ikke.
      const refundOnly = await countAll(list, 'Kun refusion i perioden');
      expect(Number(await stat('count')) + refundOnly).toBe(profits.length);
      expect(ore(await stat('average')), `gennemsnit ${query}`).toBe(Math.floor(sum(profits) / profits.length));
    }
    await open(page, '/produkter', query);
    const products = page.locator('table.products');
    if (await products.count()) {
      expect(sum(await column(products, 'Fortjeneste efter returer')) - s.adsUnallocated, `produkter ${query}`).toBe(s.result);
      expect(sum(await column(products, 'Omsætning')), `produktsalg ${query}`).toBe(s.net);
    }
  }
});

test('ordrer og produkter med alle kolonner: salg minus posterne giver fortjenesten', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reel-fortjeneste:vis-ordrer', JSON.stringify(['ordre', 'salg', 'kostpris', 'shipping', 'paymentFee', 'packaging', 'pickPack', 'annoncer', 'udenfor', 'fortjeneste']));
    localStorage.setItem('reel-fortjeneste:vis-produkter', JSON.stringify(['produkt', 'salg', 'cogs', 'pool', 'ads', 'heldOut', 'fortjeneste']));
  });
  for (const query of PERIODS) {
    for (const [path, name, minus] of [
      ['/ordrer', 'wide-ordrer', ['Kostpris', 'Fragt', 'Gebyr', 'Emballage', 'Pluk/pak', 'Annoncer', 'Ikke regnet med']],
      ['/produkter', 'wide-produkter', ['Kostpris', 'Fragt, gebyr, pakning', 'Annoncer', 'Ikke regnet med']],
    ] as const) {
      await open(page, path, query);
      const table = page.locator(`table.${name}`);
      if (await table.count() === 0) continue;
      const sales = await column(table, 'Omsætning');
      const costs = await Promise.all(minus.map((label) => column(table, label)));
      const profit = await column(table, path === '/ordrer' ? 'Fortjeneste' : 'Fortjeneste efter returer');
      expect(sales.map((v, i) => v - sum(costs.map((c) => c[i]!))), `${name} ${query}`).toEqual(profit);
    }
  }
});

test('hvert produkt: ordrerne bag tallet summerer til produktets tal', async ({ page }) => {
  for (const query of PERIODS.slice(0, 4)) {
    for (const id of ['t-shirt', 'hoodie', 'stroemper', 'kasket', 'sweatshirt', 'mulepose']) {
      await open(page, `/produkt/${id}`, query);
      const table = page.locator('table.product-orders');
      if (await table.count() === 0) continue;
      const head = await text(page.locator('.answer'));
      const profit = ore(head) * (head.includes(' tabte ') ? -1 : 1);
      expect(sum(await column(table, 'Fortjeneste')), `${id} ${query}`).toBe(profit);
      expect(sum(await column(table, 'Omsætning')), `${id} salg ${query}`).toBe(ore(/omsætning ekskl. moms (.*)/.exec(head)![1]!));
    }
  }
});

test('tab-analyse, rapport, startside og forklaringer', async ({ page }) => {
  for (const query of PERIODS) {
    await open(page, '/tab', query);
    const total = page.locator('[data-test="loss-total"]');
    if (await total.count()) {
      const groups = (await page.locator('[data-test="group-loss"]').allTextContents()).map(ore);
      expect(sum(groups), `tab ${query}`).toBe(ore(await text(total)));
      const counts = (await page.locator('[data-test="group-count"]').allTextContents()).map((t) => parseInt(t, 10));
      expect(sum(counts), `tab antal ${query}`).toBe(parseInt(await text(page.locator('.answer .headline')), 10));
    }
    // Forklaringernes linjer summerer til deres total.
    await open(page, '/noegletal', query);
    for (const label of ['Resultat før skat', 'Omsætning', 'Udgifter i alt']) {
      await page.locator('.kpi', { has: page.locator('dt', { hasText: label }) }).locator('.explain').click();
      const rows = (await page.getByRole('dialog').locator('.sum-list dd').allTextContents()).map(ore);
      expect(sum(rows.slice(0, -1)), `${label} ${query}`).toBe(rows.at(-1));
      await page.keyboard.press('Escape');
    }
  }
  const week = (await statement(page, 'periode=7'))!;
  await open(page, '/rapporter', '');
  expect(ore(await text(page.locator('.mail-facts > div').first())), 'ugerapport').toBe(week.profit);

  await page.goto('./');
  await page.getByText('Hvor blev resten af?').click();
  const compare = (await page.locator('.compare-line .big').allTextContents()).map(ore);
  const rest = (await page.locator('.where li').allTextContents()).map(ore);
  expect(compare[0]! - sum(rest), 'startside').toBe(compare[1]);
});

test('annoncer og kunder: kanaler, kampagner, grupper og uger summerer', async ({ page }) => {
  for (const query of PERIODS) {
    const s = (await statement(page, query))!;
    await open(page, '/annoncer', query);
    const channels = page.locator('table.channel-profit');
    if (await channels.count()) {
      const [orders, before, ads, after] = await Promise.all([
        channels.locator('tbody td:nth-of-type(1)').allTextContents().then((t) => t.map(Number)),
        column(channels, 'Før annoncer'), column(channels, 'Annoncer'), column(channels, 'Efter annoncer'),
      ]);
      expect(before.map((v, i) => v + ads[i]!), `kanalrækker ${query}`).toEqual(after);
      for (const values of [orders, before, ads, after]) expect(sum(values.slice(0, -1)), `i alt ${query}`).toBe(values.at(-1));
      expect([before.at(-1), 0 - ads.at(-1)!, after.at(-1)]).toEqual([s.before, s.ads, s.result]);
      // Kortene viser samme tal som tabellen.
      for (const [i, name] of ['Meta', 'Google'].entries()) {
        const card = page.locator(`[data-channel="${name}"]`);
        const pairs = (await card.locator('dl dd').allTextContents()).map(ore);
        expect([ore(await text(card.locator('.figure'))), pairs[0], pairs[1]]).toEqual([after[i], before[i], 0 - ads[i]!]);
        expect(pairs[0]! - pairs[1]!).toBe(ore(await text(card.locator('.figure'))));
      }
      const campaigns = page.locator('table.campaign-table');
      if (await campaigns.count()) {
        const [front, spend, left] = await Promise.all(['Før annoncer', 'Annoncer', 'Efter annoncer'].map((l) => column(campaigns, l)));
        expect(front!.map((v, i) => v - spend![i]!), `kampagnerækker ${query}`).toEqual(left);
        expect(sum(spend!), `kampagneudgift ${query}`).toBe(s.ads);
        expect(sum(left!), `kampagner ${query}`).toBe(after[0]! + after[1]!);
      }
    }
    await open(page, '/kunder', query);
    const totalRow = page.locator('[data-test="customers-total"]');
    if (await totalRow.count()) {
      const pairs = (await page.locator('.block .pairs dd').allTextContents()).map(ore);
      expect(sum(pairs.slice(0, -1)), `kunder ${query}`).toBe(s.result);
      expect(ore(await text(totalRow))).toBe(s.result);
      const headline = parseInt(await text(page.locator('.answer .headline')), 10);
      const groups = await Promise.all(['Nye kunder', 'Tilbagevendende kunder'].map(async (name) => {
        const card = page.locator(`[data-group="${name}"]`);
        const values = await card.locator('dl dd').allTextContents();
        const profit = ore(await text(card.locator('.figure')));
        if (Number(values[0])) expect(ore(values[3]!), `${name} pr. kunde ${query}`).toBe(Math.round(profit / Number(values[0])));
        return { customers: Number(values[0]), orders: Number(values[1]), profit };
      }));
      expect(sum(groups.map((g) => g.customers))).toBe(headline);
      expect(ore(await text(page.locator('[data-test="per-customer"]'))), `pr. kunde ${query}`)
        .toBe(Math.round(sum(groups.map((g) => g.profit)) / headline));
      const weeks = page.locator('table.week-table');
      const counted = (await cells(weeks)).flatMap((r) => r.slice(1).map(Number));
      expect(sum(counted), `uger ${query}`).toBe(sum(groups.map((g) => g.orders)));
    }
  }
});

test('spørg dine tal og dagsrapport: broerne summerer til slutbeløbet', async ({ page }) => {
  for (const query of PERIODS) {
    const s = (await statement(page, query))!;
    for (const id of ['fald', 'penge']) {
      await open(page, '/spoerg', query, `spg=${id}`);
      const rows = (await page.locator('.reply .pairs dd').allTextContents()).map(ore);
      // Uden en forrige periode viser "fald" kun periodens fortjeneste.
      if (rows.length > 1) expect(sum(rows.slice(0, -1)), `${id} ${query}`).toBe(rows.at(-1));
      expect(rows.at(-1), `${id} ${query}`).toBe(s.profit);
    }
    await open(page, '/dagsrapport', query);
    if (await page.locator('[data-test="day-profit"]').count()) {
      const fact = async (name: string) => {
        const target = page.locator(`[data-test="day-${name}"]`);
        return await target.count() ? ore(await text(target)) : 0;
      };
      expect(await fact('sales') - await fact('expenses') - await fact('excluded'), `dag ${query}`).toBe(await fact('profit'));
    }
  }
});
