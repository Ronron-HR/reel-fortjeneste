import { expect, type Page } from '@playwright/test';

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
  if (choice.year !== undefined) {
    for (let guard = 0; guard < 6 && Number(await pop.locator('.vb-year').innerText()) !== choice.year; guard++) {
      const now = Number(await pop.locator('.vb-year').innerText());
      await pop.getByRole('button', { name: now < (choice.year ?? now) ? 'Næste år' : 'Forrige år' }).click();
    }
  }
  if (choice.period) await pop.locator(`input[name="vb-periode"][value="${choice.period}"]`).check({ force: true });
  if (choice.from !== undefined) await pop.locator('input[name="egen-fra"]').fill(choice.from);
  if (choice.to !== undefined) await pop.locator('input[name="egen-til"]').fill(choice.to);
  if (choice.compare) await pop.locator(`input[name="vb-sammenlign"][value="${choice.compare}"]`).check({ force: true });
  if (choice.cfrom !== undefined) await pop.locator('input[name="sam-fra"]').fill(choice.cfrom);
  if (choice.cto !== undefined) await pop.locator('input[name="sam-til"]').fill(choice.cto);
  await pop.getByRole('button', { name: 'Anvend' }).click();
  await expect(bar.locator('.vb-pop')).toBeHidden();
}
