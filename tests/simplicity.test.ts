import { describe, expect, it } from 'vitest';
import { adsEffect, adsMargin, afford, fundsFlow, parseCostSheet } from '@reel/screens';

describe('hvad har jeg råd til', () => {
  it('regner eksemplet: 67.000 − 18.000 − 30.000 − 10.000 = 9.000 kr.', () => {
    const r = afford({ cash: 6_700_000, incoming: 0, payments: 1_800_000, vat: 0, inventory: 3_000_000, ads: 1_000_000, reserve: 500_000 });
    expect(r.remaining).toBe(900_000);
    expect(r.room).toBe(400_000);
    expect(r.level).toBe('trygt');
  });
  it('skelner trygt, stramt og mangler', () => {
    const base = { cash: 1_000_000, incoming: 0, payments: 0, vat: 0, inventory: 0, ads: 0, reserve: 500_000 };
    expect(afford({ ...base, inventory: 400_000 }).level).toBe('trygt');
    expect(afford({ ...base, inventory: 600_000 }).level).toBe('stramt');
    expect(afford({ ...base, inventory: 1_200_000 }).level).toBe('mangler');
  });
  it('trådene summerer til udgangspunktet og kan ikke tegnes, når pengene ikke slår til', () => {
    const flow = fundsFlow(6_700_000, [{ key: 'cogs', ore: 3_000_000 }, { key: 'ads', ore: 1_000_000 }, { key: 'fixed', ore: 1_800_000 }])!;
    expect(flow.threads.reduce((a, t) => a + t.ore, 0)).toBe(6_700_000);
    expect(flow.leaves.map((l) => l.key)).toEqual(['cogs', 'fixed', 'ads']);
    expect(fundsFlow(1_000_000, [{ key: 'cogs', ore: 1_500_000 }])).toBeNull();
  });
  it('break-even for annoncer regnes af salg, dækningsbidrag og annoncer', () => {
    // Salg 100.000, dækningsbidrag 20.000 efter 10.000 i annoncer: 30 % før annoncer, så 3,33 kr. salg pr. annoncekrone.
    const m = adsMargin(10_000_000, 2_000_000, 1_000_000)!;
    expect(m.margin).toBeCloseTo(0.3);
    expect(m.breakEven).toBeCloseTo(3.333, 2);
    expect(adsEffect(1_000_000, 3, m.margin)).toBe(-100_000);
    expect(adsMargin(0, 0, 0)).toBeNull();
    expect(adsMargin(1_000_000, -2_000_000, 100_000)).toBeNull();
  });
});

describe('kostpriser fra regneark', () => {
  const products = [
    { productId: 'hoodie', title: 'Hoodie', sku: 'FJ-HD-01', maxCost: 20_000 },
    { productId: 'kasket', title: 'Kasket', sku: 'FJ-KA-01', maxCost: 8_000 },
  ];
  it('læser tabulator, semikolon og komma, og springer en overskrift over', () => {
    const { rows, accepted } = parseCostSheet('Varenummer;Kostpris\nFJ-HD-01;72,50\nKasket\t31,00\nFJ-KA-01,29.90', products);
    expect(rows.map((r) => r.status)).toEqual(['ok', 'ok', 'dublet']);
    expect(accepted.map((r) => [r.productId, r.ore])).toEqual([['hoodie', 7250], ['kasket', 3100]]);
  });
  it('afviser ukendt vare, 0, tomt beløb og pris over salgsprisen uden at gætte', () => {
    const { rows, accepted } = parseCostSheet('FJ-XX-99;10\nHoodie;0\nKasket;\nHoodie;250', products);
    expect(rows.map((r) => r.status)).toEqual(['ukendt-vare', 'ugyldigt-beloeb', 'ugyldigt-beloeb', 'over-salgspris']);
    expect(accepted).toEqual([]);
  });
});
