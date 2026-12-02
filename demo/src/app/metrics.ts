/**
 * Nøgletallene til kortene på overblikket. Hvert har et navn, en forklaring, et format og en måde at regne tallet på
 * ud fra motorens rapport (og Metas tal). Et nøgletal, som demoens data ikke kan give, står som utilgængeligt med en
 * grund; tallet opfindes aldrig. Kurverne (sparklines) er det samme tal pr. dag, eller pr. uge i lange perioder.
 */
import { allocate, formatKr, formatTenths, marginTenths, type PeriodReport, type Range } from '@reel/engine';
import { addDays, contribution, figures, metaPeriod, periodProfit, type CashPlan, type MetaPeriod } from '@reel/screens';
import type { World } from '../pilot/world.ts';

export type Unit = 'kr' | 'pct' | 'ratio' | 'num';
export interface Rep { report: PeriodReport; meta: MetaPeriod | null }
export interface Ctx { world: World; metaConnected: boolean; plan: CashPlan }

export interface Metric {
  id: string;
  name: string;
  /** Hvad tallet er og hvordan det regnes, i hverdagssprog. */
  explain: string;
  unit: Unit;
  /** Er det godt, at tallet stiger? 'none': ingen vurdering (fx forbrug). */
  good: 'up' | 'down' | 'none';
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

export const METRICS: Metric[] = [
  { id: 'profit', name: 'Resultat før skat', unit: 'kr', good: 'up', breakdown: 'profit', value: (r) => periodProfit(r.report),
    explain: 'Salg uden moms efter varekøb, fragt, gebyrer, pakning, annoncer og faste udgifter. Ikke det samme som penge på kontoen.' },
  { id: 'sales', name: 'Omsætning', unit: 'kr', good: 'up', value: (r) => figures(r.report).sales,
    explain: 'Salg uden moms i perioden, efter refusioner. Metas tilskrevne værdi er ikke med.' },
  { id: 'contribution', name: 'Dækningsbidrag', unit: 'kr', good: 'up', breakdown: 'result', value: (r) => contribution(r.report),
    explain: 'Det, salget efterlader efter varekøb, fragt, gebyrer, pakning og annoncer. Før faste udgifter.' },
  { id: 'margin', name: 'Fortjenstmargin', unit: 'pct', good: 'up', smooth: true, value: (r) => marginTenths(periodProfit(r.report), r.report.totals.net),
    explain: 'Resultat før skat i procent af salg uden moms.' },
  { id: 'cogs', name: 'Varekøb', unit: 'kr', good: 'none', value: (r) => r.report.totals.cogs,
    explain: 'Det, varerne i de solgte ordrer kostede at købe ind (kostpris). Varer uden kostpris tælles ikke som 0 kr.; salget holdes ude.' },
  { id: 'shipping', name: 'Fragt', unit: 'kr', good: 'none', value: (r) => r.report.totals.shipping,
    explain: 'Butikkens fragtomkostning på de solgte ordrer (ikke det, kunden betalte).' },
  { id: 'fees', name: 'Gebyrer og pakning', unit: 'kr', good: 'none', value: (r) => r.report.totals.paymentFee + r.report.totals.packaging + r.report.totals.pickPack,
    explain: 'Betalingsgebyrer, emballage og pluk/pak på de solgte ordrer.' },
  { id: 'refunds', name: 'Refusioner', unit: 'kr', good: 'none', value: (r) => r.report.totals.refundGross,
    explain: 'Det, kunderne har fået tilbage i perioden, inkl. moms.' },
  { id: 'orders', name: 'Ordrer', unit: 'num', good: 'up', value: (r) => figures(r.report).orders, explain: 'Antal ordrer med salg i perioden, også dem der senere er refunderet. En ordre, der kun har en refusion i perioden (salget var før), tælles ikke. Samme tal på Ordrer-siden.' },
  { id: 'aov', name: 'Gns. ordreværdi', unit: 'kr', good: 'up', smooth: true, value: (r) => figures(r.report).orderValue, explain: 'Salg uden moms divideret med antal ordrer.' },
  { id: 'costs', name: 'Udgifter i alt', unit: 'kr', good: 'none', value: (r) => figures(r.report).costs,
    explain: 'Alle registrerede udgifter i perioden: varekøb, fragt, gebyrer, pakning, annoncer og faste udgifter.' },
  { id: 'ads', name: 'Annoncekøb', unit: 'kr', good: 'none', value: (r) => r.report.adsTotal,
    explain: 'Alt, der er brugt på annoncer i perioden, Meta og andre. Trækkes kun fra én gang i resultatet.' },
  { id: 'roas', name: 'ROAS (Meta)', unit: 'ratio', good: 'up', smooth: true, unavailable: needsMeta, value: (r) => r.meta?.roas ?? null,
    explain: 'Det, Meta selv tilskriver sine annoncer i værdi inkl. moms, pr. annoncekrone. Det er ikke ekstra salg; butikkens salg kommer kun fra ordrerne.' },
  { id: 'mer', name: 'MER', unit: 'ratio', good: 'up', smooth: true, value: (r) => figures(r.report).mer,
    explain: 'Butikkens samlede salg uden moms pr. krone brugt på annoncer (alle kanaler). Siger noget om hele butikken, ikke om én annonce.' },
  { id: 'cpo', name: 'Annoncer pr. ordre', unit: 'kr', good: 'down', smooth: true, value: (r) => { const o = figures(r.report).orders; return o ? Math.round(r.report.adsTotal / o) : null; },
    explain: 'Annonceudgift divideret med alle ordrer. Ikke kundeanskaffelsespris, for den kræver at man kender nye kunder.' },
  { id: 'cac', name: 'CAC', unit: 'kr', good: 'down', unavailable: () => NEEDS_CUSTOMERS, explain: 'Annonceudgift pr. ny kunde.' },
  { id: 'ncac', name: 'Ny-kunde-CAC', unit: 'kr', good: 'down', unavailable: () => NEEDS_CUSTOMERS, explain: 'Annonceudgift pr. kunde, der køber for første gang.' },
  { id: 'conv', name: 'Konverteringsrate', unit: 'pct', good: 'up', unavailable: () => NEEDS_SESSIONS, explain: 'Andel besøg, der ender i et køb.' },
  { id: 'liquidity', name: 'Disponibel likviditet', unit: 'kr', good: 'up', explain: 'Penge på kontoen. Demoens saldo er opdigtet, medmindre du selv har skrevet din under Likviditet. Ikke det samme som resultat.',
    atDay: (ctx, date) => (date >= ctx.plan.today ? ctx.plan.balance : ctx.plan.history.find((p) => p.date === date)?.ore ?? null) },
];
export const metric = (id: string): Metric | undefined => METRICS.find((m) => m.id === id);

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

export type Grain = 'auto' | 'dag' | 'uge' | 'maaned';
export type FixedGrain = Exclude<Grain, 'auto'>;
export const GRAIN_NAMES: Record<FixedGrain, string> = { dag: 'Dag', uge: 'Uge', maaned: 'Måned' };

const dayCount = (r: Range): number => Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;
/** Hvilke intervaller der giver et læseligt diagram for en periode. */
export function grainsFor(range: Range): FixedGrain[] {
  const n = dayCount(range);
  const out: FixedGrain[] = [];
  if (n <= 92) out.push('dag');
  if (n >= 14) out.push('uge');
  if (n >= 45) out.push('maaned');
  return out.length ? out : ['dag'];
}
export const autoGrain = (range: Range): FixedGrain => { const n = dayCount(range); return n <= 31 ? 'dag' : n <= 120 ? 'uge' : 'maaned'; };

const monthEnd = (date: string): string => { const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))]; return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

/** Perioden delt i dage, uger (7 dage fra periodens start) eller kalendermåneder (klippet til perioden). */
export function buckets(range: Range, grain: Grain = 'auto'): Range[] {
  const g = grain === 'auto' ? autoGrain(range) : grain;
  const out: Range[] = [];
  if (g === 'maaned') {
    for (let from = range.from; from <= range.to;) {
      const end = monthEnd(from);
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
  return b.from === b.to ? short.format(at(b.from)) : `${short.format(at(b.from))} – ${short.format(at(b.to))}`;
}
const isFull = (b: Range, grain: FixedGrain): boolean => grain === 'dag' || (grain === 'uge' ? dayCount(b) === 7 : b.from.slice(8) === '01' && b.to === monthEnd(b.from));

export interface Measured { value: number | null; series: (number | null)[]; labels: string[]; partial: boolean[]; smoothed: boolean; grain: FixedGrain }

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
  if (m.atDay) return { value: m.atDay(ctx, range.to), series: parts.map((b) => m.atDay!(ctx, b.to)), labels, partial, smoothed: false, grain: g };
  const whole = repFor(ctx, range);
  if (!whole) return { value: null, series: [], labels, partial, smoothed: false, grain: g };
  const dates = buckets(range, 'dag');
  const shares = allocate(whole.report.fixed, dates.map(() => 1));
  const fixedIn = (r: Range): number => dates.reduce((sum, d, i) => (d.from >= r.from && d.from <= r.to ? sum + shares[i]! : sum), 0);
  const smoothed = !!m.smooth && g === 'dag' && parts.length > 1;
  // Glidende: hver dag regnes over de seneste 7 dage (aldrig før periodens start).
  const window = (b: Range): Range => (smoothed ? { from: addDays(b.to, -6) < range.from ? range.from : addDays(b.to, -6), to: b.to } : b);
  const series = parts.map((b) => {
    const w = window(b);
    const r = repFor(ctx, w);
    return r ? m.value!({ ...r, report: { ...r.report, fixed: fixedIn(w) } }) : null;
  });
  return { value: m.value!(whole), series, labels, partial, smoothed, grain: g };
}

export interface Change { text: string; direction: 'up' | 'down' | 'flat'; tone: 'gain' | 'loss' | ''; /** Kort tekst til ændringsmærket på et kort: procent, eller procentpoint for procenttal. */ pill: string }

/** "+1.234,00 kr. (+12,3 %)": absolut og relativ ændring med retning i ord. */
export function changeOf(m: Metric, now: number | null, before: number | null): Change | null {
  if (now === null || before === null) return null;
  const diff = now - before;
  const direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
  const tone = diff === 0 || m.good === 'none' ? '' : (diff > 0) === (m.good === 'up') ? 'gain' : 'loss';
  if (diff === 0) return { text: 'Uændret', direction, tone, pill: '0 %' };
  const sign = diff > 0 ? '+' : '−';
  const abs = Math.abs(diff);
  const body = m.unit === 'kr' ? wholeKr(abs) : m.unit === 'pct' ? `${formatTenths(abs).replace(' %', '')} procentpoint` : m.unit === 'ratio' ? (abs / 100).toLocaleString('da-DK', { minimumFractionDigits: 2 }) : abs.toLocaleString('da-DK');
  const pct = m.unit === 'pct' || before === 0 ? '' : ` (${diff > 0 ? '+' : '−'}${(Math.abs(diff / before) * 100).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %)`;
  const pill = m.unit === 'pct' ? `${sign}${formatTenths(abs).replace(' %', '')} pp` : before === 0 ? `${sign}${body}` : `${sign}${(Math.abs(diff / before) * 100).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %`;
  return { text: `${sign}${body}${pct}`, direction, tone, pill };
}
