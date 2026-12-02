/** "Tilpas nøgletal": redigering, træk med mus, finger og tastatur, panel, forslag, fortryd og kurver. */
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

const STANDARD = ['Reel fortjeneste', 'Profitmargin', 'Salg uden moms', 'Udgifter i alt'];
const EXTRA = ['Salg pr. annoncekrone (MER)', 'Grænse for annoncer (break-even)', 'Efter varekøb (CM1)',
  'Efter fragt, gebyrer og pakning (CM2)', 'Efter annoncer (CM3)', 'Gennemsnitlig ordre', 'Fortjeneste pr. ordre'];

const labels = (page: Page) => page.locator('.kpi dt');
const card = (page: Page, key: string) => page.locator(`.kpi[data-metric="${key}"]`);
const edit = (page: Page) => page.getByRole('button', { name: 'Tilpas nøgletal' }).click();
const done = (page: Page) => page.getByRole('button', { name: 'Færdig' }).click();
const panel = (page: Page) => page.getByRole('dialog', { name: 'Tilføj nøgletal' });
const toast = (page: Page) => page.locator('.toast p');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

/** Midten af et kort, rullet ind midt på skærmen. */
async function centre(page: Page, key: string) {
  await card(page, key).evaluate((n) => n.scrollIntoView({ block: 'center' }));
  const box = (await card(page, key).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('knappen står ved rundturen; kortene får greb og kryds, og "Færdig" lukker redigeringen', async ({ page }) => {
  await page.goto('./#/noegletal?periode=30');
  await expect(page.locator('.heading .actions > *')).toHaveText(['Vis rundtur', 'Tilpas nøgletal', 'Vis regneeksempel']);
  await expect(page.locator('.kpi-grip, .kpi-remove, .add-card')).toHaveCount(0);
  await edit(page);
  await expect(page.locator('.kpi-grip')).toHaveCount(4);
  await expect(page.locator('.kpi-grip svg')).toHaveCount(4);
  await expect(page.locator('.kpi-remove')).toHaveCount(4);
  await expect(page.locator('.cards > :last-child')).toHaveText(/Tilføj nøgletal/);
  await expect(page.locator('.edit-help')).toContainText('Gemmes kun i denne browser i demoen');
  // Pilene er kun til tastaturet: de fylder intet, før kortets knapper får fokus.
  const arrows = card(page, 'margin').locator('.kpi-moves');
  expect((await arrows.boundingBox())!.width).toBeLessThanOrEqual(1);
  await button(page, 'Træk Profitmargin').focus();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Flyt Profitmargin op')).toBeFocused();
  expect((await arrows.boundingBox())!.width).toBeGreaterThan(40);
  await page.keyboard.press('Enter');
  await expect(labels(page).first()).toHaveText('Profitmargin');
  await expect(button(page, 'Flyt Profitmargin ned')).toBeFocused();
  await noHorizontalScroll(page);
  await done(page);
  await expect(page.locator('.kpi-grip, .kpi-remove, .add-card')).toHaveCount(0);
  await page.reload();
  await expect(labels(page)).toHaveText(['Profitmargin', 'Reel fortjeneste', 'Salg uden moms', 'Udgifter i alt']);
});

test('træk med mus flytter et kort, og pladsen huskes efter genindlæsning', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mus findes kun på computer');
  await page.goto('./#/noegletal?periode=30');
  await edit(page);
  const from = await centre(page, 'profit');
  const to = await centre(page, 'sales');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await page.waitForTimeout(250);
  await page.mouse.up();
  const moved = ['Profitmargin', 'Salg uden moms', 'Reel fortjeneste', 'Udgifter i alt'];
  await expect(labels(page)).toHaveText(moved);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(labels(page)).toHaveText(moved);
});

test('med fingeren ruller en strygning siden, mens et langt tryk tager kortet', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'berøring findes kun på mobil');
  await page.goto('./#/noegletal?periode=30');
  await edit(page);
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: { x: number; y: number }) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
  let from = await centre(page, 'sales');
  const top = await page.evaluate(() => window.scrollY);
  await touch('touchStart', from);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', { x: from.x, y: from.y - i * 25 });
    await page.waitForTimeout(16);
  }
  await touch('touchEnd');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(top);
  await expect(labels(page)).toHaveText(STANDARD);
  await page.waitForTimeout(500);

  from = await centre(page, 'profit');
  const box = (await card(page, 'margin').boundingBox())!;
  const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await touch('touchStart', from);
  await page.waitForTimeout(500);
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12 });
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(250);
  await touch('touchEnd');
  const moved = ['Profitmargin', 'Reel fortjeneste', 'Salg uden moms', 'Udgifter i alt'];
  await expect(labels(page)).toHaveText(moved);
  await page.reload();
  await expect(labels(page)).toHaveText(moved);
});

test('træk med tastaturet: mellemrum, piletast og mellemrum; Escape fortryder, og skærmlæseren får besked på dansk', async ({ page }) => {
  await page.goto('./#/noegletal?periode=30');
  await edit(page);
  const grip = button(page, 'Træk Reel fortjeneste');
  await expect(grip).toHaveAttribute('aria-roledescription', 'flytbart kort');
  const described = (await grip.getAttribute('aria-describedby'))!;
  await expect(page.locator(`[id="${described}"]`)).toContainText('Tryk mellemrum for at tage kortet');
  const moveRight = async (end: 'Space' | 'Escape') => {
    await button(page, 'Træk Reel fortjeneste').focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(250);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(350);
    await page.keyboard.press(end);
  };
  await moveRight('Escape');
  await expect(labels(page)).toHaveText(STANDARD);
  await expect(button(page, 'Træk Reel fortjeneste')).toBeFocused();
  await moveRight('Space');
  const moved = ['Profitmargin', 'Reel fortjeneste', 'Salg uden moms', 'Udgifter i alt'];
  await expect(labels(page)).toHaveText(moved);
  await expect(button(page, 'Træk Reel fortjeneste')).toBeFocused();
  await expect(page.locator('.key-figures [aria-live]').first()).toHaveText('Reel fortjeneste er nu nummer 2 af 4');
  await page.reload();
  await expect(labels(page)).toHaveText(moved);
});

test('panelet viser alle nøgletal i grupper med forklaring, tal og kontakt, og kan søges i', async ({ page, isMobile }) => {
  await page.goto('./#/noegletal?periode=facit');
  await edit(page);
  await button(page, 'Tilføj nøgletal').click();
  const dialog = panel(page);
  await expect(dialog.locator('h3')).toHaveText(['Fortjeneste', 'Salg', 'Annoncer', 'Ordrer']);
  await expect(dialog.locator('li')).toHaveCount(11);
  await expect(dialog.getByRole('switch', { checked: true })).toHaveCount(4);
  // På mobil kommer panelet fra bunden, på computer fra siden.
  const box = (await dialog.boundingBox())!;
  const screen = page.viewportSize()!;
  expect(Math.round(box.x + box.width)).toBe(screen.width);
  if (isMobile) expect([Math.round(box.x), Math.round(box.y + box.height) >= screen.height - 1]).toEqual([0, true]);
  else expect([Math.round(box.y), box.x > screen.width / 2]).toEqual([0, true]);

  for (const name of EXTRA) await dialog.getByRole('switch', { name, exact: true }).check();
  for (const li of await dialog.locator('li').all()) {
    await expect(li.locator('.metric-text > small')).not.toBeEmpty();
    await expect(li.locator('.metric-value')).not.toBeEmpty();
  }
  const shown: [string, string][] = [['mer', '5,20'], ['breakeven', '2,23'], ['cm1', '543,00 kr.'], ['cm2', '349,00 kr.'],
    ['cm3', '199,00 kr.'], ['aov', '260,00 kr.'], ['perorder', '66,33 kr.']];
  for (const [key, value] of shown) await expect(dialog.locator(`li[data-key="${key}"] .metric-value`)).toHaveText(value);

  const search = dialog.getByRole('searchbox', { name: 'Søg i nøgletal' });
  await search.fill('annoncekrone');
  await expect(dialog.locator('li:visible')).toHaveCount(2);
  await expect(dialog.locator('h3:visible')).toHaveText(['Annoncer']);
  await search.fill('findes ikke');
  await expect(dialog.getByText('Ingen nøgletal matcher søgningen.')).toBeVisible();
  await search.fill('');
  await noHorizontalScroll(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button(page, 'Tilføj nøgletal')).toBeFocused();
  await done(page);
  await expect(labels(page)).toHaveText([...STANDARD, ...EXTRA]);
  for (const [key, value] of shown) await expect(card(page, key).locator('dd.value')).toHaveText(value);
  await expect(page.locator('.kpi .how button', { hasText: 'Forklar tallet' })).toHaveCount(11);
  await card(page, 'cm2').locator('.how button').click();
  await expect(page.getByRole('dialog')).toContainText('dækningsbidrag 2');
});

test('færdige forslag sætter et helt sæt, og valget huskes', async ({ page }) => {
  await page.goto('./#/noegletal?periode=30');
  await edit(page);
  await button(page, 'Tilføj nøgletal').click();
  const preset = (name: string) => panel(page).getByRole('button', { name, exact: true });
  await expect(preset('Standard')).toHaveAttribute('aria-pressed', 'true');
  await preset('Fokus på annoncer').click();
  const ads = ['Reel fortjeneste', 'Salg pr. annoncekrone (MER)', 'Grænse for annoncer (break-even)', 'Efter annoncer (CM3)'];
  await expect(labels(page)).toHaveText(ads);
  await expect(preset('Fokus på annoncer')).toHaveAttribute('aria-pressed', 'true');
  await expect(panel(page).getByRole('switch', { checked: true })).toHaveCount(4);
  await preset('Fokus på ordrer').click();
  const orders = ['Reel fortjeneste', 'Salg uden moms', 'Gennemsnitlig ordre', 'Fortjeneste pr. ordre'];
  await expect(labels(page)).toHaveText(orders);
  await page.reload();
  await expect(labels(page)).toHaveText(orders);
  await edit(page);
  await button(page, 'Tilføj nøgletal').click();
  await preset('Standard').click();
  await expect(labels(page)).toHaveText(STANDARD);
  await page.reload();
  await expect(labels(page)).toHaveText(STANDARD);
});

test('fortryd: "Kort fjernet" står i 5 sekunder og sætter kortet tilbage på sin plads', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-28T10:00:00Z') });
  await page.goto('./#/noegletal?periode=30');
  await edit(page);
  // Uret står stille, så kun testen flytter tiden; netforsinkelse tæller ikke med i de 5 sekunder.
  await page.clock.pauseAt(new Date('2026-11-28T11:00:00Z'));
  await button(page, 'Fjern Profitmargin').click();
  await expect(toast(page)).toHaveText('Kort fjernet · Fortryd');
  await expect(labels(page)).toHaveCount(3);
  await page.clock.runFor(4000);
  await button(page, 'Fortryd').click();
  await expect(labels(page)).toHaveText(STANDARD);
  await expect(toast(page)).toHaveCount(0);

  // Fra panelets kontakt: "Fortryd" står i panelet.
  await button(page, 'Tilføj nøgletal').click();
  await panel(page).getByRole('switch', { name: 'Salg uden moms', exact: true }).uncheck();
  await expect(panel(page).locator('.toast p')).toHaveText('Kort fjernet · Fortryd');
  await panel(page).getByRole('button', { name: 'Fortryd' }).click();
  await expect(panel(page).getByRole('switch', { name: 'Salg uden moms', exact: true })).toBeChecked();
  await expect(labels(page)).toHaveText(STANDARD);
  await page.keyboard.press('Escape');

  // Med tastaturet går fokus til "Fortryd", og den bliver stående, mens den har fokus.
  await button(page, 'Fjern Udgifter i alt').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Fortryd')).toBeFocused();
  await page.clock.runFor(8000);
  await expect(toast(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await page.clock.runFor(5100);
  await expect(toast(page)).toHaveCount(0);

  await button(page, 'Fjern Profitmargin').click();
  await page.clock.runFor(4900);
  await expect(toast(page)).toBeVisible();
  await page.clock.runFor(200);
  await expect(toast(page)).toHaveCount(0);
  await page.reload();
  await expect(labels(page)).toHaveText(['Reel fortjeneste', 'Salg uden moms']);
});

test('alle kort har samme kurve og højde; en dag uden tal er et hul, ikke 0', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('reel-fortjeneste:noegletal', JSON.stringify(
    ['profit', 'margin', 'sales', 'expenses', 'mer', 'breakeven', 'cm1', 'cm2', 'cm3', 'aov', 'perorder'])));
  await page.goto('./#/noegletal?periode=30');
  await expect(page.locator('.kpi .spark canvas')).toHaveCount(11);
  const heights = await page.locator('.kpi').evaluateAll((nodes) => nodes.map((n) => Math.round(n.getBoundingClientRect().height)));
  expect(new Set(heights).size, heights.join(',')).toBe(1);

  const data = (await (await page.request.get('data.json')).json()) as Dataset;
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 9, 24 + i)).toISOString().slice(0, 10));
  const without = (has: (day: string) => boolean) => String(days.filter((d) => !has(d)).length);
  const sold = (day: string) => data.orders.some((o) => o.date === day);
  const advertised = (day: string) => data.adSpend.some((a) => a.date === day && a.ore > 0);
  const gaps = (key: string) => card(page, key).locator('.spark').getAttribute('data-gaps');
  expect(Number(without(sold))).toBeGreaterThan(0);
  expect(await gaps('aov')).toBe(without(sold));
  expect(await gaps('perorder')).toBe(without(sold));
  expect(await gaps('mer')).toBe(without((d) => sold(d) && advertised(d)));
  expect(await gaps('margin')).toBe(without(sold));
  expect(await gaps('cm3')).toBe('0');
  await noHorizontalScroll(page);
});

test('gemte valg fra den forrige version virker stadig', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reel-fortjeneste:noegletal', JSON.stringify(['cm3', 'sales', 'findes-ikke', 'sales']));
    localStorage.setItem('reel-fortjeneste:tilstand', JSON.stringify('avanceret'));
  });
  await page.goto('./#/noegletal?periode=30');
  await expect(labels(page)).toHaveText(['Efter annoncer (CM3)', 'Salg uden moms']);
  await edit(page);
  await button(page, 'Fjern Efter annoncer (CM3)').click();
  await button(page, 'Fjern Salg uden moms').click();
  await done(page);
  await expect(page.getByText('Ingen nøgletal valgt')).toBeVisible();
  await page.locator('.key-figures .state').getByRole('button', { name: 'Nulstil' }).click();
  await expect(labels(page)).toHaveText(STANDARD);
});

test('redigeringen overlever, at skærmen skifter bredde, og "Færdig" lukker den også efter genindlæsning', async ({ page }) => {
  await page.goto('./#/noegletal?tilpas=1');
  await expect(button(page, 'Færdig')).toBeVisible();
  await button(page, 'Tilføj nøgletal').click();
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width > 640 ? 500 : 800, height: size.height });
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator('.kpi-grip')).toHaveCount(4);
  await done(page);
  await expect(page).not.toHaveURL(/tilpas/);
  await page.goto('./#/noegletal?periode=30');
  await page.reload();
  await expect(button(page, 'Tilpas nøgletal')).toBeVisible();
  await expect(page.locator('.kpi-grip')).toHaveCount(0);
});

