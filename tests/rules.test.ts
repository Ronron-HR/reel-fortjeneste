/** Regneregler (afsnit 1, 2 og 4). De dyreste fejl testes først: for høj fortjeneste. */
import { describe, expect, it } from 'vitest';
import {
  allocate, buildReport, computeDataset, costOn, emptyDataset, formatKr, formatTenths, lowestOrders, marginTenths,
  mergeImport, parseKr, vatOnRefund, vatOnSale, type Dataset, type Known, type Order,
} from '@reel/engine';

const known = (ore: number | null): Known => ({ ore, source: 'Demodata' });

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 'a', number: 1, date: '2026-11-03', source: 'Demodata',
    lines: [{ id: 'a-1', productId: 'p', title: 'Vare', quantity: 1, listGross: 25000, discountGross: 0, unitCost: known(5000) }],
    shippingCharge: { status: 'free' },
    costs: { shipping: known(4000), paymentFee: known(500), packaging: known(500), pickPack: known(1000) },
    refunds: [],
    ...overrides,
  };
}
const dataset = (batch: Partial<Dataset>) => mergeImport(emptyDataset(), batch);
const report = (data: Dataset, from = '2026-11-01', to = '2026-11-30') =>
  buildReport(computeDataset(data), { from, to }, data);
const ad = (date: string, ore: number, channel = 'Meta') => ({ date, channel, ore, source: 'Demodata' as const });

describe('største-rest-metoden', () => {
  it('summerer altid præcist', () => {
    for (let total = 0; total < 500; total += 7) {
      expect(allocate(total, [333, 333, 334, 1]).reduce((a, b) => a + b)).toBe(total);
    }
  });
  it('giver ved lighed øret til linjen, der står først', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1, [5, 5])).toEqual([1, 0]);
  });
  it('giver restøren til største brøkdel', () => {
    expect(allocate(10, [1, 2])).toEqual([3, 7]);
  });
  it('deler ligeligt, når alle vægte er 0', () => expect(allocate(3, [0, 0])).toEqual([2, 1]));
  it('holder præcision ved store beløb', () => {
    expect(allocate(99_999_999_99, [99_999_999_98, 1]).reduce((a, b) => a + b)).toBe(99_999_999_99);
  });
  it('afviser decimaltal og negative tal', () => {
    expect(() => allocate(1.5, [1])).toThrow();
    expect(() => allocate(1, [-1])).toThrow();
  });
});

describe('moms og margin', () => {
  it('runder aldrig til fordel for fortjenesten', () => {
    expect(vatOnSale(9999)).toBe(2000);
    expect(vatOnRefund(9999)).toBe(1999);
    expect(vatOnSale(25000)).toBe(5000);
  });
  it('moms regnes ikke med som omsætning', () => {
    expect(report(dataset({ orders: [order()] })).totals).toMatchObject({ paidGross: 25000, vat: 5000, net: 20000 });
  });
  it('margin med én decimal, og "–" uden omsætning', () => {
    expect(marginTenths(19900, 78000)).toBe(255);
    expect(marginTenths(-100, 1000)).toBe(-100);
    expect(marginTenths(100, 0)).toBeNull();
    expect(formatTenths(150)).toBe('15,0 %');
  });
});

describe('talformat', () => {
  it('dansk format med minus', () => {
    expect(formatKr(123450)).toBe('1.234,50 kr.');
    expect(formatKr(-2000)).toBe('−20,00 kr.');
    expect(formatKr(5)).toBe('0,05 kr.');
    expect(formatKr(123456789)).toBe('1.234.567,89 kr.');
  });
  it('læser indtastede beløb', () => {
    expect(parseKr('59')).toBe(5900);
    expect(parseKr(' 59,5 kr. ')).toBe(5950);
    expect(parseKr('1.234,50')).toBe(123450);
    expect(parseKr('59.50')).toBe(5950);
    for (const bad of ['', '-1', 'abc', '5,999', '1e5', '99999999']) expect(parseKr(bad)).toBeNull();
  });
});

describe('ukendte tal er aldrig 0', () => {
  const unknown = order({ lines: [{ ...order().lines[0]!, unitCost: known(null) }] });

  it('salg uden kostpris tæller ikke som fortjeneste', () => {
    const r = report(dataset({ orders: [unknown] }));
    expect(r.totals).toMatchObject({ net: 20000, heldOut: 20000, cogs: 0, before: -6000 });
    expect(r.result).toBe(-6000);
    expect(r).toMatchObject({ incomplete: true, coverage: { lines: 1, missing: 1, percent: 0 } });
    expect(r.products[0]).toMatchObject({ linesWithoutCost: 1, incomplete: true });
    expect(lowestOrders(r)).toEqual([]);
  });

  it('registreret kostpris 0 kr. er kendt', () => {
    const free = order({ lines: [{ ...order().lines[0]!, unitCost: known(0) }] });
    expect(report(dataset({ orders: [free] }))).toMatchObject({ result: 14000, incomplete: false });
  });

  it('kun linjen uden kostpris holdes ude på en ordre med flere varer', () => {
    const mixed = order({
      lines: [
        { ...order().lines[0]!, id: 'a-1', listGross: 12500 },
        { ...order().lines[0]!, id: 'a-2', productId: 'q', listGross: 12500, unitCost: known(null) },
      ],
    });
    const r = report(dataset({ orders: [mixed] }));
    expect(r.totals).toMatchObject({ net: 20000, heldOut: 10000, cogs: 5000, before: -1000 });
    expect(r.products.find((p) => p.productId === 'p')).toMatchObject({ after: 2000, incomplete: false });
    expect(r.coverage).toEqual({ lines: 2, missing: 1, percent: 50 });
  });

  // Regression: mærket hang på det udeholdte beløb, så en linje solgt til 0 kr. så komplet ud.
  it('linje uden kostpris mærkes, også når den er solgt med 100 % rabat', () => {
    const gift = order({ lines: [{ ...order().lines[0]!, discountGross: 25000, unitCost: known(null) }] });
    expect(report(dataset({ orders: [gift] })).products[0]).toMatchObject({ incomplete: true, linesWithoutCost: 1 });
  });

  it('manglende fragtomkostning holder hele ordrens salg ude', () => {
    const r = report(dataset({ orders: [order({ costs: { ...order().costs, shipping: known(null) } })] }));
    expect(r).toMatchObject({ incomplete: true, ordersMissingOther: 1, result: -7000 });
  });

  it('bekræftet gratis fragt kan skelnes fra manglende fragtdata', () => {
    const free = report(dataset({ orders: [order()] }));
    const missing = report(dataset({ orders: [order({ shippingCharge: { status: 'missing' } })] }));
    expect(free.incomplete).toBe(false);
    expect(missing.incomplete).toBe(true);
    expect(missing.orders[0]!.result.missing).toEqual(['shippingCharge']);
  });

  it('datadækning viser ikke 100 %, når noget mangler', () => {
    const many = Array.from({ length: 199 }, (_, i) => order({ id: `o${i}`, number: i + 10 }));
    expect(report(dataset({ orders: [...many, unknown] })).coverage.percent).toBe(99);
  });
});

describe('rabat', () => {
  it('trækkes kun én gang', () => {
    const discounted = order({ lines: [{ ...order().lines[0]!, listGross: 25000, discountGross: 5000 }] });
    expect(report(dataset({ orders: [discounted] })).totals).toMatchObject({ paidGross: 20000, net: 16000, before: 5000 });
  });
  it('kan ikke overstige prisen', () => {
    const bad = order({ lines: [{ ...order().lines[0]!, discountGross: 25001 }] });
    expect(() => dataset({ orders: [bad] })).toThrow(/rabatten/);
  });
});

describe('refusioner', () => {
  const refunded = order({
    date: '2026-11-12',
    lines: [
      { id: 'a-1', productId: 'p', title: 'Retur', quantity: 1, listGross: 25000, discountGross: 0, unitCost: known(5000) },
      { id: 'a-2', productId: 'q', title: 'Beholdt', quantity: 1, listGross: 25000, discountGross: 0, unitCost: known(6000) },
    ],
    refunds: [{
      id: 'r1', date: '2026-11-19', items: [
        { lineId: 'a-1', amountGross: 25000, restockedQuantity: 1, note: 'retur' },
        { lineId: 'a-2', amountGross: 5000, restockedQuantity: 0, note: 'kompensation' },
      ],
    }],
  });
  const data = dataset({ orders: [refunded] });

  it('salgsperioden påvirkes ikke', () => {
    expect(report(data, '2026-11-12', '2026-11-18').totals).toMatchObject({ net: 40000, refundGross: 0, cogs: 11000 });
  });
  it('bogføres på refusionsdatoen; kostpris tilbageføres kun for returvaren', () => {
    const r = report(data, '2026-11-19', '2026-11-25');
    expect(r.totals).toMatchObject({ paidGross: 0, refundGross: 30000, vat: -6000, net: -24000, cogs: -5000, after: -19000 });
    expect(r.coverage.lines).toBe(0);
    expect(r.products.find((p) => p.productId === 'p')).toMatchObject({ after: -15000, returnedUnits: 1 });
    expect(r.products.find((p) => p.productId === 'q')).toMatchObject({ after: -4000, returnedUnits: 0 });
  });
  it('regnes ikke to gange i den samlede periode', () => {
    const r = report(data);
    expect(r.totals.net).toBe(40000 - 24000);
    expect(r.totals.paidGross - r.totals.refundGross - r.totals.vat).toBe(r.totals.net);
    expect(r.totals.net - r.totals.heldOut - r.totals.variable).toBe(r.totals.before);
  });
  it('beløb uden varelinje fordeles på linjerne', () => {
    const whole = { ...refunded, refunds: [{ id: 'r2', date: '2026-11-19', items: [{ lineId: null, amountGross: 12500, restockedQuantity: 0, note: '' }] }] };
    const r = report(dataset({ orders: [whole] }), '2026-11-19', '2026-11-19');
    expect(r.products.map((p) => p.after)).toEqual([-5000, -5000]);
  });
  it('afviser refusion over det betalte og flere returvarer end solgt', () => {
    const items = (amountGross: number, restockedQuantity: number) =>
      order({ refunds: [{ id: 'r', date: '2026-11-04', items: [{ lineId: 'a-1', amountGross, restockedQuantity, note: '' }] }] });
    expect(() => dataset({ orders: [items(25001, 0)] })).toThrow(/mere end/);
    expect(() => dataset({ orders: [items(100, 2)] })).toThrow(/retur/);
  });
});

describe('annoncer', () => {
  it('fordeles efter nettoomsætning; dage uden salg forsvinder ikke', () => {
    const data = dataset({
      orders: [order(), order({ id: 'b', number: 2, lines: [{ ...order().lines[0]!, listGross: 75000 }] })],
      adSpend: [ad('2026-11-03', 8000), ad('2026-11-05', 3000), ad('2026-11-03', 2000, 'Google')],
    });
    const r = report(data);
    expect(r.orders.map((o) => o.totals.ads)).toEqual([2500, 7500]);
    expect(r).toMatchObject({ adsAllocated: 10000, adsUnallocated: 3000, adsTotal: 13000 });
    expect(r.result).toBe(r.totals.after - 3000);
  });
  it('periode kun med annoncer giver negativt resultat', () => {
    expect(report(dataset({ adSpend: [ad('2026-11-05', 3000)] })).result).toBe(-3000);
  });
  it('dag, hvor alle ordrer er 0 kr., giver ufordelt udgift', () => {
    const free = order({ lines: [{ ...order().lines[0]!, discountGross: 25000 }] });
    expect(report(dataset({ orders: [free], adSpend: [ad('2026-11-03', 900)] })).adsUnallocated).toBe(900);
  });
});

describe('historisk kostpris og idempotent import', () => {
  const history = [{ from: '2026-01-01', ore: 9500 }, { from: '2026-11-10', ore: 10500 }];
  it('gælder fra datoen', () => {
    expect(costOn(history, '2026-11-09')).toBe(9500);
    expect(costOn(history, '2026-11-10')).toBe(10500);
    expect(costOn(history, '2025-12-31')).toBeNull();
  });
  it('senere kostpris ændrer ikke gemte salg', () => {
    const first = dataset({ orders: [order()] });
    const changed = order({ lines: [{ ...order().lines[0]!, unitCost: known(9999) }] });
    expect(mergeImport(first, { orders: [changed] }).orders[0]!.lines[0]!.unitCost.ore).toBe(5000);
  });
  it('en manglende kostpris kan udfyldes senere', () => {
    const first = dataset({ orders: [order({ lines: [{ ...order().lines[0]!, unitCost: known(null) }] })] });
    expect(mergeImport(first, { orders: [order()] }).orders[0]!.lines[0]!.unitCost.ore).toBe(5000);
  });
  it('samme ordre-id og samme annoncedag + kilde tæller kun én gang', () => {
    const batch = { orders: [order(), order()], adSpend: [ad('2026-11-03', 500), ad('2026-11-03', 500)] };
    const twice = mergeImport(dataset(batch), batch);
    expect(twice.orders).toHaveLength(1);
    expect(twice.adSpend).toHaveLength(1);
  });
});

describe('ugyldige data afvises', () => {
  it.each([
    ['decimalbeløb', { orders: [order({ shippingCharge: { status: 'charged', gross: 1.5 } })] }],
    ['umulig dato', { orders: [order({ date: '2026-02-30' })] }],
    ['negativ annonce', { adSpend: [ad('2026-11-03', -1)] }],
  ])('%s', (_name, batch) => expect(() => dataset(batch)).toThrow());
});
