/**
 * Nøgletallene til kortene på overblikket. Hvert har et navn, en forklaring, et format og en måde at regne tallet på
 * ud fra motorens rapport (og Metas tal). Et nøgletal, som demoens data ikke kan give, står som utilgængeligt med en
 * grund; tallet opfindes aldrig. Kurverne (sparklines) er det samme tal pr. dag, eller pr. uge i lange perioder.
 */
import { allocate, formatKr, formatTenths, marginTenths, type PeriodReport, type Range } from '@reel/engine';
import { addDays, contribution, figures, metaPeriod, periodProfit, type CashPlan, type MetaPeriod } from '@reel/screens';
import type { World } from '../pilot/world.ts';
import { DEFINITIONS, METRIC_IDS, toneOf, type MetricDefinition, type MetricId } from './dictionary.ts';

export type { Unit } from './dictionary.ts';
export interface Rep { report: PeriodReport; meta: MetaPeriod | null }
export interface Ctx { world: World; metaConnected: boolean; plan: CashPlan }

/** Ordbogens definition (navn, forklaringer, semantik, aggregering) plus måden, tallet regnes på ud fra motorens rapport. */
export interface Metric extends MetricDefinition {
  /** Grunden til, at tallet ikke kan vises i demoen. */
  unavailable?: (ctx: Ctx) => string | null;
  /** Tallet i en periode (null: ikke defineret, fx gennemsnit uden ordrer). */
  value?: (rep: Rep) => number | null;
  /** Stand på en dag (likviditet) i stedet for en sum over perioden. */
  atDay?: (ctx: Ctx, date: string) => number | null;
  /** Det regnestykke, der kan åbnes: nøgle til "Forklar tallet". */
  breakdown?: 'result' | 'profit';
  /** Forhold og gennemsnit tegnes som 7 dages glidende tal, så enkelte dage med lidt salg ikke giver et sprunget billede. */
  smooth?: boolean;
}

const NEEDS_CUSTOMERS = 'Kræver kundedata fra Shopify (nye mod tilbagevendende kunder). Demoen har ingen pålidelige kundenumre, så tallet vises ikke.';
const NEEDS_SESSIONS = 'Kræver besøgsdata fra Shopify. Demoen har ingen, så tallet vises ikke.';
const needsMeta = (ctx: Ctx) => (ctx.metaConnected ? null : 'Meta er ikke forbundet. Forbind den under Integrationer eller i opsætningen.');

type Calc = Pick<Metric, 'unavailable' | 'value' | 'atDay' | 'breakdown' | 'smooth'>;

/** Hvordan hvert nøgletal regnes af motorens rapport. Navne, forklaringer og semantik står kun i dictionary.ts. */
const CALC: Record<MetricId, Calc> = {
  profit: { breakdown: 'profit', value: (r) => periodProfit(r.report) },
  sales: { value: (r) => figures(r.report).sales },
  contribution: { breakdown: 'result', value: (r) => contribution(r.report) },
  margin: { smooth: true, value: (r) => marginTenths(periodProfit(r.report), r.report.totals.net) },
  cogs: { value: (r) => r.report.totals.cogs },
  shipping: { value: (r) => r.report.totals.shipping },
  paymentFee: { value: (r) => r.report.totals.paymentFee },
  fees: { value: (r) => r.report.totals.paymentFee + r.report.totals.packaging + r.report.totals.pickPack },
  refunds: { value: (r) => r.report.totals.refundGross },
  orders: { value: (r) => figures(r.report).orders },
  aov: { smooth: true, value: (r) => figures(r.report).orderValue },
  fixed: { value: (r) => r.report.fixed },
  costs: { value: (r) => figures(r.report).costs },
  ads: { value: (r) => r.report.adsTotal },
  roas: { smooth: true, unavailable: needsMeta, value: (r) => r.meta?.roas ?? null },
  mer: { smooth: true, value: (r) => figures(r.report).mer },
  cpo: { smooth: true, value: (r) => { const o = figures(r.report).orders; return o ? Math.round(r.report.adsTotal / o) : null; } },
  cac: { unavailable: () => NEEDS_CUSTOMERS },
  ncac: { unavailable: () => NEEDS_CUSTOMERS },
  conv: { unavailable: () => NEEDS_SESSIONS },
  liquidity: { atDay: (ctx, date) => (date >= ctx.plan.today ? ctx.plan.balance : ctx.plan.history.find((p) => p.date === date)?.ore ?? null) },
};

export const METRICS: Metric[] = METRIC_IDS.map((id) => ({ ...DEFINITIONS[id], ...CALC[id] }));
export const metric = (id: string): Metric | undefined => METRICS.find((m) => m.id === id);
/** Samme som `metric`, for et id, der kendes (fx 'profit'). */
export const metricOf = (id: MetricId): Metric => METRICS.find((m) => m.id === id)!;

/** Runder alle beløb i en tekst til hele kroner (kun visning): "2.134,00 kr." → "2.134 kr.". Tallene bag rundes aldrig. */
export const roundAmounts = (text: string): string => text.replace(/(−|-)?(\d{1,3}(?:\.\d{3})+|\d+),(\d\d)( kr\.)/g, (_m, sign: string | undefined, whole: string, dec: string) => {
  const value = Math.round((Number(whole.replace(/\./g, '')) * 100 + Number(dec)) / 100);
  return `${sign && value !== 0 ? '−' : ''}${value.toLocaleString('da-DK')} kr.`;
});

/** Hele kroner til kort og akser: "125.430 kr." Underliggende data afrundes aldrig; kun visningen. */
export const wholeKr = (ore: number): string => `${Math.round(ore / 100).toLocaleString('da-DK').replace('-', '−')} kr.`;

export function format(m: Metric, n: number | null, precise = false): string {
  if (n === null) return '–';
  if (m.unit === 'kr') return precise ? formatKr(n) : wholeKr(n);
  if (m.unit === 'pct') return formatTenths(n);
  if (m.unit === 'ratio') return (n / 100).toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n.toLocaleString('da-DK');
}

const cache = new WeakMap<World, Map<string, Rep | null>>();

/** Rapport og Metas tal for en periode; null, når data ikke dækker hele perioden. */
export function repFor(ctx: Ctx, range: Range): Rep | null {
  const memo = cache.get(ctx.world) ?? new Map<string, Rep | null>();
  cache.set(ctx.world, memo);
  const key = `${range.from}|${range.to}|${ctx.metaConnected}`;
  if (memo.has(key)) return memo.get(key)!;
  const found = ctx.world.covered(range);
  const rep = found ? { report: found.report, meta: ctx.metaConnected ? metaPeriod(found.report, ctx.world.data.adSpend, ctx.world.data.orders, ctx.world.attribution) : null } : null;
  memo.set(key, rep);
  return rep;
}

export type Grain = 'auto' | 'dag' | 'uge' | 'maaned' | 'kvartal';
export type FixedGrain = Exclude<Grain, 'auto'>;
export const GRAIN_NAMES: Record<FixedGrain, string> = { dag: 'Dag', uge: 'Uge', maaned: 'Måned', kvartal: 'Kvartal' };
export const GRAIN_ORDER: readonly FixedGrain[] = ['dag', 'uge', 'maaned', 'kvartal'];

export const dayCount = (r: Range): number => Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;
/** Hvilke intervaller der giver et læseligt diagram for en periode. */
export function grainsFor(range: Range): FixedGrain[] {
  const n = dayCount(range);
  const out: FixedGrain[] = [];
  if (n <= 92) out.push('dag');
  if (n >= 14) out.push('uge');
  if (n >= 45) out.push('maaned');
  if (n >= 180) out.push('kvartal');
  return out.length ? out : ['dag'];
}
export const autoGrain = (range: Range): FixedGrain => { const n = dayCount(range); return n <= 31 ? 'dag' : n <= 120 ? 'uge' : 'maaned'; };

const monthEnd = (date: string): string => { const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))]; return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const quarterEnd = (date: string): string => { const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))]; return new Date(Date.UTC(y, Math.floor((m - 1) / 3) * 3 + 3, 0)).toISOString().slice(0, 10); };
const quarterStart = (date: string): string => `${date.slice(0, 4)}-${String(Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;

/** Perioden delt i dage, uger (7 dage fra periodens start), kalendermåneder eller kalenderkvartaler (klippet til perioden). */
export function buckets(range: Range, grain: Grain = 'auto'): Range[] {
  const g = grain === 'auto' ? autoGrain(range) : grain;
  const out: Range[] = [];
  if (g === 'maaned' || g === 'kvartal') {
    for (let from = range.from; from <= range.to;) {
      const end = g === 'maaned' ? monthEnd(from) : quarterEnd(from);
      const to = end > range.to ? range.to : end;
      out.push({ from, to });
      from = addDays(end, 1);
    }
    return out;
  }
  const size = g === 'dag' ? 1 : 7;
  for (let from = range.from; from <= range.to; from = addDays(from, size)) out.push({ from, to: addDays(from, size - 1) > range.to ? range.to : addDays(from, size - 1) });
  return out;
}

const short = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthShort = new Intl.DateTimeFormat('da-DK', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const at = (date: string) => new Date(`${date}T00:00:00Z`);
export function bucketLabel(b: Range, grain: FixedGrain): string {
  if (grain === 'dag') return short.format(at(b.from));
  if (grain === 'maaned') return monthShort.format(at(b.from));
  if (grain === 'kvartal') return `Q${Math.floor((Number(b.from.slice(5, 7)) - 1) / 3) + 1} ${b.from.slice(0, 4)}`;
  return b.from === b.to ? short.format(at(b.from)) : `${short.format(at(b.from))} – ${short.format(at(b.to))}`;
}
const isFull = (b: Range, grain: FixedGrain): boolean => grain === 'dag' || (grain === 'uge' ? dayCount(b) === 7
  : grain === 'maaned' ? b.from.slice(8) === '01' && b.to === monthEnd(b.from) : b.from === quarterStart(b.from) && b.to === quarterEnd(b.from));

const fullDate = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** De faktiske datoer i et interval, med år: "12. nov. 2026", "12.–18. nov. 2026" eller "28. okt. – 3. nov. 2026". */
export function bucketDates(b: Range): string {
  if (b.from === b.to) return fullDate.format(at(b.from));
  if (b.from.slice(0, 7) === b.to.slice(0, 7)) return `${Number(b.from.slice(8))}.–${fullDate.format(at(b.to))}`;
  if (b.from.slice(0, 4) === b.to.slice(0, 4)) return `${dayMonth.format(at(b.from))} – ${fullDate.format(at(b.to))}`;
  return `${fullDate.format(at(b.from))} – ${fullDate.format(at(b.to))}`;
}

export interface Measured {
  value: number | null; series: (number | null)[]; labels: string[];
  /** De faktiske datoer pr. punkt, med år (til aflæsning og tooltip). */
  dates: string[];
  partial: boolean[]; smoothed: boolean; grain: FixedGrain;
}

/**
 * Tallet for hele perioden og for hver dag, uge eller måned. Forholdstal (margin, ROAS, MER, gns. ordreværdi) regnes
 * af de samlede underliggende tal i hvert interval, aldrig som gennemsnit af procenter. Faste udgifter fordeles
 * jævnt på dagene (som i dagsrapporten), så et abonnement ikke ligger på én dag, og intervallerne summerer til periodens tal.
 */
export function measure(m: Metric, ctx: Ctx, range: Range, grain: Grain = 'auto'): Measured {
  const g: FixedGrain = grain === 'auto' ? autoGrain(range) : grain;
  const parts = buckets(range, g);
  const labels = parts.map((b) => bucketLabel(b, g));
  const partial = parts.map((b) => !isFull(b, g));
  const smoothed = !!m.smooth && g === 'dag' && parts.length > 1;
  // Glidende: hver dag regnes over de seneste 7 dage (aldrig før periodens start); datoerne er så vinduets, ikke dagens.
  const window = (b: Range): Range => (smoothed ? { from: addDays(b.to, -6) < range.from ? range.from : addDays(b.to, -6), to: b.to } : b);
  const dates = parts.map((b) => (smoothed ? `7 dages glidende: ${bucketDates(window(b))}` : bucketDates(b)));
  if (m.atDay) return { value: m.atDay(ctx, range.to), series: parts.map((b) => m.atDay!(ctx, b.to)), labels, dates, partial, smoothed: false, grain: g };
  const whole = repFor(ctx, range);
  if (!whole) return { value: null, series: [], labels, dates, partial, smoothed: false, grain: g };
  const days = buckets(range, 'dag');
  const shares = allocate(whole.report.fixed, days.map(() => 1));
  const fixedIn = (r: Range): number => days.reduce((sum, d, i) => (d.from >= r.from && d.from <= r.to ? sum + shares[i]! : sum), 0);
  const series = parts.map((b) => {
    const w = window(b);
    const r = repFor(ctx, w);
    return r ? m.value!({ ...r, report: { ...r.report, fixed: fixedIn(w) } }) : null;
  });
  return { value: m.value!(whole), series, labels, dates, partial, smoothed, grain: g };
}

export interface Change { text: string; direction: 'up' | 'down' | 'flat'; tone: 'gain' | 'loss' | ''; /** Kort tekst til ændringsmærket på et kort: procent, eller procentpoint for procenttal. */ pill: string }

/** "+1.234,00 kr. (+12,3 %)": absolut og relativ ændring med retning i ord. */
export function changeOf(m: Metric, now: number | null, before: number | null): Change | null {
  if (now === null || before === null) return null;
  const diff = now - before;
  const direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
  const tone = toneOf(m.semantics, diff);
  if (diff === 0) return { text: 'Uændret', direction, tone, pill: '0 %' };
  const sign = diff > 0 ? '+' : '−';
  const abs = Math.abs(diff);
  const body = m.unit === 'kr' ? wholeKr(abs) : m.unit === 'pct' ? `${formatTenths(abs).replace(' %', '')} procentpoint` : m.unit === 'ratio' ? (abs / 100).toLocaleString('da-DK', { minimumFractionDigits: 2 }) : abs.toLocaleString('da-DK');
  const pct = m.unit === 'pct' || before === 0 ? '' : ` (${diff > 0 ? '+' : '−'}${(Math.abs(diff / before) * 100).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %)`;
  const pill = m.unit === 'pct' ? `${sign}${formatTenths(abs).replace(' %', '')} pp` : before === 0 ? `${sign}${body}` : `${sign}${(Math.abs(diff / before) * 100).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %`;
  return { text: `${sign}${body}${pct}`, direction, tone, pill };
}
