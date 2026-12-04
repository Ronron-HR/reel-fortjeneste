/**
 * Runde 2 og 4/12: nøgletalskort med forklaring, bundlinjen, tilgængelig valgliste i grafen, kvartal videre og samme kvartal side
 * om side, kampagnens genvej, attributionstabellen (omsætning og ROAS pr. kanal) og periodevælgerens folder.
 */
import { expect, test as base, type Page } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';
import { chooseMetric, openFolds, setView } from './period.ts';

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
const kr = (text: string) => Number(/(−?[\d.]+) kr\./.exec(text)![1]!.replace(/\./g, '').replace('−', '-'));
const ore = (text: string) => { const m = /(−?)([\d.]+),(\d\d)/.exec(text)!; return Math.round(Number(m[2]!.replace(/\./g, '') + '.' + m[3]) * (m[1] ? -1 : 1) * 100) / 100; };

test.describe('nøgletalskort og bundlinje', () => {
  test('kortet har navn, tal, ændring, kort forklaring og ⓘ; ukendt er aldrig 0, og farven følger betydningen', async ({ page }) => {
    await page.goto('./#/');
    const grid = page.locator('[data-test="kpi-grid"]');
    for (const id of ['sales', 'profit', 'contribution', 'margin', 'ads', 'orders']) {
      const card = grid.locator(`li[data-metric="${id}"]`);
      await expect(card.locator('.kc-name')).toBeVisible();
      await expect(card.locator('.kc-value')).toBeVisible();
      await expect(card.locator('.kc-info')).toHaveAttribute('aria-label', /^Forklaring: /);
      await expect(card.locator('.kc-short')).not.toBeEmpty();
    }
    // Annoncer op eller ned er hverken godt eller dårligt: grå.
    await expect(grid.locator('li[data-metric="ads"] .kc-delta')).not.toHaveClass(/gain|loss/);
    // Resultat ned er dårligt: rød.
    await expect(grid.locator('li[data-metric="profit"] .kc-delta')).toHaveClass(/loss/);
    // Resultatet er foreløbigt, fordi en omkostning mangler, og det står på kortet.
    await expect(grid.locator('li[data-metric="profit"] .kc-status')).toContainText('Foreløbigt');
    await noHorizontalScroll(page);
  });

  test('ⓘ åbner og lukker forklaringen med mus og tastatur', async ({ page }) => {
    await page.goto('./#/');
    const card = page.locator('li[data-metric="sales"]');
    const info = card.locator('.kc-info');
    await info.focus();
    await page.keyboard.press('Enter');
    await expect(card.locator('.kc-more')).toBeVisible();
    await expect(info).toHaveAttribute('aria-expanded', 'true');
    await expect(card.locator('.kc-more dt')).toHaveCount(7);
    await page.keyboard.press('Enter');
    await expect(card.locator('.kc-more')).toBeHidden();
  });

  test('Resultat før skat åbner en opstilling, hvis poster summerer til resultatet, og hver post kan foldes ud', async ({ page }) => {
    await page.goto('./#/');
    await page.locator('[data-test="open-statement"]').click();
    const dialog = page.locator('dialog[data-test="bottom-line"]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-test="prelim"]')).toBeVisible();
    await expect(dialog.getByRole('heading', { name: /Resultat før skat/ })).toBeVisible();
    const lines = dialog.locator('li.st-row');
    const amounts = (await lines.locator('.st-amount').allInnerTexts()).filter((t) => /\d,\d\d kr\./.test(t)).map(ore);
    expect(amounts.length).toBeGreaterThanOrEqual(7);
    const total = Number(await dialog.locator('[data-test="statement-result"]').getAttribute('data-ore')) / 100;
    expect(Math.round(amounts.reduce((a, v) => a + v, 0) * 100) / 100).toBe(total);
    expect(total).toBe(5696.41);
    await expect(dialog.locator('li[data-line="sales"] .st-amount')).toContainText('21.662,00 kr.');
    // En post folder ud med kilde, hvad der mangler og links.
    await dialog.locator('li[data-line="cogs"] summary').click();
    await expect(dialog.locator('li[data-line="cogs"] .st-detail')).toContainText('Kilde:');
    await expect(dialog.locator('li[data-line="cogs"] .st-missing')).toBeVisible();
    await expect(dialog.locator('li[data-line="cogs"] .st-links a').first()).toBeVisible();
    await expect(dialog.locator('li[data-line="refunds"]')).toContainText('oplysning');
    await noHorizontalScroll(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});

test.describe('hovedgrafens valgliste', () => {
  test('er en tilgængelig combobox: tastatur, aria og fokus tilbage; ingen indbygget select', async ({ page, isMobile }) => {
    await page.goto('./#/');
    await expect(page.locator('.ov-chart select')).toHaveCount(0);
    const trigger = page.locator('[data-test="chart-metric"]');
    await expect(trigger).toHaveAttribute('role', 'combobox');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    if (isMobile) expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    await expect(list.getByRole('option', { selected: true })).toContainText('Resultat før skat');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(trigger).toBeFocused();
    await expect(trigger).toContainText('Omsætning');
    await expect(page.locator('.ac-legend')).toBeVisible();
    await trigger.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    await noHorizontalScroll(page);
  });

  test('forholdstal kan kun tegnes som linje, intervallet Dag er slået fra for et helt år med en grund, og aflæsningen viser begge perioder', async ({ page, isMobile }) => {
    await page.goto('./#/');
    await chooseMetric(page, 'roas');
    await expect(page.locator('button[data-kind="bar"]')).toBeDisabled();
    await expect(page.locator('button[data-kind="line"]')).toHaveAttribute('aria-pressed', 'true');
    await chooseMetric(page, 'sales');
    await expect(page.locator('button[data-kind="bar"]')).toBeEnabled();
    await setView(page, { period: 'i-aar' });
    await expect(page.locator('button[data-grain="dag"]')).toBeDisabled();
    await expect(page.locator('button[data-grain="kvartal"]')).toBeEnabled();
    if (isMobile) expect((await page.locator('button[data-grain="uge"]').boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.locator('button[data-grain="maaned"]').click();
    await page.locator('.ac-svg').focus();
    await page.keyboard.press('End');
    const tip = page.locator('.ac-tip');
    await expect(tip).toContainText('Forskel:');
    await expect(tip).toContainText('nov. 2026');
    await expect(tip).toContainText('nov. 2025');
    await expect(page.locator('[data-test="adjusted-note"]')).toContainText('lige lange');
    await noHorizontalScroll(page);
  });
});

test.describe('kvartaler', () => {
  test('samme kvartal side om side: fire rækker, to år, ændring; manglende år er – og aldrig 0', async ({ page }) => {
    await page.goto('./#/okonomi');
    const block = page.locator('[data-test="quarter-compare"]');
    await expect(block.locator('tbody tr')).toHaveCount(4);
    await expect(block.locator('thead th')).toHaveText(['Kvartal', '2026', '2025', 'Ændring']);
    await expect(block.locator('tr[data-quarter="Q1"] td').first()).toContainText('kr.');
    await page.locator('[data-test="quarter-compare-metric"]').click();
    await page.locator('[data-test="quarter-compare-metric"]').locator('xpath=following-sibling::ul').locator('.sel-option[data-value="margin"]').click();
    await expect(block.locator('tr[data-quarter="Q1"] td').first()).toContainText('%');
    await page.locator('[data-test="quarters"]').getByRole('button', { name: 'Forrige år' }).click();
    await expect(block.locator('thead th')).toHaveText(['Kvartal', '2025', '2024', 'Ændring']);
    for (const cell of await block.locator('tr[data-quarter="Q2"] td').all().then((c) => c.slice(1))) await expect(cell).toContainText('–');
    await expect(block).not.toContainText('0,00 kr.');
    await noHorizontalScroll(page);
  });

  test('fra et kvartal kan man gå videre til Produkter, Ordrer og Annoncer med kvartalet som periode; Omkostninger siger, at den ikke følger perioden', async ({ page }) => {
    await page.goto('./#/okonomi');
    const quarters = page.locator('[data-test="quarters"]');
    await quarters.locator('details.q-all').evaluate((d: HTMLDetailsElement) => { d.open = true; });
    const row = quarters.locator('tr[data-quarter="2026-Q2"]');
    await expect(row.locator('a[data-go="omkostninger"]')).toHaveAttribute('title', /følger ikke kvartalet/);
    await row.locator('a[data-go="produkter"]').click();
    await expect(page).toHaveURL(/#\/produkter/);
    await expect(page.locator('[data-test="compare-bar"] .vb-trigger')).toContainText('Q2 2026');
    await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('1. apr. til 30. jun. 2026');
    await page.goto('./#/okonomi');
    await page.locator('[data-test="quarters"] details.q-all').evaluate((d: HTMLDetailsElement) => { d.open = true; });
    await page.locator('[data-test="quarters"] tr[data-quarter="2026-Q2"] a[data-go="meta"]').click();
    await expect(page).toHaveURL(/#\/meta/);
    await expect(page.locator('[data-test="compare-bar"] .vb-trigger')).toContainText('Q2 2026');
  });
});

test('kampagnen kan bruge periodevælgerens periode (højst 60 dage), og sider, der ikke følger perioden, siger det', async ({ page }) => {
  await page.goto('./#/');
  await setView(page, { period: '30' });
  await page.goto('./#/kampagne');
  const use = page.locator('[data-test="campaign-use-period"]');
  await expect(use).toBeVisible();
  await use.click();
  await expect(page.locator('input[name="kampagne"][value="egen"]')).toBeChecked();
  await page.goto('./#/omkostninger');
  await expect(page.locator('[data-test="independent-note"]')).toContainText('Følger ikke periodevalget');
});

test.describe('omsætning og ROAS pr. kanal', () => {
  test('Overblik viser kanaler med Shopify-omsætning adskilt fra platformens tilskrivning, og summerer ikke platformene', async ({ page }) => {
    await page.goto('./#/');
    const card = page.locator('[data-test="attribution"]');
    await expect(card.getByRole('heading', { name: 'Omsætning og ROAS pr. kanal' })).toBeVisible();
    await expect(card.locator('.tag', { hasText: 'Eksempeldata' })).toBeVisible();
    const rows = card.locator('tbody > tr.attr-row:not(.attr-child)');
    await expect(rows.locator('th .attr-name > span').filter({ hasNotText: 'Ikke forbundet' })).toContainText(['Meta', 'Google Ads', 'E-mail (Klaviyo)', 'Ikke tilskrevet']);
    await expect(rows.nth(0)).toContainText('Meta');
    await expect(card.locator('tr[data-key="Klaviyo"]')).toContainText('Eksempeldata');
    await expect(card.locator('tr[data-key="Klaviyo"]')).toContainText('Ikke relevant');
    // Organisk, direkte og ukendt har omsætning men ROAS er ikke relevant (aldrig 0).
    await expect(card.locator('tr[data-key="rest"]')).toContainText('Ikke relevant');
    await expect(card.locator('tr[data-key="rest"]')).not.toContainText('0,00');
    // Total: Shopify-omsætning er den samme som kortets Omsætning; tilskrevet er ikke summeret.
    const total = card.locator('tfoot tr.attr-total');
    const kpi = kr(await page.locator('li[data-metric="sales"] .kc-value').innerText());
    expect(kr(await total.locator('td[data-label="Shopify-omsætning"]').innerText())).toBe(Math.round(kpi));
    await expect(total.locator('td[data-label="Tilskrevet omsætning (platform, inkl. moms)"]')).toHaveText('–');
    // Rækkerne summerer til totalen.
    const shopify = await card.locator('tbody > tr.attr-row:not(.attr-child) td[data-label="Shopify-omsætning"]').allInnerTexts();
    const sum = shopify.filter((t) => /kr\./.test(t)).map(kr).reduce((a, v) => a + v, 0);
    expect(Math.abs(sum - Math.round(kpi))).toBeLessThanOrEqual(2);
    await expect(card.locator('thead th[title*="aldrig"]')).toHaveCount(1);
    await expect(card.locator('thead th[title*="ROAS"], thead th[title*="annoncekrone"]').first()).toBeVisible();
    await noHorizontalScroll(page);
  });

  test('kolonner kan sorteres, og Meta kan foldes ud til kampagner', async ({ page }) => {
    await page.goto('./#/');
    const card = page.locator('[data-test="attribution"]');
    const toggle = card.locator('tr[data-key="Meta"] [data-test="attr-toggle"]');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(card.locator('tr.attr-child').first()).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(card.locator('tr.attr-child[data-parent="Meta"]')).toHaveCount(3);
    await expect(card.locator('tr.attr-child[data-parent="Meta"]').first()).toBeVisible();
    await card.locator('button[data-sort="roas"]').click();
    await expect(card.locator('th[aria-sort="descending"]')).toContainText('ROAS');
    const first = card.locator('tbody > tr.attr-row:not(.attr-child)').first();
    await expect(first).toContainText('Google Ads');
    await card.locator('button[data-sort="roas"]').click();
    await expect(card.locator('th[aria-sort="ascending"]')).toContainText('ROAS');
    await expect(card.locator('tbody > tr.attr-row:not(.attr-child)').first()).toContainText('Meta');
    await toggle.press('Enter');
  });

  test('følger den globale periode og sammenligning, også et kvartal', async ({ page }) => {
    await page.goto('./#/');
    const card = page.locator('[data-test="attribution"]');
    const before = await card.locator('tr[data-key="Meta"] td[data-label="Forbrug"]').innerText();
    await setView(page, { period: 'kvartal-2', compare: 'samme-kvartal', year: 2026 });
    await expect(page.locator('[data-test="compare-bar"] .vb-trigger')).toContainText('Q2 2026');
    const after = await card.locator('tr[data-key="Meta"] td[data-label="Forbrug"]').innerText();
    expect(after).not.toBe(before);
    await expect(card.locator('tr[data-key="Meta"] .attr-delta').first()).toBeVisible();
    await setView(page, { compare: 'ingen' });
    await expect(card.locator('.attr-delta')).toHaveCount(0);
  });
});

test.describe('periodevælgerens folder', () => {
  test('folder åbner med mus og tastatur, og den fold, der rummer valget, er åben', async ({ page }) => {
    await page.goto('./#/');
    await setView(page, { period: 'kvartal-3' });
    await expect(page.locator('.vb-trigger')).toContainText('Q3 2026');
    await page.locator('.vb-trigger').click();
    const pop = page.locator('.vb-pop');
    await expect(pop.locator('details', { hasText: 'Kvartaler' }).first()).toHaveJSProperty('open', true);
    await expect(pop.locator('details', { hasText: 'Begivenheder' }).first()).toHaveJSProperty('open', false);
    const summary = pop.locator('summary', { hasText: 'Begivenheder' });
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(pop.locator('input[value="black-friday"]')).toBeVisible();
    await openFolds(pop);
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
  });
});
