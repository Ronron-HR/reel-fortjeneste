/** Kvartalsoverblikket: tal fra motoren, to år pr. kvartal, ukendt er aldrig 0, forholdstal af tæller og nævner. */
import { buildReport, computeDataset, emptyDataset, marginTenths, mergeImport, type Dataset, type Range } from '@reel/engine';
import { cashPlan, figures, metaPeriod, periodProfit, contribution } from '@reel/screens';
import { describe, expect, it } from 'vitest';
import { buildAttribution } from '../demo/data/attribution.ts';
import { buildDemoFile } from '../demo/data/file.ts';
import { methodOf } from '../demo/data/payments.ts';
import { CASH } from '../demo/data/pilot.ts';
import { DEMO_RULES, withRules } from '../demo/data/rules.ts';
import { buildEarlierHistory, TIMELINE } from '../demo/data/timeline.ts';
import type { Ctx } from '../demo/src/app/metrics.ts';
import { quarterCell, quarterRows, QUARTER_METRICS } from '../demo/src/app/quarters.ts';
import type { PeriodContext } from '../demo/src/app/period.ts';
import type { World } from '../demo/src/pilot/world.ts';

const file = buildDemoFile();
const merged: Dataset = mergeImport(mergeImport(mergeImport(emptyDataset(), buildEarlierHistory()), file.lastYear), mergeImport(emptyDataset(), file));
const data = withRules(merged, DEMO_RULES, TIMELINE);
const computed = computeDataset(data);
const report = (range: Range) => buildReport(computed, range, data);
const within = (range: Range) => range.from >= TIMELINE.from && range.to <= file.today;
const world: World = {
  data, computed, range: TIMELINE, today: file.today, attribution: buildAttribution(data.orders), report,
  covered: (range) => (within(range) ? { report: report(range), data, computed } : null),
};
const plan = cashPlan(data, CASH, file.today, methodOf, { own: null, salesPercent: 100, extra: [], weeks: 15 });
const ctx = (metaConnected: boolean): Ctx => ({ world, metaConnected, plan });
const period: PeriodContext = { today: file.today, dataFrom: TIMELINE.from };

describe('kvartalsoverblik', () => {
  it('Q1-Q3 2026 og hele 2025 er afsluttet, Q4 2026 er igangværende, og Q1 2027 er ikke begyndt', () => {
    expect(file.today).toBe('2026-11-22');
    for (const q of [1, 2, 3, 4] as const) expect(quarterCell(ctx(true), period, 2025, q).state).toBe('complete');
    expect(quarterCell(ctx(true), period, 2026, 3).state).toBe('complete');
    const open = quarterCell(ctx(true), period, 2026, 4);
    expect(open.state).toBe('in-progress');
    expect([open.days, open.of]).toEqual([53, 92]);
    expect(open.range).toEqual({ from: '2026-10-01', to: '2026-11-22' });
    const future = quarterCell(ctx(true), period, 2027, 1);
    expect(future.state).toBe('not-started');
    expect(future.range).toBeNull();
  });

  it('tallene er motorens: samme rapport, samme nøgletal som kortene på Overblik', () => {
    const range = { from: '2025-04-01', to: '2025-06-30' };
    const r = report(range);
    const cell = quarterCell(ctx(true), period, 2025, 2);
    expect(cell.values.sales).toBe(figures(r).sales);
    expect(cell.values.profit).toBe(periodProfit(r));
    expect(cell.values.contribution).toBe(contribution(r));
    expect(cell.values.ads).toBe(r.adsTotal);
    expect(cell.values.orders).toBe(figures(r).orders);
    expect(cell.values.orders).toBeGreaterThan(0);
  });

  it('margin er resultatet af kvartalets samlede salg, ikke et gennemsnit af månedernes procenter', () => {
    const range = { from: '2025-10-01', to: '2025-12-31' };
    const r = report(range);
    const cell = quarterCell(ctx(true), period, 2025, 4);
    expect(cell.values.margin).toBe(marginTenths(periodProfit(r), r.totals.net));
    const months = [['2025-10-01', '2025-10-31'], ['2025-11-01', '2025-11-30'], ['2025-12-01', '2025-12-31']].map(([from, to]) => {
      const m = report({ from: from!, to: to! });
      return marginTenths(periodProfit(m), m.totals.net) ?? 0;
    });
    const mean = Math.round(months.reduce((a, v) => a + v, 0) / months.length);
    expect(mean).not.toBe(cell.values.margin);
  });

  it('ROAS er Metas tilskrevne værdi divideret med forbruget i kvartalet; uden Meta er den ukendt, ikke 0', () => {
    const range = { from: '2026-04-01', to: '2026-06-30' };
    const r = report(range);
    const meta = metaPeriod(r, data.adSpend, data.orders, world.attribution);
    expect(quarterCell(ctx(true), period, 2026, 2).values.roas).toBe(meta.roas);
    expect(quarterCell(ctx(false), period, 2026, 2).values.roas).toBeNull();
  });

  it('fire kvartaler giver hele året: salg og ordrer summerer til årets tal', () => {
    const year = report({ from: '2025-01-01', to: '2025-12-31' });
    const cells = ([1, 2, 3, 4] as const).map((q) => quarterCell(ctx(true), period, 2025, q));
    expect(cells.reduce((a, c) => a + (c.values.sales ?? 0), 0)).toBe(figures(year).sales);
    expect(cells.reduce((a, c) => a + (c.values.orders ?? 0), 0)).toBe(figures(year).orders);
  });

  it('et år uden data (2024) har ukendte tal, aldrig 0', () => {
    const cell = quarterCell(ctx(true), period, 2024, 1);
    expect(cell.state).toBe('no-data');
    for (const id of QUARTER_METRICS) expect(cell.values[id], id).toBeNull();
    const rows = quarterRows(ctx(true), period, 2025);
    for (const row of rows) {
      expect(row.previous.state).toBe('no-data');
      for (const id of QUARTER_METRICS) expect(row.changes[id], `ændring ${id}`).toBeNull();
    }
  });

  it('data, der starter midt i kvartalet, gør det ufuldstændigt og viser ingen tal', () => {
    const late: PeriodContext = { today: file.today, dataFrom: '2025-02-10' };
    const cell = quarterCell(ctx(true), late, 2025, 1);
    expect(cell.state).toBe('partial-data');
    expect(cell.values.sales).toBeNull();
  });

  it('det igangværende kvartal sammenlignes med lige så mange dage sidste år', () => {
    const row = quarterRows(ctx(true), period, 2026)[3]!;
    expect(row.alignedPrevious).toEqual({ from: '2025-10-01', to: '2025-11-22' });
    const now = figures(report({ from: '2026-10-01', to: '2026-11-22' })).sales;
    const before = figures(report({ from: '2025-10-01', to: '2025-11-22' })).sales;
    expect(row.current.values.sales).toBe(now);
    expect(row.changes.sales?.direction).toBe(now > before ? 'up' : now < before ? 'down' : 'flat');
    // Hele Q4 sidste år er et andet tal, og bruges ikke til ændringen.
    expect(row.previous.values.sales).not.toBe(before);
    expect(row.previous.state).toBe('complete');
    // Rækken viser de samme dage som hovedværdi: tallet, ændringen er regnet mod, og ikke hele kvartalet.
    expect(row.alignedValues.sales).toBe(before);
    expect(row.alignedValues.sales).not.toBe(row.previous.values.sales);
  });

  it('afsluttede kvartaler har samme tal for de samme dage og hele kvartalet', () => {
    const row = quarterRows(ctx(true), period, 2026)[0]!;
    expect(row.alignedValues.sales).toBe(row.previous.values.sales);
  });

  it('afsluttede kvartaler sammenlignes med hele samme kvartal sidste år', () => {
    const row = quarterRows(ctx(true), period, 2026)[0]!;
    expect(row.alignedPrevious).toEqual({ from: '2025-01-01', to: '2025-03-31' });
    expect(row.changes.sales).not.toBeNull();
  });
});
