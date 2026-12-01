/** Periode B på overblikket: perioden før (standard) eller de samme datoer året før (?mod=aar). */
import type { Dataset, PeriodReport, Range } from '@reel/engine';
import { yearBefore } from '@reel/screens';
import { DATA_RANGE, FULL_RANGE } from '../data/periods.ts';
import { previousRange } from './model.ts';
import type { Context } from './ui.ts';

export const compareMode = (context: Context): 'forrige' | 'aar' => (context.query.get('mod') === 'aar' ? 'aar' : 'forrige');

/** null, når data ikke dækker hele B, eller A rækker forbi sidste datadag. */
export function compared(context: Context, range: Range): { range: Range; report: PeriodReport; data: Dataset } | null {
  // Rækker perioden forbi sidste datadag, ville de manglende dage ligne et fald.
  if (range.to > DATA_RANGE.to) return null;
  if (compareMode(context) === 'aar') {
    const other = { from: yearBefore(range.from), to: yearBefore(range.to) };
    const found = context.covered(other);
    return found && { range: other, report: found.report, data: found.data };
  }
  const other = previousRange(range, FULL_RANGE.from);
  return other && { range: other, report: context.report(other), data: context.data };
}
