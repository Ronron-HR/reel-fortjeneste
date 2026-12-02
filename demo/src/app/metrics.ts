/**
 * Nøgletallene til kortene på overblikket. Hvert har et navn, en forklaring, et format og en måde at regne tallet på
 * ud fra motorens rapport (og Metas tal). Et nøgletal, som demoens data ikke kan give, står som utilgængeligt med en
 * grund; tallet opfindes aldrig. Kurverne (sparklines) er det samme tal pr. dag, eller pr. uge i lange perioder.
 */
import { formatKr, formatTenths, marginTenths, type PeriodReport, type Range } from '@reel/engine';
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
  { id: 'orders', name: 'Ordrer', unit: 'num', good: 'up', value: (r) => figures(r.report).orders, explain: 'Antal ordrer med salg i perioden. Ordrer-siden viser også ordrer, der kun har en refundering i perioden, så dens tal kan være lidt højere.' },
  { id: 'aov', name: 'Gns. ordreværdi', unit: 'kr', good: 'up', smooth: true, value: (r) => figures(r.report).orderValue, explain: 'Salg uden moms divideret med antal ordrer.' },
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

/** Perioden delt i dage (op til 31) eller uger. */
export function buckets(range: Range): Range[] {
  const n = Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1;
  const size = n <= 31 ? 1 : 7;
  const out: Range[] = [];
  for (let from = range.from; from <= range.to; from = addDays(from, size)) out.push({ from, to: addDays(from, size - 1) > range.to ? range.to : addDays(from, size - 1) });
  return out;
}

/** Tallet for hele perioden, og for hver dag eller uge. null i en periode uden data. */
export function measure(m: Metric, ctx: Ctx, range: Range): { value: number | null; series: (number | null)[]; smoothed: boolean } {
  if (m.atDay) return { value: m.atDay(ctx, range.to), series: buckets(range).map((b) => m.atDay!(ctx, b.to)), smoothed: false };
  const whole = repFor(ctx, range);
  if (!whole) return { value: null, series: [], smoothed: false };
  const parts = buckets(range);
  const daily = parts.length > 1 && parts[0]!.from === parts[0]!.to;
  const smoothed = !!m.smooth && daily;
  // Glidende: hver dag regnes over de seneste 7 dage (aldrig før periodens start).
  const window = (b: Range): Range => (smoothed ? { from: addDays(b.to, -6) < range.from ? range.from : addDays(b.to, -6), to: b.to } : b);
  return { value: m.value!(whole), smoothed, series: parts.map((b) => { const r = repFor(ctx, window(b)); return r ? m.value!(r) : null; }) };
}

export interface Change { text: string; direction: 'up' | 'down' | 'flat'; tone: 'gain' | 'loss' | '' }

/** "+1.234,00 kr. (+12,3 %)": absolut og relativ ændring med retning i ord. */
export function changeOf(m: Metric, now: number | null, before: number | null): Change | null {
  if (now === null || before === null) return null;
  const diff = now - before;
  const direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
  const tone = diff === 0 || m.good === 'none' ? '' : (diff > 0) === (m.good === 'up') ? 'gain' : 'loss';
  if (diff === 0) return { text: 'Uændret', direction, tone };
  const sign = diff > 0 ? '+' : '−';
  const abs = Math.abs(diff);
  const body = m.unit === 'kr' ? wholeKr(abs) : m.unit === 'pct' ? `${formatTenths(abs).replace(' %', '')} procentpoint` : m.unit === 'ratio' ? (abs / 100).toLocaleString('da-DK', { minimumFractionDigits: 2 }) : abs.toLocaleString('da-DK');
  const pct = m.unit === 'pct' || before === 0 ? '' : ` (${diff > 0 ? '+' : '−'}${(Math.abs(diff / before) * 100).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %)`;
  return { text: `${sign}${body}${pct}`, direction, tone };
}
