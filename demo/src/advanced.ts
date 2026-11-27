/** Avanceret tilstand: ekstra nøgletal, sammenligning, filtre og eksport. Rene funktioner. */
import {
  adEfficiency, COST_KEYS, isEstimate, isIsoDate, type Dataset, type Known, type Ore, type PeriodOrder, type PeriodReport,
  type ProductRow, type Range,
} from '@reel/engine';
import { channelOf, type Channel } from '../data/channels.ts';
import { methodOf } from '../data/payments.ts';
import { DATA_RANGE, FULL_RANGE } from '../data/periods.ts';
import { kpis, previousRange } from './model.ts';

export type SourceKind = 'faktisk' | 'skøn' | 'mangler' | 'simuleret';

/** Den svageste kilde vinder: mangler, derefter simuleret, derefter skøn. */
export function sourceKind(values: readonly Known[]): SourceKind {
  if (values.some((v) => v.ore === null)) return 'mangler';
  if (values.some((v) => v.source === 'Simuleret')) return 'simuleret';
  return values.some(isEstimate) ? 'skøn' : 'faktisk';
}

export const costValues = (order: PeriodOrder['result']['order']): Known[] =>
  [...order.lines.map((l) => l.unitCost), ...COST_KEYS.map((k) => order.costs[k])];

export const orderSource = (order: PeriodOrder): SourceKind => sourceKind(costValues(order.result.order));

export function metrics(report: PeriodReport) {
  const t = report.totals;
  const sales = report.orders.filter((o) => o.hasSale);
  const net = sales.reduce((a, o) => a + o.result.events[0]!.totals.net, 0);
  const paid = sales.reduce((a, o) => a + o.result.events[0]!.totals.paidGross, 0);
  const average = (ore: Ore) => (sales.length ? Math.round(ore / sales.length) : null);
  return {
    orders: sales.length,
    /** Efter varekøb. Salg med manglende omkostning er ikke med. */
    cm1: t.net - t.heldOut - t.cogs,
    /** Efter fragt, gebyrer, emballage og pluk/pak. */
    cm2: t.before,
    /** Efter al annonceudgift. */
    cm3: report.result,
    orderValue: average(net),
    orderValueGross: average(paid),
    profitPerOrder: sales.length ? Math.floor(report.result / sales.length) : null,
    ads: adEfficiency(report),
  };
}

/** Annonceudgift pr. kanal og salget, der (opdigtet) er tilskrevet kanalen. */
export function channelRoas(report: PeriodReport, data: Pick<Dataset, 'adSpend'>) {
  const spend = new Map<string, Ore>();
  for (const ad of data.adSpend) {
    if (ad.date >= report.from && ad.date <= report.to) spend.set(ad.channel, (spend.get(ad.channel) ?? 0) + ad.ore);
  }
  return [...spend].sort(([a], [b]) => a.localeCompare(b)).map(([channel, ore]) => {
    const sales = report.orders.filter((o) => o.hasSale && channelOf(o.result.order) === (channel as Channel))
      .reduce((a, o) => a + o.result.events[0]!.totals.net, 0);
    return { channel, spend: ore, sales, roas: ore > 0 ? Math.round((sales * 100) / ore) : null };
  });
}

export type CompareKind = 'forrige' | 'valg' | 'sidsteaar';

const yearBefore = (date: string): string => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  // 29. februar findes ikke året før.
  const day = m === 2 && d === 29 ? 28 : d;
  return `${y - 1}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

/** Perioden, der sammenlignes med. null ved en ugyldig egen periode. */
export function compareRange(kind: CompareKind, range: Range, custom: { from: string; to: string }): Range | null {
  if (kind === 'sidsteaar') return { from: yearBefore(range.from), to: yearBefore(range.to) };
  if (kind === 'valg') {
    return isIsoDate(custom.from) && isIsoDate(custom.to) && custom.from <= custom.to ? { ...custom } : null;
  }
  // Forrige periode kan ligge uden for data; så siger tabellen "Ingen data".
  return previousRange(range, '0000-01-01');
}

/** Der sammenlignes kun med perioder, data dækker helt. */
export const hasData = (range: Range): boolean => range.from >= FULL_RANGE.from && range.to <= DATA_RANGE.to;

export interface Filters {
  product: string;
  method: string;
  result: '' | 'tab' | 'overskud';
  data: '' | 'skoen' | 'mangler';
}

export const filtersFrom = (query: URLSearchParams): Filters => ({
  product: query.get('vare') ?? '',
  method: query.get('betaling') ?? '',
  result: (['tab', 'overskud'] as const).find((v) => v === query.get('resultat')) ?? '',
  data: (['skoen', 'mangler'] as const).find((v) => v === query.get('data')) ?? '',
});

export function matches(order: PeriodOrder, filters: Filters): boolean {
  const { result, product, method, data } = filters;
  const source = order.result.order;
  if (product && !source.lines.some((l) => l.productId === product)) return false;
  if (method && methodOf(source) !== method) return false;
  // Ordrer med manglende data er hverken tab eller overskud.
  if (result && (order.incomplete || (order.totals.after < 0) !== (result === 'tab'))) return false;
  if (data === 'skoen' && !costValues(source).some(isEstimate)) return false;
  if (data === 'mangler' && !order.incomplete) return false;
  return true;
}

/** Varens omkostninger i perioden, summeret fra ordrelinjerne. */
export function productCosts(row: ProductRow, range: Range) {
  const total = { cogs: 0, pool: 0, ads: 0, heldOut: 0 };
  for (const { order } of row.orders) {
    for (const event of order.result.events) {
      if (event.date < range.from || event.date > range.to) continue;
      for (const line of event.lines.filter((l) => l.productId === row.productId)) {
        total.cogs += line.cogs;
        total.pool += line.pool;
        total.ads += line.ads;
        total.heldOut += line.heldOut;
      }
    }
  }
  return total;
}

export const productSource = (row: ProductRow): SourceKind => sourceKind(row.orders.flatMap(({ order }) => {
  const source = order.result.order;
  return [...source.lines.filter((l) => l.productId === row.productId).map((l) => l.unitCost), ...COST_KEYS.map((k) => source.costs[k])];
}));

/** Øre som tal til regneark: "1234,56", uden tusindtalsprik. */
export const decimal = (ore: Ore | null): string => {
  if (ore === null) return '';
  const abs = Math.abs(ore);
  return `${ore < 0 ? '-' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
};

/** Semikolon og dansk decimalkomma, så Excel kan læse det. Tekst, der ligner en formel, gøres harmløs. */
export function csv(rows: readonly (readonly (string | number)[])[]): string {
  const cell = (value: string | number) => {
    let text = String(value);
    if (/^[=+@\t\r]|^-(?![\d,])/.test(text)) text = `'${text}`;
    return /[;"\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return rows.map((row) => row.map(cell).join(';')).join('\r\n') + '\r\n';
}

export function ordersCsv(orders: readonly PeriodOrder[]): string {
  const header = ['ordre', 'dato', 'varer', 'betalingsmetode', 'kunden betalte', 'moms', 'salg uden moms', 'kostpris', 'kostpris kilde',
    'fragt', 'fragt kilde', 'gebyr', 'gebyr kilde', 'emballage', 'emballage kilde', 'pluk/pak', 'pluk/pak kilde', 'annoncer',
    'ikke regnet med', 'fortjeneste', 'datagrundlag'];
  return csv([header, ...orders.map((o) => {
    const { order } = o.result;
    const t = o.totals;
    return [order.number, order.date, order.lines.map((l) => `${l.quantity} x ${l.title}`).join(', '), methodOf(order),
      decimal(t.paidGross - t.refundGross), decimal(t.vat), decimal(t.net), decimal(t.cogs), sourceKind(order.lines.map((l) => l.unitCost)),
      ...COST_KEYS.flatMap((key) => [decimal(order.costs[key].ore === null ? null : t[key]), sourceKind([order.costs[key]])]),
      decimal(t.ads), decimal(t.heldOut), decimal(t.after), orderSource(o)];
  })]);
}

export function productsCsv(report: PeriodReport): string {
  const header = ['produkt', 'solgt', 'retur', 'salg uden moms', 'kostpris', 'fragt, gebyr og pakning', 'annoncer', 'ikke regnet med',
    'fortjeneste efter returer', 'datagrundlag'];
  return csv([header, ...report.products.map((p) => {
    const c = productCosts(p, report);
    return [p.title, p.units, p.returnedUnits, decimal(p.net), decimal(c.cogs), decimal(c.pool), decimal(c.ads), decimal(c.heldOut),
      decimal(p.after), productSource(p)];
  })]);
}

/** Periodens regnestykke med kilde pr. post. */
export function statementRows(report: PeriodReport): [string, Ore, string][] {
  const t = report.totals;
  const sold = report.orders.filter((o) => o.hasSale);
  const kind = (values: (o: PeriodOrder) => Known[]) => {
    const kinds = sold.map((o) => sourceKind(values(o)));
    const count = (k: SourceKind) => kinds.filter((x) => x === k).length;
    const parts = (['skøn', 'mangler', 'simuleret'] as const).filter((k) => count(k) > 0).map((k) => `${k} på ${count(k)}`);
    return parts.length ? `${parts.join(', ')} af ${kinds.length} ordrer` : 'faktisk';
  };
  const cost = (key: (typeof COST_KEYS)[number]) => kind((o) => [o.result.order.costs[key]]);
  return [
    ['Kunden betalte', t.paidGross, 'faktisk'], ['Refunderet', 0 - t.refundGross, 'faktisk'], ['Moms', 0 - t.vat, 'beregnet'],
    ['Salg uden moms', t.net, 'beregnet'], ['Salg ikke regnet med', 0 - t.heldOut, 'beregnet'],
    ['Kostpris', 0 - t.cogs, kind((o) => o.result.order.lines.map((l) => l.unitCost))],
    ['Fragt', 0 - t.shipping, cost('shipping')], ['Betalingsgebyrer', 0 - t.paymentFee, cost('paymentFee')],
    ['Emballage', 0 - t.packaging, cost('packaging')], ['Pluk/pak', 0 - t.pickPack, cost('pickPack')],
    ['Annoncer', 0 - report.adsTotal, 'faktisk'],
    ['Faste udgifter', 0 - report.fixed, report.estimatedCosts > 0 && report.fixed > 0 ? 'se datagrundlag' : 'faktisk'],
    ['Reel fortjeneste', kpis(report).profit, 'beregnet'],
  ];
}

export const statementCsv = (report: PeriodReport): string => csv([
  ['post', 'beløb', 'kilde', 'fra', 'til'],
  ...statementRows(report).map(([label, ore, source]) => [label, decimal(ore), source, report.from, report.to]),
]);

/** Gemmer filen på brugerens egen maskine. Intet sendes. */
export function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }));
  const anchor = Object.assign(document.createElement('a'), { href: url, download: name });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
