/**
 * Én sammenhængende tidslinje fra 1. jan. 2025 til sidste datadag, bygget af de eksisterende data (året før
 * og i år) og den opdigtede ekstra historik. Alle nye skærme regner herfra, så månedstal, sammenligninger og
 * Meta-tal summerer til de samme ordrer som resten af demoen. Regler, egne kostpriser og simuleringer
 * lægges på på samme måde som på de øvrige skærme.
 */
import {
  buildReport, computeDataset, emptyDataset, mergeImport, withShippingScenario, type Computed, type CostRules, type Dataset, type PeriodReport, type Range,
} from '@reel/engine';
import { applyCostBook, applyExtras, type Attribution, type CostBook, type ExtraExpenses } from '@reel/screens';
import { buildAttribution } from '../../data/attribution.ts';
import type { DemoFile } from '../../data/file.ts';
import { withRules } from '../../data/rules.ts';
import { buildEarlierHistory, TIMELINE } from '../../data/timeline.ts';
import { markSimulated, withCostScenario } from '../scenario.ts';
import type { Covered } from '../ui.ts';

export interface World {
  data: Dataset;
  computed: Computed;
  range: Range;
  today: string;
  attribution: Attribution;
  report: (range: Range) => PeriodReport;
  /** Til de skærme, der deler rapporten med "Forklar tallet". */
  covered: (range: Range) => Covered | null;
}

export interface WorldInput {
  file: DemoFile;
  /** Datafilens ordrer i år, uden regler. */
  source: Dataset;
  rules: CostRules;
  book: CostBook;
  extras: ExtraExpenses;
  shipping: Record<string, number>;
  costs: Record<string, number>;
}

let earlier: Dataset | null = null;
let memo: { key: string; world: World } | null = null;

export function worldFor(input: WorldInput): World {
  const key = JSON.stringify([input.rules, input.book, input.extras, input.shipping, input.costs]);
  if (memo?.key === key) return memo.world;
  earlier ??= buildEarlierHistory();
  const merged = mergeImport(mergeImport(mergeImport(emptyDataset(), earlier), input.file.lastYear), input.source);
  const filled = applyExtras(applyCostBook(withRules(merged, input.rules, TIMELINE), input.book), input.extras, TIMELINE);
  const data = withCostScenario(withShippingScenario(filled, input.shipping), input.costs);
  const computed = computeDataset(data);
  const report = (range: Range) => markSimulated(buildReport(computed, range, data));
  const within = (range: Range) => range.from >= TIMELINE.from && range.to <= input.file.today;
  const world: World = {
    data, computed, range: TIMELINE, today: input.file.today, attribution: buildAttribution(data.orders), report,
    covered: (range) => (within(range) ? { report: report(range), data, computed } : null),
  };
  memo = { key, world };
  return world;
}
