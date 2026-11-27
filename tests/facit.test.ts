/**
 * Afsnit 3: de forventede tal er skrevet direkte ind her (i øre) og er ikke udledt af motoren.
 * Fejler en test, undersøges beregningen, før forventningen ændres.
 */
import { describe, expect, it } from 'vitest';
import {
  buildReport, computeDataset, emptyDataset, marginTenths, mergeImport, withShippingScenario, type Dataset,
} from '@reel/engine';
import { kpis } from '../demo/src/model.ts';
import { buildDemoDataset } from '../demo/data/generate.ts';
import { FACIT } from '../demo/data/facit.ts';

const facitRange = { from: '2026-11-02', to: '2026-11-08' };
const report = (data: Dataset) => buildReport(computeDataset(data), facitRange, data);
const sale = (data: Dataset, number: number) =>
  computeDataset(data).orders.find((o) => o.order.number === number)!.events[0]!;

describe.each([
  ['facit alene', mergeImport(emptyDataset(), FACIT)],
  ['facit inde i demobutikkens 30 dage', buildDemoDataset()],
])('%s', (_name, data) => {
  it('indeholder præcis ordrerne #1041–#1043 i perioden', () => {
    expect(report(data).orders.map((o) => o.result.order.number)).toEqual([1041, 1042, 1043]);
  });

  it('#1041: to produkter', () => {
    expect(sale(data, 1041).totals).toMatchObject({
      paidGross: 25000, vat: 5000, net: 20000, shipping: 4500, paymentFee: 700, packaging: 600, pickPack: 1200,
      cogs: 7000, variable: 14000, before: 6000, ads: 3000, after: 3000,
    });
  });

  it('#1041: linjefordeling', () => {
    const [socks, cap] = sale(data, 1041).lines;
    expect(socks).toMatchObject({ shippingIncome: 1412, pool: 3294, ads: 1412, net: 9412, before: 3118, after: 1706 });
    expect(cap).toMatchObject({ shippingIncome: 1588, pool: 3706, ads: 1588, net: 10588, before: 2882, after: 1294 });
  });

  it('#1042: hoodie med bekræftet gratis fragt', () => {
    expect(sale(data, 1042).totals).toMatchObject({
      paidGross: 37500, vat: 7500, net: 30000, variable: 13100, before: 16900, ads: 4000, after: 12900,
    });
    expect(sale(data, 1042).lines[0]!.shippingIncome).toBe(0);
  });

  it('#1043: T-shirt med rabat, trukket én gang', () => {
    expect(sale(data, 1043).totals).toMatchObject({
      paidGross: 35000, vat: 7000, net: 28000, variable: 16000, before: 12000, ads: 5000, after: 7000,
    });
  });

  it('ordremarginer 15,0 / 43,0 / 25,0 %', () => {
    const margins = report(data).orders.map((o) => (o.totals.after * 1000) / o.totals.net);
    expect(margins).toEqual([150, 430, 250]);
  });

  it('periodens facit', () => {
    const r = report(data);
    expect(r.totals).toMatchObject({ paidGross: 97500, refundGross: 0, vat: 19500, net: 78000, variable: 43100, before: 34900, heldOut: 0 });
    expect(r).toMatchObject({
      adsTotal: 15000, adsAllocated: 12000, adsUnallocated: 3000, result: 19900, margin: 255, fixed: 8000, afterFixed: 11900,
      coverage: { lines: 4, missing: 0, percent: 100 }, incomplete: false,
      unallocatedDays: [{ date: '2026-11-07', ore: 3000 }],
    });
  });

  it('periodemargin: 25,5 % før faste udgifter og 15,3 % efter', () => {
    const r = report(data);
    expect(r.margin).toBe(255);
    expect(kpis(r).margin).toBe(153);
    expect(marginTenths(11900, 78000)).toBe(153);
  });

  it('produkter, bidrag efter annoncer', () => {
    expect(report(data).products.map((p) => [p.title, p.after])).toEqual([
      ['Hoodie', 12900], ['T-shirt', 7000], ['Strømper', 1706], ['Kasket', 1294],
    ]);
  });

  it('interaktion: fragt på #1042 fra 39 til 59 kr.', () => {
    const r = report(withShippingScenario(data, { 'ordre-1042': 5900 }));
    const after = (number: number) => r.orders.find((o) => o.result.order.number === number)!.totals.after;
    expect(after(1042)).toBe(10900);
    expect(r.products.find((p) => p.title === 'Hoodie')!.after).toBe(10900);
    expect(after(1043)).toBe(7000);
    expect(r).toMatchObject({ result: 17900, afterFixed: 9900, simulated: true });
  });

  it('nulstilling genskaber alle beløb; scenariet ændrer ikke kildedata', () => {
    const before = structuredClone(report(data));
    report(withShippingScenario(data, { 'ordre-1042': 5900 }));
    expect(report(withShippingScenario(data, {}))).toEqual(before);
  });
});
