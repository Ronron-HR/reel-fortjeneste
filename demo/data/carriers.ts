/**
 * Fragtfirma og pakkestørrelse i demobutikken. Rene tillæg: ordrer og beløb ændres ikke. Hver ordre
 * får et firma, hvis demopris for pakken svarer præcist til den fragtomkostning, ordren allerede har.
 */
import { CARRIERS, parcelOf, type Carrier, type Order, type Ore, type Parcel } from '@reel/engine';

export { CARRIERS, parcelOf, type Carrier, type Parcel };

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

/** null, når fragtomkostningen mangler eller ikke findes i prislisten. Brug data uden simulering. */
export function shipmentOf(order: Order): Shipment | null {
  const parcel = parcelOf(order);
  const candidates = CARRIERS.filter((c) => FREIGHT_PRICES[c][parcel] === order.costs.shipping.ore);
  const carrier = candidates[order.number % candidates.length];
  return carrier ? { carrier, parcel } : null;
}
