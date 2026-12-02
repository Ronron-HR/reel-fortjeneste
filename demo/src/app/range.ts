/**
 * Den globale periode og sammenligning: ens på alle sider. Fra et valg ("Seneste 30 dage", "Samme periode sidste år")
 * og dagens dato regnes to datointervaller. Ufærdige perioder (denne måned, i år, i dag) sammenlignes med lige så mange
 * dage i den anden periode. Rene funktioner; ingen DOM.
 */
import type { IsoDate, Range } from '@reel/engine';
import { addDays } from '@reel/screens';

export type PeriodId = 'i-dag' | 'i-gaar' | '7' | '30' | 'denne-maaned' | 'sidste-maaned' | 'i-aar' | 'sidste-aar' | 'egen' | 'black-friday' | 'black-week' | 'kampagne';
export type CompareId = 'forrige' | 'sidste-aar' | 'forrige-maaned' | 'egen' | 'ingen';

export const PERIOD_NAMES: Record<PeriodId, string> = {
  'i-dag': 'I dag', 'i-gaar': 'I går', '7': 'Seneste 7 dage', '30': 'Seneste 30 dage', 'denne-maaned': 'Denne måned', 'sidste-maaned': 'Sidste måned',
  'i-aar': 'I år', 'sidste-aar': 'Sidste år', egen: 'Brugerdefineret', 'black-friday': 'Black Friday', 'black-week': 'Black Week', kampagne: 'Optakt til Black Friday',
};
export const COMPARE_NAMES: Record<CompareId, string> = {
  forrige: 'Forrige tilsvarende periode', 'sidste-aar': 'Samme periode sidste år', 'forrige-maaned': 'Forrige måned', egen: 'Brugerdefineret', ingen: 'Ingen sammenligning',
};
/** Begivenheder følger dagen og har deres egen sammenligning sidste år. */
export const EVENT_PERIODS: readonly PeriodId[] = ['black-friday', 'black-week', 'kampagne'];
export const isEvent = (id: PeriodId): boolean => EVENT_PERIODS.includes(id);
export const isMonth = (id: PeriodId): boolean => id === 'denne-maaned' || id === 'sidste-maaned';

export interface View { period: PeriodId; from: string; to: string; compare: CompareId; cfrom: string; cto: string }
export const defaultView = (): View => ({ period: '30', from: '', to: '', compare: 'forrige', cfrom: '', cto: '' });

const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
const parts = (d: string): [number, number, number] => [Number(d.slice(0, 4)), Number(d.slice(5, 7)), Number(d.slice(8, 10))];
const iso = (y: number, m: number, d: number): IsoDate => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const monthLength = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const prevMonth = (y: number, m: number): [number, number] => (m === 1 ? [y - 1, 12] : [y, m - 1]);
/** Samme dato ét år tidligere; 29. februar bliver 28. */
export const lastYear = (d: string): IsoDate => { const [y, m, day] = parts(d); return iso(y - 1, m, Math.min(day, monthLength(y - 1, m))); };
export const monthName = (d: string): string => { const [y, m] = parts(d); return `${MONTHS[m - 1]} ${y}`; };
const days = (r: Range): number => Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;

export interface Resolution {
  a: Range | null;
  b: Range | null;
  aName: string;
  bName: string;
  /** Hvad der er gjort for at stille perioderne lige, eller hvorfor noget ikke kan vises. */
  note: string | null;
  /** Fejl i valget, fx fra-dato efter til-dato. */
  problem: string | null;
}

export function resolveView(v: View, today: IsoDate): Resolution {
  const [ty, tm] = parts(today);
  let a: Range;
  let aName = PERIOD_NAMES[v.period].toLowerCase();
  const notes: string[] = [];
  switch (v.period) {
    case 'i-dag': a = { from: today, to: today }; notes.push('Dagen er ikke slut, så tallene er ikke endelige.'); break;
    case 'i-gaar': a = { from: addDays(today, -1), to: addDays(today, -1) }; break;
    case '7': a = { from: addDays(today, -6), to: today }; break;
    case 'denne-maaned': a = { from: iso(ty, tm, 1), to: today }; aName = monthName(today); notes.push('Måneden er ikke slut.'); break;
    case 'sidste-maaned': { const [y, m] = prevMonth(ty, tm); a = { from: iso(y, m, 1), to: iso(y, m, monthLength(y, m)) }; aName = monthName(a.from); break; }
    case 'i-aar': a = { from: iso(ty, 1, 1), to: today }; aName = String(ty); notes.push('Året er ikke slut.'); break;
    case 'sidste-aar': a = { from: iso(ty - 1, 1, 1), to: iso(ty - 1, 12, 31) }; aName = String(ty - 1); break;
    case 'egen': {
      if (!v.from || !v.to) return { a: null, b: null, aName, bName: '', note: null, problem: 'Vælg en fra- og en til-dato.' };
      if (v.from > v.to) return { a: null, b: null, aName, bName: '', note: null, problem: 'Fra-datoen skal være før eller samme dag som til-datoen.' };
      if (v.to > today) return { a: null, b: null, aName, bName: '', note: null, problem: 'Til-datoen ligger efter den sidste dag med data.' };
      a = { from: v.from, to: v.to }; aName = 'perioden'; break;
    }
    default: a = { from: addDays(today, -29), to: today };
  }
  if (v.compare === 'ingen') return { a, b: null, aName, bName: '', note: notes.join(' ') || null, problem: null };
  let b: Range;
  let bName: string;
  const monthBased = isMonth(v.period);
  const want = v.compare === 'forrige-maaned' && !monthBased ? 'forrige' : v.compare;
  if (want === 'egen') {
    if (!v.cfrom || !v.cto) return { a, b: null, aName, bName: '', note: null, problem: 'Vælg en fra- og en til-dato at sammenligne med.' };
    if (v.cfrom > v.cto) return { a, b: null, aName, bName: '', note: null, problem: 'Sammenligningens fra-dato skal være før eller samme dag som til-datoen.' };
    b = { from: v.cfrom, to: v.cto }; bName = 'sammenligningsperioden';
    if (days(b) !== days(a)) notes.push(`Perioderne er ikke lige lange (${days(a)} og ${days(b)} dage); tallene er hele beløb, ikke pr. dag.`);
  } else if (want === 'sidste-aar') {
    b = { from: lastYear(a.from), to: lastYear(a.to) };
    bName = v.period === 'sidste-aar' ? String(ty - 2) : monthBased || v.period === 'i-aar' ? (v.period === 'i-aar' ? String(ty - 1) : monthName(b.from)) : 'samme periode sidste år';
    notes.push('Samme datoer sidste år, ikke samme ugedage.');
  } else if (want === 'forrige-maaned' || (want === 'forrige' && monthBased)) {
    const [y, m] = parts(a.from);
    const [py, pm] = prevMonth(y, m);
    const to = v.period === 'denne-maaned' ? iso(py, pm, Math.min(parts(a.to)[2], monthLength(py, pm))) : iso(py, pm, monthLength(py, pm));
    b = { from: iso(py, pm, 1), to }; bName = monthName(b.from);
    if (v.period === 'denne-maaned') notes.push(`Kun de første ${days(a)} dage af ${monthName(b.from)} er med, så begge perioder er lige lange.`);
  } else if (want === 'forrige' && v.period === 'i-aar') {
    b = { from: iso(ty - 1, 1, 1), to: lastYear(a.to) }; bName = String(ty - 1);
    notes.push(`Kun de første ${days(a)} dage af ${ty - 1} er med, så begge perioder er lige lange.`);
  } else if (want === 'forrige' && v.period === 'sidste-aar') {
    b = { from: iso(ty - 2, 1, 1), to: iso(ty - 2, 12, 31) }; bName = String(ty - 2);
  } else {
    const n = days(a);
    b = { from: addDays(a.from, -n), to: addDays(a.from, -1) }; bName = n === 1 ? 'dagen før' : `de ${n} dage før`;
  }
  return { a, b, aName, bName, note: notes.join(' ') || null, problem: null };
}
