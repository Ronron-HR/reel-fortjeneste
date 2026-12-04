/**
 * Teksten i hovedgrafens aflæsning: for hvert punkt begge perioders faktiske datoer og tal, forskellen i kroner (eller
 * enhed) og procent, og en kort note, når perioderne er justeret efter forløbne dage. Rene funktioner uden DOM.
 * Et punkt uden data er "ingen data", aldrig 0, og så er forskellen ukendt.
 */
import { changeOf, format, type Metric } from './metrics.ts';

export interface TipSide {
  /** Periodens navn, fx "Q3 2026". */
  name: string;
  /** De faktiske datoer for punktet, fx "12.–18. nov. 2026". */
  dates: string;
  value: number | null;
  /** Punktet dækker kun en del af intervallet. */
  partial?: boolean;
}

export interface PointTip {
  head: string;
  rows: { name: string; dates: string; value: string }[];
  /** "Forskel: +1.234 kr. (+12,3 %)", eller en forklaring på, hvorfor den er ukendt. null: ingen sammenligning. */
  diff: string | null;
  note: string | null;
}

const shown = (m: Metric, side: TipSide): string => (side.value === null ? 'ingen data' : `${format(m, side.value)}${side.partial ? ' (hidtil)' : ''}`);

export function pointTip(m: Metric, now: TipSide, before: TipSide | null, note: string | null): PointTip {
  const rows = [now, ...(before ? [before] : [])].map((side) => ({ name: side.name, dates: side.dates, value: shown(m, side) }));
  let diff: string | null = null;
  if (before) {
    const change = changeOf(m, now.value, before.value);
    diff = change ? `Forskel: ${change.text}` : 'Forskel: ukendt, fordi en af perioderne mangler data';
  }
  return { head: now.dates, rows, diff, note: before ? note : null };
}

/** Samme aflæsning som én tekst, til skærmlæsere. */
export const tipText = (tip: PointTip): string =>
  [...tip.rows.map((r) => `${r.name}, ${r.dates}: ${r.value}`), tip.diff, tip.note].filter((x): x is string => !!x).join('. ');
