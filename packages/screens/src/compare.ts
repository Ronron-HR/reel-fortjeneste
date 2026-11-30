/**
 * Sammenligning mellem år. Black Friday sammenlignes efter afstanden til dagen, ikke efter datoen.
 * Det, der ikke er sket endnu, er "Ikke begyndt" og aldrig 0.
 */
import type { Computed, IsoDate, Ore, Range } from '@reel/engine';
import { addDays } from './format.ts';

/** Dagen efter den fjerde torsdag i november. */
export function blackFriday(year: number): IsoDate {
  const first = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  const thursday = 1 + ((4 - first + 7) % 7) + 21;
  return addDays(`${year}-11-${String(thursday).padStart(2, '0')}`, 1);
}

/** Dage i forhold til Black Friday: optakten er de syv dage før Black Week; Black Week går fra mandag til Cyber Monday. */
export const BLACK_FRIDAY_WINDOWS = { runUp: [-11, -5], week: [-4, 3] } as const;

export const aroundBlackFriday = (year: number, [from, to]: readonly [number, number]): Range => ({
  from: addDays(blackFriday(year), from), to: addDays(blackFriday(year), to),
});

/** Julehandlen: 1.–24. december i året. */
export const christmas = (year: number): Range => ({ from: `${year}-12-01`, to: `${year}-12-24` });
/** Januarudsalget: 1.–31. januar i året. */
export const januarySale = (year: number): Range => ({ from: `${year}-01-01`, to: `${year}-01-31` });

/** Samme datoer året før. 29. februar findes ikke året før. */
export function yearBefore(date: IsoDate): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const day = m === 2 && d === 29 ? 28 : d;
  return `${y - 1}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export type PeriodState = 'data' | 'not-started' | 'ongoing' | 'missing';

export const STATE_TEXT: Record<Exclude<PeriodState, 'data'>, string> = {
  'not-started': 'Ikke begyndt', ongoing: 'Ikke afsluttet', missing: 'Ingen data',
};

/** `today` er den seneste dag, der findes data for. `covered` er de datoer, kilderne dækker helt. */
export function periodState(range: Range, today: IsoDate, covered: readonly Range[]): PeriodState {
  if (range.from > today) return 'not-started';
  if (range.to > today) return 'ongoing';
  return covered.some((c) => range.from >= c.from && range.to <= c.to) ? 'data' : 'missing';
}

/**
 * Så mange dage efter købet regnes en ordre for stadig at kunne blive refunderet. Et skøn: butikkens
 * egen returfrist afgør det.
 */
export const RETURN_DAYS = 30;

export interface RefundStatus {
  /** Sandt, når ingen ordre i perioden længere er inden for fristen. */
  complete: boolean;
  /** Ordrer i perioden, der stadig er inden for fristen. */
  open: number;
  orders: number;
  /** Refunderet på periodens salg, bogført i perioden (inkl. moms). */
  during: Ore;
  /** Refunderet på periodens salg, bogført efter periodens slut og til og med `today` (inkl. moms). */
  later: Ore;
  /** Det, de senere refusioner ændrede fortjenesten med. */
  laterEffect: Ore;
}

export function refundStatus(computed: Pick<Computed, 'orders'>, range: Range, today: IsoDate): RefundStatus {
  const sold = computed.orders.filter((o) => o.order.date >= range.from && o.order.date <= range.to);
  const open = sold.filter((o) => addDays(o.order.date, RETURN_DAYS) > today).length;
  const found: RefundStatus = { complete: open === 0, open, orders: sold.length, during: 0, later: 0, laterEffect: 0 };
  for (const { events } of sold) {
    for (const event of events) {
      if (event.kind !== 'refund' || event.date > today) continue;
      if (event.date <= range.to) found.during += event.totals.refundGross;
      else {
        found.later += event.totals.refundGross;
        found.laterEffect += event.totals.after;
      }
    }
  }
  return found;
}
