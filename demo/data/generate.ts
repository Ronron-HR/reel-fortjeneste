/** Fiktive ordrer for Fjordlin. Fast seed: samme data ved hver build. */
import { costOn, emptyDataset, mergeImport, type CostPeriod, type Dataset, type Known, type Order, type OrderLine } from '@reel/engine';
import { FACIT } from './facit.ts';
import { DATA_RANGE, FACIT_RANGE } from './periods.ts';

interface Product {
  id: string;
  title: string;
  price: number;
  weight: number;
  costs: CostPeriod[];
}

const since = (ore: number): CostPeriod => ({ from: '2026-01-01', ore });

export const PRODUCTS: Product[] = [
  { id: 't-shirt', title: 'T-shirt', price: 37500, weight: 40, costs: [since(9500), { from: '2026-11-10', ore: 10500 }] },
  { id: 'hoodie', title: 'Hoodie', price: 37500, weight: 26, costs: [since(7200)] },
  { id: 'stroemper', title: 'Strømper', price: 10000, weight: 14, costs: [since(3000)] },
  { id: 'kasket', title: 'Kasket', price: 11250, weight: 10, costs: [since(4000)] },
  { id: 'sweatshirt', title: 'Sweatshirt', price: 43750, weight: 7, costs: [since(16000)] },
  { id: 'mulepose', title: 'Mulepose', price: 7500, weight: 6, costs: [since(2200)] },
];

const SEED = 20261024;
const NO_SALES_DAY = '2026-11-15';
const REFUND_ORDER_DAY = '2026-11-12';
const UNKNOWN_COST_DAY = '2026-11-18';

/** mulberry32: lille deterministisk talgenerator. Returnerer heltal i [0, max). */
export function random(seed: number) {
  let state = seed;
  return (max: number): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % max;
  };
}

export function days(from: string, to: string): string[] {
  const result: string[] = [];
  for (const day = new Date(`${from}T00:00:00Z`); day.toISOString().slice(0, 10) <= to; day.setUTCDate(day.getUTCDate() + 1)) {
    result.push(day.toISOString().slice(0, 10));
  }
  return result;
}

const known = (ore: number | null): Known => ({ ore, source: 'Demodata' });
const product = (id: string) => PRODUCTS.find((p) => p.id === id)!;
const integerDivide = (a: number, b: number) => (a - (a % b)) / b;

type Draft = Omit<Order, 'id' | 'number' | 'lines'> & { lines: Omit<OrderLine, 'id'>[]; tag?: string };

function draftLine(id: string, date: string, quantity: number, discountGross: number): Omit<OrderLine, 'id'> {
  const item = product(id);
  return {
    productId: item.id, title: item.title, quantity, listGross: item.price * quantity, discountGross,
    unitCost: known(costOn(item.costs, date)),
  };
}

function draftOrder(date: string, lines: Omit<OrderLine, 'id'>[], next: (max: number) => number): Draft {
  const goods = lines.reduce((a, l) => a + l.listGross - l.discountGross, 0);
  const units = lines.reduce((a, l) => a + l.quantity, 0);
  const free = goods >= 37500;
  return {
    date, source: 'Demodata', lines, refunds: [],
    shippingCharge: free ? { status: 'free' } : { status: 'charged', gross: 3750 },
    costs: {
      shipping: known(next(2) ? 4500 : 3900),
      // Intet faktisk gebyr: det skønnes af reglen for betalingsmetoden (data/rules.ts).
      paymentFee: known(null),
      packaging: known(units > 1 ? 600 : 500),
      pickPack: known(units > 1 ? 1200 : 800),
    },
  };
}

export function randomOrder(date: string, next: (max: number) => number): Draft {
  const totalWeight = PRODUCTS.reduce((a, p) => a + p.weight, 0);
  const pick = (): Product => {
    let ticket = next(totalWeight);
    return PRODUCTS.find((p) => (ticket -= p.weight) < 0)!;
  };
  const chosen = [pick()];
  if (next(100) < 22) {
    const second = pick();
    if (second.id !== chosen[0]!.id) chosen.push(second);
  }
  const lines = chosen.map((p) => {
    const quantity = (p.id === 't-shirt' && next(100) < 30) || (p.id === 'stroemper' && next(100) < 25) ? 2 : 1;
    // T-shirts sælges ofte på kampagne; øvrige varer får sjældent 10 % rabat.
    let discount = 0;
    if (p.id === 't-shirt' && next(100) < 75) discount = (next(2) ? 12500 : 6250) * quantity;
    else if (next(100) < 8) discount = integerDivide(p.price * quantity, 10);
    return draftLine(p.id, date, quantity, discount);
  });
  return draftOrder(date, lines, next);
}

export function buildDrafts(): Draft[] {
  const next = random(SEED);
  const drafts: Draft[] = [];
  for (const date of days(DATA_RANGE.from, DATA_RANGE.to)) {
    if ((date >= FACIT_RANGE.from && date <= FACIT_RANGE.to) || date === NO_SALES_DAY) continue;
    const count = 2 + next(3);
    for (let i = 0; i < count; i++) drafts.push(randomOrder(date, next));
    if (date === REFUND_ORDER_DAY) {
      drafts.push({ ...draftOrder(date, [draftLine('hoodie', date, 1, 0), draftLine('t-shirt', date, 1, 0)], next), tag: 'refund' });
    }
    if (date === UNKNOWN_COST_DAY) {
      const sweatshirt = { ...draftLine('sweatshirt', date, 1, 0), unitCost: known(null) };
      drafts.push({ ...draftOrder(date, [sweatshirt, draftLine('stroemper', date, 1, 0)], next), tag: 'unknown-cost' });
    }
  }
  return drafts;
}

export function buildImportBatch(): Dataset {
  const drafts = buildDrafts();
  const before = drafts.filter((d) => d.date < FACIT_RANGE.from).length;
  let earlier = 1041 - before;
  let later = 1044;
  const orders: Order[] = drafts.map(({ tag, ...draft }) => {
    const number = draft.date < FACIT_RANGE.from ? earlier++ : later++;
    const lines = draft.lines.map((l, i) => ({ ...l, id: `${number}-${i + 1}` }));
    const order: Order = { ...draft, id: `ordre-${number}`, number, lines };
    if (tag === 'refund') {
      order.refunds = [{
        id: `refusion-${number}`,
        date: '2026-11-19',
        returnShipping: { ore: 3900, source: 'Demodata' },
        items: [
          { lineId: lines[0]!.id, amountGross: 37500, restockedQuantity: 1, note: 'Hoodie retur på salgbart lager' },
          { lineId: lines[1]!.id, amountGross: 7500, restockedQuantity: 0, note: 'Kompensation for skævt tryk, ingen returvare' },
        ],
      }];
    }
    return order;
  });

  const next = random(SEED + 1);
  const adSpend: Dataset['adSpend'] = [];
  for (const date of days(DATA_RANGE.from, DATA_RANGE.to)) {
    if (date >= FACIT_RANGE.from && date <= FACIT_RANGE.to) continue;
    adSpend.push({ date, channel: 'Meta', ore: (70 + next(90)) * 100, source: 'Demodata' });
    if (next(100) < 40) adSpend.push({ date, channel: 'Google', ore: (30 + next(50)) * 100, source: 'Demodata' });
  }
  const fixedCosts: Dataset['fixedCosts'] = ['2026-10-26', '2026-11-09', '2026-11-16'].map((date) => ({
    id: `fast-${date}`, date, label: 'Abonnement og apps', ore: 8000, source: 'Demodata',
  }));

  return {
    orders: [...orders, ...FACIT.orders],
    adSpend: [...adSpend, ...FACIT.adSpend],
    fixedCosts: [...fixedCosts, ...FACIT.fixedCosts],
  };
}

export const buildDemoDataset = (): Dataset => mergeImport(emptyDataset(), buildImportBatch());
