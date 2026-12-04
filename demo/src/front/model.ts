/**
 * Forsidens tal. Alt regnes af motoren ud fra demoens datafil; her vælges kun perioder og poster.
 * Hver periode regnes én gang og gemmes.
 */
import {
  buildReport, computeDataset, emptyDataset, formatKr, formatTenths, marginTenths, mergeImport, type Computed, type Dataset,
  type PeriodReport, type Range,
} from '@reel/engine';
import {
  addDays, aroundBlackFriday, BLACK_FRIDAY_WINDOWS, day, dayYear, lengthOf, periodProfit, periodState, presetPair, rangeText,
  refundStatus, RETURN_DAYS, weekday, yearBefore, type PeriodState,
} from '@reel/screens';
import { unitText, type Unit, type Value } from '@reel/screens/dom';
import type { DemoFile } from '../../data/file.ts';
import { DEMO_RULES, withRules } from '../../data/rules.ts';
import { metrics } from '../advanced.ts';
import { datesIn, graphSeries } from '../model.ts';

export interface Found {
  report: PeriodReport;
  data: Dataset;
  computed: Computed;
}

export interface Side {
  range: Range;
  state: PeriodState;
  /** Kun når data dækker hele perioden. */
  found: Found | null;
}

export const METRIC_KEYS = [
  'sales', 'orders', 'aov', 'cogs', 'shipping', 'fees', 'pack', 'contribution', 'ads', 'fixed', 'profit', 'margin',
] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

interface Metric {
  label: string;
  unit: Unit;
  good: 'up' | 'down';
  of: (report: PeriodReport) => number | null;
}

export const METRICS: Record<MetricKey, Metric> = {
  sales: { label: 'Omsætning (ekskl. moms)', unit: 'kr', good: 'up', of: (r) => r.totals.net },
  orders: { label: 'Ordrer', unit: 'antal', good: 'up', of: (r) => metrics(r).orders },
  aov: { label: 'Gennemsnitlig ordre', unit: 'kr', good: 'up', of: (r) => metrics(r).orderValue },
  cogs: { label: 'Varekøb', unit: 'kr', good: 'down', of: (r) => r.totals.cogs },
  shipping: { label: 'Fragt', unit: 'kr', good: 'down', of: (r) => r.totals.shipping },
  fees: { label: 'Betalingsgebyrer', unit: 'kr', good: 'down', of: (r) => r.totals.paymentFee },
  pack: { label: 'Emballage og pluk/pak', unit: 'kr', good: 'down', of: (r) => r.totals.packaging + r.totals.pickPack },
  contribution: { label: 'Dækningsbidrag', unit: 'kr', good: 'up', of: (r) => r.totals.before },
  ads: { label: 'Annoncer', unit: 'kr', good: 'down', of: (r) => r.adsTotal },
  fixed: { label: 'Faste udgifter', unit: 'kr', good: 'down', of: (r) => r.fixed },
  profit: { label: 'Resultat før skat', unit: 'kr', good: 'up', of: periodProfit },
  margin: { label: 'Fortjenstmargin', unit: 'pct', good: 'up', of: (r) => marginTenths(periodProfit(r), r.totals.net) },
};

export function createModel(file: DemoFile) {
  const current = withRules(mergeImport(emptyDataset(), file), DEMO_RULES);
  const sources = [
    { covered: file.covered.current, data: current, computed: computeDataset(current) },
  ];
  let earlier: (typeof sources)[number] | null = null;
  const sourceFor = (range: Range) => {
    const inside = (c: Range) => range.from >= c.from && range.to <= c.to;
    if (inside(sources[0]!.covered)) return sources[0]!;
    if (!inside(file.covered.lastYear)) return null;
    if (!earlier) {
      const data = withRules(file.lastYear, DEMO_RULES, file.covered.lastYear);
      earlier = { covered: file.covered.lastYear, data, computed: computeDataset(data) };
    }
    return earlier;
  };

  const memo = new Map<string, Found | null>();
  /** null = data dækker ikke hele perioden. */
  function find(range: Range): Found | null {
    const key = `${range.from}/${range.to}`;
    let found = memo.get(key);
    if (found === undefined) {
      const source = sourceFor(range);
      found = source ? { report: buildReport(source.computed, range, source.data), data: source.data, computed: source.computed } : null;
      memo.set(key, found);
    }
    return found;
  }

  const side = (range: Range): Side => {
    const state = periodState(range, file.today, [file.covered.current, file.covered.lastYear]);
    return { range, state, found: state === 'data' ? find(range) : null };
  };

  const dailyMemo = new Map<string, Value[]>();
  /** Tallet dag for dag; null, hvor data mangler. Med fuld dækning fordeles faste udgifter jævnt. */
  function daily(range: Range, key: MetricKey): Value[] {
    const name = `${range.from}/${range.to}/${key}`;
    let values = dailyMemo.get(name);
    if (values) return values;
    const full = find(range) !== null && range.to <= file.today;
    if (full && (key === 'profit' || key === 'fixed' || key === 'margin')) {
      const days = graphSeries((r) => find(r)!.report, range);
      values = days.map((d) => {
        if (key === 'margin') return d.margin;
        if (key === 'profit') return d.profit;
        const own = find({ from: d.date, to: d.date })!.report;
        // Den jævnt fordelte andel er forskellen mellem dagens fortjeneste før og efter fordelingen.
        return own.fixed + periodProfit(own) - d.profit;
      });
    } else {
      values = datesIn(range).map((date) => {
        const found = date > file.today ? null : find({ from: date, to: date });
        return found ? METRICS[key].of(found.report) : null;
      });
    }
    dailyMemo.set(name, values);
    return values;
  }

  return { file, find, side, daily };
}

export type Model = ReturnType<typeof createModel>;

export const show = (key: MetricKey, value: number | null): string => (value === null ? '–' : unitText(METRICS[key].unit, value));

export const STATE_WORDS: Record<Exclude<PeriodState, 'data'>, string> = {
  'not-started': 'Ikke begyndt', ongoing: 'Ikke afsluttet', missing: 'Ingen data',
};

export const valueOf = (side: Side, key: MetricKey): number | null => (side.found ? METRICS[key].of(side.found.report) : null);
export const textOf = (side: Side, key: MetricKey): string =>
  (side.state !== 'data' ? STATE_WORDS[side.state] : show(key, valueOf(side, key)));

export interface Change {
  text: string;
  /** 1 = bedre, -1 = værre, 0 = uændret eller intet at sammenligne. */
  tone: -1 | 0 | 1;
  /** Relativ ændring i tiendedele procent; margin: forskel i tiendedele. */
  tenths: number | null;
}

export function changeOf(a: Side, b: Side, key: MetricKey): Change {
  const [now, then] = [valueOf(a, key), valueOf(b, key)];
  if (now === null || then === null) return { text: 'Intet at sammenligne', tone: 0, tenths: null };
  const diff = now - then;
  const points = METRICS[key].unit === 'pct';
  const tenths = points ? diff : then === 0 ? null : marginTenths(diff, Math.abs(then));
  if (tenths === null) return { text: 'Intet at sammenligne', tone: 0, tenths };
  if (diff === 0) return { text: 'Uændret', tone: 0, tenths: 0 };
  const size = formatTenths(Math.abs(tenths));
  const better = (diff > 0) === (METRICS[key].good === 'up');
  return {
    text: `${diff > 0 ? '+' : '−'}${points ? size.replace(' %', ' pp') : size}`,
    tone: better ? 1 : -1, tenths,
  };
}

/* Perioder, A */
export const PERIOD_KEYS = ['30', '7', 'nov', 'okt', 'optakt', 'bw', 'aar'] as const;
export type PeriodKey = (typeof PERIOD_KEYS)[number];
export const PERIOD_NAMES: Record<PeriodKey, string> = {
  '30': '30 dage', '7': '7 dage', nov: 'November til dato', okt: 'Oktober', optakt: 'Optakt til Black Friday', bw: 'Black Week',
  aar: 'År til dato',
};
export const isEvent = (key: PeriodKey): boolean => key === 'optakt' || key === 'bw';

export function periodRange(key: PeriodKey, today: string): Range {
  const year = Number(today.slice(0, 4));
  if (key === '30') return { from: addDays(today, -29), to: today };
  if (key === '7') return { from: addDays(today, -6), to: today };
  if (key === 'nov') return { from: `${year}-11-01`, to: today };
  if (key === 'okt') return { from: `${year}-10-01`, to: `${year}-10-31` };
  if (key === 'aar') return { from: `${year}-01-01`, to: today };
  return aroundBlackFriday(year, BLACK_FRIDAY_WINDOWS[key === 'bw' ? 'week' : 'runUp']);
}

/* Sammenligninger, B */
export const MODE_KEYS = ['aar', 'ugedag', 'forrige', 'event'] as const;
export type ModeKey = (typeof MODE_KEYS)[number];
export const MODE_NAMES: Record<ModeKey, string> = {
  aar: 'Samme datoer sidste år', ugedag: 'Samme ugedage sidste år', forrige: 'Perioden før', event: 'Samme begivenhed sidste år',
};

export function otherRange(key: PeriodKey, mode: ModeKey, today: string): Range {
  const a = periodRange(key, today);
  if (mode === 'event' && (key === 'optakt' || key === 'bw')) {
    return presetPair(key === 'bw' ? 'black-week' : 'optakt', a, today).b;
  }
  if (mode === 'ugedag') return { from: addDays(a.from, -364), to: addDays(a.to, -364) };
  if (mode === 'forrige') return { from: addDays(a.from, -lengthOf(a)), to: addDays(a.from, -1) };
  return { from: yearBefore(a.from), to: yearBefore(a.to) };
}

/** Det, man skal vide, før tallene læses. */
export function warnings(model: Model, a: Side, b: Side, mode: ModeKey): string[] {
  const { today, covered } = model.file;
  const found: string[] = [];
  const data = `Demodata dækker ${rangeText(covered.current)} og ${rangeText(covered.lastYear)}.`;
  for (const [name, one] of [['A', a], ['B', b]] as const) {
    if (one.state === 'not-started') found.push(`${name} er ikke begyndt: demodata går til ${dayYear(today)}.`);
    if (one.state === 'ongoing') found.push(`${name} er ikke afsluttet.`);
    if (one.state === 'missing') found.push(`${name} mangler data og vises ikke som 0. ${data}`);
  }
  if (lengthOf(a.range) !== lengthOf(b.range)) {
    found.push(`Perioderne er ikke lige lange: ${lengthOf(a.range)} mod ${lengthOf(b.range)} dage.`);
  }
  if (mode !== 'event' && weekday(a.range.from) !== weekday(b.range.from)) {
    found.push(`Dag 1 er ${weekday(a.range.from)} i A og ${weekday(b.range.from)} i B. Vælg "${MODE_NAMES.ugedag}" for ugedag mod ugedag.`);
  }
  if (a.found) {
    const status = refundStatus(a.found.computed, a.range, today);
    if (!status.complete) {
      found.push(`A kan stadig ændre sig: ${status.open} af ${status.orders} ordrer er yngre end ${RETURN_DAYS} dage og kan refunderes (skøn).`);
    }
  }
  for (const [name, one] of [['A', a], ['B', b]] as const) {
    const held = one.found?.report.totals.heldOut ?? 0;
    if (held > 0) found.push(`${name}: ${formatKr(held)} salg mangler kostpris og er ikke regnet med i dækningsbidrag og fortjeneste.`);
  }
  return found;
}

export const shortRange = (range: Range): string => `${day(range.from)} – ${day(range.to)}`;

/** Perioden lige før en periode, lige så lang. */
export const before = (range: Range): Range => ({ from: addDays(range.from, -lengthOf(range)), to: addDays(range.from, -1) });
