/** Datasundhed, niveauer og de nye skærme. De forventede beløb er de samme, som enhedstestene holder op mod facit. */
import { expect, test as base, type Page } from '@playwright/test';

// Enhver konsolfejl, sidefejl eller fejlet forespørgsel fælder testen.
const test = base.extend<{ problems: string[] }>({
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
const dialog = (page: Page) => page.getByRole('dialog');

test('datasundhed står øverst på overblikket og forklarer, hvordan fejlen rettes', async ({ page, isMobile }) => {
  await page.goto('./#/noegletal?periode=30');
  const health = page.locator('[data-test="health"]');
  await expect(health.locator('[data-test="health-summary"]')).toHaveText('1 passer ikke, 2 skal tjekkes, 2 i orden');
  const above = async () => (await health.boundingBox())!.y < (await page.locator('.cards').boundingBox())!.y;
  expect(await above()).toBe(true);
  if (isMobile) await health.locator('summary.health-head').click();
  const orders = health.locator('li[data-check="orders"]');
  await expect(orders).toHaveAttribute('data-status', 'wrong');
  await orders.locator('summary').click();
  await expect(orders).toContainText('Sådan retter du det:');
  await expect(orders).toContainText('69 af 70 ordrer stemmer');
  await expect(orders).toContainText('Eksempeldata. Planlagt integration.');
  await noHorizontalScroll(page);
});

test('to niveauer: Enkel viser få tal og en forklaring, og valget huskes', async ({ page }) => {
  await page.goto('./#/noegletal?periode=30');
  await page.getByRole('button', { name: 'Enkel' }).click();
  await expect(page.locator('.chart, .statements, .channels-card')).toHaveCount(0);
  const explanation = page.locator('[data-test="simple-explanation"]');
  await expect(explanation).toContainText('Fortjenesten er 677,51 kr. lavere end perioden 24. sep. til 23. okt. 2026.');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Enkel' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.kpi')).toHaveCount(4);
  await page.getByRole('button', { name: 'Avanceret' }).click();
  await expect(page.locator('.chart')).toHaveCount(1);
  await noHorizontalScroll(page);
});

test('hvert tal kan efterregnes: vandfald, kanaler og en dag i grafen', async ({ page }) => {
  await page.goto('./#/noegletal?periode=30');
  await page.locator('.step-figures > summary').click();
  await page.getByRole('button', { name: 'Forklar varekøb: −7.213,00 kr.' }).click();
  await expect(dialog(page).locator('.sum-total').first()).toContainText('7.213,00 kr.');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Forklar fortjeneste efter annoncer, Meta: 590,80 kr.' }).click();
  await expect(dialog(page)).toContainText('Annoncer dag for dag');
  await page.keyboard.press('Escape');
  await expect(page.locator('.chart canvas[data-drawn="true"]')).toHaveCount(1);
  await page.locator('.chart .plot').focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByRole('heading')).toHaveText('Fortjeneste 22. nov. 2026');
});

test('et nøgletal åbner regnestykket ned til ordrerne', async ({ page }) => {
  await page.goto('./#/noegletal?periode=30');
  await page.getByRole('button', { name: 'Forklar Reel fortjeneste' }).click();
  const parts = dialog(page).locator('.sum-parts');
  await parts.locator('summary').click();
  await expect(parts.locator('.sum-total')).toContainText('5.696,41 kr.');
  await parts.getByRole('link', { name: /^#1056 / }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('#1056');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('sammenligning: samme periode sidste år, til øre, med refusionsstatus', async ({ page }) => {
  await page.goto('./#/sammenligning');
  await expect(page.locator('[data-test="cmp-profit"]')).toContainText('5.696,41 kr.');
  await expect(page.locator('[data-test="cmp-profit"]')).toContainText('B: 6.685,41 kr.');
  await expect(page.locator('[data-test="change-total"]')).toHaveText('−989,00 kr.');
  await expect(page.locator('[data-test="compare-status"]')).toContainText('Ikke på lige vilkår endnu');
  await expect(page.locator('[data-refunds="done"]')).toContainText('Refunderingerne for B er færdige.');
  await page.getByRole('button', { name: /^Forklar reel fortjeneste:/ }).click();
  await expect(dialog(page)).toContainText('Periode B: Reel fortjeneste, post for post');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Byt om' }).click();
  await expect(page.locator('[data-test="change-total"]')).toHaveText('+989,00 kr.');
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Eksportér' }).click();
  expect((await file).suggestedFilename()).toBe('reel-fortjeneste-sammenligning-2025-10-24-2026-10-24.csv');
  await noHorizontalScroll(page);
});

test('sammenligning: det, der ikke er sket, er "Ikke begyndt" og aldrig 0', async ({ page }) => {
  await page.goto('./#/sammenligning');
  await page.getByRole('button', { name: 'Black Week' }).click();
  await expect(page.locator('[data-test="cmp-profit"] .tile-value')).toHaveText('Ikke begyndt');
  await expect(page.locator('[data-test="cmp-profit"]')).toContainText('B: 3.266,77 kr.');
  await expect(page.locator('[data-test="changes"]')).toContainText('Der er intet at sammenligne');
  await page.getByRole('button', { name: 'Året til dato' }).click();
  await expect(page.locator('[data-test="cmp-profit"] .tile-value')).toHaveText('Ingen data');
  await page.goto('./#/sammenligning?valg=egen&a-fra=2026-11-10&a-til=2026-11-01');
  await expect(page.getByRole('alert')).toContainText('Ugyldig periode');
  await page.getByLabel('Startdato').first().fill('2026-11-02');
  await page.getByLabel('Slutdato').first().fill('2026-11-08');
  await page.getByLabel('Startdato').last().fill('2025-11-03');
  await page.getByLabel('Slutdato').last().fill('2025-11-09');
  await page.getByRole('button', { name: 'Anvend sammenligning' }).click();
  await expect(page.locator('[data-test="cmp-profit"]')).toContainText('119,00 kr.');
  await noHorizontalScroll(page);
});

test('annoncer og sporing: eksempeldata, tomme logopladser og kanaler, der summerer', async ({ page }) => {
  await page.goto('./#/kanaler');
  await expect(page.locator('[data-test="tracking-status"]')).toContainText('Sporingen er ikke koblet på');
  await expect(page.locator('[data-test="tracking-status"] .logo-slot')).toHaveText(['Meta', 'Google Ads', 'TikTok', 'Snapchat']);
  await expect(page.locator('main img')).toHaveCount(0);
  await expect(page.locator('[data-test="trk-extra"] .tile-value')).toHaveText('6');
  await expect(page.locator('[data-test="trk-matched"] .tile-value')).toHaveText('91,8 %');
  await expect(page.locator('[data-test="trk-dedupe"] .tile-value')).toHaveText('42');
  await expect(page.locator('[data-test="trk-consent"] .tile-value')).toHaveText('72,5 %');
  await expect(page.locator('[data-test="reach"] li strong')).toHaveText(['70', '49', '43']);
  const channels = page.locator('[data-test="channels-full"]');
  await expect(channels.getByRole('row', { name: /^Meta/ })).toContainText('590,80 kr.');
  await expect(channels.getByRole('row', { name: /^Meta/ })).toContainText('1,21');
  await channels.getByRole('button', { name: 'Salg pr. annoncekrone' }).click();
  await expect(channels.getByRole('row', { name: /^Meta/ })).toContainText('2,94');
  await expect(channels.getByRole('row', { name: /^I alt/ })).toContainText('3.414,00 kr.');
  await page.getByRole('button', { name: /^Forklar dobbelttælling undgået/ }).click();
  await expect(dialog(page)).toContainText('Talt to gange');
  await page.keyboard.press('Escape');
  await noHorizontalScroll(page);
});

test('pris: ingen beløb, kun princippet og et regneeksempel med Black Friday', async ({ page }) => {
  await page.goto('./#/priser');
  await expect(page.locator('[data-test="price-undecided"]')).toContainText('Prisen er ikke besluttet.');
  await expect(page.locator('main')).not.toContainText(/\bkr\b|kr\.|DKK|\/md/);
  await expect(page.locator('#period summary')).toHaveCount(0);
  const orders = page.locator('[data-test="price-orders"]');
  await expect(orders).toHaveText('113');
  await expect(page.locator('[data-test="price-outcome"]')).toContainText('Det er stadig 28 ordrer mere end i den stille måned.');
  await page.getByRole('button', { name: 'Kun travl måned' }).click();
  await expect(orders).toHaveText('150');
  await page.getByRole('button', { name: '2 måneder' }).click();
  await expect(orders).toHaveText('118');
  await expect(page.locator('.month-bars li.used')).toHaveCount(2);
  await page.getByRole('button', { name: /^Forklar ordrer 24\. nov\./ }).click();
  await expect(dialog(page).locator('.sum-total')).toContainText('150');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-test="undecided"] li')).toHaveCount(5);
  await noHorizontalScroll(page);
});

test('opsætning: seks trin uden felter, der samler noget ind, med demobutikkens egne tal', async ({ page }) => {
  await page.goto('./#/opsaetning');
  await expect(page.locator('main input')).toHaveCount(0);
  await expect(page.getByText('Demoen opretter ingen konto, forbinder intet og sender intet.')).toBeVisible();
  const step = page.locator('[data-test="setup-step"] h2');
  for (const title of ['Opret din konto', 'Forbind din Shopify-butik', 'Vi henter din historik', 'Forbind dine annoncer', 'Dine omkostninger']) {
    await expect(step).toHaveText(title);
    await noHorizontalScroll(page);
    await page.locator('.setup-actions .button.primary').click();
  }
  await expect(step).toHaveText('Klar. Her er dit overblik.');
  await expect(step).toBeFocused();
  await page.goto('./#/opsaetning?trin=3');
  await page.reload();
  await expect(page.locator('[data-test="setup-step"]')).toContainText('159 i år og 376 året før');
  await expect(page.locator('[data-test="setup-step"]')).toContainText('Sweatshirt');
  await page.getByRole('navigation', { name: 'Trin i opsætningen' }).getByRole('button', { name: /Omkostninger/ }).click();
  await expect(page).toHaveURL(/trin=5/);
  await expect(page.locator('[data-test="setup-step"]')).toContainText('5,00 kr.');
});

test('ordre: hver linje kan efterregnes, tabsordren får et forslag, og listen siger hvorfor', async ({ page }) => {
  await page.goto('./#/ordre/1062');
  await expect(page.locator('[data-test="suggestion"]')).toContainText('Ordrer under 175,45 kr. uden moms giver typisk tab.');
  await page.getByRole('button', { name: 'Forklar annoncer: −31,02 kr.' }).click();
  await expect(dialog(page)).toContainText('Dagens annonceudgift');
  await expect(dialog(page)).toContainText('Ordrens andel');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Forklar moms:/ }).click();
  await expect(dialog(page)).toContainText('femtedel');
  await page.keyboard.press('Escape');
  await page.goto('./#/ordre/1056');
  await expect(page.locator('.order-title')).toContainText('Delvist refunderet');
  await page.goto('./#/ordre/1042');
  await expect(page.locator('[data-test="suggestion"]')).toBeHidden();
  await page.goto('./#/ordrer');
  await expect(page.locator('.list tbody tr', { hasText: '#1062' }).locator('.why-short')).toHaveText('Lille ordre: fragt, gebyr og pakning 61,90 kr.');
  await noHorizontalScroll(page);
});

test('produkter, tab-analyse og datagrundlag: nye nøgletal, returer og kilder', async ({ page }) => {
  await page.goto('./#/produkter');
  await expect(page.getByRole('heading', { name: 'Fortjeneste pr. produkt' })).toBeVisible();
  await expect(page.locator('.list tbody tr').last()).toContainText('Laveste fortjeneste · tab');
  await expect(page.locator('[data-test="returns-cost"] li')).toHaveCount(2);
  await noHorizontalScroll(page);
  await page.goto('./#/tab');
  await expect(page.locator('[data-test="loss-count"] .tile-value')).toHaveText('10');
  await expect(page.locator('[data-test="loss-sum"] .tile-value')).toHaveText('−129,43 kr.');
  await expect(page.locator('[data-test="loss-worst"] .tile-value')).toHaveText('−55,59 kr.');
  await page.locator('[data-test="loss-worst"]').getByRole('link', { name: 'Åbn ordre #1056' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('#1056');
  await page.goto('./#/ordre/1071');
  await expect(page.locator('[data-test="order-sources"]')).toContainText('KostprisMangler');
  await noHorizontalScroll(page);
});

test('en periode ud over sidste datadag sammenlignes ikke, og en tom periode viser en vej videre', async ({ page }) => {
  await page.goto('./#/noegletal?periode=egen&fra=2026-11-01&til=2026-11-30');
  await expect(page.getByText('data går til og med 22. nov., så der sammenlignes ikke')).toBeVisible();
  await expect(page.locator('.kpi .badge')).toHaveText(Array(4).fill('Intet at sammenligne'));
  await page.goto('./#/noegletal?periode=egen&fra=2027-01-01&til=2027-01-31');
  await expect(page.locator('main .state')).toContainText('Ingen ordrer i perioden');
  await page.getByRole('link', { name: 'Vis de seneste 30 dage' }).click();
  await expect(page.locator('[data-test="after-fixed"]')).toHaveText('5.696,41 kr.');
});
