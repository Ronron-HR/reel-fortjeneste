/**
 * Præsentationens nøgletal. Alle beløb kommer fra motorens rapport; her grupperes og sammenlignes de kun.
 */
import {
  allocate, marginTenths, sumTotals, type Computed, type Dataset, type Ore, type OrderResult, type PeriodOrder, type PeriodReport,
  type Range,
} from '@reel/engine';
import { shipmentOf, type Carrier } from '../data/carriers.ts';
import { methodOf, METHODS, type Method } from '../data/payments.ts';

export interface Kpis {
  /** Omsætning (ekskl. moms) = nettoomsætning efter rabat og refusion. */
  sales: Ore;
  /** Varekøb, fragt, gebyrer, emballage, pluk/pak, annoncer og faste udgifter. */
  expenses: Ore;
  /** Ikke regnet med: salg uden kendte omkostninger. */
  excluded: Ore;
  /** Resultat før skat = salg − udgifter − ikke regnet med. */
  profit: Ore;
  /** Fortjenstmargin i tiendedele procent. null uden positivt salg. */
  margin: number | null;
}

export function kpis(report: PeriodReport): Kpis {
  const t = report.totals;
  const expenses = t.variable + report.adsTotal + report.fixed;
  const profit = t.net - expenses - t.heldOut;
  return { sales: t.net, expenses, excluded: t.heldOut, profit, margin: marginTenths(profit, t.net) };
}

const DAY = 86_400_000;
const time = (date: string) => Date.parse(`${date}T00:00:00Z`);
const iso = (value: number) => new Date(value).toISOString().slice(0, 10);

export function datesIn(range: Range): string[] {
  const dates: string[] = [];
  for (let t = time(range.from); t <= time(range.to); t += DAY) dates.push(iso(t));
  return dates;
}

/** Lige så mange dage umiddelbart før. null, når historikken ikke dækker hele den periode. */
export function previousRange(range: Range, historyStart: string): Range | null {
  const length = time(range.to) - time(range.from) + DAY;
  const from = iso(time(range.from) - length);
  return from < historyStart ? null : { from, to: iso(time(range.from) - DAY) };
}

/** Relativ ændring i tiendedele procent. null, når der intet er at sammenligne med. */
export const change = (current: Ore, previous: Ore): number | null =>
  previous === 0 ? null : marginTenths(current - previous, Math.abs(previous));

export interface Day extends Kpis {
  date: string;
}

/** Hver dags tal, med de faste udgifter på den dag, de er dateret. */
export const dailySeries = (report: (range: Range) => PeriodReport, range: Range): Day[] =>
  datesIn(range).map((date) => ({ date, ...kpis(report({ from: date, to: date })) }));

/**
 * Tal pr. dag til graferne. Periodens faste udgifter fordeles jævnt på dagene (største rest i øre),
 * så ingen dag bærer et helt abonnement, og dagene stadig summerer til periodens tal.
 */
export function graphSeries(report: (range: Range) => PeriodReport, range: Range): Day[] {
  const fixed = report(range).fixed;
  const dates = datesIn(range);
  const shares = allocate(fixed, dates.map(() => 1));
  return dates.map((date, i) => {
    const own = report({ from: date, to: date });
    const day = kpis(own);
    const moved = shares[i]! - own.fixed;
    const profit = day.profit - moved;
    return { date, ...day, expenses: day.expenses + moved, profit, margin: marginTenths(profit, day.sales) };
  });
}

/** Periodens betalingsgebyrer pr. metode. Metoder uden ordrer udelades. */
export function feesByMethod(report: PeriodReport): { method: Method; orders: number; fee: Ore }[] {
  return METHODS.map((method) => {
    const own = report.orders.filter((o) => methodOf(o.result.order) === method);
    return { method, orders: own.filter((o) => o.hasSale).length, fee: own.reduce((a, o) => a + o.totals.paymentFee, 0) };
  }).filter((row) => row.orders > 0 || row.fee !== 0);
}

export interface Step {
  key: 'start' | 'refund' | 'vat' | 'goods' | 'shipping' | 'fees' | 'ads' | 'fixed' | 'expenses' | 'excluded' | 'profit';
  label: string;
  /** Beløbet, der vises: start og slut som de er, fradrag med fortegn. */
  amount: Ore;
  /** Søjlens to ender på den fælles skala. */
  from: Ore;
  to: Ore;
  kind: 'total' | 'cost' | 'excluded' | 'result';
}

/** Vandfald: start, fradrag i trappeform, resultat. Nulfradrag udelades. */
function waterfall(
  start: [string, Ore],
  deductions: [Step['key'], string, Ore][],
  result: [string, Ore],
): Step[] {
  let running = start[1];
  const steps: Step[] = [{ key: 'start', label: start[0], amount: running, from: 0, to: running, kind: 'total' }];
  for (const [key, label, value] of deductions) {
    if (value === 0) continue;
    steps.push({
      key, label, amount: 0 - value, from: running, to: running - value, kind: key === 'excluded' ? 'excluded' : 'cost',
    });
    running -= value;
  }
  if (running !== result[1]) throw new Error('Vandfaldet summerer ikke til resultatet');
  steps.push({ key: 'profit', label: result[0], amount: running, from: 0, to: running, kind: 'result' });
  return steps;
}

/** "Fra salg til fortjeneste" for en periode. Moms indgår ikke. */
export function periodWaterfall(report: PeriodReport): Step[] {
  const t = report.totals;
  const { sales, excluded, profit } = kpis(report);
  return waterfall(['Omsætning', sales], [
    ['goods', 'Varekøb', t.cogs],
    ['shipping', 'Fragt', t.shipping],
    ['fees', 'Gebyrer, emballage, pluk/pak', t.paymentFee + t.packaging + t.pickPack],
    ['ads', 'Annoncer', report.adsTotal],
    ['fixed', 'Faste udgifter', report.fixed],
    ['excluded', 'Ikke regnet med', excluded],
  ], ['Resultat før skat', profit]);
}

/** Det lille vandfald på ordresiden: fra kundens betaling til fortjenesten på ordren. */
export function orderWaterfall(order: OrderResult): Step[] {
  const t = sumTotals(order.events.map((e) => e.totals));
  return waterfall(['Betalt', t.paidGross], [
    ['refund', 'Refunderet', t.refundGross],
    ['vat', 'Moms', t.vat],
    ['expenses', 'Udgifter', t.variable + t.ads],
    ['excluded', 'Ikke med', t.heldOut],
  ], [t.after < 0 ? 'Tab' : 'Tilbage', t.after]);
}

/**
 * Kun ordrer sendt med ét fragtfirma. Ordrerne er allerede beregnet, så hver beholder sin andel af
 * annoncerne. Firmaet findes ud fra data uden simulering.
 */
export function byCarrier(computed: Computed, source: Pick<Dataset, 'orders'>, carrier: Carrier): Computed {
  const ids = new Set(source.orders.filter((o) => shipmentOf(o)?.carrier === carrier).map((o) => o.id));
  return { orders: computed.orders.filter((o) => ids.has(o.order.id)), unallocatedAds: new Map() };
}

/** Ordrer med et kendt tab i perioden. Ordrer med manglende tal tælles for sig. */
export const lossOrders = (report: PeriodReport): PeriodOrder[] =>
  report.orders.filter((o) => !o.incomplete && o.totals.after < 0);

export const incompleteOrders = (report: PeriodReport): PeriodOrder[] =>
  report.orders.filter((o) => o.hasSale && o.incomplete);
