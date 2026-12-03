/**
 * Den globale periode og sammenligning, som brugeren vælger: et lille, gemt valg (`View`), der her oversættes til de
 * to datointervaller. Selve datoregnskabet ligger ét sted, i period.ts; her er kun navnene, valgets form og oversættelsen.
 * Rene funktioner; ingen DOM.
 */
import type { IsoDate, Range } from '@reel/engine';
import {
  compareUnavailable, quarterOf, resolvePeriod, type CompareSpec, type PeriodContext, type PeriodSpec, type Quarter, type Resolution as Full,
} from './period.ts';

export type PeriodId = 'i-dag' | 'i-gaar' | '7' | '30' | 'denne-maaned' | 'sidste-maaned' | 'dette-kvartal' | 'sidste-kvartal' | 'kvartal'
  | 'i-aar' | 'kalenderaar' | 'sidste-aar' | 'egen' | 'black-friday' | 'black-week' | 'cyber-monday' | 'kampagne';
export type CompareId = 'forrige' | 'sidste-aar' | 'forrige-maaned' | 'forrige-kvartal' | 'samme-kvartal' | 'egen' | 'ingen';

export const PERIOD_NAMES: Record<PeriodId, string> = {
  'i-dag': 'I dag', 'i-gaar': 'I går', '7': 'Seneste 7 dage', '30': 'Seneste 30 dage', 'denne-maaned': 'Denne måned', 'sidste-maaned': 'Sidste måned',
  'dette-kvartal': 'Dette kvartal', 'sidste-kvartal': 'Sidste kvartal', kvartal: 'Kvartal', 'i-aar': 'År til dato', kalenderaar: 'Hele året', 'sidste-aar': 'Sidste år',
  egen: 'Brugerdefineret', 'black-friday': 'Black Friday', 'black-week': 'Black Week', 'cyber-monday': 'Cyber Monday', kampagne: 'Optakt til Black Friday',
};
export const COMPARE_NAMES: Record<CompareId, string> = {
  forrige: 'Forrige tilsvarende periode', 'sidste-aar': 'Samme periode sidste år', 'forrige-maaned': 'Sidste måned', 'forrige-kvartal': 'Sidste kvartal',
  'samme-kvartal': 'Samme kvartal sidste år', egen: 'Egen periode', ingen: 'Ingen sammenligning',
};
/** Begivenheder, der følger dagen, og kampagnen (optakten), som butiksejeren selv har markeret. */
export const EVENT_PERIODS: readonly PeriodId[] = ['black-friday', 'black-week', 'cyber-monday', 'kampagne'];
/** Kun kampagnen har sin egen sammenligning (to markerede kampagner); Black Friday m.fl. regnes som alle andre perioder. */
export const isEvent = (id: PeriodId): boolean => id === 'kampagne';
export const isCalendarEvent = (id: PeriodId): boolean => id === 'black-friday' || id === 'black-week' || id === 'cyber-monday';
export const isMonth = (id: PeriodId): boolean => id === 'denne-maaned' || id === 'sidste-maaned';

export interface View {
  period: PeriodId;
  from: string;
  to: string;
  compare: CompareId;
  cfrom: string;
  cto: string;
  /** Året til Q1-Q4, hele år og begivenheder. null: i år. Ældre gemte valg har ingen. */
  year?: number | null;
  /** Kvartalet, når perioden er "Kvartal". null: indeværende kvartal. */
  quarter?: Quarter | null;
}
export const defaultView = (): View => ({ period: '30', from: '', to: '', compare: 'forrige', cfrom: '', cto: '', year: null, quarter: null });

/** Valget som periode i datomodulet. */
export function periodSpec(v: View, today: IsoDate): PeriodSpec {
  const year = v.year ?? Number(today.slice(0, 4));
  switch (v.period) {
    case 'i-dag': return { kind: 'today' };
    case 'i-gaar': return { kind: 'yesterday' };
    case '7': return { kind: 'last-days', days: 7 };
    case 'denne-maaned': return { kind: 'this-month' };
    case 'sidste-maaned': return { kind: 'last-month' };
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

export function compareSpec(v: View): CompareSpec {
  switch (v.compare) {
    case 'sidste-aar': return { kind: 'same-last-year' };
    case 'forrige-maaned': return { kind: 'last-month' };
    case 'forrige-kvartal': return { kind: 'last-quarter' };
    case 'samme-kvartal': return { kind: 'same-quarter-last-year' };
    case 'egen': return { kind: 'custom', from: v.cfrom, to: v.cto };
    case 'ingen': return { kind: 'none' };
    default: return { kind: 'previous' };
  }
}

/** Hvorfor en sammenligning ikke kan vælges til en periode, eller null. */
export const compareBlocked = (v: View, compare: CompareId, today: IsoDate): string | null =>
  compareUnavailable(periodSpec(v, today), compareSpec({ ...v, compare }).kind);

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
  const full = resolvePeriod(periodSpec(v, today), compareSpec(v), context);
  return { a: full.period, b: full.compare, aName: full.periodLabel, bName: full.compareLabel, note: full.notes.join(' ') || null, problem: full.problem, full };
}
