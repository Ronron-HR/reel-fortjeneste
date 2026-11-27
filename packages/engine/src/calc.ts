import { allocate, vatOnRefund, vatOnSale, type Ore } from './money.ts';
import { COST_KEYS, type CostKey, type IsoDate, type Order, type Refund } from './types.ts';

export interface Totals {
  paidGross: Ore;
  refundGross: Ore;
  vat: Ore;
  net: Ore;
  /** Salg, hvor en omkostning mangler: omsætningen regnes ikke med som fortjeneste. */
  heldOut: Ore;
  cogs: Ore;
  shipping: Ore;
  paymentFee: Ore;
  packaging: Ore;
  pickPack: Ore;
  variable: Ore;
  /** Bidrag før annoncer = net − heldOut − variable. */
  before: Ore;
  ads: Ore;
  after: Ore;
}

export interface LineDelta {
  lineId: string;
  productId: string;
  title: string;
  units: number;
  returnedUnits: number;
  goodsNet: Ore;
  shippingIncome: Ore;
  net: Ore;
  heldOut: Ore;
  cogs: Ore;
  /** Andel af fragt, betalingsgebyr, emballage og pluk/pak. */
  pool: Ore;
  before: Ore;
  ads: Ore;
  after: Ore;
}

export interface OrderEvent {
  date: IsoDate;
  kind: 'sale' | 'refund';
  refund: Refund | null;
  totals: Totals;
  lines: LineDelta[];
}

export type MissingPart = 'unitCost' | 'shippingCharge' | CostKey;

export interface OrderResult {
  order: Order;
  /** Salget først, derefter refusioner i datorækkefølge. */
  events: OrderEvent[];
  missing: MissingPart[];
  /** Varelinjer uden kendt kostpris. */
  linesWithoutCost: string[];
}

const TOTAL_KEYS = [
  'paidGross', 'refundGross', 'vat', 'net', 'heldOut', 'cogs', 'shipping',
  'paymentFee', 'packaging', 'pickPack', 'variable', 'before', 'ads', 'after',
] as const satisfies readonly (keyof Totals)[];

export const zeroTotals = (): Totals => Object.fromEntries(TOTAL_KEYS.map((k) => [k, 0])) as unknown as Totals;

export function sumTotals(items: readonly Totals[]): Totals {
  const total = zeroTotals();
  for (const item of items) for (const key of TOTAL_KEYS) total[key] += item[key];
  return total;
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

/** Salgets nettoomsætning (før refusioner), delt på varelinjer og kundebetalt fragt. */
export function saleRevenue(order: Order) {
  const goodsGross = order.lines.map((l) => l.listGross - l.discountGross);
  const shippingGross = order.shippingCharge.status === 'charged' ? order.shippingCharge.gross : 0;
  const paidGross = sum(goodsGross) + shippingGross;
  const vat = vatOnSale(paidGross);
  const net = paidGross - vat;
  const parts = allocate(net, [...goodsGross, shippingGross]);
  return { paidGross, vat, net, goodsNet: parts.slice(0, -1), shippingNet: parts.at(-1)! };
}

export function computeOrder(order: Order, ads: Ore): OrderResult {
  const revenue = saleRevenue(order);
  const weights = revenue.goodsNet;
  const costs = Object.fromEntries(COST_KEYS.map((k) => [k, order.costs[k].ore ?? 0])) as Record<CostKey, Ore>;
  const missingCosts = COST_KEYS.filter((k) => order.costs[k].ore === null);
  const linesWithoutCost = order.lines.filter((l) => l.unitCost.ore === null).map((l) => l.id);

  // Tre puljer fordeles hver for sig efter linjens varesalg ekskl. moms.
  const shippingShare = allocate(revenue.shippingNet, weights);
  const poolShare = allocate(sum(Object.values(costs)), weights);
  const adShare = allocate(ads, weights);

  const saleLines: LineDelta[] = order.lines.map((line, i) => {
    const net = revenue.goodsNet[i]! + shippingShare[i]!;
    const incomplete = line.unitCost.ore === null || missingCosts.length > 0;
    const heldOut = incomplete ? net : 0;
    const cogs = (line.unitCost.ore ?? 0) * line.quantity;
    const pool = poolShare[i]!;
    const before = net - heldOut - cogs - pool;
    return {
      lineId: line.id, productId: line.productId, title: line.title,
      units: line.quantity, returnedUnits: 0,
      goodsNet: revenue.goodsNet[i]!, shippingIncome: shippingShare[i]!,
      net, heldOut, cogs, pool, before, ads: adShare[i]!, after: before - adShare[i]!,
    };
  });

  const saleTotals: Totals = {
    paidGross: revenue.paidGross,
    refundGross: 0,
    vat: revenue.vat,
    net: revenue.net,
    heldOut: sum(saleLines.map((l) => l.heldOut)),
    cogs: sum(saleLines.map((l) => l.cogs)),
    ...costs,
    variable: sum(saleLines.map((l) => l.cogs + l.pool)),
    before: sum(saleLines.map((l) => l.before)),
    ads,
    after: sum(saleLines.map((l) => l.after)),
  };

  const refunds = [...order.refunds].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const events: OrderEvent[] = [
    { date: order.date, kind: 'sale', refund: null, totals: saleTotals, lines: saleLines },
    ...refunds.map((refund) => refundEvent(order, refund, weights)),
  ];

  const missing: MissingPart[] = [...(linesWithoutCost.length ? ['unitCost' as const] : []), ...missingCosts];
  if (order.shippingCharge.status === 'missing') missing.push('shippingCharge');
  return { order, events, missing, linesWithoutCost };
}

/** Refusionen bogføres på sin egen dato. Moms regnes af det samlede refunderede beløb. */
function refundEvent(order: Order, refund: Refund, weights: readonly Ore[]): OrderEvent {
  const refundGross = sum(refund.items.map((i) => i.amountGross));
  const vat = vatOnRefund(refundGross);
  const netPerItem = allocate(refundGross - vat, refund.items.map((i) => i.amountGross));
  const lineNet = order.lines.map(() => 0);
  const lineCost = order.lines.map(() => 0);
  const lineReturned = order.lines.map(() => 0);

  refund.items.forEach((item, n) => {
    if (item.lineId === null) {
      allocate(netPerItem[n]!, weights).forEach((part, i) => (lineNet[i]! += part));
      return;
    }
    const i = order.lines.findIndex((l) => l.id === item.lineId);
    lineNet[i]! += netPerItem[n]!;
    lineCost[i]! += (order.lines[i]!.unitCost.ore ?? 0) * item.restockedQuantity;
    lineReturned[i]! += item.restockedQuantity;
  });

  // Returfragten følger de varer, der kom retur; ellers det refunderede beløb.
  const returned = lineNet.map((net, i) => (lineReturned[i]! > 0 ? net : 0));
  const returnShare = allocate(refund.returnShipping?.ore ?? 0,
    returned.some((w) => w > 0) ? returned : lineNet.some((w) => w > 0) ? lineNet : [...weights]);

  const lines: LineDelta[] = order.lines.map((line, i) => {
    const net = 0 - lineNet[i]!;
    const cogs = 0 - lineCost[i]!;
    const pool = returnShare[i]!;
    const before = net - cogs - pool;
    return {
      lineId: line.id, productId: line.productId, title: line.title,
      units: 0, returnedUnits: lineReturned[i]!,
      goodsNet: net, shippingIncome: 0, net, heldOut: 0, cogs, pool, before, ads: 0, after: before,
    };
  });

  const net = 0 - (refundGross - vat);
  const cogs = 0 - sum(lineCost);
  const returnShipping = refund.returnShipping?.ore ?? 0;
  return {
    date: refund.date,
    kind: 'refund',
    refund,
    lines,
    totals: {
      ...zeroTotals(),
      refundGross,
      vat: 0 - vat,
      net,
      cogs,
      shipping: returnShipping,
      variable: cogs + returnShipping,
      before: net - cogs - returnShipping,
      after: net - cogs - returnShipping,
    },
  };
}
