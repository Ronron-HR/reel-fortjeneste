/** Kostpriser med gyldighedsdato: historiske ordrer bruger prisen, der gjaldt dengang; ukendt historik erstattes aldrig tavst. */
import { describe, expect, it } from 'vitest';
import type { Dataset, Order } from '@reel/engine';
import {
  applyCostBook, applyEdits, changesOf, emptyBook, parseDate, parseDatedSheet, removeChange, upsertChange, type CostBook, type SheetProduct,
} from '@reel/screens';

const order = (id: string, date: string, cost: number | null): Order => ({
  id, number: 1, date, source: 'Shopify',
  lines: [{ id: `${id}-l`, productId: 'hoodie', title: 'Hoodie', quantity: 1, listGross: 50_000, discountGross: 0, unitCost: { ore: cost, source: 'Shopify' } }],
  shippingCharge: { status: 'free' },
  costs: { shipping: { ore: 1, source: 'Shopify' }, paymentFee: { ore: 1, source: 'Shopify' }, packaging: { ore: 1, source: 'Shopify' }, pickPack: { ore: 1, source: 'Shopify' } },
  refunds: [],
});
const data = (...orders: Order[]): Dataset => ({ orders, adSpend: [], fixedCosts: [] });
const costs = (d: Dataset) => d.orders.map((o) => o.lines[0]!.unitCost);
const book = (history: CostBook['entries'][string]['history'], missing: string[] = []): CostBook => ({ missing, entries: { hoodie: { history } } });

describe('prishistorik', () => {
  const orders = data(order('a', '2026-01-10', 7_000), order('b', '2026-05-31', 7_000), order('c', '2026-06-01', 7_000), order('d', '2026-09-01', 7_000));

  it('hver ordre bruger prisen, der gjaldt på dens dato; ordrer før første ændring beholder det, de havde', () => {
    const out = applyCostBook(orders, book([{ from: '2026-06-01', ore: 8_200 }, { from: '2026-09-01', ore: 9_000 }]));
    expect(costs(out).map((c) => c.ore)).toEqual([7_000, 7_000, 8_200, 9_000]);
  });

  it('en ny pris fra en dato ændrer ikke ordrer før datoen (bit for bit)', () => {
    const before = applyCostBook(orders, book([{ from: '2026-06-01', ore: 8_200 }]));
    const after = applyCostBook(orders, book([{ from: '2026-06-01', ore: 8_200 }, { from: '2026-09-01', ore: 9_900 }]));
    expect(after.orders.slice(0, 3)).toEqual(before.orders.slice(0, 3));
  });

  it('ukendt historik forbliver ukendt og får aldrig dagens pris automatisk', () => {
    const unknown = data(order('a', '2026-02-01', null), order('b', '2026-07-01', null));
    const out = applyCostBook(unknown, book([{ from: '2026-06-01', ore: 8_200 }], ['hoodie']));
    expect(costs(out).map((c) => c.ore)).toEqual([null, 8_200]);
  });

  it('et godkendt estimat bruges, men mærkes som skøn', () => {
    const unknown = data(order('a', '2026-02-01', null), order('b', '2026-07-01', null));
    const out = applyCostBook(unknown, book([{ from: '2020-01-01', ore: 8_200, estimate: true }], ['hoodie']));
    expect(costs(out)).toEqual([{ ore: 8_200, source: 'Skøn: nuværende kostpris' }, { ore: 8_200, source: 'Skøn: nuværende kostpris' }]);
  });

  it('en pris, der ligner datafilens, beholder datafilens kilde', () => {
    const out = applyCostBook(data(order('a', '2026-07-01', 8_200)), book([{ from: '2026-06-01', ore: 8_200 }]));
    expect(costs(out)[0]).toEqual({ ore: 8_200, source: 'Shopify' });
  });
});

describe('redigering af historikken', () => {
  it('samme dato erstatter, andre tilføjes i datorækkefølge, og sletning fjerner kun den ene', () => {
    let h = upsertChange(undefined, { from: '2026-06-01', ore: 100 });
    h = upsertChange(h, { from: '2026-03-01', ore: 90 });
    h = upsertChange(h, { from: '2026-06-01', ore: 110 });
    expect(h).toEqual([{ from: '2026-03-01', ore: 90 }, { from: '2026-06-01', ore: 110 }]);
    expect(removeChange(h, '2026-03-01')).toEqual([{ from: '2026-06-01', ore: 110 }]);
    expect(changesOf({ history: h }).map((c) => c.from)).toEqual(['2026-03-01', '2026-06-01']);
  });

  it('applyEdits ændrer en kopi og lader originalen være', () => {
    const entries = emptyBook().entries;
    const next = applyEdits(entries, [{ productId: 'hoodie', from: '2026-06-01', ore: 100 }, { productId: 'kasket', from: '2026-06-01', ore: 50, estimate: true }]);
    expect(entries).toEqual({});
    expect(next['kasket']?.history).toEqual([{ from: '2026-06-01', ore: 50, estimate: true }]);
  });
});

describe('dato og regneark', () => {
  const products: SheetProduct[] = [{ productId: 'hoodie', title: 'Hoodie', sku: 'FJ-HD-01', maxCost: 40_000 }, { productId: 'kasket', title: 'Kasket', sku: 'FJ-KA-01', maxCost: 20_000 }];

  it('læser danske og ISO-datoer og afviser umulige', () => {
    expect(parseDate('1.6.2026')).toBe('2026-06-01');
    expect(parseDate('01-06-2026')).toBe('2026-06-01');
    expect(parseDate('2026-06-01')).toBe('2026-06-01');
    expect(parseDate('31-02-2026')).toBeNull();
    expect(parseDate('i dag')).toBeNull();
  });

  it('rækker uden dato får standarddatoen, rækker med dato beholder sin egen, og forkerte afvises', () => {
    const text = 'Varenummer;Kostpris;Gælder fra\nFJ-HD-01;72,50;01-03-2026\nFJ-KA-01;29,90\nFJ-XX-99;10,00;01-03-2026\nFJ-HD-01;75,00;31-02-2026\nFJ-HD-01;71,00;01-03-2026';
    const { rows, accepted } = parseDatedSheet(text, products, '2026-06-01');
    expect(rows.map((r) => r.status)).toEqual(['ok', 'ok', 'ukendt-vare', 'ugyldigt-beloeb', 'dublet']);
    expect(accepted.map((r) => [r.productId, r.ore, r.from, r.defaulted])).toEqual([['hoodie', 7_250, '2026-03-01', false], ['kasket', 2_990, '2026-06-01', true]]);
  });

  it('uden standarddato og uden dato i rækken afvises rækken', () => {
    const { rows } = parseDatedSheet('FJ-HD-01;72,50', products, null);
    expect(rows[0]?.status).toBe('ugyldigt-beloeb');
  });
});
