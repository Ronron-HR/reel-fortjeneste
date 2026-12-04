/**
 * Kvartalsoverblikket: Q1-Q4 med to år pr. kvartal. Tallene kommer fra motoren via de samme nøgletal som resten af appen
 * (metrics.ts); her regnes intet nyt. Margin og ROAS er forholdstal af kvartalets samlede tæller og nævner, aldrig et
 * gennemsnit af procenter. Et kvartal, data ikke dækker, eller som ikke er begyndt, har ukendte tal (null), aldrig 0.
 */
import type { Range } from '@reel/engine';
import { changeOf, metric, repFor, type Change, type Ctx } from './metrics.ts';
import { coverageOf, lengthOf, quarterRange, resolvePeriod, type PeriodContext, type Quarter } from './period.ts';

export const QUARTER_METRICS = ['sales', 'profit', 'contribution', 'margin', 'ads', 'orders', 'roas'] as const;
export type QuarterMetric = (typeof QUARTER_METRICS)[number];

/** complete: afsluttet og dækket. in-progress: begyndt, men ikke slut. partial-data: data starter midt i kvartalet. */
export type QuarterState = 'complete' | 'in-progress' | 'partial-data' | 'no-data' | 'not-started';

export interface QuarterCell {
  year: number;
  quarter: Quarter;
  state: QuarterState;
  /** Dagene, der tælles (klippet til i dag). null, når kvartalet ikke er begyndt. */
  range: Range | null;
  /** Antal dage, der tælles, og antal dage i hele kvartalet. */
  days: number;
  of: number;
  /** Kvartalets tal; null er ukendt (ikke 0). */
  values: Record<QuarterMetric, number | null>;
}

export interface QuarterRow {
  quarter: Quarter;
  current: QuarterCell;
  previous: QuarterCell;
  /** Det år, der sammenlignes med, regnet over lige så mange dage som det igangværende kvartal har. null: ikke sammenlignelig. */
  alignedPrevious: Range | null;
  /** Tallene for netop de dage (alignedPrevious); det er dem, ændringen er regnet mod. Alle null, når ikke sammenlignelig. */
  alignedValues: Record<QuarterMetric, number | null>;
  /** Ændring mod samme kvartal sidste år; null, når et af tallene er ukendt. */
  changes: Record<QuarterMetric, Change | null>;
}

const unknown = (): Record<QuarterMetric, number | null> => ({ sales: null, profit: null, contribution: null, margin: null, ads: null, orders: null, roas: null });

function valuesFor(ctx: Ctx, range: Range): Record<QuarterMetric, number | null> {
  const out = unknown();
  // Samme tal som kortene på Overblik: nøgletallets egen formel af periodens rapport; null, når data ikke dækker hele perioden.
  const rep = repFor(ctx, range);
  if (!rep) return out;
  for (const id of QUARTER_METRICS) {
    const m = metric(id);
    out[id] = m?.value ? m.value(rep) : null;
  }
  return out;
}

export function quarterCell(ctx: Ctx, period: PeriodContext, year: number, quarter: Quarter): QuarterCell {
  const full = quarterRange(year, quarter);
  const base = { year, quarter, of: lengthOf(full) };
  if (full.from > period.today) return { ...base, state: 'not-started', range: null, days: 0, values: unknown() };
  const range: Range = { from: full.from, to: full.to > period.today ? period.today : full.to };
  const days = lengthOf(range);
  const coverage = coverageOf(range, period);
  if (coverage === 'none') return { ...base, state: 'no-data', range, days, values: unknown() };
  if (coverage === 'partial') return { ...base, state: 'partial-data', range, days, values: unknown() };
  return { ...base, state: full.to > period.today ? 'in-progress' : 'complete', range, days, values: valuesFor(ctx, range) };
}

export function quarterRows(ctx: Ctx, period: PeriodContext, year: number): QuarterRow[] {
  const quarters: Quarter[] = [1, 2, 3, 4];
  return quarters.map((quarter) => {
    const current = quarterCell(ctx, period, year, quarter);
    const previous = quarterCell(ctx, period, year - 1, quarter);
    const resolved = resolvePeriod({ kind: 'quarter', year, quarter }, { kind: 'same-quarter-last-year' }, period);
    const aligned = resolved.compare && resolved.compareCoverage === 'full' ? resolved.compare : null;
    const against = aligned && current.state !== 'not-started' ? valuesFor(ctx, aligned) : unknown();
    const changes = unknownChanges();
    for (const id of QUARTER_METRICS) {
      const m = metric(id);
      const [now, before] = [current.values[id], against[id]];
      changes[id] = m && now !== null && before !== null ? changeOf(m, now, before) : null;
    }
    return { quarter, current, previous, alignedPrevious: aligned, alignedValues: against, changes };
  });
}

function unknownChanges(): Record<QuarterMetric, Change | null> {
  return { sales: null, profit: null, contribution: null, margin: null, ads: null, orders: null, roas: null };
}

export const STATE_TEXT: Record<QuarterState, string> = {
  complete: 'Afsluttet', 'in-progress': 'Igangværende', 'partial-data': 'Ufuldstændige data', 'no-data': 'Ingen data', 'not-started': 'Ikke begyndt',
};
