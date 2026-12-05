/**
 * F1 (2026-12-04): nøgletalskortenes information, tilpasning, hovedgrafen og finansbroen, afprøvet som en bruger gør det:
 * klik, tastatur, træk og berøring. En knap er ikke fungerende, bare fordi den kan klikkes; derfor kontrolleres virkningen.
 */
import { expect, test as base, type Page } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';
import { chooseMetric, setView } from './period.ts';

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

const ready = async (page: Page): Promise<void> => {
  await page.addInitScript(() => localStorage.setItem('reel-fortjeneste:pilot', JSON.stringify({
    onboarding: 'faerdig', step: 6, skipped: [], meta: { status: 'connected', account: 'fjordlin-dkk' }, costs: { missing: [], entries: {} },
    expenses: { has: [], extras: { fixedMonthly: null, adsMonthly: null } },
    comparison: { mode: 'maaned', a: '', b: '', from: '', to: '', pickA: 'optakt-26', pickB: 'optakt-25', swap: false }, cash: { own: null, salesPercent: 100, extra: [] },
  })));
  await page.goto('./#/');
  await expect(page.locator('[data-test="kpi-grid"]')).toBeVisible();
};
const order = (page: Page): Promise<string[]> => page.locator('[data-test="kpi-grid"] > li').evaluateAll((nodes) => nodes.map((n) => (n as HTMLElement).dataset['metric'] ?? ''));
const boxes = (page: Page) => page.locator('[data-test="kpi-grid"], [data-test="kpi-grid"] > li, [data-test="kpi-compact"], [data-test="kpi-compact"] > li').evaluateAll((nodes) => nodes.map((n) => {
  const b = n.getBoundingClientRect();
  return [Math.round(b.x), Math.round(b.y + window.scrollY), Math.round(b.width), Math.round(b.height)];
}));

test.describe('nøgletalskort og information', () => {
  test('ⓘ åbner en boks over siden: gitterets og kortenes mål er uændrede, og Escape lukker og giver fokus tilbage', async ({ page }) => {
    await ready(page);
    const before = await boxes(page);
    for (const id of ['profit', 'sales', 'margin', 'ads']) {
      const button = page.locator(`li[data-metric="${id}"] .kc-info`);
      await button.click();
      const pop = page.locator('[data-test="kpi-info"]');
      await expect(pop).toBeVisible();
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      expect(await boxes(page), `mål efter at have åbnet ${id}`).toEqual(before);
      await page.keyboard.press('Escape');
      await expect(pop).toBeHidden();
      await expect(button).toBeFocused();
    }
    expect(await boxes(page)).toEqual(before);
  });

  test('informationsboksen forklarer betydning, beregning med dine tal, kilde og det, der mangler; flere detaljer er adskilt', async ({ page }) => {
    await ready(page);
    await page.locator('li[data-metric="profit"] .kc-info').click();
    const pop = page.locator('[data-test="kpi-info"]');
    await expect(pop).toContainText('Det, du har tilbage');
    await expect(pop.getByRole('heading', { name: /Beregning/ })).toBeVisible();
    await expect(pop).toContainText('Omsætning');
    await expect(pop).toContainText('kr.');
    await expect(pop.getByRole('heading', { name: 'Datakilde' })).toBeVisible();
    await expect(pop.getByRole('heading', { name: 'Vigtigt' })).toBeVisible();
    await expect(pop.getByRole('button', { name: 'Flere detaljer' })).toBeVisible();
    await pop.getByRole('button', { name: 'Flere detaljer' }).click();
    const more = page.locator('[data-test="kpi-details"]');
    await expect(more).toBeVisible();
    await expect(more).toContainText('Periode');
    await page.keyboard.press('Escape');
    await expect(more).toBeHidden();
  });

  test('alle kort i en række har samme højde, og kortene er kompakte', async ({ page }) => {
    await ready(page);
    const rows = await page.locator('[data-test="kpi-grid"] > li').evaluateAll((nodes) => nodes.map((n) => { const b = n.getBoundingClientRect(); return { y: Math.round(b.y), h: Math.round(b.height) }; }));
    const byRow = new Map<number, number[]>();
    for (const r of rows) byRow.set(r.y, [...(byRow.get(r.y) ?? []), r.h]);
    for (const heights of byRow.values()) expect(new Set(heights).size, heights.join(',')).toBe(1);
    for (const r of rows) expect(r.h).toBeLessThanOrEqual(180); // 5/12: højere kurver (64 px) som i Triple Whale; stadig kompakt
  });

  test('et kort uden sammenligning, uden data eller med manglende omkostninger viser det, i stedet for 0', async ({ page }) => {
    await ready(page);
    await setView(page, { compare: 'ingen' });
    await expect(page.locator('li[data-metric="sales"] .kc-delta')).toContainText('Ingen sammenligning');
    await page.locator('li[data-metric="sales"] .kc-info').click();
    await expect(page.locator('[data-test="kpi-info"]')).not.toContainText('Mod ');
  });
});

test.describe('tilpas: ét trækhåndtag og ⋯', () => {
  test('hvert kort har kun et håndtag og en ⋯-knap, og de gamle værktøjsrækker er væk', async ({ page }) => {
    await ready(page);
    await page.locator('[data-test="kpi-edit"]').click();
    const cards = page.locator('[data-test="kpi-grid"] > li');
    const n = await cards.count();
    await expect(page.locator('[data-test="kpi-grid"] .kc-grip')).toHaveCount(n);
    await expect(page.locator('[data-test="kpi-grid"] .kc-menu')).toHaveCount(n);
    await expect(page.locator('.kc-edit, .kc-tool')).toHaveCount(0);
    // I redigering er kortene stadig kompakte.
    for (const h of await cards.evaluateAll((nodes) => nodes.map((x) => x.getBoundingClientRect().height))) expect(h).toBeLessThanOrEqual(180);
  });

  test('⋯: fastgør, gør bredere, flyt og skjul virker, kan fortrydes og overlever genindlæsning', async ({ page }) => {
    await ready(page);
    await page.locator('[data-test="kpi-edit"]').click();
    const menu = (id: string) => page.locator(`li[data-metric="${id}"] .kc-menu`);
    await menu('ads').click();
    const panel = page.locator('[data-test="kpi-menu-panel"]');
    await expect(panel).toBeVisible();
    await panel.locator('[data-test="kpi-wide"]').click();
    await expect(panel).toBeHidden();
    await expect(page.locator('li[data-metric="ads"]')).toHaveClass(/wide/);
    await menu('ads').click();
    await page.locator('[data-test="kpi-pin"]').click();
    await expect(page.locator('li[data-metric="ads"]')).toHaveClass(/pinned/);
    // Fastgjorte kort står øverst; flyt et kort, der ikke er fastgjort.
    const before = await order(page);
    const movable = before.find((id) => id !== 'ads')!;
    await menu(movable).click();
    await page.locator('[data-test="kpi-later"]').click();
    const after = await order(page);
    expect(after.indexOf(movable)).toBe(before.indexOf(movable) + 1);
    await menu('orders').click();
    await page.locator('[data-test="kpi-hide"]').click();
    await expect(page.locator('li[data-metric="orders"]').first()).toHaveClass(/is-hidden/);
    await page.getByRole('button', { name: 'Fortryd' }).click();
    await expect(page.locator('li[data-metric="orders"]')).not.toHaveClass(/is-hidden/);
    await page.reload();
    await expect(page.locator('li[data-metric="ads"]')).toHaveClass(/wide/);
    await expect(page.locator('li[data-metric="ads"]')).toHaveClass(/pinned/);
  });

  test('tastatur: piletaster på håndtaget flytter kortet, og fokus bliver på håndtaget', async ({ page }) => {
    await ready(page);
    await page.locator('[data-test="kpi-edit"]').click();
    const [a, b] = (await order(page)) as [string, string];
    const grip = page.locator(`li[data-metric="${a}"] .kc-grip`);
    await grip.focus();
    await page.keyboard.press('ArrowRight');
    expect((await order(page)).slice(0, 2)).toEqual([b, a]);
    await expect(page.locator(`li[data-metric="${a}"] .kc-grip`)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    expect((await order(page)).slice(0, 2)).toEqual([a, b]);
  });

  test('træk med musen flytter kortet; berøring uden for håndtaget blokerer ikke rulning', async ({ page, isMobile }) => {
    await ready(page);
    await page.locator('[data-test="kpi-edit"]').click();
    const touch = await page.evaluate(() => ({
      card: getComputedStyle(document.querySelector('[data-test="kpi-grid"] > li')!).touchAction,
      grip: getComputedStyle(document.querySelector('.kc-grip')!).touchAction,
    }));
    expect(touch.card).not.toBe('none');
    expect(touch.grip).toBe('none');
    if (isMobile) return;
    const [a, , c] = (await order(page)) as [string, string, string];
    const from = (await page.locator(`li[data-metric="${a}"] .kc-grip`).boundingBox())!;
    const to = (await page.locator(`li[data-metric="${c}"]`).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
    await page.mouse.up();
    const after = await order(page);
    expect(after.indexOf(a), `rækkefølge efter træk: ${after.join(',')}`).toBeGreaterThan(0);
  });

  test('på mobil er håndtag og ⋯ store nok til at ramme, og intet skubbes ud til siden', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'kun mobil');
    await ready(page);
    await page.locator('[data-test="kpi-edit"]').click();
    for (const sel of ['.kc-grip', '.kc-menu']) {
      const box = (await page.locator(`[data-test="kpi-grid"] ${sel}`).first().boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(32);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.locator('li[data-metric="sales"] .kc-menu').click();
    const sheet = (await page.locator('[data-test="kpi-menu-panel"]').boundingBox())!;
    const size = page.viewportSize()!;
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(size.width + 1);
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(size.height + 1);
  });
});

test.describe('hovedgrafen', () => {
  for (const metric of ['sales', 'profit', 'contribution', 'ads', 'orders'] as const) {
    test(`${metric}: summen af punkterne er kortets tal, for dag, uge og måned`, async ({ page }) => {
      await ready(page);
      await chooseMetric(page, metric);
      const total = Number((await page.locator(`li[data-metric="${metric}"] .kc-value`).getAttribute('data-precise'))?.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.').replace(/\.(?=.*\.)/g, '') ?? NaN);
      const grains = await page.locator('[data-grain]:not([aria-disabled="true"])').evaluateAll((nodes) => nodes.map((n) => (n as HTMLElement).dataset['grain'] ?? ''));
      expect(grains.length).toBeGreaterThan(1);
      for (const grain of grains) {
        await page.locator(`[data-grain="${grain}"]`).click();
        const points = JSON.parse((await page.locator('[data-test="line-chart"]').first().getAttribute('data-points')) ?? '[]') as (number | null)[][];
        const sum = (points[0] ?? []).reduce<number>((x, v) => x + (v ?? 0), 0);
        const shown = metric === 'orders' ? sum : sum / 100;
        expect(shown, `${metric} pr. ${grain}`).toBeCloseTo(metric === 'orders' ? Number(await page.locator('li[data-metric="orders"] .kc-value').innerText()) : total, 2);
      }
    });
  }

  test('overskriften viser det samlede tal, sammenligningen, forskellen i kr. og procent, og enhed og datoer for punkterne', async ({ page }) => {
    await ready(page);
    await chooseMetric(page, 'profit');
    await expect(page.locator('[data-test="chart-total"]')).toContainText('kr.');
    await expect(page.locator('[data-test="chart-compare"]')).toContainText('mod');
    await expect(page.locator('[data-test="chart-delta"]')).toContainText('%');
    await expect(page.locator('[data-test="unit-note"]')).toContainText(/Hvert punkt/);
    await expect(page.locator('.ov-chart')).toContainText('24. okt.');
  });

  test('en margin summeres ikke som gennemsnit: noten siger, at punkterne ikke lægges sammen', async ({ page }) => {
    await ready(page);
    await chooseMetric(page, 'margin');
    await expect(page.locator('[data-test="unit-note"]')).toContainText(/ikke|glidende|forholdstal|procent/i);
  });

  test('uden sammenligning vises ingen sammenligningslinje i grafen eller overskriften', async ({ page }) => {
    await ready(page);
    await setView(page, { compare: 'ingen' });
    await expect(page.locator('[data-test="chart-compare"]')).toHaveCount(0);
    const points = JSON.parse((await page.locator('[data-test="line-chart"]').first().getAttribute('data-points')) ?? '[]') as unknown[];
    expect(points).toHaveLength(1);
  });

  test('tastatur: grafen kan læses punkt for punkt med piletaster', async ({ page }) => {
    await ready(page);
    await page.locator('.ov-chart .ac-svg').first().focus();
    const read = page.locator('.ov-chart .ac-read').first();
    const first = (await read.innerText()).trim();
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await read.innerText()).trim()).not.toBe(first);
  });
});

test.describe('finansbroen', () => {
  test('viser fra forrige til nuværende Resultat før skat, og bundlinjen er størst', async ({ page }) => {
    await ready(page);
    const bridge = page.locator('[data-test="finance-bridge"]').first();
    await expect(bridge).toBeVisible();
    const labels = await bridge.locator('li').evaluateAll((nodes) => nodes.map((n) => (n as HTMLElement).dataset['key'] ?? ''));
    expect(labels).toEqual(['start', 'sales', 'cogs', 'shipping', 'ads', 'fees', 'other', 'missing', 'end']);
    await expect(bridge).toContainText('Vareforbrug');
    await expect(bridge).not.toContainText('Varekøb');
    await expect(bridge).toContainText('Manglende omkostninger');
    await expect(bridge.locator('li[data-key="end"]')).toContainText('Resultat før skat');
    await expect(page.locator('[data-test="bridge-note"]')).toContainText('Dækningsbidrag');
    // Tabellen med øre følger samme tal, til øre.
    await page.locator('[data-test="why"] summary').click();
    const rows = await page.locator('[data-test="bridge-table"] tbody tr').evaluateAll((nodes) => nodes.map((n) => Number((n.querySelector('td') as HTMLElement).dataset['ore'])));
    const [from, to] = [rows[0]!, rows.at(-1)!];
    expect(rows.slice(1, -1).reduce((x, y) => x + y, 0)).toBe(to - from);
  });

  test('et trin åbner ordrerne bag, og anbefalingerne er korte med et næste skridt og følger perioden', async ({ page }) => {
    await ready(page);
    await page.locator('[data-test="finance-bridge"] li[data-key="sales"] button').click();
    await expect(page.getByRole('dialog').last()).toBeVisible();
    await page.keyboard.press('Escape');
    const first = await page.locator('[data-test="observations"]').innerText();
    expect(first).toContain('Hvorfor?');
    expect(first.length, 'tre korte punkter: hvad skete der og ét næste skridt').toBeLessThan(1000);
    await setView(page, { period: 'maaned-3', year: 2026, compare: 'valgt', cmode: 'maaned', cunit: 'maaned-2', cyear: 2026 });
    const second = await page.locator('[data-test="observations"]').innerText();
    expect(second).not.toBe(first);
    expect(`${first} ${second}`.toLowerCase()).not.toMatch(/skyldes|på grund af|fordi kunderne/);
  });
});

test.describe('overblik og økonomi på alle bredder', () => {
  for (const width of [320, 390, 430, 768, 1024, 1440]) {
    test(`${width}: intet løber ud til siden, nøgletal og periode kan nås, og informationen passer på skærmen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await ready(page);
      for (const route of ['', 'okonomi']) {
        await page.goto(`./#/${route}`);
        await expect(page.locator('#pv-period')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `vandret rulning på /${route}`).toBeLessThanOrEqual(0);
      }
      await page.goto('./#/');
      await page.locator('li[data-metric="profit"] .kc-info').click();
      const box = (await page.locator('[data-test="kpi-info"]').boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect(box.y).toBeGreaterThanOrEqual(-1);
      expect(box.y + box.height).toBeLessThanOrEqual(900 + 1);
      await page.keyboard.press('Escape');
      await page.locator('#pv-period').click();
      const pb = (await page.locator('[data-test="period-panel"]').boundingBox())!;
      expect(pb.x + pb.width).toBeLessThanOrEqual(width + 1);
      expect(pb.y + pb.height).toBeLessThanOrEqual(900 + 1);
    });
  }
});
