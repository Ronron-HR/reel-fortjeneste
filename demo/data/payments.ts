/**
 * Betalingsmetode i demobutikken. Metoderne er opdigtede og bestemmer, hvilken af de opdigtede
 * gebyrsatser i data/rules.ts der skønner ordrens gebyr. Facitordrerne har faktiske gebyrer.
 */
import type { Order } from '@reel/engine';
import { FACIT } from './facit.ts';

export const METHODS = ['Kort', 'MobilePay', 'Klarna'] as const;
export type Method = (typeof METHODS)[number];

const facit = new Set(FACIT.orders.map((o) => o.id));

/** Facitordrerne er betalt med kort. De øvrige fordeles fast efter ordrenummeret. */
export function methodOf(order: Order): Method {
  if (facit.has(order.id)) return 'Kort';
  const last = order.number % 10;
  return last < 5 ? 'Kort' : last < 8 ? 'MobilePay' : 'Klarna';
}
