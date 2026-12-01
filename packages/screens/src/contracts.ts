/**
 * Datakontrakter for det, pilotoplevelsen behøver ud over motorens datamodel. Demoen udfylder dem med
 * opdigtede data (demo/data/pilot.ts). En rigtig butik skal levere de samme former fra en server:
 * Shopify (varer og kostpriser), Meta (konti og forbrug), banken eller butiksejeren (saldo og betalinger).
 * Intet her henter noget.
 */
import type { IsoDate, Ore } from '@reel/engine';

export interface CatalogEntry {
  productId: string;
  title: string;
  sku: string;
  variants: string;
  /** Farvemærke i stedet for produktbillede. */
  mark: string;
  price: Ore;
  /** Prislisten, butikken kan udfylde fra: kostpris i dag og året før. */
  listCostNow: Ore;
  listCostBefore: Ore;
  since: IsoDate;
  source: string;
}

export interface CampaignPeriod {
  id: string;
  name: string;
  /** Navnet, som det står midt i en sætning: "i optakten til Black Friday 2025". */
  inText: string;
  from: IsoDate;
  to: IsoDate;
}

export type MetaStatus = 'not-connected' | 'connecting' | 'importing' | 'connected' | 'no-permission' | 'sync-failed';

export interface MetaAccount {
  id: string;
  name: string;
  detail: string;
  /** Hvad demoen svarer, når kontoen vælges. */
  outcome: 'ok' | 'sync-failed' | 'no-permission';
}

export type Certainty = 'betalt' | 'aftalt' | 'skøn';

export interface Payment {
  date: IsoDate;
  label: string;
  ore: Ore;
  certainty: Certainty;
}

export interface VatPeriod {
  from: IsoDate;
  to: IsoDate;
  due: IsoDate;
  label: string;
}

export interface CashInput {
  /** Banksaldo ved periodens start, skrevet af butiksejeren. */
  opening: { date: IsoDate; ore: Ore };
  purchases: Payment[];
  planned: Payment[];
  /** Hverdage fra køb til udbetaling pr. betalingsmetode. Antagelser. */
  payoutDays: Record<string, number>;
  vat: VatPeriod[];
}
