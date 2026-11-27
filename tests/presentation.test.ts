/** Redesignets opsummeringer: bjælken skal altid summere præcist til det viste beløb. */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, emptyDataset, mergeImport, withShippingScenario, type Dataset } from '@reel/engine';
import { buildDemoDataset } from '../demo/data/generate.ts';
import { DATA_RANGE, FACIT_RANGE } from '../demo/data/periods.ts';
import { lossOrders, incompleteOrders, moneyFlow, perHundred } from '../demo/src/model.ts';
import { markSimulated, withCostScenario } from '../demo/src/scenario.ts';

const data = buildDemoDataset();
const flow = (source: Dataset, from: string, to: string) =>
  moneyFlow(buildReport(computeDataset(source), { from, to }, source));
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const dates = [...new Set(data.adSpend.map((a) => a.date))].sort();

describe('"Hvor pengene gik hen"', () => {
  const scenarios: [string, Dataset][] = [
    ['demodata', data],
    ['med meget dyr fragt', withShippingScenario(data, { 'ordre-1042': 1_000_000 })],
  ];

  it.each(scenarios)('summerer præcist for alle perioder: %s', (_name, source) => {
    const modes = new Set<string>();
    dates.forEach((from, i) => dates.slice(i).forEach((to) => {
      const f = flow(source, from, to);
      modes.add(f.mode);
      expect(sum(f.segments.map((s) => s.ore))).toBe(f.total);
      if (f.mode === 'underskud') expect(f.total + f.profit).toBe(f.paid);
      else expect(f.total).toBe(f.paid);
      if (f.shares) {
        expect(sum(f.shares)).toBe(1000);
        expect(f.segments.every((s) => s.ore >= 0)).toBe(true);
      }
    }));
    expect(modes.has('overskud')).toBe(true);
    expect(modes.has('underskud')).toBe(true);
  });

  it('facitperioden', () => {
    const f = flow(data, FACIT_RANGE.from, FACIT_RANGE.to);
    expect(Object.fromEntries(f.segments.map((s) => [s.key, s.ore]))).toEqual({
      vat: 19500, goods: 23700, shipping: 12900, fees: 6500, ads: 15000, fixed: 8000, profit: 11900,
    });
    expect(f).toMatchObject({ mode: 'overskud', paid: 97500, total: 97500 });
  });

  it('underskud: udgifterne vises, og betaling = udgifter + underskud', () => {
    const f = flow(data, '2026-11-07', '2026-11-07');
    expect(f).toMatchObject({ mode: 'underskud', paid: 0, profit: -3000, total: 3000 });
  });

  it('kun refusion: ingen bjælke, men linjerne summerer stadig', () => {
    const only = mergeImport(emptyDataset(), { orders: data.orders.filter((o) => o.refunds.length > 0) });
    const f = flow(only, '2026-11-19', '2026-11-19');
    expect(f).toMatchObject({ mode: 'tilbagefoersel', shares: null, paid: 0, total: 0 });
  });

  it('de viste hovedtal', () => {
    const report = buildReport(computeDataset(data), DATA_RANGE, data);
    expect(report.afterFixed).toBe(590258);
    expect(report.totals.paidGross).toBe(2752750);
    expect(perHundred(report.afterFixed, report.totals.paidGross)).toBe('Du beholder 21 kr. af hver 100 kr., kunderne betaler.');
    expect(lossOrders(report)).toHaveLength(10);
    expect(incompleteOrders(report)).toHaveLength(1);
  });

  it('sætningen overdriver ikke', () => {
    expect(perHundred(2199, 10000)).toContain('beholder 21 kr.');
    expect(perHundred(-201, 10000)).toContain('taber 3 kr.');
    expect(perHundred(0, 0)).toContain('ikke betalt noget');
  });
});

describe('"Tilføj kostpris" (simulering)', () => {
  const missing = data.orders.find((o) => o.lines.some((l) => l.unitCost.ore === null))!;
  const line = missing.lines.find((l) => l.unitCost.ore === null)!;
  const known = missing.lines.find((l) => l.unitCost.ore !== null)!;
  const simulated = withCostScenario(data, { [line.id]: 16000, [known.id]: 1 });
  const report = (source: Dataset) => markSimulated(buildReport(computeDataset(source), DATA_RANGE, source));

  it('udfylder kun den manglende kostpris og ændrer ikke data', () => {
    const lines = simulated.orders.find((o) => o.id === missing.id)!.lines;
    expect(lines.find((l) => l.id === line.id)!.unitCost).toEqual({ ore: 16000, source: 'Simuleret' });
    expect(lines.find((l) => l.id === known.id)!.unitCost).toEqual(known.unitCost);
    expect(line.unitCost.ore).toBeNull();
  });

  it('salget tæller med, kostprisen trækkes, og tallene mærkes', () => {
    const [before, after] = [report(data), report(simulated)];
    expect(before.totals.heldOut).toBe(35000);
    expect(after.totals.heldOut).toBe(0);
    expect(after.afterFixed - before.afterFixed).toBe(35000 - 16000);
    expect(after).toMatchObject({ incomplete: false, simulated: true });
    expect(after.products.find((p) => p.productId === 'sweatshirt')!.simulated).toBe(true);
    expect(before.simulated).toBe(false);
  });
});
