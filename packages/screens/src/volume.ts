/**
 * Prisprincippet uden priser: hvor mange ordrer en pris ville bygge på, når den følger gennemsnittet af
 * flere 30-dages måneder, i stedet for den travle måned alene. Der regnes ingen kroner.
 */
import type { IsoDate, Range } from '@reel/engine';
import { addDays } from './format.ts';

export interface MonthVolume extends Range {
  /** Numrene på ordrerne i måneden. */
  orders: { number: number; date: IsoDate }[];
}

/** `count` sammenhængende måneder på `days` dage fra `start`. */
export function monthVolumes(orders: readonly { number: number; date: IsoDate }[], start: IsoDate, count: number, days = 30): MonthVolume[] {
  return Array.from({ length: count }, (_, i) => {
    const from = addDays(start, i * days);
    const to = addDays(from, days - 1);
    return { from, to, orders: orders.filter((o) => o.date >= from && o.date <= to).map(({ number, date }) => ({ number, date })) };
  });
}

/** Gennemsnit i hele ordrer, afrundet til nærmeste. */
export const averageOrders = (months: readonly MonthVolume[]): number =>
  months.length === 0 ? 0 : Math.round(months.reduce((a, m) => a + m.orders.length, 0) / months.length);
