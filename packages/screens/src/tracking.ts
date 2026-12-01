/** Sporingstallene bag "Annoncer og sporing", regnet af loggen over sendte køb. Ingen af dem hentes fra en annonceplatform. */
import type { Range } from '@reel/engine';
import { purchaseSummary, type CheckData, type PurchaseRecord } from './health.ts';

export interface Tracking {
  /** Ordrer i butikkens udtræk. */
  shop: number;
  /** Køb i loggen (ordrer, demoen har). */
  orders: PurchaseRecord[];
  /** Sendt fra serveren. */
  server: PurchaseRecord[];
  /** Set af pixlen i browseren. */
  browser: PurchaseRecord[];
  /** Kun serveren fangede dem. */
  extra: PurchaseRecord[];
  /** Hændelser sendt to gange (browser og server) med samme id og derfor talt én gang. */
  deduplicated: PurchaseRecord[];
  /** Talt to gange: to forskellige id'er. */
  doubled: PurchaseRecord[];
  consented: PurchaseRecord[];
  /** Ikke sendt, fordi kunden ikke gav samtykke. */
  declined: PurchaseRecord[];
  /** Samtykke, men intet sendt. */
  unsent: PurchaseRecord[];
  sent: PurchaseRecord[];
  matched: PurchaseRecord[];
}

const via = (purchase: PurchaseRecord, from: 'browser' | 'server') => purchase.events.some((e) => e.via === from);

export function tracking(checks: CheckData, range: Range): Tracking {
  const found = purchaseSummary(checks.purchases, range);
  return {
    shop: checks.shop.filter((r) => r.date >= range.from && r.date <= range.to).length,
    orders: found.orders,
    server: found.orders.filter((p) => via(p, 'server')),
    browser: found.orders.filter((p) => via(p, 'browser')),
    extra: found.orders.filter((p) => via(p, 'server') && !via(p, 'browser')),
    deduplicated: found.orders.filter((p) => via(p, 'server') && via(p, 'browser') && new Set(p.events.map((e) => e.id)).size === 1),
    doubled: found.doubled,
    consented: found.consented,
    declined: found.orders.filter((p) => !p.consent),
    unsent: found.unsent,
    sent: found.sent,
    matched: found.matched,
  };
}
