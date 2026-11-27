/** Omkostningsregler, skøn, returfragt og de to nøgletal med sætning. Forventningerne er regnet ud i hånden. */
import { describe, expect, it } from 'vitest';
import {
  adEfficiency, applyRules, buildReport, computeDataset, computeOrder, feeComparison, fixedFromRules, noRules, ruleFee,
  rulesFromValues, rulesToValues, zeroTotals, type CostRules, type Dataset, type Order, type OrderFacts, type Range,
} from '@reel/engine';
import { FACIT } from '../demo/data/facit.ts';
import { buildFullDataset } from '../demo/data/history.ts';
import { DATA_RANGE, FACIT_RANGE, FULL_RANGE } from '../demo/data/periods.ts';
import { methodOf } from '../demo/data/payments.ts';
import { DEMO_RULES, withRules } from '../demo/data/rules.ts';
import { feesByMethod, kpis } from '../demo/src/model.ts';

const raw = buildFullDataset();
const report = (data: Dataset, range: Range) => buildReport(computeDataset(data), range, data);

/** 500 kr. inkl. moms = 400 uden. Kendt kostpris 100; alt andet ukendt. */
const bare: Order = {
  id: 'o', number: 1, date: '2026-11-03', source: 'Shopify',
  lines: [{
    id: 'l', productId: 'p', title: 'Vare', quantity: 2, listGross: 50000, discountGross: 0,
    unitCost: { ore: 5000, source: 'Shopify' },
  }],
  shippingCharge: { status: 'free' },
  costs: {
    shipping: { ore: null, source: 'Import (CSV)' }, paymentFee: { ore: null, source: 'Shopify' },
    packaging: { ore: 700, source: 'Import (CSV)' }, pickPack: { ore: null, source: 'Import (CSV)' },
  },
  refunds: [],
};
const rules: CostRules = {
  packagingOre: 999, pickPackOrderOre: 600, pickPackItemOre: 200,
  fees: { MobilePay: { basisPoints: 190, fixedOre: 250 } }, shipping: { GLS: { M: 4500 } },
};
const facts: OrderFacts = { method: 'MobilePay', carrier: 'GLS' };
const ruled = (order = bare, own = rules, known = facts) =>
  applyRules({ orders: [order], adSpend: [], fixedCosts: [] }, own, () => known, FACIT_RANGE).orders[0]!;

describe('regler', () => {
  it('faktisk går forud for skøn, og skøn forud for mangler', () => {
    expect(ruled().costs).toEqual({
      // 500,00 × 1,90 % = 9,50 + 2,50
      paymentFee: { ore: 1200, source: 'Skøn: regel' },
      shipping: { ore: 4500, source: 'Skøn: regel' },
      packaging: { ore: 700, source: 'Import (CSV)' },
      pickPack: { ore: 1000, source: 'Skøn: regel' },
    });
    const without = ruled(bare, noRules());
    expect(without).toEqual(bare);
    expect(computeOrder(without, 0).events[0]!.totals.heldOut).toBe(40000);
    expect(computeOrder(ruled(), 0).events[0]!.totals).toMatchObject({ heldOut: 0, before: 40000 - 10000 - 7400 });
  });

  it.each([
    ['ukendt metode', { method: null, carrier: 'GLS' }, 'paymentFee'],
    ['ukendt fragtfirma', { method: 'MobilePay', carrier: null }, 'shipping'],
  ] as const)('%s giver ingen regel', (_name, known, key) => {
    expect(ruled(bare, rules, known).costs[key].ore).toBeNull();
  });

  it('uden fragtdata skønnes gebyret ikke', () => {
    expect(ruled({ ...bare, shippingCharge: { status: 'missing' } }).costs.paymentFee.ore).toBeNull();
  });

  it('gebyret rundes til nærmeste øre', () => {
    expect(ruleFee(12345, { basisPoints: 190, fixedOre: 0 })).toBe(235); // 234,555
    expect(ruleFee(100, { basisPoints: 140, fixedOre: 180 })).toBe(181); // 1,4
    expect(ruleFee(0, { basisPoints: 140, fixedOre: 180 })).toBe(180);
  });

  it('faste udgifter pr. måned fordeles på dage og viger for en faktisk post i måneden', () => {
    const monthly = { ...noRules(), fixedMonthlyOre: 30001 };
    const november = fixedFromRules(monthly, { from: '2026-11-01', to: '2026-11-30' });
    expect(november).toHaveLength(30);
    expect(november.reduce((a, f) => a + f.ore, 0)).toBe(30001);
    expect([november[0]!.ore, november[1]!.ore]).toEqual([1001, 1000]);
    const both = fixedFromRules(monthly, { from: '2026-10-31', to: '2026-11-01' }, FACIT.fixedCosts);
    expect(both.map((f) => f.date)).toEqual(['2026-10-31']);
    expect(fixedFromRules(noRules(), FACIT_RANGE)).toEqual([]);
  });

  it('felterne kan læses tilbage, og én fejl afviser alle', () => {
    expect(rulesFromValues(rulesToValues(DEMO_RULES))).toEqual({ ok: true, rules: DEMO_RULES });
    expect(rulesFromValues({ packaging: '1.234,50', 'fee.Kort.percent': '1,4 %' })).toEqual({
      ok: true, rules: { ...noRules(), packagingOre: 123450, fees: { Kort: { basisPoints: 140, fixedOre: 0 } } },
    });
    const invalid: Record<string, string>[] = [{ packaging: '-1' }, { packaging: 'abc' }, { 'fee.Kort.percent': '101' }];
    for (const bad of invalid) {
      expect(rulesFromValues({ pickPackOrder: '5', ...bad }).ok).toBe(false);
    }
  });
});

describe('demoens opdigtede satser', () => {
  const data = withRules(raw);

  it('facitordrerne er faktiske og uændrede', () => {
    expect(withRules({ ...FACIT }).orders).toEqual(FACIT.orders);
    expect(kpis(report(data, FACIT_RANGE))).toEqual({ sales: 78000, expenses: 66100, excluded: 0, profit: 11900, margin: 153 });
    expect(report(data, FACIT_RANGE).dataQuality).toEqual({ actual: 16, estimated: 0, missing: 0 });
  });

  it('øvrige ordrer har intet faktisk gebyr og får metodens sats', () => {
    const rate = { Kort: [14, 180], MobilePay: [19, 250], Klarna: [30, 300] } as const;
    for (const order of data.orders.filter((o) => !FACIT.orders.some((f) => f.id === o.id))) {
      expect(raw.orders.find((o) => o.id === order.id)!.costs.paymentFee.ore).toBeNull();
      const paid = order.lines.reduce((a, l) => a + l.listGross - l.discountGross, 0)
        + (order.shippingCharge.status === 'charged' ? order.shippingCharge.gross : 0);
      const [permille, fixed] = rate[methodOf(order)];
      expect(order.costs.paymentFee).toEqual({ ore: Math.round((paid * permille) / 1000) + fixed, source: 'Skøn: regel' });
    }
  });

  it('30 dage: nye totaler (før stod 511,42 i gebyrer og 5.902,58 i fortjeneste)', () => {
    const month = report(data, DATA_RANGE);
    expect(kpis(month)).toEqual({ sales: 2_166_200, expenses: 1_561_559, excluded: 35_000, profit: 569_641, margin: 263 });
    // 5.902,58 − (678,59 − 511,42) gebyrer − 39,00 returfragt
    expect(month.totals.paymentFee).toBe(67_859);
    expect(590_258 - (67_859 - 51_142) - 3_900).toBe(569_641);
    expect(month.totals.shipping).toBe(291_900 + 3_900);
    expect(month.dataQuality).toEqual({ actual: 295, estimated: 66, missing: 1 });
    // Alle gebyrer undtagen de tre faktiske på 7 kr.
    expect(month.estimatedCosts).toBe(67_859 - 2_100);
    expect(feesByMethod(month)).toEqual([
      { method: 'Kort', orders: 34, fee: 23_264 }, { method: 'MobilePay', orders: 21, fee: 24_495 },
      { method: 'Klarna', orders: 14, fee: 20_100 },
    ]);
  });

  it('returfragten ligger på refusionsdagen og fordeles på returvaren', () => {
    const order = computeDataset(data).orders.find((o) => o.order.number === 1056)!;
    const refund = order.events[1]!;
    expect(refund.date).toBe('2026-11-19');
    expect(refund.totals).toMatchObject({ shipping: 3900, variable: -7200 + 3900, after: -36000 + 7200 - 3900 });
    expect(refund.lines.map((l) => l.pool)).toEqual([3900, 0]);
    expect(refund.lines.reduce((a, l) => a + l.after, 0)).toBe(refund.totals.after);
    const month = report(data, DATA_RANGE);
    expect(month.products.reduce((a, p) => a + p.after, 0)).toBe(month.totals.after);
  });

  it('uden en regel for MobilePay holdes de ordrers salg ude igen', () => {
    const own = { ...DEMO_RULES, fees: { Kort: DEMO_RULES.fees.Kort!, Klarna: DEMO_RULES.fees.Klarna! } };
    const month = report(withRules(raw, own), DATA_RANGE);
    expect(month.dataQuality).toEqual({ actual: 295, estimated: 45, missing: 22 });
    expect(month.totals.heldOut).toBeGreaterThan(35_000);
  });

  it('regler for andet end gebyrer ændrer intet, for demodata har faktiske værdier', () => {
    const own = { ...DEMO_RULES, packagingOre: 9999, pickPackOrderOre: 9999, shipping: { GLS: { S: 1, M: 1 } }, fixedMonthlyOre: 999900 };
    expect(report(withRules(raw, own), FULL_RANGE).totals).toEqual(report(data, FULL_RANGE).totals);
    expect(report(withRules(raw, own), FULL_RANGE).fixed).toBe(report(data, FULL_RANGE).fixed);
  });
});

describe('annoncenøgletal', () => {
  const of = (net: number, ads: number, before: number) => adEfficiency({ totals: { ...zeroTotals(), net, before }, adsTotal: ads });

  it('facitugen: 780 / 150 = 5,20 og 780 / 349 = 2,23', () => {
    expect(adEfficiency(report(withRules(raw), FACIT_RANGE))).toEqual({
      sales: 78000, ads: 15000, contribution: 34900, mer: 520, breakEven: 223, verdict: 'over',
      text: 'Dine annoncer giver 5,20 kr. i salg pr. krone. Under 2,23 kr. taber du penge på annoncerne.',
    });
  });

  it('30 dage: 21.662 / 3.414 = 6,35 og 21.662 / 9.430,41 = 2,30', () => {
    expect(adEfficiency(report(withRules(raw), DATA_RANGE))).toMatchObject({ mer: 635, breakEven: 230, verdict: 'over' });
  });

  it('under og præcis på grænsen', () => {
    expect(of(100000, 50000, 40000).verdict).toBe('under');
    expect(of(100000, 40000, 40000).verdict).toBe('even');
  });

  it('uden annonceudgift påstås der ingen effekt', () => {
    expect(of(100000, 0, 40000)).toMatchObject({
      mer: null, breakEven: 250, verdict: 'unknown',
      text: 'Ingen annonceudgift i perioden. Med annoncer skulle hver krone give mindst 2,50 kr. i salg for ikke at tabe penge.',
    });
  });

  it.each([0, -5000])('bidrag %i: ingen grænse, og annoncer kan ikke tjene sig hjem', (before) => {
    const found = of(100000, 20000, before);
    expect(found).toMatchObject({ mer: 500, breakEven: null, verdict: 'under' });
    expect(found.text).toBe('Dine annoncer giver 5,00 kr. i salg pr. krone. Salget giver intet bidrag før annoncer, så annoncer kan ikke tjene sig hjem på disse tal.');
    expect(of(100000, 0, before)).toMatchObject({ mer: null, verdict: 'unknown' });
  });

  it.each([0, -36000])('salg %i: intet nøgletal', (net) => {
    const found = of(net, 20000, net);
    expect(found).toMatchObject({ mer: null, breakEven: null, verdict: 'unknown' });
    expect(found.text).toContain('Der er intet salg uden moms i perioden, men 200,00 kr. i annonceudgift.');
  });
});

describe('annoncenøgletal med manglende data', () => {
  const of = (ads: number, before: number, heldOut: number) =>
    adEfficiency({ totals: { ...zeroTotals(), net: 100000, before, heldOut }, adsTotal: ads });

  it('kan det udeladte salg vende konklusionen, påstås der hverken gevinst eller tab', () => {
    expect(of(20000, -5000, 60000)).toMatchObject({
      mer: 500, breakEven: null, verdict: 'unknown',
      text: 'Dine annoncer giver 5,00 kr. i salg pr. krone. Hvor grænsen går, kan ikke afgøres, fordi salg for 600,00 kr. mangler omkostninger.',
    });
    expect(of(0, -5000, 60000).text).toContain('Ingen annonceudgift i perioden. Hvor grænsen går, kan ikke afgøres');
  });

  it('holder konklusionen alligevel, vises grænsen', () => {
    expect(of(20000, 30000, 60000).verdict).toBe('over');
    expect(of(90000, 10000, 60000).verdict).toBe('under');
  });
});

describe('gebyr pr. metode', () => {
  const entries = (method: string, ...fees: number[]) => fees.map((fee) => ({ method, fee }));

  it.each([
    [[900, 940], 'MobilePay koster dig 1,20 kr. mere pr. ordre end kort.', 120],
    [[700], 'MobilePay koster dig 1,00 kr. mindre pr. ordre end kort.', -100],
    [[800], 'MobilePay og kort koster dig i gennemsnit det samme pr. ordre.', 0],
  ])('%j mod kort', (mobile, text, difference) => {
    expect(feeComparison([...entries('MobilePay', ...mobile), ...entries('Kort', 800)])).toMatchObject({ text, difference });
  });

  it('uden ordrer med en af metoderne siges det', () => {
    expect(feeComparison(entries('Kort', 700)).text).toBe('Der er ingen ordrer betalt med MobilePay med kendt gebyr i perioden.');
    expect(feeComparison([]).text).toBe('Der er ingen ordrer betalt med MobilePay og kort med kendt gebyr i perioden.');
  });

  it('30 dage: 244,95 / 21 − 232,64 / 34 = 4,82', () => {
    const month = report(withRules(raw), DATA_RANGE);
    const found = feeComparison(month.orders.map((o) => ({ method: methodOf(o.result.order), fee: o.totals.paymentFee })));
    expect(found.text).toBe('MobilePay koster dig 4,82 kr. mere pr. ordre end kort.');
  });
});
