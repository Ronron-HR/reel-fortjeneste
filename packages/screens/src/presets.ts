/** Sammenligningens faste valg og de rækker, skærmen viser: dage, varer og måneder. */
import type { IsoDate, Ore, PeriodReport, Range } from '@reel/engine';
import { periodProfit } from './bridge.ts';
import { aroundBlackFriday, BLACK_FRIDAY_WINDOWS, christmas, januarySale, yearBefore } from './compare.ts';
import { addDays, daysBetween } from './format.ts';

export const PRESET_KEYS = ['sidste-aar', 'optakt', 'black-week', 'jul', 'januar', 'maaned', 'aar', 'egen'] as const;
export type PresetKey = (typeof PRESET_KEYS)[number];

export const PRESET_NAMES: Record<PresetKey, string> = {
  'sidste-aar': 'Samme periode sidste år', optakt: 'Optakt til Black Friday', 'black-week': 'Black Week', jul: 'Julehandel',
  januar: 'Januarudsalg', maaned: 'Måned mod måned', aar: 'Året til dato', egen: 'Egne perioder',
};

export interface Pair { a: Range; b: Range }

/**
 * `selected` er periodevælgerens periode, `today` den seneste datadag. Black Friday sammenlignes efter
 * afstanden til dagen; jul og januar efter datoen.
 */
export function presetPair(key: Exclude<PresetKey, 'egen'>, selected: Range, today: IsoDate): Pair {
  const year = Number(today.slice(0, 4));
  if (key === 'sidste-aar') return { a: selected, b: { from: yearBefore(selected.from), to: yearBefore(selected.to) } };
  if (key === 'optakt') return { a: aroundBlackFriday(year, BLACK_FRIDAY_WINDOWS.runUp), b: aroundBlackFriday(year - 1, BLACK_FRIDAY_WINDOWS.runUp) };
  if (key === 'black-week') return { a: aroundBlackFriday(year, BLACK_FRIDAY_WINDOWS.week), b: aroundBlackFriday(year - 1, BLACK_FRIDAY_WINDOWS.week) };
  if (key === 'jul') return { a: christmas(year), b: christmas(year - 1) };
  // Det næste januarudsalg er i året efter.
  if (key === 'januar') return { a: januarySale(year + 1), b: januarySale(year) };
  if (key === 'aar') return { a: { from: `${year}-01-01`, to: today }, b: { from: `${year - 1}-01-01`, to: yearBefore(today) } };
  // Lige mange dage: fra den 1. til i dag mod samme datoer måneden før.
  const month = Number(today.slice(5, 7));
  const previous = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
  const length = new Date(Date.UTC(Number(previous.slice(0, 4)), Number(previous.slice(5, 7)), 0)).getUTCDate();
  const until = Math.min(Number(today.slice(8, 10)), length);
  return {
    a: { from: `${today.slice(0, 7)}-01`, to: today },
    b: { from: `${previous}-01`, to: `${previous}-${String(until).padStart(2, '0')}` },
  };
}

export const lengthOf = (range: Range): number => daysBetween(range.from, range.to) + 1;

export interface DayPair { a: IsoDate | null; b: IsoDate | null }

/** Dag nr. 1 mod dag nr. 1 og så videre. Er perioderne ikke lige lange, står den korte tom til sidst. */
export const dayPairs = (pair: Pair): DayPair[] =>
  Array.from({ length: Math.max(lengthOf(pair.a), lengthOf(pair.b)) }, (_, i) => ({
    a: i < lengthOf(pair.a) ? addDays(pair.a.from, i) : null,
    b: i < lengthOf(pair.b) ? addDays(pair.b.from, i) : null,
  }));

export interface ProductPair {
  productId: string;
  title: string;
  a: { units: number; profit: Ore } | null;
  b: { units: number; profit: Ore } | null;
}

/** Varerne i de to perioder side om side, størst fortjeneste i A (ellers B) først. */
export function productPairs(a: PeriodReport | null, b: PeriodReport | null): ProductPair[] {
  const found = new Map<string, ProductPair>();
  for (const [side, report] of [['a', a], ['b', b]] as const) {
    for (const row of report?.products ?? []) {
      const entry = found.get(row.productId) ?? { productId: row.productId, title: row.title, a: null, b: null };
      entry[side] = { units: row.units, profit: row.after };
      found.set(row.productId, entry);
    }
  }
  return [...found.values()].sort((x, y) =>
    (y.a?.profit ?? y.b?.profit ?? 0) - (x.a?.profit ?? x.b?.profit ?? 0) || x.title.localeCompare(y.title, 'da'));
}

export interface MonthValue {
  month: number;
  /** null = ingen data i måneden. */
  range: Range | null;
  profit: Ore | null;
  /** Kun en del af måneden har data. */
  partial: boolean;
}

/**
 * Fortjeneste pr. måned i ét år. `report` giver null, hvor der ikke er data; `covered` er de datoer, kilderne dækker.
 */
export function monthValues(year: number, covered: readonly Range[], report: (range: Range) => PeriodReport | null): MonthValue[] {
  return Array.from({ length: 12 }, (_, i) => {
    const from = `${year}-${String(i + 1).padStart(2, '0')}-01`;
    const to = addDays(i === 11 ? `${year + 1}-01-01` : `${year}-${String(i + 2).padStart(2, '0')}-01`, -1);
    const overlap = covered.map((c) => ({ from: c.from > from ? c.from : from, to: c.to < to ? c.to : to }))
      .find((r) => r.from <= r.to);
    const found = overlap ? report(overlap) : null;
    return {
      month: i + 1, range: found ? overlap! : null, profit: found ? periodProfit(found) : null,
      partial: !!found && (overlap!.from !== from || overlap!.to !== to),
    };
  });
}
