/**
 * "Forklar tallet" ned til ordrerne. Et beløb vises altid sammen med de poster, det er summen af:
 * én linje pr. ordre og, hvor det hører med, annoncer på dage uden salg og faste udgifter.
 * Alle beløb kommer fra motorens rapport; her regnes intet om.
 */
import { formatKr, type FixedCost, type Ore, type PeriodOrder, type PeriodReport, type ProductRow, type Range } from '@reel/engine';
import { day, plural } from './format.ts';

export interface Line {
  label: string;
  value: string;
  /** Beløbet med fortegn, når linjen indgår i en sum. */
  ore?: Ore;
  total?: boolean;
}

export interface Item {
  label: string;
  value: string;
  ore?: Ore;
  /** Ordrenummeret, når linjen er en ordre. */
  order?: number;
}

export interface Parts {
  title: string;
  items: Item[];
  total: Line;
}

export interface Breakdown {
  title: string;
  /** Én sætning uden fagudtryk. */
  meaning: string;
  /** Regnestykket linje for linje. */
  rows: Line[];
  /** Posterne bag tallet. Beløbene i hver gruppe summerer til gruppens total. */
  parts?: Parts[];
  note?: string;
  link?: { href: string; text: string };
}

/** Det, et beløb for en periode bygger på. */
export interface Source {
  orders: readonly PeriodOrder[];
  unallocatedDays: readonly { date: string; ore: Ore }[];
  fixed: readonly { date: string; label: string; ore: Ore }[];
}

export const sourceOf = (report: PeriodReport, data: { fixedCosts: readonly FixedCost[] }): Source => ({
  orders: report.orders,
  unallocatedDays: report.unallocatedDays,
  fixed: data.fixedCosts.filter((f) => f.date >= report.from && f.date <= report.to),
});

type PerOrder = (order: PeriodOrder) => Ore;

interface Amount {
  label: string;
  order: PerOrder;
  /** Fortegnet, annoncer på dage uden salg indgår med. Udeladt = ikke med. */
  unallocated?: 1 | -1;
  /** Fortegnet, faste udgifter indgår med. */
  fixed?: 1 | -1;
}

const total = (key: keyof PeriodOrder['totals']): PerOrder => (order) => order.totals[key];

const AMOUNT_LIST = {
  paid: { label: 'Kunderne betalte (inkl. moms)', order: total('paidGross') },
  refund: { label: 'Refunderet (inkl. moms)', order: total('refundGross') },
  vat: { label: 'Moms', order: total('vat') },
  sales: { label: 'Omsætning (ekskl. moms)', order: total('net') },
  saleNet: { label: 'Salg ved købet, uden moms', order: (o) => (o.hasSale ? o.result.events[0]!.totals.net : 0) },
  heldOut: { label: 'Salg, der ikke er regnet med', order: total('heldOut') },
  cogs: { label: 'Varekøb', order: total('cogs') },
  shipping: { label: 'Fragt', order: total('shipping') },
  paymentFee: { label: 'Betalingsgebyrer', order: total('paymentFee') },
  fees: { label: 'Gebyrer, emballage og pluk/pak', order: (o) => o.totals.paymentFee + o.totals.packaging + o.totals.pickPack },
  variable: { label: 'Vare, fragt, gebyr og pakning', order: total('variable') },
  cm1: { label: 'Efter varekøb', order: (o) => o.totals.net - o.totals.heldOut - o.totals.cogs },
  before: { label: 'Før annoncer', order: total('before') },
  ads: { label: 'Annoncer', order: total('ads'), unallocated: 1 },
  result: { label: 'Efter annoncer', order: total('after'), unallocated: -1 },
  after: { label: 'Fortjeneste på ordrerne', order: total('after') },
  profit: { label: 'Resultat før skat', order: total('after'), unallocated: -1, fixed: -1 },
  expenses: { label: 'Udgifter i alt', order: (o) => o.totals.variable + o.totals.ads, unallocated: 1, fixed: 1 },
  fixed: { label: 'Faste udgifter', order: () => 0, fixed: 1 },
} satisfies Record<string, Amount>;

export type AmountKey = keyof typeof AMOUNT_LIST;
export const AMOUNTS: Record<AmountKey, Amount> = AMOUNT_LIST;

export const orderLabel = (order: PeriodOrder): string => {
  const { number, date, lines } = order.result.order;
  const items = lines.map((l) => (l.quantity > 1 ? `${l.quantity} × ${l.title}` : l.title)).join(', ');
  return `#${number} · ${day(date)} · ${items}${order.hasSale ? '' : ' (kun refusion i perioden)'}`;
};

const item = (label: string, ore: Ore, order?: number): Item =>
  ({ label, ore, value: formatKr(ore), ...(order === undefined ? {} : { order }) });

const group = (title: string, label: string, items: Item[]): Parts => {
  const ore = items.reduce((a, i) => a + (i.ore ?? 0), 0);
  return { title, items, total: { label, ore, value: formatKr(ore), total: true } };
};

/** Posterne bag et periodebeløb. Poster på 0 kr. udelades. */
export function amountParts(key: AmountKey, source: Source): Parts {
  const amount = AMOUNTS[key];
  const signed = (sign: 1 | -1, ore: Ore) => sign * ore || 0;
  const orders = source.orders.map((o) => item(orderLabel(o), amount.order(o), o.result.order.number));
  const unallocated = amount.unallocated
    ? source.unallocatedDays.map((d) => item(`Annoncer ${day(d.date)}, en dag uden salg`, signed(amount.unallocated!, d.ore))) : [];
  const fixed = amount.fixed ? source.fixed.map((f) => item(`${f.label}, ${day(f.date)}`, signed(amount.fixed!, f.ore))) : [];
  return group(`${amount.label}, post for post`, amount.label, [...orders, ...unallocated, ...fixed].filter((i) => i.ore !== 0));
}

/** Et antal og ordrerne, der er talt. Ud for hver står ordrens fortjeneste i perioden. */
export function countParts(title: string, orders: readonly PeriodOrder[]): Parts {
  return {
    title: `${title}, ordre for ordre`,
    items: orders.map((o) => ({
      label: orderLabel(o), order: o.result.order.number, value: o.incomplete ? 'Ufuldstændig' : formatKr(o.totals.after),
    })),
    total: { label: title, value: plural(orders.length, 'ordre', 'ordrer'), total: true },
  };
}

export const PRODUCT_LABEL = {
  units: 'Solgt', returned: 'Retur', net: 'Omsætning (ekskl. moms)', cogs: 'Varekøb', pool: 'Fragt, gebyr og pakning',
  ads: 'Annoncer', heldOut: 'Salg, der ikke er regnet med', after: 'Fortjeneste efter returer',
  refundEffect: 'Virkning af returer og refusioner', beforeReturns: 'Fortjeneste før returer',
} as const;
export type ProductKey = keyof typeof PRODUCT_LABEL;

/** Varens egen andel af én ordre i perioden, hentet fra motorens linjeposter. */
export function productAmount(productId: string, order: PeriodOrder, key: ProductKey, range: Range): number {
  let sum = 0;
  for (const event of order.result.events) {
    if (event.date < range.from || event.date > range.to) continue;
    for (const line of event.lines) {
      if (line.productId !== productId) continue;
      if (key === 'units') sum += line.units;
      else if (key === 'returned') sum += line.returnedUnits;
      else if (key === 'refundEffect') sum += event.kind === 'refund' ? line.after : 0;
      else if (key === 'beforeReturns') sum += event.kind === 'sale' ? line.after : 0;
      else sum += line[key];
    }
  }
  return sum;
}

export function productParts(row: ProductRow, key: ProductKey, range: Range): Parts {
  const count = key === 'units' || key === 'returned';
  const show = (value: number) => (count ? `${value} stk.` : formatKr(value));
  const items = row.orders.map(({ order }): Item => {
    const value = productAmount(row.productId, order, key, range);
    return { label: orderLabel(order), order: order.result.order.number, ore: value, value: show(value) };
  }).filter((i) => i.ore !== 0);
  const sum = items.reduce((a, i) => a + i.ore!, 0);
  return {
    title: `${row.title}: ${PRODUCT_LABEL[key].toLowerCase()}, ordre for ordre`,
    items,
    total: { label: PRODUCT_LABEL[key], ore: sum, value: show(sum), total: true },
  };
}
