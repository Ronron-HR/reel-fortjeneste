import { computeOrder, saleRevenue, sumTotals, type OrderResult, type Totals } from './calc.ts';
import { allocate, marginTenths, perUnit, wholePercent, type Ore } from './money.ts';
import { COST_KEYS, isEstimate, type Dataset, type IsoDate } from './types.ts';

export interface Computed {
  orders: OrderResult[];
  /** Annonceudgift på dage uden salg, pr. dato. */
  unallocatedAds: Map<IsoDate, Ore>;
}

/** En dags annonceudgift fordeles på dagens ordrer efter nettoomsætning. */
export function computeDataset(data: Dataset): Computed {
  const adsByDate = new Map<IsoDate, Ore>();
  for (const ad of data.adSpend) adsByDate.set(ad.date, (adsByDate.get(ad.date) ?? 0) + ad.ore);

  const ordered = [...data.orders].sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
  const byDate = new Map<IsoDate, typeof ordered>();
  for (const order of ordered) byDate.set(order.date, [...(byDate.get(order.date) ?? []), order]);

  const orderAds = new Map<string, Ore>();
  const unallocatedAds = new Map<IsoDate, Ore>();
  for (const [date, ore] of adsByDate) {
    const day = byDate.get(date) ?? [];
    const weights = day.map((o) => saleRevenue(o).net);
    if (weights.every((w) => w === 0)) {
      unallocatedAds.set(date, ore);
      continue;
    }
    allocate(ore, weights).forEach((share, i) => orderAds.set(day[i]!.id, share));
  }
  return { orders: ordered.map((o) => computeOrder(o, orderAds.get(o.id) ?? 0)), unallocatedAds };
}

export interface Range {
  from: IsoDate;
  to: IsoDate;
}

export interface PeriodOrder {
  result: OrderResult;
  /** Kun det, der er bogført i perioden. */
  totals: Totals;
  hasSale: boolean;
  refundsInPeriod: number;
  refundsOutside: number;
  incomplete: boolean;
  simulated: boolean;
}

export interface ProductOrder {
  order: PeriodOrder;
  units: number;
  returnedUnits: number;
  net: Ore;
  after: Ore;
  incomplete: boolean;
}

export interface ProductRow {
  productId: string;
  title: string;
  units: number;
  returnedUnits: number;
  net: Ore;
  after: Ore;
  perUnit: Ore | null;
  linesWithoutCost: number;
  incomplete: boolean;
  simulated: boolean;
  orders: ProductOrder[];
}

export interface PeriodReport extends Range {
  orders: PeriodOrder[];
  totals: Totals;
  adsAllocated: Ore;
  adsUnallocated: Ore;
  adsTotal: Ore;
  unallocatedDays: { date: IsoDate; ore: Ore }[];
  /** Periodens resultat efter annoncer. */
  result: Ore;
  fixed: Ore;
  afterFixed: Ore;
  margin: number | null;
  coverage: { lines: number; missing: number; percent: number | null };
  /** Antal omkostningsbeløb i periodens salg: kostpris pr. linje og de fire ordreomkostninger. */
  dataQuality: { actual: number; estimated: number; missing: number };
  /** Den del af periodens omkostninger (inkl. faste), der er skøn. */
  estimatedCosts: Ore;
  /** Ordrer i perioden, hvor andet end kostprisen mangler. */
  ordersMissingOther: number;
  incomplete: boolean;
  simulated: boolean;
  products: ProductRow[];
}

const inRange = (date: IsoDate, range: Range) => date >= range.from && date <= range.to;

export function buildReport(computed: Computed, range: Range, data: Pick<Dataset, 'fixedCosts'>): PeriodReport {
  const orders: PeriodOrder[] = [];
  const products = new Map<string, ProductRow>();
  let lineCount = 0;
  let missingCount = 0;

  for (const result of computed.orders) {
    const events = result.events.filter((e) => inRange(e.date, range));
    if (events.length === 0) continue;
    const hasSale = events.some((e) => e.kind === 'sale');
    const refundsInPeriod = events.filter((e) => e.kind === 'refund').length;
    const order: PeriodOrder = {
      result,
      totals: sumTotals(events.map((e) => e.totals)),
      hasSale,
      refundsInPeriod,
      refundsOutside: result.order.refunds.length - refundsInPeriod,
      incomplete: result.missing.length > 0,
      simulated: result.order.costs.shipping.source === 'Simuleret',
    };
    orders.push(order);
    if (hasSale) {
      lineCount += result.order.lines.length;
      missingCount += result.linesWithoutCost.length;
    }

    for (const event of events) {
      for (const line of event.lines) {
        if (event.kind === 'refund' && line.net === 0 && line.cogs === 0 && line.pool === 0) continue;
        let row = products.get(line.productId);
        if (!row) {
          row = {
            productId: line.productId, title: line.title, units: 0, returnedUnits: 0, net: 0, after: 0,
            perUnit: null, linesWithoutCost: 0, incomplete: false, simulated: false, orders: [],
          };
          products.set(line.productId, row);
        }
        let entry = row.orders.find((o) => o.order === order);
        if (!entry) {
          entry = { order, units: 0, returnedUnits: 0, net: 0, after: 0, incomplete: false };
          row.orders.push(entry);
        }
        for (const target of [row, entry]) {
          target.units += line.units;
          target.returnedUnits += line.returnedUnits;
          target.net += line.net;
          target.after += line.after;
        }
        const incomplete = event.kind === 'sale' &&
          (result.linesWithoutCost.includes(line.lineId) || result.missing.some((m) => m !== 'unitCost'));
        entry.incomplete ||= incomplete;
        row.incomplete ||= incomplete;
        row.simulated ||= order.simulated;
        if (event.kind === 'sale' && result.linesWithoutCost.includes(line.lineId)) row.linesWithoutCost += 1;
      }
    }
  }
  for (const row of products.values()) row.perUnit = perUnit(row.after, row.units);

  const totals = sumTotals(orders.map((o) => o.totals));
  const unallocatedDays = [...computed.unallocatedAds]
    .filter(([date]) => inRange(date, range))
    .map(([date, ore]) => ({ date, ore }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const adsUnallocated = unallocatedDays.reduce((a, d) => a + d.ore, 0);
  const result = totals.after - adsUnallocated;
  const fixedInRange = data.fixedCosts.filter((f) => inRange(f.date, range));
  const fixed = fixedInRange.reduce((a, f) => a + f.ore, 0);

  const dataQuality = { actual: 0, estimated: 0, missing: 0 };
  let estimatedCosts = fixedInRange.filter(isEstimate).reduce((a, f) => a + f.ore, 0);
  for (const { result: { order }, hasSale } of orders) {
    if (!hasSale) continue;
    const amounts = [
      ...order.lines.map((l) => ({ value: l.unitCost, quantity: l.quantity })),
      ...COST_KEYS.map((k) => ({ value: order.costs[k], quantity: 1 })),
    ];
    for (const { value, quantity } of amounts) {
      if (value.ore === null) dataQuality.missing += 1;
      else if (isEstimate(value)) {
        dataQuality.estimated += 1;
        estimatedCosts += value.ore * quantity;
      } else dataQuality.actual += 1;
    }
  }

  return {
    ...range,
    orders,
    totals,
    adsAllocated: totals.ads,
    adsUnallocated,
    adsTotal: totals.ads + adsUnallocated,
    unallocatedDays,
    result,
    fixed,
    afterFixed: result - fixed,
    margin: marginTenths(result, totals.net),
    coverage: { lines: lineCount, missing: missingCount, percent: wholePercent(lineCount - missingCount, lineCount) },
    dataQuality,
    estimatedCosts,
    ordersMissingOther: orders.filter((o) => o.hasSale && o.result.missing.some((m) => m !== 'unitCost')).length,
    incomplete: orders.some((o) => o.hasSale && o.incomplete),
    simulated: orders.some((o) => o.simulated),
    products: [...products.values()].sort((a, b) => b.after - a.after || a.title.localeCompare(b.title, 'da')),
  };
}

/** Ordrer med lavest bidrag efter annoncer. Ordrer med manglende tal rangeres ikke. */
export const lowestOrders = (report: PeriodReport, count = 5): PeriodOrder[] =>
  report.orders
    .filter((o) => !o.incomplete)
    .sort((a, b) => a.totals.after - b.totals.after || a.result.order.number - b.result.order.number)
    .slice(0, count);
