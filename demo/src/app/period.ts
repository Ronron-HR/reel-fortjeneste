/**
 * Det ene sted, hvor perioder og sammenligninger regnes. Rene funktioner uden DOM og uden klokke: dagens dato gives
 * udefra som kalenderdato i Europe/Copenhagen (se `todayInCopenhagen`). Alle sider, grafer og tabeller får deres to
 * datointervaller herfra, så samme valg altid giver de samme datoer.
 *
 * Regler (krav P1-P4 i pilotkundens krav-tracker):
 * - En igangværende måned, et igangværende kvartal eller år sammenlignes som standard over lige så mange forløbne dage.
 *   Hele perioden bruges kun, når den er afsluttet. Delår stilles aldrig tavst op mod hele år.
 * - Datoer er kalenderdatoer (ÅÅÅÅ-MM-DD). Skudår og månedslængder følger kalenderen; 29. februar bliver 28. året før.
 * - Det, data ikke dækker, er "ingen data" (ukendt), aldrig 0. Dækningen returneres, så skærme kan vise det.
 * - Black Friday er dagen efter fjerde torsdag i november (USA's Thanksgiving). Det er også fjerde fredag, undtagen når
 *   1. november er en fredag (fx 2024): da er Black Friday femte fredag.
 */
import type { IsoDate, Range } from '@reel/engine';

export type Quarter = 1 | 2 | 3 | 4;
export type EventKind = 'black-friday' | 'black-week' | 'cyber-monday';

export type PeriodSpec =
  | { kind: 'today' }
  | { kind: 'yesterday' }
  | { kind: 'last-days'; days: 7 | 30 }
  | { kind: 'this-month' }
  | { kind: 'last-month' }
  | { kind: 'this-quarter' }
  | { kind: 'last-quarter' }
  | { kind: 'quarter'; year: number; quarter: Quarter }
  | { kind: 'month'; year: number; month: number }
  | { kind: 'ytd' }
  | { kind: 'calendar-year'; year: number }
  | { kind: 'last-year' }
  | { kind: EventKind; year: number }
  | { kind: 'custom'; from: IsoDate; to: IsoDate };

export type CompareSpec =
  | { kind: 'previous' }
  | { kind: 'same-last-year' }
  | { kind: 'last-month' }
  | { kind: 'last-quarter' }
  | { kind: 'same-quarter-last-year' }
  /** Selvvalgt kalenderenhed, uafhængig af perioden (fx Q3 2026 mod Q2 2025). */
  | { kind: 'quarter'; year: number; quarter: Quarter }
  | { kind: 'month'; year: number; month: number }
  | { kind: 'year'; year: number }
  | { kind: 'custom'; from: IsoDate; to: IsoDate }
  | { kind: 'none' };

export interface PeriodContext {
  /** Sidste dag med data, som kalenderdato i Europe/Copenhagen. Fungerer som "i dag". */
  today: IsoDate;
  /** Første dag, der findes data for. Data antages at være sammenhængende til `today`. */
  dataFrom: IsoDate;
}

/** full: hele intervallet ligger i data. partial: data dækker kun en del. none: ingen data (ukendt, ikke 0). */
export type Coverage = 'full' | 'partial' | 'none';

export interface Resolution {
  /** Perioden, klippet til dagens dato. null, når valget er ugyldigt eller ikke er begyndt. */
  period: Range | null;
  compare: Range | null;
  periodLabel: string;
  compareLabel: string;
  /** Antal forløbne dage, når perioden er igangværende; ellers null. */
  elapsedDays: number | null;
  /** Sammenligningen er kortet ned, så den tæller lige så mange dage som den igangværende periode. */
  adjusted: boolean;
  periodCoverage: Coverage | null;
  compareCoverage: Coverage | null;
  /** Én kort dansk sætning med de faktiske datoer. */
  explanation: string;
  /** Yderligere forklaringer, fx forskellig længde eller manglende historik. */
  notes: string[];
  /** Hvorfor valget ikke kan vises (ugyldigt, ikke begyndt). */
  problem: string | null;
  /** Den sammenligning, der faktisk er brugt, hvis det valgte ikke gælder for perioden. */
  applied: CompareSpec['kind'];
}

// ---------------------------------------------------------------------------------------------------------------
// Kalenderdatoer

export interface Ymd { year: number; month: number; day: number }

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

export const isoOf = (year: number, month: number, day: number): IsoDate => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;

/** Dagens kalenderdato i Europe/Copenhagen (også omkring sommer-/vintertid). */
export function todayInCopenhagen(now: Date): IsoDate {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function parseDate(date: IsoDate): Ymd | null {
  const match = ISO.exec(date);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day ? { year, month, day } : null;
}

/** Datoen som ÅÅÅÅ-MM-DD; ugyldig tekst giver en tydelig fejl i stedet for et tavst forkert tal. */
function ymd(date: IsoDate): Ymd {
  const parsed = parseDate(date);
  if (!parsed) throw new RangeError(`Ugyldig dato: "${date}"`);
  return parsed;
}

const utc = (date: IsoDate): number => Date.parse(`${date}T00:00:00Z`);
export const addDays = (date: IsoDate, days: number): IsoDate => new Date(utc(date) + days * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: IsoDate, to: IsoDate): number => Math.round((utc(to) - utc(from)) / 86_400_000);
/** Antal dage i perioden, begge ender med. */
export const lengthOf = (range: Range): number => daysBetween(range.from, range.to) + 1;

export const isLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
export const monthLength = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();
/** Samme dato ét år tidligere; 29. februar bliver 28. */
export function yearBefore(date: IsoDate): IsoDate {
  const { year, month, day } = ymd(date);
  return isoOf(year - 1, month, Math.min(day, monthLength(year - 1, month)));
}

export const monthRange = (year: number, month: number): Range => ({ from: isoOf(year, month, 1), to: isoOf(year, month, monthLength(year, month)) });
export const quarterRange = (year: number, quarter: Quarter): Range => {
  const first = (quarter - 1) * 3 + 1;
  return { from: isoOf(year, first, 1), to: monthRange(year, first + 2).to };
};
export const yearRange = (year: number): Range => ({ from: isoOf(year, 1, 1), to: isoOf(year, 12, 31) });
export const quarterOf = (date: IsoDate): Quarter => {
  const q = Math.ceil(ymd(date).month / 3);
  return q === 1 || q === 2 || q === 3 ? q : 4;
};

/** Dagen efter fjerde torsdag i november. */
export function blackFriday(year: number): IsoDate {
  const firstDay = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  const firstThursday = 1 + ((4 - firstDay + 7) % 7);
  return addDays(isoOf(year, 11, firstThursday + 21), 1);
}
/** Black Week: mandagen før Black Friday til og med Cyber Monday (otte dage). */
export const blackWeek = (year: number): Range => ({ from: addDays(blackFriday(year), -4), to: addDays(blackFriday(year), 3) });
export const cyberMonday = (year: number): IsoDate => addDays(blackFriday(year), 3);
export function eventRange(kind: EventKind, year: number): Range {
  if (kind === 'black-friday') return { from: blackFriday(year), to: blackFriday(year) };
  if (kind === 'black-week') return blackWeek(year);
  return { from: cyberMonday(year), to: cyberMonday(year) };
}

// ---------------------------------------------------------------------------------------------------------------
// Tekst

const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
const dayMonth = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('da-DK', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const at = (date: IsoDate): Date => new Date(`${date}T00:00:00Z`);
export const monthName = (date: IsoDate): string => { const { year, month } = ymd(date); return `${MONTHS[month - 1] ?? ''} ${year}`; };
export const eventName = (kind: EventKind): string => kind === 'black-friday' ? 'Black Friday' : kind === 'black-week' ? 'Black Week' : 'Cyber Monday';
export const quarterName = (year: number, quarter: Quarter): string => `Q${quarter} ${year}`;
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "22. nov. 2026", "1.–22. nov. 2026", "1. okt. til 22. nov. 2026". Samme udseende som resten af appen. */
export function formatRange(range: Range): string {
  const [from, to] = [ymd(range.from), ymd(range.to)];
  const full = (date: IsoDate): string => `${dayMonth.format(at(date))} ${date.slice(0, 4)}`;
  if (range.from === range.to) return full(range.to);
  if (from.year === to.year && from.month === to.month) return `${from.day}.–${to.day}. ${monthYear.format(at(range.to))}`;
  return `${from.year === to.year ? dayMonth.format(at(range.from)) : full(range.from)} til ${full(range.to)}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Perioden

type Unit =
  | { kind: 'days' }
  | { kind: 'month'; year: number; month: number }
  | { kind: 'quarter'; year: number; quarter: Quarter }
  | { kind: 'year'; year: number }
  | { kind: 'event'; event: EventKind; year: number };

interface Base {
  unit: Unit;
  /** Hele kalenderperioden, også den del der ligger efter i dag. */
  full: Range;
  /** Navn til tal og tråde, fx "november 2026" eller "seneste 30 dage". */
  label: string;
  problem: string | null;
}

function baseOf(spec: PeriodSpec, today: IsoDate): Base {
  const now = ymd(today);
  const days = (full: Range, label: string): Base => ({ unit: { kind: 'days' }, full, label, problem: null });
  switch (spec.kind) {
    case 'today': return days({ from: today, to: today }, 'i dag');
    case 'yesterday': return days({ from: addDays(today, -1), to: addDays(today, -1) }, 'i går');
    case 'last-days': return days({ from: addDays(today, 1 - spec.days), to: today }, `seneste ${spec.days} dage`);
    case 'this-month': { const full = monthRange(now.year, now.month); return { unit: { kind: 'month', year: now.year, month: now.month }, full, label: monthName(full.from), problem: null }; }
    case 'last-month': {
      const [year, month] = now.month === 1 ? [now.year - 1, 12] : [now.year, now.month - 1];
      const full = monthRange(year, month);
      return { unit: { kind: 'month', year, month }, full, label: monthName(full.from), problem: null };
    }
    case 'this-quarter': return baseOf({ kind: 'quarter', year: now.year, quarter: quarterOf(today) }, today);
    case 'last-quarter': {
      const q = quarterOf(today);
      return baseOf(q === 1 ? { kind: 'quarter', year: now.year - 1, quarter: 4 } : { kind: 'quarter', year: now.year, quarter: q === 2 ? 1 : q === 3 ? 2 : 3 }, today);
    }
    case 'quarter': return { unit: { kind: 'quarter', year: spec.year, quarter: spec.quarter }, full: quarterRange(spec.year, spec.quarter), label: quarterName(spec.year, spec.quarter), problem: null };
    case 'month': { const full = monthRange(spec.year, spec.month); return { unit: { kind: 'month', year: spec.year, month: spec.month }, full, label: monthName(full.from), problem: null }; }
    case 'ytd': return { unit: { kind: 'year', year: now.year }, full: yearRange(now.year), label: String(now.year), problem: null };
    case 'calendar-year': return { unit: { kind: 'year', year: spec.year }, full: yearRange(spec.year), label: String(spec.year), problem: null };
    case 'last-year': return { unit: { kind: 'year', year: now.year - 1 }, full: yearRange(now.year - 1), label: String(now.year - 1), problem: null };
    case 'black-friday': case 'black-week': case 'cyber-monday':
      return { unit: { kind: 'event', event: spec.kind, year: spec.year }, full: eventRange(spec.kind, spec.year), label: `${eventName(spec.kind)} ${spec.year}`, problem: null };
    case 'custom': {
      const fail = (problem: string): Base => ({ unit: { kind: 'days' }, full: { from: spec.from, to: spec.to }, label: 'perioden', problem });
      if (!spec.from || !spec.to) return fail('Vælg en fra- og en til-dato.');
      if (!parseDate(spec.from) || !parseDate(spec.to)) return fail('Datoen er ugyldig.');
      if (spec.from > spec.to) return fail('Fra-datoen skal være før eller samme dag som til-datoen.');
      if (spec.to > today) return fail('Til-datoen ligger efter den sidste dag med data.');
      return days({ from: spec.from, to: spec.to }, 'perioden');
    }
  }
}

const earlier = (year: number, month: number): [number, number] => (month === 1 ? [year - 1, 12] : [year, month - 1]);

/** Den kalenderenhed, valget består af, bruges til at afgøre, hvilke sammenligninger der giver mening. */
export function unitKind(spec: PeriodSpec): Unit['kind'] {
  switch (spec.kind) {
    case 'this-month': case 'last-month': case 'month': return 'month';
    case 'this-quarter': case 'last-quarter': case 'quarter': return 'quarter';
    case 'ytd': case 'calendar-year': case 'last-year': return 'year';
    case 'black-friday': case 'black-week': case 'cyber-monday': return 'event';
    default: return 'days';
  }
}

/** Hvorfor en sammenligning ikke kan bruges til perioden, eller null, når den kan. */
export function compareUnavailable(period: PeriodSpec, kind: CompareSpec['kind']): string | null {
  const unit = unitKind(period);
  if (kind === 'last-month' && unit !== 'month') return 'Vælg en måned som periode.';
  if ((kind === 'last-quarter' || kind === 'same-quarter-last-year') && unit !== 'quarter') return 'Vælg et kvartal som periode.';
  return null;
}

interface Other { range: Range; label: string; notes: string[]; adjusted: boolean }

function sameEventLastYear(unit: Extract<Unit, { kind: 'event' }>, elapsed: number | null): Other {
  const full = eventRange(unit.event, unit.year - 1);
  const label = `${eventName(unit.event)} ${unit.year - 1}`;
  const range = elapsed === null ? full : { from: full.from, to: addDays(full.from, Math.min(elapsed, lengthOf(full)) - 1) };
  return { range, label, adjusted: elapsed !== null, notes: [`${eventName(unit.event)} følger ugedagen, ikke datoen: ${formatRange(eventRange(unit.event, unit.year - 1))} mod ${formatRange(eventRange(unit.event, unit.year))}.`] };
}

/** Forrige kalenderenhed. Er perioden igangværende, tælles kun lige så mange dage som er forløbet. */
function previousUnit(unit: Unit, shown: Range, elapsed: number | null): Other {
  if (unit.kind === 'event') return sameEventLastYear(unit, elapsed);
  const clip = (full: Range): Range => (elapsed === null ? full : { from: full.from, to: addDays(full.from, Math.min(elapsed, lengthOf(full)) - 1) });
  if (unit.kind === 'month') {
    const [year, month] = earlier(unit.year, unit.month);
    const full = monthRange(year, month);
    return { range: clip(full), label: monthName(full.from), adjusted: elapsed !== null, notes: [] };
  }
  if (unit.kind === 'quarter') {
    const [year, quarter]: [number, Quarter] = unit.quarter === 1 ? [unit.year - 1, 4] : [unit.year, unit.quarter === 2 ? 1 : unit.quarter === 3 ? 2 : 3];
    return { range: clip(quarterRange(year, quarter)), label: quarterName(year, quarter), adjusted: elapsed !== null, notes: [] };
  }
  if (unit.kind === 'year') return { range: clip(yearRange(unit.year - 1)), label: String(unit.year - 1), adjusted: elapsed !== null, notes: [] };
  const n = lengthOf(shown);
  return { range: { from: addDays(shown.from, -n), to: addDays(shown.from, -1) }, label: n === 1 ? 'dagen før' : `de ${n} dage før`, adjusted: false, notes: [] };
}

/** Samme datoer ét år tidligere (kalenderenheder: samme måned, samme kvartal, samme år). */
function sameLastYear(unit: Unit, shown: Range, elapsed: number | null): Other {
  if (unit.kind === 'event') return sameEventLastYear(unit, elapsed);
  const range = { from: yearBefore(shown.from), to: yearBefore(shown.to) };
  const label = unit.kind === 'month' ? monthName(range.from)
    : unit.kind === 'quarter' ? quarterName(unit.year - 1, unit.quarter)
    : unit.kind === 'year' ? String(unit.year - 1) : 'samme periode sidste år';
  return { range, label, adjusted: elapsed !== null, notes: ['Samme datoer sidste år, ikke samme ugedage.'] };
}

export function coverageOf(range: Range, context: PeriodContext): Coverage {
  if (range.to < context.dataFrom || range.from > context.today) return 'none';
  return range.from >= context.dataFrom && range.to <= context.today ? 'full' : 'partial';
}

const failure = (base: Pick<Base, 'label'>, problem: string): Resolution => ({
  period: null, compare: null, periodLabel: base.label, compareLabel: '', elapsedDays: null, adjusted: false, periodCoverage: null, compareCoverage: null,
  explanation: problem, notes: [], problem, applied: 'none',
});

/** Det valgte sammenligningsår, kvartal eller måned som hele kalenderperioden, med navn. */
function chosenRange(compare: Extract<CompareSpec, { kind: 'quarter' | 'month' | 'year' }>): { full: Range; label: string; unit: Unit['kind'] } | null {
  if (compare.kind === 'quarter') return compare.quarter >= 1 && compare.quarter <= 4 ? { full: quarterRange(compare.year, compare.quarter), label: quarterName(compare.year, compare.quarter), unit: 'quarter' } : null;
  if (compare.kind === 'month') {
    if (compare.month < 1 || compare.month > 12) return null;
    const full = monthRange(compare.year, compare.month);
    return { full, label: monthName(full.from), unit: 'month' };
  }
  return { full: yearRange(compare.year), label: String(compare.year), unit: 'year' };
}

/** Det eneste indgangspunkt: periode og sammenligning ind, faktiske datoer, dækning og forklaring ud. */
export function resolvePeriod(period: PeriodSpec, compare: CompareSpec, context: PeriodContext): Resolution {
  const { today } = context;
  const base = baseOf(period, today);
  if (base.problem) return failure(base, base.problem);
  if (base.full.from > today) {
    const wait = daysBetween(today, base.full.from);
    const more = base.unit.kind === 'event' && base.unit.event === 'black-friday' ? ` Black Friday ${base.unit.year - 1} faldt ${formatRange({ from: blackFriday(base.unit.year - 1), to: blackFriday(base.unit.year - 1) })}.` : '';
    return failure(base, `${capital(base.label)} begynder ${formatRange({ from: base.full.from, to: base.full.from })}. Der er ${plural(wait, 'dag', 'dage')} endnu.${more}`);
  }
  const shown: Range = { from: base.full.from, to: base.full.to > today ? today : base.full.to };
  // En dag, der ikke er slut, tæller ikke som "igangværende kalenderenhed"; kun måned, kvartal, år og begivenheder.
  const unfinished = base.unit.kind !== 'days' && base.full.to > today;
  const elapsed = unfinished ? lengthOf(shown) : null;
  const notes: string[] = [];
  if (period.kind === 'today') notes.push('Dagen er ikke slut, så tallene er ikke endelige.');

  let applied = compare.kind;
  const blocked = compareUnavailable(period, compare.kind);
  if (blocked) {
    applied = 'previous';
    notes.push(`${blocked} Sammenlignet med forrige tilsvarende periode i stedet.`);
  }
  const common = { period: shown, periodLabel: base.label, elapsedDays: elapsed, periodCoverage: coverageOf(shown, context) };
  const finish = (other: Other | null): Resolution => {
    const compareRange = other?.range ?? null;
    const all = [...notes];
    if (elapsed !== null && other?.adjusted && compareRange) all.push(`Kun de første ${plural(lengthOf(compareRange), 'dag', 'dage')} af ${other.label} er med, så begge perioder er lige lange.`);
    all.push(...(other?.notes ?? []));
    if (compareRange && lengthOf(compareRange) !== lengthOf(shown)) {
      all.push(`Perioderne er ikke lige lange (${lengthOf(shown)} og ${lengthOf(compareRange)} dage); tallene er hele beløb, ikke pr. dag.`);
    }
    const compareCoverage = compareRange ? coverageOf(compareRange, context) : null;
    if (compareCoverage === 'none') all.push(`Der er ingen data for ${other?.label ?? 'sammenligningen'} (data starter ${formatRange({ from: context.dataFrom, to: context.dataFrom })}). Der vises ingen tal for den, ikke 0 kr.`);
    else if (compareCoverage === 'partial') all.push(`Data for ${other?.label ?? 'sammenligningen'} er ufuldstændige (data starter ${formatRange({ from: context.dataFrom, to: context.dataFrom })}).`);
    if (common.periodCoverage === 'partial') all.push(`Data for ${base.label} er ufuldstændige (data starter ${formatRange({ from: context.dataFrom, to: context.dataFrom })}).`);
    const left = `${capital(base.label)} (${formatRange(shown)})`;
    const explanation = !other || !compareRange ? `${left} vises uden sammenligning.`
      : elapsed !== null && other.adjusted
        ? `${capital(base.label)} er ikke slut: ${formatRange(shown)} (${plural(elapsed, 'dag', 'dage')}) sammenlignes med de første ${plural(lengthOf(compareRange), 'dag', 'dage')} af ${other.label} (${formatRange(compareRange)}).`
        : `${left} sammenlignes med ${other.label} (${formatRange(compareRange)}).`;
    return { ...common, compare: compareRange, compareLabel: other?.label ?? '', adjusted: other?.adjusted ?? false, compareCoverage, explanation, notes: all, problem: null, applied };
  };

  switch (applied) {
    case 'none': return finish(null);
    case 'custom': {
      if (compare.kind !== 'custom') return finish(null);
      if (!compare.from || !compare.to) return failure(base, 'Vælg en fra- og en til-dato at sammenligne med.');
      if (!parseDate(compare.from) || !parseDate(compare.to)) return failure(base, 'Sammenligningens dato er ugyldig.');
      if (compare.from > compare.to) return failure(base, 'Sammenligningens fra-dato skal være før eller samme dag som til-datoen.');
      return finish({ range: { from: compare.from, to: compare.to }, label: 'sammenligningsperioden', notes: [], adjusted: false });
    }
    case 'quarter': case 'month': case 'year': {
      if (compare.kind !== 'quarter' && compare.kind !== 'month' && compare.kind !== 'year') return finish(null);
      const choice = chosenRange(compare);
      if (!choice) return failure(base, 'Sammenligningens valg er ugyldigt.');
      if (choice.full.from > today) return failure(base, `${capital(choice.label)} begynder ${formatRange({ from: choice.full.from, to: choice.full.from })}, efter den sidste dag med data. Vælg en periode, der er begyndt.`);
      // Samme slags enhed som en igangværende periode (kvartal mod kvartal) tælles over lige så mange forløbne dage.
      const sameKind = elapsed !== null && choice.unit === base.unit.kind;
      const cut = sameKind ? Math.min(elapsed, lengthOf(choice.full)) : lengthOf(choice.full);
      const clipped = sameKind ? { from: choice.full.from, to: addDays(choice.full.from, cut - 1) } : choice.full;
      const range = clipped.to > today ? { from: clipped.from, to: today } : clipped;
      const extra = clipped.to > today ? [`${capital(choice.label)} er ikke slut; kun dagene til og med ${formatRange({ from: today, to: today })} er med.`] : [];
      return finish({ range, label: choice.label, notes: extra, adjusted: sameKind });
    }
    case 'same-last-year': return finish(sameLastYear(base.unit, shown, elapsed));
    case 'same-quarter-last-year': return finish(sameLastYear(base.unit, shown, elapsed));
    default: return finish(previousUnit(base.unit, shown, elapsed));
  }
}

/** "1. jan. – 22. nov." (uden år) eller "1. jan. – 22. nov. 2026"; samme udseende i sidehoved, graf og tooltip. */
export function formatSpan(range: Range, withYear = true): string {
  const [from, to] = [ymd(range.from), ymd(range.to)];
  const year = (date: IsoDate): string => (withYear ? ` ${date.slice(0, 4)}` : '');
  const full = (date: IsoDate): string => `${dayMonth.format(at(date))} ${date.slice(0, 4)}`;
  if (range.from === range.to) return `${dayMonth.format(at(range.to))}${year(range.to)}`;
  if (from.year === to.year && from.month === to.month) return `${from.day}.–${dayMonth.format(at(range.to))}${year(range.to)}`;
  if (from.year === to.year) return `${dayMonth.format(at(range.from))} – ${dayMonth.format(at(range.to))}${year(range.to)}`;
  return `${full(range.from)} – ${full(range.to)}`;
}

/** Ligger sammenligningen på de samme datoer ét år tidligere? Så kan datoerne stå én gang med "i begge år". */
export const sameDatesLastYear = (period: Range, compare: Range): boolean => compare.from === yearBefore(period.from) && compare.to === yearBefore(period.to);
