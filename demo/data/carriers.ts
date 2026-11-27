/**
 * Fragtfirma og pakkestørrelse i demobutikken. Rene tillæg: ordrer og beløb ændres ikke. Hver ordre
 * får et firma, hvis demopris for pakken svarer præcist til den fragtomkostning, ordren allerede har.
 */
import type { Order, Ore } from '@reel/engine';

export const CARRIERS = ['GLS', 'PostNord', 'DAO'] as const;
export type Carrier = (typeof CARRIERS)[number];
/** S = én vare, M = flere varer. */
export type Parcel = 'S' | 'M';

/** Opdigtede demopriser ekskl. moms i øre. De er ikke fragtfirmaernes listepriser. */
export const FREIGHT_PRICES: Record<Carrier, Record<Parcel, Ore>> = {
  GLS: { S: 3900, M: 4500 },
  PostNord: { S: 4500, M: 4500 },
  DAO: { S: 3900, M: 3900 },
};

export interface Shipment {
  carrier: Carrier;
  parcel: Parcel;
}

export const parcelOf = (order: Order): Parcel => (order.lines.reduce((a, l) => a + l.quantity, 0) > 1 ? 'M' : 'S');

/** null, når fragtomkostningen mangler eller ikke findes i prislisten. Brug data uden simulering. */
export function shipmentOf(order: Order): Shipment | null {
  const parcel = parcelOf(order);
  const candidates = CARRIERS.filter((c) => FREIGHT_PRICES[c][parcel] === order.costs.shipping.ore);
  const carrier = candidates[order.number % candidates.length];
  return carrier ? { carrier, parcel } : null;
}
