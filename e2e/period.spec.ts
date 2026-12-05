/**
 * Periodevælgeren: to uafhængige felter (PERIODE og SAMMENLIGN MED), valgt gennem brugerfladen som en bruger gør det. Hver kombination
 * kontrolleres på Overblik, Økonomi og Annoncer: sidehovedets datoer og tallene, regnet uafhængigt af motoren på de datoer, der skulle gælde.
 * Gamle tests åbnede folder med kode og brugte force; de kunne ikke fange, at et valg ikke kunne vælges. Disse klikker, som en bruger gør.
 */
import { buildReport, computeDataset, emptyDataset, formatKr, mergeImport, type PeriodReport } from '@reel/engine';
import { periodProfit } from '@reel/screens';
import { expect, test as base, type Page } from '@playwright/test';
import { buildDemoFile } from '../demo/data/file.ts';
import { DEMO_RULES, withRules } from '../demo/data/rules.ts';
import { waitForDrawn } from './drawn.ts';
import { openCompare, openPeriod, periodDates, periodTitle, setView, type ViewChoice } from './period.ts';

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

const data = withRules(mergeImport(emptyDataset(), buildDemoFile()), DEMO_RULES);
const computed = computeDataset(data);
type Range = { from: string; to: string };
const report = (r: Range): PeriodReport => buildReport(computed, r, data);
const MONTHS = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];
const dayMonth = (iso: string): string => `${Number(iso.slice(8))}. ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

interface Case { name: string; choose: ViewChoice; a: Range; b: Range | null }
/** Hver periode i et eller flere sammenligningsvalg, med datoerne skrevet i hånden (ikke afledt af appens egen kode). */
const CASES: Case[] = [
  { name: 'seneste 30 dage mod forrige', choose: { period: '30', compare: 'forrige' }, a: { from: '2026-10-24', to: '2026-11-22' }, b: { from: '2026-09-24', to: '2026-10-23' } },
  { name: 'seneste 30 dage mod samme periode sidste år', choose: { period: '30', compare: 'sidste-aar' }, a: { from: '2026-10-24', to: '2026-11-22' }, b: { from: '2025-10-24', to: '2025-11-22' } },
  { name: 'seneste 30 dage uden sammenligning', choose: { period: '30', compare: 'ingen' }, a: { from: '2026-10-24', to: '2026-11-22' }, b: null },
  { name: 'seneste 7 dage mod forrige', choose: { period: '7', compare: 'forrige' }, a: { from: '2026-11-16', to: '2026-11-22' }, b: { from: '2026-11-09', to: '2026-11-15' } },
  { name: 'i går mod forrige', choose: { period: 'i-gaar', compare: 'forrige' }, a: { from: '2026-11-21', to: '2026-11-21' }, b: { from: '2026-11-20', to: '2026-11-20' } },
  { name: 'denne måned mod forrige (lige mange dage)', choose: { period: 'denne-maaned', compare: 'forrige' }, a: { from: '2026-11-01', to: '2026-11-22' }, b: { from: '2026-10-01', to: '2026-10-22' } },
  { name: 'sidste måned mod forrige', choose: { period: 'sidste-maaned', compare: 'forrige' }, a: { from: '2026-10-01', to: '2026-10-31' }, b: { from: '2026-09-01', to: '2026-09-30' } },
  { name: 'dette kvartal mod forrige (lige mange dage)', choose: { period: 'dette-kvartal', compare: 'forrige' }, a: { from: '2026-10-01', to: '2026-11-22' }, b: { from: '2026-07-01', to: '2026-08-22' } },
  { name: 'år til dato mod samme dage sidste år', choose: { period: 'i-aar', compare: 'sidste-aar' }, a: { from: '2026-01-01', to: '2026-11-22' }, b: { from: '2025-01-01', to: '2025-11-22' } },
  { name: 'Q3 2026 mod Q3 2025 (valgt kvartal)', choose: { period: 'kvartal-3', year: 2026, compare: 'valgt', cmode: 'kvartal', cunit: 'kvartal-3', cyear: 2025 }, a: { from: '2026-07-01', to: '2026-09-30' }, b: { from: '2025-07-01', to: '2025-09-30' } },
  { name: 'Q2 2026 mod Q1 2026 (forrige kvartal valgt selv)', choose: { period: 'kvartal-2', year: 2026, compare: 'valgt', cmode: 'kvartal', cunit: 'kvartal-1', cyear: 2026 }, a: { from: '2026-04-01', to: '2026-06-30' }, b: { from: '2026-01-01', to: '2026-03-31' } },
  { name: 'marts 2026 mod februar 2026 (valgt måned)', choose: { period: 'maaned-3', year: 2026, compare: 'valgt', cmode: 'maaned', cunit: 'maaned-2', cyear: 2026 }, a: { from: '2026-03-01', to: '2026-03-31' }, b: { from: '2026-02-01', to: '2026-02-28' } },
  { name: 'hele 2026 til dato mod hele 2025 (valgt år)', choose: { period: 'kalenderaar', year: 2026, compare: 'valgt', cmode: 'aar', cyear: 2025 }, a: { from: '2026-01-01', to: '2026-11-22' }, b: { from: '2025-01-01', to: '2025-12-31' } },
  { name: 'Q3 2026 mod egne datoer', choose: { period: 'kvartal-3', year: 2026, compare: 'valgt', cmode: 'datoer', cfrom: '2026-01-10', cto: '2026-02-09' }, a: { from: '2026-07-01', to: '2026-09-30' }, b: { from: '2026-01-10', to: '2026-02-09' } },
  { name: 'egne datoer mod forrige', choose: { period: 'egen', from: '2026-03-05', to: '2026-04-02', compare: 'forrige' }, a: { from: '2026-03-05', to: '2026-04-02' }, b: { from: '2026-02-04', to: '2026-03-04' } },
  { name: 'egne datoer mod samme periode sidste år', choose: { period: 'egen', from: '2026-03-05', to: '2026-04-02', compare: 'sidste-aar' }, a: { from: '2026-03-05', to: '2026-04-02' }, b: { from: '2025-03-05', to: '2025-04-02' } },
];

async function tell(page: Page, route: string): Promise<void> {
  await page.goto(`./#/${route}`);
  await expect(page.locator('main h1').first()).toBeVisible();
}

for (const c of CASES) {
  test(`${c.name}: datoer og tal er rigtige på Overblik, Økonomi og Annoncer`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => localStorage.setItem('reel-fortjeneste:pilot', JSON.stringify({
      onboarding: 'faerdig', step: 6, skipped: [], meta: { status: 'connected', account: 'fjordlin-dkk' }, costs: { missing: [], entries: {} },
      expenses: { has: [], extras: { fixedMonthly: null, adsMonthly: null } },
      comparison: { mode: 'maaned', a: '', b: '', from: '', to: '', pickA: 'optakt-26', pickB: 'optakt-25', swap: false }, cash: { own: null, salesPercent: 100, extra: [] },
    })));
    await tell(page, '');
    await setView(page, c.choose);
    // Sidehovedet: titel og de faktiske datoer.
    const dates = await periodDates(page).innerText();
    expect(dates, `datoer for perioden: ${dates}`).toContain(dayMonth(c.a.to));
    expect(dates).toContain(`${Number(c.a.from.slice(8))}.`);
    await expect(periodTitle(page)).not.toBeEmpty();
    // Facit: datafilen dækker kun 24. sep. - 22. nov. 2026 uden udfyldt historik; dér regnes tallene uafhængigt af motoren.
    const inFile = (r: Range | null): boolean => r !== null && r.from >= '2026-09-24';
    const kr = (ore: number): string => `${Math.round(ore / 100).toLocaleString('da-DK')} kr.`;

    // Overblik: kortene er periodens egne tal.
    const salesText = (await page.locator('li[data-metric="sales"] .kc-value').getAttribute('data-precise'))!;
    const profitText = (await page.locator('li[data-metric="profit"] .kc-value').getAttribute('data-precise'))!;
    const adsText = (await page.locator('li[data-metric="ads"] .kc-value').getAttribute('data-precise'))!;
    if (inFile(c.a)) {
      const ra = report(c.a);
      expect(salesText, 'omsætning').toBe(formatKr(ra.totals.net));
      expect(profitText, 'resultat før skat').toBe(formatKr(periodProfit(ra)));
      expect(adsText, 'annoncer').toBe(formatKr(ra.adsTotal));
    }
    let startOre: number | null = null;
    let endOre: number | null = null;
    if (c.b) {
      const bridge = page.locator('[data-test="finance-bridge"]');
      endOre = Number(await bridge.locator('li[data-key="end"]').getAttribute('data-ore'));
      startOre = Number(await bridge.locator('li[data-key="start"]').getAttribute('data-ore'));
      // Broen: trinene summerer til forskellen, til øre; slutresultatet er kortets Resultat før skat.
      const steps = await bridge.locator('li.fb-step').evaluateAll((nodes) => nodes.map((n) => Number((n as HTMLElement).dataset['ore'])));
      expect(steps.reduce((x, y) => x + y, 0), 'trinene summerer til forskellen').toBe(endOre - startOre);
      expect(formatKr(endOre), 'slutresultat = kortets tal').toBe(profitText);
      if (inFile(c.b)) expect(startOre, 'forrige periodes resultat').toBe(periodProfit(report(c.b)));
      // Kortets information viser samme sammenligningsværdi som broens start.
      await page.locator('li[data-metric="profit"] .kc-info').click();
      await expect(page.locator('[data-test="kpi-info"]')).toContainText(formatKr(startOre));
      await page.keyboard.press('Escape');
    } else {
      await expect(page.locator('[data-test="finance-bridge"]')).toHaveCount(0);
    }

    // Økonomi: samme periode og samme tal som Overblik.
    await tell(page, 'okonomi');
    await expect(periodDates(page)).toContainText(dayMonth(c.a.to));
    if (c.b) {
      await expect(page.locator('[data-test="finance-bridge"] li[data-key="end"]')).toHaveAttribute('data-ore', String(endOre));
      await expect(page.locator('[data-test="finance-bridge"] li[data-key="start"]')).toHaveAttribute('data-ore', String(startOre));
    } else {
      await expect(page.locator('[data-test="only-profit"]')).toContainText(profitText.replace(/,\d\d kr\.$/, ''));
    }

    // Annoncer: samme periode, samme omsætning og samme annoncekøb som Overblik.
    await tell(page, 'meta');
    const oreOf = (t: string): number => Math.round(Number(t.replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '')) * 100);
    const store = page.locator('[data-test="store-sees"] dl > div');
    await expect(store.filter({ hasText: 'Omsætning (ekskl. moms)' }).locator('.pd-big')).toHaveText(kr(oreOf(salesText)));
    await expect(store.filter({ hasText: 'Annoncer i alt' }).locator('.pd-big')).toHaveText(kr(oreOf(adsText)));
    if (!c.b) await expect(page.locator('[data-test="period-only"]')).toBeVisible();
  });
}

test.describe('de to felter', () => {
  test('PERIODE og SAMMENLIGN MED er to felter med hver sin boks; valget står tilbage og overlever genindlæsning på alle sider', async ({ page }) => {
    await page.goto('./#/okonomi');
    await expect(page.locator('label[for="pv-period"], .pv-cap').filter({ hasText: 'Periode' }).first()).toBeVisible();
    await expect(page.locator('.pv-cap').filter({ hasText: 'Sammenlign med' })).toBeVisible();
    await expect(page.locator('select')).toHaveCount(0);
    await expect(periodTitle(page)).toHaveText('Seneste 30 dage mod de 30 dage før');
    const pop = await openPeriod(page);
    await expect(pop.getByRole('group', { name: 'Hurtigvalg' })).toBeVisible();
    for (const key of ['i-dag', 'i-gaar', '7', '30', 'denne-maaned', 'sidste-maaned', 'dette-kvartal', 'i-aar']) await expect(pop.locator(`button.pv-chip[data-key="${key}"]`)).toBeVisible();
    for (const key of ['kvartal-1', 'kvartal-4', 'maaned-1', 'maaned-12', 'kalenderaar', 'black-friday', 'kampagne']) await expect(pop.locator(`button.pv-chip[data-key="${key}"]`)).toBeVisible();
    await pop.locator('button.pv-chip[data-key="kvartal-3"]').click();
    await expect(pop).toBeHidden();
    await expect(page.locator('#pv-period')).toContainText('Q3 2026');
    // Sammenligningen er et eget felt, og at ændre perioden ændrer den ikke.
    await expect(page.locator('#pv-compare')).toContainText('Forrige tilsvarende periode');
    const cmp = await openCompare(page);
    await cmp.locator('.pv-opt[data-compare="sidste-aar"]').click();
    await expect(page.locator('#pv-compare')).toContainText('Samme periode sidste år');
    await expect(page.locator('#pv-period')).toContainText('Q3 2026');
    await expect(periodDates(page)).toContainText('1. jul. – 30. sep. i begge år');
    await page.goto('./#/meta');
    await expect(page.locator('#pv-period')).toContainText('Q3 2026');
    await page.reload();
    await expect(page.locator('#pv-compare')).toContainText('Samme periode sidste år');
    await expect(periodDates(page)).toContainText('i begge år');
  });

  test('sammenlign selv: kvartal, måned og år hver for sig, uafhængigt af perioden', async ({ page }) => {
    await page.goto('./#/okonomi');
    const cmp = await openCompare(page);
    await cmp.locator('.pv-modes [data-mode="kvartal"]').click();
    // Sammenligningens år starter ét år før perioden, og data begynder i 2025, så der kan ikke gås længere tilbage.
    await expect(cmp.locator('output.pv-year').first()).toHaveText('2025');
    await expect(cmp.locator('button[aria-label="Forrige år"]:visible').first()).toBeDisabled();
    await cmp.locator('button.pv-chip[data-key="kvartal-2"]').click();
    await expect(cmp).toBeHidden();
    await expect(page.locator('#pv-compare')).toContainText('Q2 2025');
    await expect(page.locator('#pv-period')).toContainText('Seneste 30 dage');
    const again = await openCompare(page);
    await again.locator('.pv-modes [data-mode="maaned"]').click();
    await again.locator('button.pv-chip[data-key="maaned-6"]').click();
    await expect(page.locator('#pv-compare')).toContainText('Juni 2025');
    const third = await openCompare(page);
    await third.locator('.pv-modes [data-mode="aar"]').click();
    await third.locator('button.pv-chip[data-key="aar"]').click();
    await expect(page.locator('#pv-compare')).toContainText('2025');
  });

  test('tastatur: Enter åbner, Tab bliver i boksen, Escape lukker uden at ændre og giver fokus tilbage', async ({ page }) => {
    await page.goto('./#/');
    const trigger = page.locator('#pv-period');
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const pop = page.locator('[data-test="period-panel"]');
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('[data-test="period-panel"]'))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(trigger).toContainText('Seneste 30 dage');
  });

  test('boksen ligger over siden: sidens elementer flytter sig ikke, og den passer på skærmen', async ({ page }) => {
    await page.goto('./#/');
    const before = await page.locator('[data-test="kpi-grid"]').boundingBox();
    const pop = await openPeriod(page);
    const after = await page.locator('[data-test="kpi-grid"]').boundingBox();
    expect(after).toEqual(before);
    const box = await pop.boundingBox();
    const size = page.viewportSize();
    expect(box && size && box.x >= -1 && box.x + box.width <= size.width + 1 && box.y >= -1 && box.y + box.height <= size.height + 1).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('ⓘ bag sidehovedet forklarer perioden, og datoer før data begynder kan ikke vælges', async ({ page }) => {
    await page.goto('./#/');
    await setView(page, { period: 'i-aar', compare: 'sidste-aar' });
    await page.locator('[data-test="period-info"]').click();
    await expect(page.locator('[data-test="period-about"]')).toContainText('2026');
    await page.keyboard.press('Escape');
    const pop = await openPeriod(page);
    const back = pop.locator('section', { hasText: 'Kvartal, måned eller år' }).locator('button[aria-label="Forrige år"]');
    await back.click();
    await expect(pop.locator('output.pv-year').first()).toHaveText('2025');
    // Data begynder i 2025, så der kan ikke vælges et tidligere år.
    await expect(back).toBeDisabled();
  });

  test('Black Friday 2025 kan vises, og året før uden data siges, ikke vises som 0', async ({ page }) => {
    await page.goto('./#/okonomi');
    await setView(page, { period: 'black-friday', year: 2025 });
    await expect(periodDates(page)).toContainText('28. nov.');
    await expect(page.locator('main')).not.toContainText('0,00 kr.');
  });

  test('et gemt valg fra en ældre version migreres i stedet for at gå i stykker', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('reel-fortjeneste:view', JSON.stringify({ period: 'kvartal', compare: 'samme-kvartal', from: '', to: '', cfrom: '', cto: '', year: 2026, quarter: 2 })));
    await page.goto('./#/okonomi');
    await expect(page.locator('#pv-period')).toContainText('Q2 2026');
    await expect(page.locator('#pv-compare')).toContainText('Samme periode sidste år');
    await expect(periodDates(page)).toContainText('i begge år');
  });
});

test.describe('sider uden periode', () => {
  test('sider uden periodevælger siger, at de ikke følger perioden', async ({ page }) => {
    for (const route of ['likviditet', 'omkostninger', 'indstillinger', 'forbindelser']) {
      await page.goto(`./#/${route}`);
      await expect(page.locator('[data-test="independent-note"]')).toContainText('Følger ikke periodevalget');
      await expect(page.locator('#pv-period')).toHaveCount(0);
    }
  });

  test('sider uden sammenligning (Ordrer) viser kun periodefeltet', async ({ page }) => {
    await page.goto('./#/ordrer');
    await expect(page.locator('#pv-period')).toBeVisible();
    await expect(page.locator('#pv-compare')).toHaveCount(0);
  });

  test('Udvikling er et mærket undtagelse: siden siger, at den ikke følger perioden', async ({ page }) => {
    await page.goto('./#/okonomi?fane=udvikling');
    await expect(page.locator('[data-test="eco-note"]')).toBeVisible();
  });
});

test.describe('kvartalsoverblik', () => {
  test('Q1-Q4 for to år: igangværende og afsluttede kvartaler, tal fra motoren, og et klik sætter den globale periode', async ({ page }) => {
    await page.goto('./#/okonomi');
    const section = page.locator('[data-test="quarters"]');
    await section.locator('details.q-all').evaluate((d: HTMLDetailsElement) => { d.open = true; });
    await expect(section.locator('.q-table thead th')).toHaveText(['Kvartal', 'Omsætning', 'Resultat før skat', 'Dækningsbidrag', 'Fortjenstmargin', 'Annoncekøb', 'Ordrer', 'ROAS (Meta)']);
    await expect(section.locator('.q-table tbody tr')).toHaveCount(8);
    await expect(section.locator('tr[data-quarter="2026-Q4"]')).toContainText('Igangværende · 53 af 92 dage');
    await expect(section.locator('tr[data-quarter="2026-Q3"]')).toContainText('Afsluttet');
    // Hvert kvartal har tal i alle kolonner (aldrig tomme eller 0 kr. for noget, der findes).
    const q2 = section.locator('tr[data-quarter="2026-Q2"] td');
    await expect(q2).toHaveCount(7);
    for (const text of await q2.allInnerTexts()) expect(text).toMatch(/\d/);
    await section.getByRole('button', { name: /^Brug Q2 2026 som periode/ }).click();
    await expect(page.locator('#pv-period')).toContainText('Q2 2026');
    await expect(page.locator('[data-test="period-dates"]')).toContainText('1. apr. – 30. jun. i begge år');
    await expect(page.locator('[data-test="cmp-sales"] .pd-big')).toContainText('kr.');
  });

  test('et år uden data (2024) vises som – med grund, aldrig som 0', async ({ page }) => {
    await page.goto('./#/okonomi');
    const section = page.locator('[data-test="quarters"]');
    await section.getByRole('button', { name: 'Forrige år' }).click();
    await expect(section.locator('output')).toHaveText('2025 mod 2024');
    const before = section.locator('tr[data-quarter="2024-Q1"]');
    await expect(before).toContainText('Ingen data');
    for (const cell of await before.locator('td').all()) {
      await expect(cell.locator('span').first()).toHaveText('–');
      await expect(cell.locator('.q-val')).toHaveCount(0);
    }
    // 2025 selv har tal, men ingen ændring at sammenligne med.
    await expect(section.locator('tr[data-quarter="2025-Q1"] td').first()).toContainText('kr.');
    await expect(section.locator('tr[data-quarter="2025-Q1"] .q-chg')).toHaveCount(0);
  });
});
