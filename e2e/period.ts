import { expect, type Locator, type Page } from '@playwright/test';

/** Åbner alle folder i periodeboksen (standardvisningen viser kun hurtigvalg). */
export async function openFolds(pop: Locator): Promise<void> {
  await pop.evaluate((el) => el.querySelectorAll('details').forEach((d) => { d.open = true; }));
}

/** Åbner den fold, et valg ligger i, og ruller til valget, som en bruger ville gøre. Hurtigvalg ligger altid åbent. */
export async function reveal(pop: Locator, selector: string): Promise<Locator> {
  const input = pop.locator(selector);
  const fold = input.locator('xpath=ancestor::details[1]');
  if (await fold.count() > 0 && !(await input.isVisible())) await fold.evaluate((d: HTMLDetailsElement) => { d.open = true; });
  await input.scrollIntoViewIfNeeded();
  return input;
}

/** Vælger nøgletal i hovedgrafens valgliste (tilgængelig combobox/listbox). */
export async function chooseMetric(page: Page, id: string): Promise<void> {
  await page.locator('[data-test="chart-metric"]').click();
  await page.locator('[data-test="chart-metric"]').locator('xpath=following-sibling::ul').locator(`.sel-option[data-value="${id}"]`).click();
}

export interface ViewChoice {
  period?: string;
  compare?: string;
  from?: string;
  to?: string;
  cfrom?: string;
  cto?: string;
  year?: number;
}

/** Åbner periodeboksen, vælger og bruger valget. Boksen bruger først valget ved "Anvend". */
export async function setView(page: Page, choice: ViewChoice): Promise<void> {
  const bar = page.locator('[data-test="compare-bar"]');
  await bar.locator('.vb-trigger').click();
  const pop = bar.locator('.vb-pop');
  await expect(pop).toBeVisible();
  if (choice.period) await reveal(pop, `input[name="vb-periode"][value="${choice.period}"]`);
  if (choice.year !== undefined) {
    if (await pop.locator('.vb-year:visible').count() === 0) await reveal(pop, 'input[name="vb-periode"][value="kvartal-1"]');
    for (let guard = 0; guard < 6 && Number(await pop.locator('.vb-year:visible').first().innerText()) !== choice.year; guard++) {
      const now = Number(await pop.locator('.vb-year:visible').first().innerText());
      await pop.getByRole('button', { name: now < (choice.year ?? now) ? 'Næste år' : 'Forrige år' }).locator('visible=true').first().click();
    }
  }
  if (choice.period) await (await reveal(pop, `input[name="vb-periode"][value="${choice.period}"]`)).check({ force: true });
  if (choice.from !== undefined) await (await reveal(pop, 'input[name="egen-fra"]')).fill(choice.from);
  if (choice.to !== undefined) await (await reveal(pop, 'input[name="egen-til"]')).fill(choice.to);
  if (choice.compare) await (await reveal(pop, `input[name="vb-sammenlign"][value="${choice.compare}"]`)).check({ force: true });
  if (choice.cfrom !== undefined) await (await reveal(pop, 'input[name="sam-fra"]')).fill(choice.cfrom);
  if (choice.cto !== undefined) await (await reveal(pop, 'input[name="sam-til"]')).fill(choice.cto);
  await pop.getByRole('button', { name: 'Anvend' }).click();
  await expect(bar.locator('.vb-pop')).toBeHidden();
}
