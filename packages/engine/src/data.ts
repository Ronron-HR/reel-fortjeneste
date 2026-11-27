import { assertOre, type Ore } from './money.ts';
import { COST_KEYS, type Dataset, type IsoDate, type Order } from './types.ts';

export const emptyDataset = (): Dataset => ({ orders: [], adSpend: [], fixedCosts: [] });

export function isIsoDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}

function assertDate(date: string, label: string): void {
  if (!isIsoDate(date)) throw new Error(`${label}: ugyldig dato "${date}"`);
}

function validateOrder(order: Order): void {
  const at = `Ordre #${order.number}`;
  assertDate(order.date, at);
  if (order.lines.length === 0) throw new Error(`${at} har ingen varelinjer`);
  const quantities = new Map<string, number>();
  let paid = 0;
  for (const line of order.lines) {
    if (quantities.has(line.id)) throw new Error(`${at} har to linjer med id ${line.id}`);
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) throw new Error(`${at}: ugyldigt antal`);
    assertOre(line.listGross, `${at} listepris`);
    assertOre(line.discountGross, `${at} rabat`);
    if (line.discountGross > line.listGross) throw new Error(`${at}: rabatten er større end prisen`);
    if (line.unitCost.ore !== null) assertOre(line.unitCost.ore, `${at} kostpris`);
    quantities.set(line.id, line.quantity);
    paid += line.listGross - line.discountGross;
  }
  if (order.shippingCharge.status === 'charged') {
    assertOre(order.shippingCharge.gross, `${at} fragt`);
    paid += order.shippingCharge.gross;
  }
  for (const key of COST_KEYS) {
    const cost = order.costs[key].ore;
    if (cost !== null) assertOre(cost, `${at} ${key}`);
  }
  let refunded = 0;
  const restocked = new Map<string, number>();
  for (const refund of order.refunds) {
    assertDate(refund.date, `${at} refusion`);
    if (refund.returnShipping) assertOre(refund.returnShipping.ore, `${at} returfragt`);
    if (refund.date < order.date) throw new Error(`${at}: refusion dateret før ordren`);
    for (const item of refund.items) {
      assertOre(item.amountGross, `${at} refusionsbeløb`);
      refunded += item.amountGross;
      if (!Number.isSafeInteger(item.restockedQuantity) || item.restockedQuantity < 0) {
        throw new Error(`${at}: ugyldigt antal retur`);
      }
      if (item.lineId === null) {
        if (item.restockedQuantity > 0) throw new Error(`${at}: returvare uden varelinje`);
        continue;
      }
      const quantity = quantities.get(item.lineId);
      if (quantity === undefined) throw new Error(`${at}: refusion på ukendt linje ${item.lineId}`);
      const total = (restocked.get(item.lineId) ?? 0) + item.restockedQuantity;
      if (total > quantity) throw new Error(`${at}: flere varer retur end solgt`);
      restocked.set(item.lineId, total);
    }
  }
  if (refunded > paid) throw new Error(`${at}: refunderet mere end kunden betalte`);
}

/** Allerede registrerede kostpriser er historiske og overskrives ikke af en senere import. */
function keepHistoricalCosts(previous: Order | undefined, next: Order): Order {
  if (!previous) return next;
  const known = new Map(previous.lines.filter((l) => l.unitCost.ore !== null).map((l) => [l.id, l.unitCost]));
  return { ...next, lines: next.lines.map((l) => ({ ...l, unitCost: known.get(l.id) ?? l.unitCost })) };
}

/**
 * Idempotent import: samme ordre-id og samme annoncedag + kilde tæller kun én gang.
 * Nyeste version af en post erstatter den gamle.
 */
export function mergeImport(current: Dataset, batch: Partial<Dataset>): Dataset {
  const orders = new Map(current.orders.map((o) => [o.id, o]));
  for (const order of batch.orders ?? []) {
    validateOrder(order);
    orders.set(order.id, keepHistoricalCosts(orders.get(order.id), order));
  }
  const ads = new Map(current.adSpend.map((a) => [`${a.date}|${a.channel}`, a]));
  for (const ad of batch.adSpend ?? []) {
    assertDate(ad.date, 'Annonceudgift');
    assertOre(ad.ore, `Annonceudgift ${ad.date}`);
    ads.set(`${ad.date}|${ad.channel}`, ad);
  }
  const fixed = new Map(current.fixedCosts.map((f) => [f.id, f]));
  for (const cost of batch.fixedCosts ?? []) {
    assertDate(cost.date, 'Fast udgift');
    assertOre(cost.ore, `Fast udgift ${cost.date}`);
    fixed.set(cost.id, cost);
  }
  return {
    orders: [...orders.values()].sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number),
    adSpend: [...ads.values()].sort((a, b) => a.date.localeCompare(b.date) || a.channel.localeCompare(b.channel)),
    fixedCosts: [...fixed.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export interface CostPeriod {
  from: IsoDate;
  ore: Ore;
}

/** Kostprisen, der gjaldt på datoen. null, hvis ingen var registreret endnu. */
export function costOn(history: readonly CostPeriod[], date: IsoDate): Ore | null {
  const valid = history.filter((p) => p.from <= date).sort((a, b) => a.from.localeCompare(b.from));
  return valid.at(-1)?.ore ?? null;
}

/** "Prøv en anden fragtomkostning": samme data med butikkens fragtomkostning erstattet pr. ordre-id. */
export function withShippingScenario(data: Dataset, overrides: Readonly<Record<string, Ore>>): Dataset {
  return {
    ...data,
    orders: data.orders.map((order) => {
      const ore = Object.hasOwn(overrides, order.id) ? overrides[order.id] : undefined;
      if (ore === undefined) return order;
      assertOre(ore, 'Simuleret fragtomkostning');
      return { ...order, costs: { ...order.costs, shipping: { ore, source: 'Simuleret' as const } } };
    }),
  };
}
