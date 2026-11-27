import type { Ore } from './money.ts';

/** Kalenderdato i Europe/Copenhagen, YYYY-MM-DD. */
export type IsoDate = string;

export type Source =
  | 'Shopify' | 'Import (CSV)' | 'Demodata' | 'Simuleret'
  /** Skøn tæller med i fortjenesten, men skal vises som skøn. */
  | 'Skøn: regel' | 'Skøn: nuværende kostpris';

export const isEstimate = (value: { ore: Ore | null; source: Source }): boolean =>
  value.ore !== null && value.source.startsWith('Skøn');

/** Et beløb, der kan være ukendt. null er "mangler" og aldrig det samme som 0. */
export interface Known {
  ore: Ore | null;
  source: Source;
}

export interface OrderLine {
  id: string;
  productId: string;
  title: string;
  quantity: number;
  /** Listepris inkl. moms for hele linjen, før rabat. */
  listGross: Ore;
  /** Al rabat på linjen inkl. moms. Trækkes kun her. */
  discountGross: Ore;
  /** Historisk kostpris ekskl. moms pr. stk., som den var på ordredatoen. */
  unitCost: Known;
}

export type ShippingCharge =
  | { status: 'charged'; gross: Ore }
  /** Bekræftet gratis fragt: fragtindtægten er 0 kr. */
  | { status: 'free' }
  /** Fragtdata mangler. */
  | { status: 'missing' };

export const COST_KEYS = ['shipping', 'paymentFee', 'packaging', 'pickPack'] as const;
export type CostKey = (typeof COST_KEYS)[number];

export interface RefundItem {
  /** null = beløbet hører til hele ordren og fordeles efter varesalg. */
  lineId: string | null;
  amountGross: Ore;
  /** Antal retur på salgbart lager. Kun disse får kostprisen tilbageført. */
  restockedQuantity: number;
  note: string;
}

export interface Refund {
  id: string;
  date: IsoDate;
  items: RefundItem[];
  /** Butikkens returfragt ekskl. moms. Udeladt = ingen returfragt registreret. */
  returnShipping?: { ore: Ore; source: Source };
}

export interface Order {
  id: string;
  number: number;
  date: IsoDate;
  /** Kilde til varebeløb, rabat og kundebetalt fragt. */
  source: Source;
  lines: OrderLine[];
  shippingCharge: ShippingCharge;
  costs: Record<CostKey, Known>;
  refunds: Refund[];
}

export interface AdSpend {
  date: IsoDate;
  channel: string;
  ore: Ore;
  source: Source;
}

export interface FixedCost {
  id: string;
  date: IsoDate;
  label: string;
  ore: Ore;
  source: Source;
}

export interface Dataset {
  orders: Order[];
  adSpend: AdSpend[];
  fixedCosts: FixedCost[];
}
