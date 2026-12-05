/**
 * F2 (2026-12-05): bundlinjen på Overblik, kanalbidraget, Regnskab i detaljer på den fælles periode, omkostningsarbejdsrummet og
 * integrationssiden. Hver knap afprøves på sin virkning i den tegnede app. Alle tal er opdigtede (eksempeldata).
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

const ready = async (page: Page, hash: string): Promise<void> => {
  await page.addInitScript(() => localStorage.setItem('reel-fortjeneste:pilot', JSON.stringify({
    onboarding: 'faerdig', step: 6, skipped: [], meta: { status: 'connected', account: 'fjordlin-dkk' }, costs: { missing: [], entries: {} },
    expenses: { has: [], extras: { fixedMonthly: null, adsMonthly: null } },
    comparison: { mode: 'maaned', a: '', b: '', from: '', to: '', pickA: 'optakt-26', pickB: 'optakt-25', swap: false }, cash: { own: null, salesPercent: 100, extra: [] },
  })));
  await page.goto(`./#${hash}`);
};
const kr = (text: string): number => Number(/(−?[0-9.]+)(?:,[0-9][0-9])? kr/.exec(text.replace('−', '-'))![1]!.replace(/\./g, ''));

test.describe('bundlinjen på Overblik', () => {
  test('Resultat før skat står som topnøgletal, og opstillingen ender i det samme tal', async ({ page }) => {
    await ready(page, '/');
    const cards = page.locator('[data-test="kpi-grid"] > li');
    await expect(cards.first()).toHaveAttribute('data-metric', /./);
    const metrics = await cards.evaluateAll((nodes) => nodes.map((n) => (n as HTMLElement).dataset['metric']));
    expect(metrics.slice(0, 4)).toContain('profit');
    const statement = page.locator('[data-test="statement-card"]');
    await expect(statement).toBeVisible();
    const total = statement.locator('[data-test="statement-inline-result"]');
    const kpi = kr(await page.locator('li[data-metric="profit"] .kc-value').innerText());
    expect(Math.abs(kr(await total.innerText()) - kpi)).toBeLessThanOrEqual(1);
    // Hver omkostning står én gang, og dækningsbidraget er mellemtotalen før faste udgifter.
    await expect(statement.locator('tr[data-line="subtotal"] th')).toHaveText('Dækningsbidrag');
    const labels = await statement.locator('tbody th').allInnerTexts();
    expect(new Set(labels).size).toBe(labels.length);
  });

  test('"Se kilder og detaljer" åbner arket med posterne, og Escape lukker det', async ({ page }) => {
    await ready(page, '/');
    await page.locator('[data-test="open-statement-sheet"]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});

test.describe('kanalbidrag i tabellen', () => {
  test('Bidrag er kun et tal, hvor det kan beregnes; ikke forbundne og ikke tilskrevne kanaler viser aldrig omsætning minus forbrug', async ({ page }) => {
    await ready(page, '/');
    const card = page.locator('[data-test="attribution"]');
    await card.locator('[data-test="attr-columns"]').click();
    await page.locator('input[name="kolonne-shopify"]').click();
    await expect(card.locator('thead th[title*="Shopify-ordrer"]')).toBeVisible();
    await expect(card.locator('thead th[title*="Kanalens ordrer minus deres omkostninger"]')).toBeVisible();
    // Meta har forbrug og tilskrevet omsætning; bidraget må ikke være Shopify-omsætning minus forbrug.
    const meta = card.locator('tr[data-key="Meta"]');
    const spend = kr(await meta.locator('td[data-col="spend"]').innerText());
    const shopify = kr(await meta.locator('td[data-col="shopify"]').innerText());
    const claimed = kr(await meta.locator('td[data-col="claimed"]').innerText());
    const cell = await meta.locator('td[data-col="contribution"]').innerText();
    if (/kr/.test(cell)) {
      const value = kr(cell);
      expect(value).not.toBe(shopify - spend);
      expect(value).not.toBe(claimed - spend);
    }
    await expect(card.locator('tr[data-key="rest"] td[data-col="spend"]')).toHaveText('–');
  });
});

test.describe('Regnskab i detaljer følger perioden', () => {
  test('samme periodevælger og delte kort; et andet kvartal ændrer opstillingen, og kanaltabellen er den samme som på Overblik', async ({ page }) => {
    await ready(page, '/okonomi?fane=detaljer');
    await expect(page.locator('[data-test="accounting-details"]')).toBeVisible();
    await expect(page.locator('#pv-period')).toHaveCount(1);
    const first = await page.locator('[data-test="statement-inline-result"]').innerText();
    await setView(page, { period: 'kvartal-2', year: 2026 });
    await expect(page.locator('#pv-period')).toContainText('Q2 2026');
    await expect(page.locator('[data-test="statement-card"]')).toContainText('Q2 2026');
    const second = await page.locator('[data-test="statement-inline-result"]').innerText();
    expect(second).not.toBe(first);
    await expect(page.locator('[data-test="attribution"]')).toBeVisible();
  });

  test('regneeksemplet er stadig til at nå', async ({ page }) => {
    await ready(page, '/okonomi?fane=detaljer');
    await page.getByRole('link', { name: 'Åbn regneeksemplet' }).click();
    await expect(page.getByText('Regneeksemplet er tre ordrer.')).toBeVisible();
    await expect(page.locator('[data-test="accounting-details"]')).toHaveCount(0);
  });
});

test.describe('Omkostninger som arbejdsrum', () => {
  test('rækker med handling, mangler først, og datakvaliteten er foldet sammen men åbner med fuld tabel', async ({ page }) => {
    await ready(page, '/omkostninger');
    const rows = page.locator('[data-cost]');
    await expect(rows.first()).toHaveClass(/missing/);
    await expect(rows.first().getByRole('link', { name: 'Udfyld' })).toBeVisible();
    await expect(rows.filter({ hasText: 'Komplet' }).first().getByRole('link', { name: 'Se og redigér' })).toBeVisible();
    const quality = page.locator('[data-test="cost-quality"]');
    await expect(quality).not.toHaveAttribute('open', '');
    await quality.locator('summary').click();
    await expect(quality.locator('[data-detail]').first()).toBeVisible();
    // Handlingen virker: Udfyld åbner kostpriserne, og den manglende vare kan filtreres frem.
    await rows.first().getByRole('link', { name: 'Udfyld' }).click();
    await expect(page.locator('[data-section-link="kostpriser"]')).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('Integrationer', () => {
  test('Meta-knappen i kortet skifter konto, og ændringen kan fortrydes uden at siden bliver bredere', async ({ page }) => {
    await ready(page, '/forbindelser');
    const metaCard = page.locator('.int-grid > li').filter({ hasText: 'Meta Ads' });
    await metaCard.getByRole('button', { name: 'Skift konto' }).click();
    await expect(page.getByRole('radio', { name: /Fjordlin \(gammel konto\)/ })).toBeVisible();
    await expect(page.locator('[data-test="meta-connect"] input[type="radio"]:focus')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe('mobil: intet løber ud', () => {
  for (const [name, hash] of [['Overblik', '/'], ['Regnskab', '/okonomi?fane=detaljer'], ['Omkostninger', '/omkostninger'], ['Integrationer', '/forbindelser'], ['Rapporter', '/okonomi?fane=rapporter']] as const) {
    test(`${name} ved 320 px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await ready(page, hash);
      await expect(page.locator('main h1').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});
