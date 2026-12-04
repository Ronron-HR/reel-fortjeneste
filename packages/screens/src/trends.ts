/**
 * Udvikling måned for måned og år for år, regnet ud af motorens rapporter. En måned, der ikke er slut,
 * mærkes. Sæson er en iagttagelse af, hvad der er sket; prognosen er et skøn og siger det.
 */
import { marginTenths, perUnit, type IsoDate, type Ore, type PeriodReport, type Range } from '@reel/engine';
import { periodProfit } from './bridge.ts';
import { contribution } from './campaign.ts';
import { monthEnd } from './comparisons.ts';
import { yearBefore } from './compare.ts';

export interface Figures {
  /** Omsætning (ekskl. moms). */
  sales: Ore;
  /** Dækningsbidrag: efter variable udgifter og annoncer, før faste udgifter. */
  contribution: Ore;
  /** Fortjeneste efter faste udgifter, før skat. */
  profit: Ore;
  /** Alle registrerede udgifter. */
  costs: Ore;
  ads: Ore;
  /** Omsætning (ekskl. moms) pr. annoncekrone i hundrededele. */
  mer: number | null;
  orders: number;
  /** Gennemsnitligt omsætning ekskl. moms pr. ordre. */
  orderValue: Ore | null;
  margin: number | null;
  heldOut: Ore;
}

export function figures(report: PeriodReport): Figures {
  const orders = report.orders.filter((o) => o.hasSale).length;
  const profit = periodProfit(report);
  const sales = report.totals.net;
  return {
    sales, contribution: contribution(report), profit, costs: report.totals.variable + report.adsTotal + report.fixed,
    ads: report.adsTotal, mer: report.adsTotal > 0 ? Math.round((sales * 100) / report.adsTotal) : null,
    orders, orderValue: perUnit(sales, orders), margin: marginTenths(profit, sales), heldOut: report.totals.heldOut,
  };
}

export interface Month extends Figures {
  year: number;
  month: number;
  range: Range;
  partial: boolean;
  /** Solgte stk. pr. vare. */
  units: Record<string, number>;
}

export function monthly(report: (range: Range) => PeriodReport, covered: Range): Month[] {
  const months: Month[] = [];
  for (let from = covered.from; from <= covered.to;) {
    const end = monthEnd(from);
    const range = { from, to: end > covered.to ? covered.to : end };
    const found = report(range);
    months.push({
      ...figures(found), year: Number(from.slice(0, 4)), month: Number(from.slice(5, 7)), range, partial: range.to !== end,
      units: Object.fromEntries(found.products.map((p) => [p.productId, p.units])),
    });
    from = new Date(new Date(`${end}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
  }
  return months;
}

export interface Years {
  /** Hele det forrige år. */
  last: { range: Range; figures: Figures };
  /** I år til og med i dag, og samme datoer sidste år. */
  now: { range: Range; figures: Figures };
  same: { range: Range; figures: Figures };
}

export function years(report: (range: Range) => PeriodReport, today: IsoDate): Years {
  const year = Number(today.slice(0, 4));
  const make = (range: Range) => ({ range, figures: figures(report(range)) });
  return {
    last: make({ from: `${year - 1}-01-01`, to: `${year - 1}-12-31` }),
    now: make({ from: `${year}-01-01`, to: today }),
    same: make({ from: `${year - 1}-01-01`, to: yearBefore(today) }),
  };
}

export interface Season {
  productId: string;
  /** Stk. pr. måned i det seneste hele år. */
  units: number[];
  total: number;
  /** De tre sammenhængende måneder med flest solgte og deres andel i hele procent. */
  peak: { from: number; to: number; share: number };
  /** Det samme tremåneders vindue i år, hvis alle tre er afsluttet. */
  thisYear: number | null;
  thatWindow: number;
}

export function seasons(months: readonly Month[], year: number): Season[] {
  const ids = [...new Set(months.flatMap((m) => Object.keys(m.units)))];
  const of = (y: number, month: number) => months.find((m) => m.year === y && m.month === month);
  return ids.map((productId) => {
    const units = Array.from({ length: 12 }, (_, i) => of(year, i + 1)?.units[productId] ?? 0);
    const total = units.reduce((a, b) => a + b, 0);
    let best = { from: 1, to: 3, sum: -1 };
    for (let start = 0; start < 12; start++) {
      const sum = [0, 1, 2].reduce((a, k) => a + units[(start + k) % 12]!, 0);
      if (sum > best.sum) best = { from: start + 1, to: ((start + 2) % 12) + 1, sum };
    }
    const window = [0, 1, 2].map((k) => ((best.from - 1 + k) % 12) + 1);
    const current = window.map((m) => of(year + 1, m));
    // Et vindue hen over nytår hører ikke til ét år og sammenlignes ikke.
    const complete = best.from <= 10 && current.every((m) => m && !m.partial);
    return {
      productId, units, total, peak: { from: best.from, to: best.to, share: total ? Math.floor((best.sum * 100) / total) : 0 },
      thisYear: complete ? current.reduce((a, m) => a + (m!.units[productId] ?? 0), 0) : null, thatWindow: best.sum,
    };
  }).sort((a, b) => b.total - a.total);
}

export interface Forecast {
  month: number;
  year: number;
  /** Omsætning (ekskl. moms) samme måned sidste år. */
  lastYear: Ore;
  /** Årets vækst i salget til og med seneste hele måned, i tiendedele procent. */
  growth: number;
  low: Ore;
  mid: Ore;
  high: Ore;
}

/** Så meget spænder skønnet hver vej. Valgt af hensyn til ærlighed, ikke målt. */
export const FORECAST_SPREAD = 0.2;

/** Næste måned: samme måned sidste år gange årets vækst. null uden begge dele. */
export function forecast(months: readonly Month[], today: IsoDate): Forecast | null {
  const year = Number(today.slice(0, 4));
  const month = (Number(today.slice(5, 7)) % 12) + 1;
  const target = month === 1 ? year + 1 : year;
  const reference = months.find((m) => m.year === target - 1 && m.month === month && !m.partial);
  const full = months.filter((m) => m.year === year && !m.partial);
  const matched = full.map((m) => months.find((x) => x.year === year - 1 && x.month === m.month && !x.partial));
  if (!reference || full.length === 0 || matched.some((m) => !m)) return null;
  const now = full.reduce((a, m) => a + m.sales, 0);
  const then = matched.reduce((a, m) => a + m!.sales, 0);
  if (then <= 0) return null;
  const mid = Math.round((reference.sales * now) / then);
  return {
    month, year: target, lastYear: reference.sales, growth: Math.round(((now - then) * 1000) / then),
    low: Math.round(mid * (1 - FORECAST_SPREAD)), mid, high: Math.round(mid * (1 + FORECAST_SPREAD)),
  };
}
