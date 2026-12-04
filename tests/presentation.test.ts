/** Redesignets nøgletal, sammenligning og diagramdata. Motoren og facit testes for sig. */
import { describe, expect, it } from 'vitest';
import {
  buildReport, computeDataset, emptyDataset, mergeImport, withShippingScenario, type Dataset, type Range,
} from '@reel/engine';
import { buildFullDataset } from '../demo/data/history.ts';
import { DATA_RANGE, FACIT_RANGE, FULL_RANGE, LAST_7_DAYS } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';
import {
  change, dailySeries, datesIn, graphSeries, incompleteOrders, kpis, lossOrders, orderWaterfall, periodWaterfall,
  previousRange, type Step,
} from '../demo/src/model.ts';
import { markSimulated, withCostScenario } from '../demo/src/scenario.ts';

/** Som demoen viser det: data plus de opdigtede omkostningsregler. */
const data = withRules(buildFullDataset());
const reporter = (source: Dataset) => {
  const computed = computeDataset(source);
  return (range: Range) => buildReport(computed, range, source);
};
const report = reporter(data);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe('nøgletal, 30 dage', () => {
  const k = kpis(report(DATA_RANGE));

  it('salg uden moms, udgifter i alt, ikke regnet med og resultat før skat', () => {
    expect(k.sales).toBe(2_166_200);
    expect(k.expenses).toBe(1_561_559);
    expect(k.excluded).toBe(35_000);
    expect(k.profit).toBe(569_641);
    expect(k.sales - k.expenses - k.excluded).toBe(k.profit);
  });

  it('fortjenstmargin = resultat før skat / salg uden moms', () => expect(k.margin).toBe(263));

  it('facitugen: 119 af 780 kr. = 15,3 %', () => {
    expect(kpis(report(FACIT_RANGE))).toEqual({ sales: 78000, expenses: 66100, excluded: 0, profit: 11900, margin: 153 });
  });

  it('resultat før skat er motorens tal efter faste udgifter, i alle perioder', () => {
    for (const range of [DATA_RANGE, LAST_7_DAYS, FACIT_RANGE, FULL_RANGE]) {
      expect(kpis(report(range)).profit).toBe(report(range).afterFixed);
    }
  });

  it('10 ordrer gav tab, 1 ordre mangler data', () => {
    expect(lossOrders(report(DATA_RANGE))).toHaveLength(10);
    expect(incompleteOrders(report(DATA_RANGE))).toHaveLength(1);
  });
});

describe('forrige periode', () => {
  it('lige så mange dage umiddelbart før', () => {
    expect(previousRange(DATA_RANGE, FULL_RANGE.from)).toEqual({ from: '2026-09-24', to: '2026-10-23' });
    expect(previousRange(LAST_7_DAYS, FULL_RANGE.from)).toEqual({ from: '2026-11-09', to: '2026-11-15' });
    expect(previousRange({ from: '2026-11-05', to: '2026-11-05' }, FULL_RANGE.from)).toEqual({ from: '2026-11-04', to: '2026-11-04' });
  });
  it('ingen sammenligning uden fuld historik', () => {
    expect(previousRange({ from: '2026-10-01', to: '2026-10-30' }, FULL_RANGE.from)).toBeNull();
  });
  it('findes med data for både 7 og 30 dage', () => {
    for (const range of [DATA_RANGE, LAST_7_DAYS]) {
      const previous = report(previousRange(range, FULL_RANGE.from)!);
      expect(previous.orders.length).toBeGreaterThan(10);
      expect(previous.adsTotal).toBeGreaterThan(0);
    }
  });
  it('relativ ændring, også fra et underskud; intet ved 0', () => {
    expect(change(11240, 10000)).toBe(124);
    expect(change(9690, 10000)).toBe(-31);
    expect(change(-50, -100)).toBe(500);
    expect(change(100, 0)).toBeNull();
  });
});

describe('graf pr. dag', () => {
  const days = dailySeries(report, DATA_RANGE);

  it('30 dage, der tilsammen giver periodens tal', () => {
    expect(days.map((d) => d.date)).toEqual(datesIn(DATA_RANGE));
    const total = kpis(report(DATA_RANGE));
    for (const key of ['sales', 'expenses', 'excluded', 'profit'] as const) expect(sum(days.map((d) => d[key]))).toBe(total[key]);
  });
  it('hver dag hænger sammen, og der er dage med tab', () => {
    for (const d of days) expect(d.sales - d.expenses - d.excluded).toBe(d.profit);
    expect(days.some((d) => d.profit < 0)).toBe(true);
    expect(days.find((d) => d.date === '2026-11-15')!).toMatchObject({ sales: 0, margin: null, profit: -17300 });
  });
});

/** Hvert trin starter, hvor det forrige sluttede, og slutsøjlen er summen. */
function consistent(steps: Step[]) {
  const [start, ...rest] = steps;
  const result = rest.pop()!;
  let running = start!.amount;
  for (const step of rest) {
    expect(step.from).toBe(running);
    running += step.amount;
    expect(step.to).toBe(running);
  }
  expect(result.amount).toBe(running);
}

describe('vandfald', () => {
  it('30 dage: trin og beløb', () => {
    expect(periodWaterfall(report(DATA_RANGE)).map((s) => [s.key, s.amount])).toEqual([
      ['start', 2_166_200], ['goods', -721_300], ['shipping', -295_800], ['fees', -171_059], ['ads', -341_400],
      ['fixed', -32_000], ['excluded', -35_000], ['profit', 569_641],
    ]);
  });
  it('moms indgår ikke i periodens vandfald', () => {
    expect(periodWaterfall(report(DATA_RANGE)).map((s) => s.label)).not.toContain('Moms');
  });
  it.each([
    ['demodata', data],
    ['meget dyr fragt', withShippingScenario(data, { 'ordre-1042': 1_000_000 })],
  ])('summerer for alle perioder: %s', (_name, source) => {
    const of = reporter(source);
    const dates = datesIn(DATA_RANGE);
    dates.forEach((from, i) => dates.slice(i).forEach((to) => consistent(periodWaterfall(of({ from, to })))));
  });
  it('kun refusioner giver stadig et gyldigt vandfald', () => {
    const only = mergeImport(emptyDataset(), { orders: data.orders.filter((o) => o.refunds.length > 0) });
    consistent(periodWaterfall(reporter(only)({ from: '2026-11-19', to: '2026-11-19' })));
  });
  it('hver ordre: fra betalt til fortjeneste', () => {
    const computed = computeDataset(data);
    for (const order of computed.orders) consistent(orderWaterfall(order));
    const hoodie = computed.orders.find((o) => o.order.number === 1042)!;
    expect(orderWaterfall(hoodie).map((s) => s.amount)).toEqual([37500, -7500, -17100, 12900]);
  });
});

describe('"Tilføj kostpris" (simulering)', () => {
  const missing = data.orders.find((o) => o.lines.some((l) => l.unitCost.ore === null))!;
  const line = missing.lines.find((l) => l.unitCost.ore === null)!;
  const known = missing.lines.find((l) => l.unitCost.ore !== null)!;
  const simulated = withCostScenario(data, { [line.id]: 16000, [known.id]: 1 });
  const marked = (source: Dataset) => markSimulated(reporter(source)(DATA_RANGE));

  it('udfylder kun den manglende kostpris og ændrer ikke data', () => {
    const lines = simulated.orders.find((o) => o.id === missing.id)!.lines;
    expect(lines.find((l) => l.id === line.id)!.unitCost).toEqual({ ore: 16000, source: 'Simuleret' });
    expect(lines.find((l) => l.id === known.id)!.unitCost).toEqual(known.unitCost);
    expect(line.unitCost.ore).toBeNull();
  });

  it('salget tæller med, kostprisen trækkes, og tallene mærkes', () => {
    const [before, after] = [marked(data), marked(simulated)];
    expect(before.totals.heldOut).toBe(35000);
    expect(after.totals.heldOut).toBe(0);
    expect(after.afterFixed - before.afterFixed).toBe(35000 - 16000);
    expect(after).toMatchObject({ incomplete: false, simulated: true });
    expect(after.products.find((p) => p.productId === 'sweatshirt')!.simulated).toBe(true);
    expect(before.simulated).toBe(false);
  });
});

describe('faste udgifter i dagsgrafen', () => {
  const share = (d: { date: string; expenses: number }) => {
    const { totals, adsTotal } = report({ from: d.date, to: d.date });
    return d.expenses - totals.variable - adsTotal;
  };

  it('fordeles jævnt med største rest, og summen er præcis', () => {
    const days = graphSeries(report, FACIT_RANGE);
    expect(days.map(share)).toEqual([1143, 1143, 1143, 1143, 1143, 1143, 1142]);
    expect(sum(days.map((d) => d.profit))).toBe(11900);
    expect(sum(days.map((d) => d.expenses))).toBe(66100);
  });

  it('30 dage: 320 kr. giver 10,67 kr. på de første 20 dage og 10,66 kr. på resten', () => {
    const days = graphSeries(report, DATA_RANGE);
    expect(days.map(share)).toEqual([...Array(20).fill(1067), ...Array(10).fill(1066)]);
    expect(days.find((d) => d.date === '2026-11-15')!).toMatchObject({ sales: 0, margin: null, expenses: 18366, profit: -18366 });
    const total = kpis(report(DATA_RANGE));
    for (const key of ['sales', 'expenses', 'excluded', 'profit'] as const) expect(sum(days.map((d) => d[key]))).toBe(total[key]);
    for (const d of days) expect(d.sales - d.expenses - d.excluded).toBe(d.profit);
  });

  it('en periode uden faste udgifter er uændret', () => {
    const range = { from: '2026-11-03', to: '2026-11-06' };
    expect(graphSeries(report, range)).toEqual(dailySeries(report, range));
  });
});
