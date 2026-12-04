/** Periodevælgeren (én boks), kvartalsoverblikket og sider uden periode: valg, tastatur, mobil og ukendt-er-aldrig-0. */
import { expect, test as base } from '@playwright/test';
import { waitForDrawn } from './drawn.ts';
import { openFolds, setView } from './period.ts';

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

test.describe('periodevælgeren', () => {
  test('ét valg åbner én boks med grupperede valg; forhåndsvisningen siger X mod Y med datoer, og valget står tilbage efter lukning', async ({ page }) => {
    await page.goto('./#/okonomi');
    const bar = page.locator('[data-test="compare-bar"]');
    // Ingen indbyggede rulleliste til periode; ét sted at vælge.
    await expect(bar.locator('select')).toHaveCount(0);
    await bar.locator('.vb-trigger').click();
    const pop = bar.getByRole('dialog', { name: 'Periode' });
    await expect(pop).toBeVisible();
    // Standardvisningen: hurtigvalg og få sammenligninger; resten er foldet sammen og åbnes af brugeren.
    await expect(pop.getByRole('group', { name: 'Hurtigvalg' })).toBeVisible();
    for (const value of ['i-dag', 'i-gaar', '7', '30', 'denne-maaned', 'sidste-maaned', 'dette-kvartal', 'i-aar']) await expect(pop.locator(`input[name="vb-periode"][value="${value}"]`)).toBeVisible();
    for (const fold of ['Kvartaler', 'År', 'Begivenheder', 'Egen periode', 'Flere sammenligninger']) await expect(pop.locator('summary', { hasText: fold })).toBeVisible();
    await expect(pop.locator('input[name="vb-periode"][value="kvartal-3"]')).toBeHidden();
    await pop.locator('summary', { hasText: 'Kvartaler' }).click();
    await expect(pop.locator('input[name="vb-periode"][value="kvartal-3"]')).toBeVisible();
    await pop.locator('input[name="vb-periode"][value="kvartal-3"]').check({ force: true });
    await pop.locator('summary', { hasText: 'Flere sammenligninger' }).click();
    await pop.locator('input[name="vb-sammenlign"][value="samme-kvartal"]').check({ force: true });
    await expect(pop.locator('[data-test="period-sentence"]')).toHaveText('Q3 2026 (1. jul. til 30. sep. 2026) sammenlignes med Q3 2025 (1. jul. til 30. sep. 2025).');
    // Et udkast: intet er ændret, før "Anvend".
    await expect(bar.locator('.pc-dates')).toContainText('seneste 30 dage');
    await pop.getByRole('button', { name: 'Anvend' }).click();
    await expect(bar.locator('.vb-pop')).toBeHidden();
    await expect(bar.locator('.vb-trigger')).toContainText('Q3 2026');
    await expect(bar.locator('.pc-dates')).toContainText('1. jul. til 30. sep. 2026');
    await expect(bar.locator('.pc-dates')).toContainText('1. jul. til 30. sep. 2025');
    // Valget gælder alle sider og overlever genindlæsning.
    await page.goto('./#/meta');
    await expect(page.locator('[data-test="compare-bar"] .vb-trigger')).toContainText('Q3 2026');
    await page.reload();
    await expect(page.locator('[data-test="compare-bar"] .pc-dates')).toContainText('1. jul. til 30. sep. 2026');
  });

  test('igangværende kvartal: forløbne dage sammenlignes med lige så mange dage, og det siges', async ({ page }) => {
    await page.goto('./#/okonomi');
    await setView(page, { period: 'dette-kvartal', compare: 'forrige' });
    const bar = page.locator('[data-test="compare-bar"]');
    await expect(bar.locator('.pc-dates')).toContainText('1. okt. til 22. nov. 2026');
    await expect(bar.locator('.pc-dates')).toContainText('1. jul. til 22. aug. 2026');
    await expect(bar.locator('.pc-note')).toContainText('lige lange');
  });

  test('tastatur: Enter åbner, fokus bliver i boksen, Escape lukker uden at ændre og giver fokus tilbage', async ({ page }) => {
    await page.goto('./#/');
    const trigger = page.locator('.vb-trigger');
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const pop = page.locator('.vb-pop');
    await expect(pop.locator('input[name="vb-periode"]:checked')).toBeFocused();
    // Piletaster flytter mellem valg; Tab bliver i boksen.
    await page.keyboard.press('ArrowRight');
    await expect(pop.locator('input[name="vb-periode"]:checked')).not.toHaveAttribute('value', '30');
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('.vb-pop'))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(trigger).toContainText('Seneste 30 dage');
  });

  test('tilgængelig: knappen og boksen har navne, og sammenligninger, der ikke passer, er slået fra med en grund', async ({ page }) => {
    await page.goto('./#/');
    const trigger = page.getByRole('button', { name: /^Periode og sammenligning:/ });
    await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await trigger.click();
    const pop = page.getByRole('dialog');
    await expect(pop).toHaveAttribute('aria-modal', 'true');
    const lastMonth = pop.locator('input[name="vb-sammenlign"][value="forrige-maaned"]');
    await openFolds(pop);
    await expect(lastMonth).toBeDisabled();
    await expect(pop.getByText('Vælg en måned som periode.').first()).toBeVisible();
    await pop.locator('input[name="vb-periode"][value="denne-maaned"]').check({ force: true });
    await expect(lastMonth).toBeEnabled();
    await expect(pop.locator('input[name="vb-sammenlign"][value="forrige-kvartal"]')).toBeDisabled();
  });

  test('år og begivenheder: Black Friday 2025 kan vises, og året før uden data siges, ikke vises som 0', async ({ page }) => {
    await page.goto('./#/okonomi');
    await setView(page, { period: 'black-friday', year: 2025 });
    const bar = page.locator('[data-test="compare-bar"]');
    await expect(bar.locator('.pc-dates')).toContainText('28. nov. 2025');
    await expect(bar).toContainText('ingen data');
    await expect(page.locator('main')).not.toContainText('0,00 kr.');
  });

  test('sider uden periodevælger siger, at de ikke følger perioden', async ({ page }) => {
    for (const route of ['likviditet', 'omkostninger', 'indstillinger', 'forbindelser']) {
      await page.goto(`./#/${route}`);
      await expect(page.locator('[data-test="independent-note"]')).toContainText('Følger ikke periodevalget');
      await expect(page.locator('.vb-trigger')).toHaveCount(0);
    }
  });

  test('sider uden sammenligning (Ordrer) viser kun periode i boksen', async ({ page }) => {
    await page.goto('./#/ordrer');
    await page.locator('.vb-trigger').click();
    await expect(page.locator('.vb-pop')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sammenlign med' })).toHaveCount(0);
    await expect(page.locator('input[name="vb-sammenlign"]')).toHaveCount(0);
  });

  test('boksen passer på skærmen, uden vandret rulning, og "Anvend" kan nås', async ({ page }) => {
    await page.goto('./#/');
    await page.locator('.vb-trigger').click();
    const box = await page.locator('.vb-pop').boundingBox();
    const size = page.viewportSize();
    expect(box && size && box.x >= -1 && box.x + box.width <= size.width + 1 && box.y >= -1 && box.y + box.height <= size.height + 1).toBe(true);
    await expect(page.getByRole('button', { name: 'Anvend' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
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
    const bar = page.locator('[data-test="compare-bar"]');
    await expect(bar.locator('.vb-trigger')).toContainText('Q2 2026');
    await expect(bar.locator('.pc-dates')).toContainText('1. apr. til 30. jun. 2026');
    await expect(bar.locator('.pc-dates')).toContainText('1. apr. til 30. jun. 2025');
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
