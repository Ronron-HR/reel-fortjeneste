import { expect, type Locator, type Page } from '@playwright/test';

/** Vælger nøgletal i hovedgrafens valgliste (tilgængelig combobox/listbox). */
export async function chooseMetric(page: Page, id: string): Promise<void> {
  await page.locator('[data-test="chart-metric"]').click();
  await page.locator('[data-test="chart-metric"]').locator('xpath=following-sibling::ul').locator(`.sel-option[data-value="${id}"]`).click();
}

export interface ViewChoice {
  /** Hurtigvalg ('30', 'i-aar', ...), 'kvartal-3', 'maaned-3', 'kalenderaar', 'black-friday' osv., 'sidste-aar' (hele sidste år) eller 'egen'. */
  period?: string;
  year?: number;
  from?: string;
  to?: string;
  /** 'forrige', 'sidste-aar', 'ingen' eller 'valgt'. Ældre id'er ('samme-kvartal', 'forrige-maaned', 'egen') forstås også. */
  compare?: string;
  /** Selvvalgt sammenligning: kvartal ('kvartal-1'), måned ('maaned-2'), år ('aar') eller datoer ('datoer'), med år og datoer. */
  cmode?: 'kvartal' | 'maaned' | 'aar' | 'datoer';
  cunit?: string;
  cyear?: number;
  cfrom?: string;
  cto?: string;
}

const LEGACY: Record<string, string> = { 'samme-kvartal': 'sidste-aar', 'forrige-maaned': 'forrige', 'forrige-kvartal': 'forrige' };

/** Stiller årsrækken i en boks til det ønskede år ved at trykke på pilene, som en bruger gør. */
export async function stepYear(box: Locator, year: number): Promise<void> {
  const out = box.locator('output.pv-year:visible').first();
  for (let guard = 0; guard < 8 && Number(await out.innerText()) !== year; guard++) {
    const now = Number(await out.innerText());
    await box.locator(`button[aria-label="${now < year ? 'Næste år' : 'Forrige år'}"]:visible`).first().click();
  }
  await expect(out).toHaveText(String(year));
}

export async function openPeriod(page: Page): Promise<Locator> {
  await page.locator('#pv-period').click();
  const pop = page.locator('[data-test="period-panel"]');
  await expect(pop).toBeVisible();
  return pop;
}

export async function openCompare(page: Page): Promise<Locator> {
  await page.locator('#pv-compare').click();
  const pop = page.locator('[data-test="compare-panel"]');
  await expect(pop).toBeVisible();
  return pop;
}

/** Vælger periode og/eller sammenligning gennem de to felter, præcis som en bruger: åbn, klik, boksen lukker. */
export async function setView(page: Page, choice: ViewChoice): Promise<void> {
  if (choice.period) {
    const pop = await openPeriod(page);
    const key = choice.period === 'sidste-aar' ? 'kalenderaar' : choice.period;
    const year = choice.year ?? (choice.period === 'sidste-aar' ? 2025 : undefined);
    if (key === 'egen') {
      await pop.locator('input[name="egen-fra"]').fill(choice.from ?? '');
      await pop.locator('input[name="egen-til"]').fill(choice.to ?? '');
      await pop.locator('[data-test="egen-brug"]').click();
    } else {
      if (year !== undefined) await stepYear(pop, year);
      await pop.locator(`button.pv-chip[data-key="${key}"]`).click();
    }
    await expect(pop).toBeHidden();
  }
  const compare = choice.compare ? (LEGACY[choice.compare] ?? choice.compare) : undefined;
  if (compare && compare !== 'valgt' && compare !== 'egen') {
    const pop = await openCompare(page);
    await pop.locator(`.pv-opt[data-compare="${compare}"]`).click();
    await expect(pop).toBeHidden();
  } else if (compare === 'valgt' || compare === 'egen') {
    const pop = await openCompare(page);
    const mode = choice.cmode ?? (choice.cfrom ? 'datoer' : 'kvartal');
    await pop.locator(`.pv-modes [data-mode="${mode}"]`).click();
    if (mode === 'datoer') {
      await pop.locator('input[name="sam-fra"]').fill(choice.cfrom ?? '');
      await pop.locator('input[name="sam-til"]').fill(choice.cto ?? '');
      await pop.locator('[data-test="sam-brug"]').click();
    } else {
      if (choice.cyear !== undefined) await stepYear(pop, choice.cyear);
      await pop.locator(`button.pv-chip[data-key="${choice.cunit ?? 'aar'}"]`).click();
    }
    await expect(pop).toBeHidden();
  }
}

/** Sidehovedets korte tekst: titel og datoer. */
export const periodTitle = (page: Page): Locator => page.locator('[data-test="period-title"]');
export const periodDates = (page: Page): Locator => page.locator('[data-test="period-dates"]');

/** Åbner ⋯ på et nøgletalskort (kun i Tilpas) og vælger en handling: pin, wide, earlier, later, hide eller remove. */
export async function cardMenu(page: Page, metricId: string, action: 'pin' | 'wide' | 'earlier' | 'later' | 'hide' | 'remove'): Promise<void> {
  await page.locator(`li[data-metric="${metricId}"] .kc-menu`).click();
  await page.locator(`[data-test="kpi-menu-panel"] [data-test="kpi-${action}"]`).click();
  await expect(page.locator('[data-test="kpi-menu-panel"]')).toBeHidden();
}
