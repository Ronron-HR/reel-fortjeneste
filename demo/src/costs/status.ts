/**
 * Hvad der findes, hvad der er skønnet, og hvad der mangler, pr. omkostningsgruppe. Rene funktioner på ordrerne efter reglerne
 * er lagt på. Ukendt tælles som mangler og aldrig som 0. Grupperne bruges af oversigten øverst på siden Omkostninger.
 */
import { isEstimate, ruleOn, type CostKey, type Order, type PaymentFeeRule } from '@reel/engine';

export interface Count {
  /** Fra butikkens egne data eller import. */
  actual: number;
  /** Udfyldt af en regel eller et godkendt estimat. */
  estimated: number;
  missing: number;
}

export const total = (c: Count): number => c.actual + c.estimated + c.missing;

const tally = (known: readonly { ore: number | null; source: Parameters<typeof isEstimate>[0]['source'] }[]): Count => {
  const count: Count = { actual: 0, estimated: 0, missing: 0 };
  for (const item of known) {
    if (item.ore === null) count.missing++;
    else if (isEstimate({ ore: item.ore, source: item.source })) count.estimated++;
    else count.actual++;
  }
  return count;
};

/** Én omkostning pr. ordre (fragt, gebyr, emballage, pluk/pak). */
export const countOrderCost = (orders: readonly Order[], key: CostKey): Count => tally(orders.map((o) => o.costs[key]));

/** Kostpris pr. varelinje. */
export const countUnitCost = (orders: readonly Order[]): Count => tally(orders.flatMap((o) => o.lines.map((l) => l.unitCost)));

export interface FeeCount extends Count {
  /** Af de skønnede: hvor mange hviler på en regel, hvis grundlag er bekræftet. */
  confirmedRule: number;
}

/** Gebyrer: faktiske, regel med bekræftet grundlag, skøn (ubekræftet grundlag) og ukendte. */
export function countFees(orders: readonly Order[], methodOf: (order: Order) => string | null, rules: readonly PaymentFeeRule[]): FeeCount {
  const count = { ...countOrderCost(orders, 'paymentFee'), confirmedRule: 0 };
  for (const order of orders) {
    const fee = order.costs.paymentFee;
    if (fee.ore === null || !isEstimate({ ore: fee.ore, source: fee.source })) continue;
    const method = methodOf(order);
    if (method !== null && ruleOn(rules, method, order.date)?.basisConfirmed) count.confirmedRule++;
  }
  return count;
}

/** Status for en gruppe i ét ord, som tag og tekst. */
export type Level = 'complete' | 'estimated' | 'missing';
export const levelOf = (c: Count): Level => (c.missing > 0 ? 'missing' : c.estimated > 0 ? 'estimated' : 'complete');
