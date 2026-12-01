/**
 * Sammenligningerne i hele appen: hvilke to perioder der stilles op mod hinanden, med de præcise datoer.
 * En periode, der stadig kører, sammenlignes kun over lige så mange dage. Black Friday følger dagen, ikke
 * datoen. Det, data ikke dækker, kan ikke vælges, og der står hvorfor.
 */
import type { IsoDate, Range } from '@reel/engine';
import { aroundBlackFriday, BLACK_FRIDAY_WINDOWS, blackFriday, yearBefore } from './compare.ts';
import type { CampaignPeriod } from './contracts.ts';
import { addDays, dayYear, daysBetween, rangeText } from './format.ts';

export const MODE_IDS = ['maaned', 'samme-maaned', 'sidste-maaned', 'sidste-aar', 'forrige', 'aar-til-dato', 'helaar',
  'optakt', 'black-friday', 'black-week', 'kampagner', 'egen'] as const;
export type ModeId = (typeof MODE_IDS)[number];

export const MODE_NAMES: Record<ModeId, string> = {
  maaned: 'Denne måned mod forrige', 'samme-maaned': 'Samme måned sidste år', 'sidste-maaned': 'Sidste hele måned',
  'sidste-aar': 'Seneste 30 dage mod sidste år', forrige: 'Seneste 30 dage mod 30 dage før', 'aar-til-dato': 'År til dato',
  helaar: 'Hele kalenderår', optakt: 'Optakt til Black Friday', 'black-friday': 'Black Friday', 'black-week': 'Black Week',
  kampagner: 'Kampagne mod kampagne', egen: 'Egne perioder',
};

export interface Comparison {
  id: ModeId;
  name: string;
  /** A er den nye periode, B den, der sammenlignes med. null, når den ikke kan vises. */
  a: Range | null;
  b: Range | null;
  /** Korte navne til tal og tråde, fx "nov. 2026". */
  aName: string;
  bName: string;
  ready: boolean;
  /** Hvorfor den ikke kan vises, eller hvad der er gjort for at stille perioderne lige. */
  note: string | null;
  /** Et brugbart andet valg, når denne ikke kan vises. */
  instead: ModeId | null;
}

export interface CompareOptions {
  custom?: { a: Range; b: Range } | undefined;
  campaigns?: readonly CampaignPeriod[] | undefined;
  pick?: readonly [string, string] | undefined;
}

const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
export const monthName = (date: IsoDate): string => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

const pad = (n: number) => String(n).padStart(2, '0');
export const monthStart = (date: IsoDate): IsoDate => `${date.slice(0, 7)}-01`;
export const monthEnd = (date: IsoDate): IsoDate => {
  const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
  return `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
};
export const previousMonth = (date: IsoDate): IsoDate => addDays(monthStart(date), -1);
export const periodDays = (range: Range): number => daysBetween(range.from, range.to) + 1;
const shift = (range: Range): Range => ({ from: yearBefore(range.from), to: yearBefore(range.to) });
const within = (range: Range, covered: Range) => range.from >= covered.from && range.to <= covered.to;

export function comparison(id: ModeId, today: IsoDate, covered: Range, options: CompareOptions = {}): Comparison {
  const year = Number(today.slice(0, 4));
  const name = MODE_NAMES[id];
  const no = (note: string, instead: ModeId | null, a: Range | null = null, b: Range | null = null): Comparison =>
    ({ id, name, a, b, aName: '', bName: '', ready: false, note, instead });
  const yes = (a: Range, b: Range, aName: string, bName: string, note: string | null = null): Comparison => {
    if (!within(a, covered) || !within(b, covered)) {
      return no(`Data dækker ${rangeText(covered)}. ${rangeText(!within(b, covered) ? b : a)} ligger udenfor.`, 'sidste-aar', a, b);
    }
    return { id, name, a, b, aName, bName, ready: true, note, instead: null };
  };
  const monthToDate: Range = { from: monthStart(today), to: today };

  if (id === 'maaned') {
    const before = previousMonth(today);
    const length = Math.min(periodDays(monthToDate), periodDays({ from: monthStart(before), to: before }));
    const b = { from: monthStart(before), to: addDays(monthStart(before), length - 1) };
    return yes({ from: monthToDate.from, to: addDays(monthToDate.from, length - 1) }, b, monthName(today), monthName(before),
      today === monthEnd(today) ? null : `Måneden er ikke slut, så begge sider tæller de første ${length} dage.`);
  }
  if (id === 'samme-maaned') {
    return yes(monthToDate, shift(monthToDate), monthName(today), monthName(yearBefore(today)),
      today === monthEnd(today) ? null : `Begge år tæller til og med den ${Number(today.slice(8))}.`);
  }
  if (id === 'sidste-maaned') {
    const last = today === monthEnd(today) ? today : previousMonth(today);
    const before = previousMonth(last);
    return yes({ from: monthStart(last), to: last }, { from: monthStart(before), to: before }, monthName(last), monthName(before),
      periodDays({ from: monthStart(last), to: last }) === periodDays({ from: monthStart(before), to: before }) ? null
        : 'Månederne har ikke lige mange dage.');
  }
  const recent: Range = { from: addDays(today, -29), to: today };
  if (id === 'sidste-aar') return yes(recent, shift(recent), 'seneste 30 dage', 'samme datoer sidste år');
  if (id === 'forrige') return yes(recent, { from: addDays(recent.from, -30), to: addDays(recent.from, -1) }, 'seneste 30 dage', '30 dage før');
  if (id === 'aar-til-dato') {
    const a = { from: `${year}-01-01`, to: today };
    return yes(a, shift(a), `${year} til nu`, `${year - 1} til samme dato`);
  }
  if (id === 'helaar') {
    const a = { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
    const b = shift(a);
    return within(b, covered) ? yes(a, b, String(year - 1), String(year - 2))
      : no(`${year - 1} er det eneste hele år i data. ${year - 2} findes ikke, og ${year} er ikke slut. Se årets forløb under Udvikling.`, 'aar-til-dato', a);
  }
  if (id === 'optakt') {
    const a = aroundBlackFriday(year, BLACK_FRIDAY_WINDOWS.runUp);
    const b = aroundBlackFriday(year - 1, BLACK_FRIDAY_WINDOWS.runUp);
    if (a.to > today) return no(`Optakten ${year} er ikke afsluttet.`, 'sidste-aar', a, b);
    return yes(a, b, `optakten ${year}`, `optakten ${year - 1}`, 'De syv dage før Black Week, talt efter afstanden til Black Friday.');
  }
  if (id === 'black-friday' || id === 'black-week') {
    const window = id === 'black-friday' ? [0, 0] as const : BLACK_FRIDAY_WINDOWS.week;
    const a = aroundBlackFriday(year, window);
    const b = aroundBlackFriday(year - 1, window);
    const label = id === 'black-friday' ? 'Black Friday' : 'Black Week';
    if (a.from > today) {
      return no(`${label} ${year} begynder ${dayYear(a.from)}. Der er ${daysBetween(today, a.from)} ${daysBetween(today, a.from) === 1 ? 'dag' : 'dage'} endnu. Black Friday ${year - 1} faldt ${dayYear(blackFriday(year - 1))}.`, 'optakt', a, b);
    }
    if (a.to > today) {
      const elapsed = daysBetween(a.from, today) + 1;
      return yes({ from: a.from, to: today }, { from: b.from, to: addDays(b.from, elapsed - 1) }, `${label} ${year}`, `${label} ${year - 1}`,
        `${label} kører stadig. Begge år tæller de første ${elapsed} dage.`);
    }
    return yes(a, b, `${label} ${year}`, `${label} ${year - 1}`);
  }
  if (id === 'kampagner') {
    const list = options.campaigns ?? [];
    const find = (key: string | undefined) => list.find((c) => c.id === key);
    const first = find(options.pick?.[0]) ?? list[0];
    const second = find(options.pick?.[1]) ?? list[1];
    if (!first || !second) return no('Vælg to kampagner.', 'sidste-aar');
    if (first.id === second.id) return no('Vælg to forskellige kampagner.', null);
    if (first.from > today || second.from > today) return no(`${first.from > today ? first.name : second.name} er ikke begyndt.`, null, first, second);
    const ran = (c: CampaignPeriod): Range => ({ from: c.from, to: c.to > today ? today : c.to });
    const [a, b] = [ran(first), ran(second)];
    if (first.to > today || second.to > today) {
      const length = Math.min(periodDays(a), periodDays(b));
      return yes({ from: a.from, to: addDays(a.from, length - 1) }, { from: b.from, to: addDays(b.from, length - 1) }, first.inText, second.inText,
        `En kampagne kører stadig. Begge tæller de første ${length} dage.`);
    }
    return yes(a, b, first.inText, second.inText, periodDays(a) === periodDays(b) ? null
      : `Kampagnerne har ikke lige mange dage: ${periodDays(a)} mod ${periodDays(b)}. Se tallene pr. dag.`);
  }
  const custom = options.custom;
  const valid = (r: Range) => /^\d{4}-\d{2}-\d{2}$/.test(r.from) && /^\d{4}-\d{2}-\d{2}$/.test(r.to) && r.from <= r.to;
  if (!custom || !valid(custom.a) || !valid(custom.b)) return no('Vælg en fra-dato før eller samme dag som til-datoen i begge perioder.', null);
  if (custom.a.from > today) return no('Perioden er ikke begyndt.', null, custom.a, custom.b);
  let { a, b } = custom;
  let note: string | null = periodDays(a) === periodDays(b) ? null : `Perioderne har ikke lige mange dage: ${periodDays(a)} mod ${periodDays(b)}.`;
  if (a.to > today) {
    a = { from: a.from, to: today };
    b = { from: b.from, to: addDays(b.from, periodDays(a) - 1) };
    note = `Periode A kører stadig. Begge tæller ${periodDays(a)} dage.`;
  }
  return yes(a, b, rangeText(a), rangeText(b), note);
}
