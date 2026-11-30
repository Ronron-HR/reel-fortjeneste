/** Danske datoer og mængder, ens på alle skærme. Beløb formateres af motoren. */
import type { IsoDate, Range } from '@reel/engine';

const utc = (date: IsoDate) => new Date(`${date}T00:00:00Z`);
const dayFormat = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekdayFormat = new Intl.DateTimeFormat('da-DK', { weekday: 'short', timeZone: 'UTC' });

/** "4. nov." */
export const day = (date: IsoDate): string => dayFormat.format(utc(date));
/** "4. nov. 2026" */
export const dayYear = (date: IsoDate): string => `${day(date)} ${date.slice(0, 4)}`;
/** "fre" */
export const weekday = (date: IsoDate): string => weekdayFormat.format(utc(date)).replace('.', '');
/** Går perioden over et årsskifte, står begge år. */
export const rangeText = (range: Range): string =>
  range.from === range.to ? dayYear(range.from)
    : `${range.from.slice(0, 4) === range.to.slice(0, 4) ? day(range.from) : dayYear(range.from)} til ${dayYear(range.to)}`;

export const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

export const addDays = (date: IsoDate, days: number): IsoDate =>
  new Date(utc(date).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** Antal dage fra `from` til `to`. */
export const daysBetween = (from: IsoDate, to: IsoDate): number => (utc(to).getTime() - utc(from).getTime()) / 86_400_000;
