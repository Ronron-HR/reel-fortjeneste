/**
 * Den globale periode og sammenligning, som brugeren vælger: et lille, gemt valg (`View`), der her oversættes til de
 * to datointervaller. Selve datoregnskabet ligger ét sted, i period.ts; her er kun navnene, valgets form og oversættelsen.
 * Rene funktioner; ingen DOM.
 */
import type { IsoDate, Range } from '@reel/engine';
import {
  compareUnavailable, formatSpan, lengthOf, quarterOf, resolvePeriod, sameDatesLastYear, type CompareSpec, type PeriodContext, type PeriodSpec, type Quarter, type Resolution as Full,
} from './period.ts';

export type PeriodId = 'i-dag' | 'i-gaar' | '7' | '30' | 'denne-maaned' | 'sidste-maaned' | 'maaned' | 'dette-kvartal' | 'sidste-kvartal' | 'kvartal'
  | 'i-aar' | 'kalenderaar' | 'sidste-aar' | 'egen' | 'black-friday' | 'black-week' | 'cyber-monday' | 'kampagne';
/** Hvad der sammenlignes med: forrige tilsvarende, samme periode sidste år, et selvvalgt kvartal/måned/år/datointerval, eller intet. */
export type CompareId = 'forrige' | 'sidste-aar' | 'valgt' | 'ingen';
/** Hvordan en selvvalgt sammenligning angives. */
export type CompareMode = 'kvartal' | 'maaned' | 'aar' | 'datoer';
export const COMPARE_MODES: readonly CompareMode[] = ['kvartal', 'maaned', 'aar', 'datoer'];

export const PERIOD_NAMES: Record<PeriodId, string> = {
  'i-dag': 'I dag', 'i-gaar': 'I går', '7': 'Seneste 7 dage', '30': 'Seneste 30 dage', 'denne-maaned': 'Denne måned', 'sidste-maaned': 'Sidste måned', maaned: 'Måned',
  'dette-kvartal': 'Dette kvartal', 'sidste-kvartal': 'Sidste kvartal', kvartal: 'Kvartal', 'i-aar': 'År til dato', kalenderaar: 'Hele året', 'sidste-aar': 'Sidste år',
  egen: 'Brugerdefineret', 'black-friday': 'Black Friday', 'black-week': 'Black Week', 'cyber-monday': 'Cyber Monday', kampagne: 'Optakt til Black Friday',
};
export const COMPARE_NAMES: Record<CompareId, string> = {
  forrige: 'Forrige tilsvarende periode', 'sidste-aar': 'Samme periode sidste år', valgt: 'Vælg selv', ingen: 'Ingen sammenligning',
};
/** Begivenheder, der følger dagen, og kampagnen (optakten), som butiksejeren selv har markeret. */
export const EVENT_PERIODS: readonly PeriodId[] = ['black-friday', 'black-week', 'cyber-monday', 'kampagne'];
/** Kun kampagnen har sin egen sammenligning (to markerede kampagner); Black Friday m.fl. regnes som alle andre perioder. */
export const isEvent = (id: PeriodId): boolean => id === 'kampagne';
export const isCalendarEvent = (id: PeriodId): boolean => id === 'black-friday' || id === 'black-week' || id === 'cyber-monday';
export const isMonth = (id: PeriodId): boolean => id === 'denne-maaned' || id === 'sidste-maaned' || id === 'maaned';

export interface View {
  period: PeriodId;
  from: string;
  to: string;
  compare: CompareId;
  /** Selvvalgt sammenligning (compare = 'valgt'): hvad der angives, og værdierne for det. */
  cmode: CompareMode;
  cfrom: string;
  cto: string;
  cyear: number | null;
  cquarter: Quarter | null;
  cmonth: number | null;
  /** Året til Q1-Q4, måneder, hele år og begivenheder. null: i år. Ældre gemte valg har ingen. */
  year?: number | null;
  /** Kvartalet, når perioden er "Kvartal". null: indeværende kvartal. */
  quarter?: Quarter | null;
  /** Måneden (1-12), når perioden er "Måned". null: indeværende måned. */
  month?: number | null;
}
export const defaultView = (): View => ({
  period: '30', from: '', to: '', compare: 'forrige', cmode: 'kvartal', cfrom: '', cto: '', cyear: null, cquarter: null, cmonth: null, year: null, quarter: null, month: null,
});

/** Valget som periode i datomodulet. */
export function periodSpec(v: View, today: IsoDate): PeriodSpec {
  const year = v.year ?? Number(today.slice(0, 4));
  switch (v.period) {
    case 'i-dag': return { kind: 'today' };
    case 'i-gaar': return { kind: 'yesterday' };
    case '7': return { kind: 'last-days', days: 7 };
    case 'denne-maaned': return { kind: 'this-month' };
    case 'sidste-maaned': return { kind: 'last-month' };
    case 'maaned': return { kind: 'month', year, month: v.month ?? Number(today.slice(5, 7)) };
    case 'dette-kvartal': return { kind: 'this-quarter' };
    case 'sidste-kvartal': return { kind: 'last-quarter' };
    case 'kvartal': return { kind: 'quarter', year, quarter: v.quarter ?? quarterOf(today) };
    case 'i-aar': return { kind: 'ytd' };
    case 'kalenderaar': return { kind: 'calendar-year', year };
    case 'sidste-aar': return { kind: 'last-year' };
    case 'black-friday': return { kind: 'black-friday', year };
    case 'black-week': return { kind: 'black-week', year };
    case 'cyber-monday': return { kind: 'cyber-monday', year };
    case 'egen': return { kind: 'custom', from: v.from, to: v.to };
    default: return { kind: 'last-days', days: 30 };
  }
}

export function compareSpec(v: View, today: IsoDate): CompareSpec {
  switch (v.compare) {
    case 'sidste-aar': return { kind: 'same-last-year' };
    case 'ingen': return { kind: 'none' };
    case 'valgt': {
      const year = v.cyear ?? Number(today.slice(0, 4)) - 1;
      if (v.cmode === 'kvartal') return { kind: 'quarter', year, quarter: v.cquarter ?? quarterOf(today) };
      if (v.cmode === 'maaned') return { kind: 'month', year, month: v.cmonth ?? Number(today.slice(5, 7)) };
      if (v.cmode === 'aar') return { kind: 'year', year };
      return { kind: 'custom', from: v.cfrom, to: v.cto };
    }
    default: return { kind: 'previous' };
  }
}

/** Hvorfor en sammenligning ikke kan vælges til en periode, eller null. */
export const compareBlocked = (v: View, compare: CompareId, today: IsoDate): string | null =>
  compareUnavailable(periodSpec(v, today), compareSpec({ ...v, compare }, today).kind);

export interface Resolution {
  a: Range | null;
  b: Range | null;
  aName: string;
  bName: string;
  /** Hvad der er gjort for at stille perioderne lige, eller hvad der mangler. */
  note: string | null;
  /** Fejl i valget, fx fra-dato efter til-dato, eller en periode, der ikke er begyndt. */
  problem: string | null;
  /** Den fulde forklaring fra datomodulet: dækning og én kort sætning med de faktiske datoer. */
  full: Full;
}

export function resolveView(v: View, today: IsoDate, dataFrom: IsoDate = '0001-01-01'): Resolution {
  const context: PeriodContext = { today, dataFrom };
  const full = resolvePeriod(periodSpec(v, today), compareSpec(v, today), context);
  return { a: full.period, b: full.compare, aName: full.periodLabel, bName: full.compareLabel, note: full.notes.join(' ') || null, problem: full.problem, full };
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Den korte tekst til sidehovedet: titel med periode og sammenligning, de faktiske datoer, og detaljerne bag ⓘ. */
export interface Summary {
  /** "År til dato · 2026 mod 2025". */
  title: string;
  /** "1. jan. – 22. nov. i begge år". */
  dates: string;
  /** Forklaringer og noter til ⓘ. */
  details: string[];
  problem: string | null;
}

/** Navnet på valgets periode, som brugeren kender det: "År til dato", "Q3 2026", "november 2026". */
export function periodTitle(v: View, aName: string): string {
  if (v.period === 'kvartal' || v.period === 'maaned' || v.period === 'kalenderaar' || isCalendarEvent(v.period)) return capital(aName);
  return PERIOD_NAMES[v.period];
}

export function summaryOf(v: View, today: IsoDate, dataFrom: IsoDate = '0001-01-01'): Summary {
  const { full } = resolveView(v, today, dataFrom);
  if (full.problem || !full.period) return { title: periodTitle(v, full.periodLabel), dates: full.problem ?? 'Vælg en periode.', details: [], problem: full.problem ?? 'Vælg en periode.' };
  const a = full.period;
  const left = periodTitle(v, full.periodLabel);
  const custom = v.period === 'egen';
  const days = full.elapsedDays !== null ? ` (${full.elapsedDays} ${full.elapsedDays === 1 ? 'dag' : 'dage'})` : '';
  const details = [full.explanation, ...full.notes, `Data til og med ${formatSpan({ from: today, to: today })}.`];
  if (!full.compare) return { title: `${left} · uden sammenligning`, dates: `${formatSpan(a)}${days}`, details, problem: null };
  const b = full.compare;
  const bName = full.compareLabel === 'sammenligningsperioden' ? 'valgt periode' : full.compareLabel;
  const title = custom ? `${left} · mod ${bName}` : capital(full.periodLabel) === left ? `${left} mod ${bName}` : `${left} · ${full.periodLabel} mod ${bName}`;
  const base = sameDatesLastYear(a, b) && lengthOf(a) === lengthOf(b) ? `${formatSpan(a, false)} i begge år${days}` : `${formatSpan(a)} mod ${formatSpan(b)}${days}`;
  // Unknown er aldrig 0: hvis sammenligningsperioden mangler data, står det i selve overskriften.
  const gap = full.compareCoverage === 'none' ? ' · ingen data i sammenligningsperioden' : full.compareCoverage === 'partial' ? ' · data mangler for en del af sammenligningsperioden' : '';
  const dates = `${base}${gap}`;
  return { title, dates, details, problem: null };
}
