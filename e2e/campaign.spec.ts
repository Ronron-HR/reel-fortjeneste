/** Kampagnen: opsætningen om én afholdt periode, forskellen, der kan åbnes, og trådene i Studio-designet. */
import { expect, test as base, type Page } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';

// Enhver konsolfejl, advarsel, sidefejl eller fejlet forespørgsel fælder testen.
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

const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth), page.url()).toBeLessThanOrEqual(0);
const step = (page: Page) => page.locator('[data-test="campaign-step"]');
const heading = (page: Page) => step(page).getByRole('heading', { level: 2 });
const approve = (page: Page) => page.getByRole('button', { name: 'Godkend perioderne' });

/** Etiketterne oven på trådene må ikke ligge oven i hinanden eller uden for figuren. */
async function labelsApart(page: Page, figure: string) {
  const found = await page.locator(`${figure} .s-tag`).evaluateAll((nodes) => nodes.map((node) => {
    const own = [...node.children].map((c) => {
      const range = document.createRange();
      range.selectNodeContents(c);
      return range.getBoundingClientRect();
    }).filter((r) => r.width > 0);
    return {
      text: node.textContent ?? '', left: Math.min(...own.map((r) => r.left)), right: Math.max(...own.map((r) => r.right)),
      top: Math.min(...own.map((r) => r.top)), bottom: Math.max(...own.map((r) => r.bottom)),
    };
  }));
  expect(found.length, figure).toBeGreaterThan(2);
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const [i, a] of found.entries()) {
    expect(a.left, `${figure}: ${a.text} til venstre`).toBeGreaterThanOrEqual(-1);
    expect(a.right, `${figure}: ${a.text} til højre`).toBeLessThanOrEqual(width + 1);
    for (const b of found.slice(i + 1)) {
      const overlap = a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
      expect(overlap, `${figure} ved ${width} px: "${a.text}" ligger oven i "${b.text}"`).toBe(false);
    }
  }
}

const ore = (text: string) => Number(text.replace('−', '-').replace(/[^0-9-]/g, ''));

test('de tre trin: vælg perioden, se hullerne, tryk på forskellen', async ({ page }) => {
  await page.goto('./#/kampagne');
  await expect(heading(page)).toHaveText('Hvilken periode vil du undersøge?');
  const dates = page.locator('[data-test="campaign-dates"] dd');
  await expect(dates).toHaveText(['16. nov. til 22. nov. 2026', '17. nov. til 23. nov. 2025']);
  await page.getByRole('button', { name: /Se forskellen/ }).click();
  await expect(approve(page)).toBeFocused();
  await expect(heading(page)).toHaveText('Hvilken periode vil du undersøge?');
  await expect(page.getByRole('radio', { name: /Black Week/ })).toBeDisabled();
  await expect(step(page).locator('li.closed')).toContainText('Ikke begyndt');
  await expect(step(page).locator('li.closed')).toContainText('23. nov. til 30. nov. 2026 mod 24. nov. til 1. dec. 2025');
  await noHorizontalScroll(page);

  await approve(page).click();
  await expect(heading(page)).toHaveText('Udfyld hullerne');
  await expect(heading(page)).toBeFocused();
  await expect(page.locator('[data-test="gaps-now"]')).toContainText('350,00 kr. salg er ikke regnet med');
  await expect(page.getByRole('link', { name: /Udfyld kostprisen på #1071/ })).toBeVisible();
  await expect(page.locator('[data-test="gaps-before"]')).toContainText('Ingen omkostninger mangler.');
  await noHorizontalScroll(page);

  await page.getByRole('button', { name: 'Vis forskellen' }).click();
  await expect(page.locator('[data-test="campaign-answer"]')).toHaveText('Nej. Fortjenesten var 842,02 kr. lavere end sidste år.');
  await expect(page.locator('[data-test="campaign-profit"] .s-now')).toHaveText('1.139,12 kr.');
  await expect(page.locator('[data-test="campaign-profit"]')).toContainText('Sidste år 1.981,14 kr.');
  const open = page.getByRole('button', { name: /Se, hvor forskellen på 1\.032,02\skr\. blev af/ });
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.s-gap-table')).toHaveCount(0);

  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  // Trådene er fjernet fra appen: forskellen vises som tabel med poster, der kan åbnes.
  await expect(page.locator('.s-bridge')).toHaveCount(0);
  const amounts = await page.locator('.s-gap-table tbody td').evaluateAll((cells) => cells.map((c) => Number(c.getAttribute('data-ore'))));
  const [before, ...rest] = amounts;
  const now = rest.pop()!;
  expect([before, now]).toEqual([206114, 121912]);
  expect(rest.reduce((a, v) => a + v, before!)).toBe(now);
  // Det viste beløb er det samme som det, der regnes med.
  const shown = await page.locator('.s-gap-table tbody td').allTextContents();
  expect(shown.map(ore)).toEqual(amounts);
  await expect(page.locator('[data-test="campaign-gap-total"]')).toHaveText('1.032,02 kr.');
  await noHorizontalScroll(page);

  await page.getByRole('button', { name: /^Forklar højere varekøb/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Højere varekøb' });
  await expect(dialog).toContainText('I år: Varekøb, post for post');
  await expect(dialog).toContainText('Sidste år: Varekøb, post for post');
  await expect(dialog.locator('.sum-total').first()).toContainText('2.134,00 kr.');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // En post i tabellen åbner regnestykket.
  await page.locator('.s-gap-table tr[data-key="ads"] button').click();
  await expect(page.getByRole('dialog', { name: 'Højere annonceudgift' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Valget huskes, og perioden kan skiftes.
  await page.reload();
  await expect(page.locator('[data-test="campaign-answer"]')).toBeVisible();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await page.goto('./#/kampagne');
  await page.reload();
  await expect(heading(page)).toHaveText('Gav perioden mere fortjeneste end sidste år?');
  await page.getByRole('button', { name: 'Skift periode' }).click();
  await expect(heading(page)).toHaveText('Hvilken periode vil du undersøge?');
});

test('egen periode: datoerne for begge år vises, og uden data kan den ikke godkendes', async ({ page }) => {
  await page.goto('./#/kampagne');
  await page.getByRole('radio', { name: 'Egen periode' }).check();
  await page.getByLabel('Fra', { exact: true }).fill('2026-11-02');
  await page.getByLabel('Til', { exact: true }).fill('2026-11-08');
  await expect(page.locator('[data-test="campaign-dates"] dd')).toHaveText(['2. nov. til 8. nov. 2026', '2. nov. til 8. nov. 2025']);
  await page.getByLabel('Fra', { exact: true }).fill('2026-09-24');
  await expect(step(page).getByRole('alert')).toHaveText('Data dækker ikke hele perioden i begge år.');
  await expect(approve(page)).toBeDisabled();
  await page.getByLabel('Fra', { exact: true }).fill('2026-11-09');
  await expect(step(page).getByRole('alert')).toContainText('Vælg en fra-dato før');
  await page.getByLabel('Fra', { exact: true }).fill('2026-11-02');
  await approve(page).click();
  await page.getByRole('button', { name: 'Vis forskellen' }).click();
  // Facitugen: 119,00 mod 655,33 kr.
  await expect(page.locator('[data-test="campaign-profit"] .s-now')).toHaveText('119,00 kr.');
  await expect(page.locator('[data-test="campaign-profit"]')).toContainText('Sidste år 655,33 kr.');
  await page.reload();
  await expect(page.locator('[data-test="campaign-profit"] .s-now')).toHaveText('119,00 kr.');
});

test('udfylder man hullet, flytter forskellen sig og mærkes som simuleret', async ({ page }) => {
  await page.goto('./#/kampagne?trin=2');
  await page.getByRole('link', { name: /Udfyld kostprisen på #1071/ }).click();
  const input = page.getByRole('textbox', { name: 'Tilføj kostpris, Sweatshirt' });
  await input.fill('160');
  await input.press('Enter');
  await page.goto('./#/kampagne?trin=3&vis=forskel');
  await expect(page.locator('[data-test="campaign-answer"]')).toContainText('Simuleret');
  await expect(page.locator('.s-gap-table tr[data-key="heldOut"]')).toHaveCount(0);
});

test('forsiden og kampagnen: trådenes etiketter ligger frit, og intet ruller vandret', async ({ page, isMobile }) => {
  test.skip(isMobile, 'bredderne sættes her; mobil dækkes af 320-640 px');
  // Otte bredder gange to sider.
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390, 640, 760, 1024, 1180, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [hash, figures] of [['', ['.s-flow', '.s-bridge', '.s-weave']], ['#/kampagne?trin=3&vis=forskel', []]] as const) {
      await page.goto(`./${hash}`);
      await page.reload();
      for (const figure of figures) {
        await expect(page.locator(`${figure} .s-tag`).first()).toBeAttached();
        await labelsApart(page, figure);
      }
      await noHorizontalScroll(page);
    }
  }
});

test('forsiden: løftet, kampagnen mod sidste år og animationen, der kan sættes på pause', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Se, hvad din webshop tjener, og hvorfor det ændrer sig.');
  await expect(page.locator('.s-lead')).toContainText('Start med din seneste kampagne');
  await expect(page.locator('[data-test="front-campaign"]')).toContainText('16. nov. til 22. nov. 2026 mod 17. nov. til 23. nov. 2025');
  await expect(page.locator('.s-readline')).toContainText('Forskel −842,02 kr.');
  const slider = page.getByRole('slider', { name: 'Vælg dag' });
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.s-readline')).toContainText('Efter dag 6');
  const motion = page.getByRole('button', { name: /animationen/ }).first();
  await expect(motion).toHaveText('Sæt animationen på pause');
  await motion.click();
  await expect(motion).toHaveText('Afspil animationen');
  // Ingen priser, anmeldelser eller løfter, der ikke er besluttet.
  expect(await page.locator('main').innerText()).not.toMatch(/gratis|USD|\/ md|anmeldelse/i);
  await page.getByRole('link', { name: 'Undersøg en kampagne' }).click();
  await expect(heading(page)).toHaveText('Hvilken periode vil du undersøge?');
});

test('reduceret bevægelse: animationen står stille fra start', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'Afspil animationen' }).first()).toBeVisible();
});
