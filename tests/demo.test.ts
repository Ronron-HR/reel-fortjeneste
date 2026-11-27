/** Afsnit 4: demobutikkens særlige tilfælde. */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, mergeImport } from '@reel/engine';
import { buildDemoDataset, buildImportBatch, PRODUCTS } from '../demo/data/generate.ts';
import { DATA_RANGE, FACIT_RANGE, LAST_7_DAYS } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';

const data = withRules(buildDemoDataset());
const computed = computeDataset(data);
const all = buildReport(computed, DATA_RANGE, data);
const inFacit = (date: string) => date >= FACIT_RANGE.from && date <= FACIT_RANGE.to;

describe('demobutikken', () => {
  it('er ens ved hver build', () => expect(withRules(buildDemoDataset())).toEqual(data));

  it('har seks produkter og 30 dage', () => {
    expect(PRODUCTS.map((p) => p.title).sort()).toEqual(['Hoodie', 'Kasket', 'Mulepose', 'Strømper', 'Sweatshirt', 'T-shirt']);
    expect(data.orders.at(0)!.date).toBe('2026-10-24');
    expect(data.orders.at(-1)!.date).toBe('2026-11-22');
    expect(all.products).toHaveLength(6);
  });

  it('ordrenumre: under #1041 før facit, fra #1044 efter, ingen dubletter', () => {
    for (const o of data.orders) {
      if (o.date < FACIT_RANGE.from) expect(o.number).toBeLessThan(1041);
      else if (!inFacit(o.date)) expect(o.number).toBeGreaterThanOrEqual(1044);
    }
    expect(new Set(data.orders.map((o) => o.number)).size).toBe(data.orders.length);
  });

  it('bestseller-fælden: T-shirt sælger flest, hoodie tjener mest', () => {
    const byUnits = [...all.products].sort((a, b) => b.units - a.units);
    const byNet = [...all.products].sort((a, b) => b.net - a.net);
    expect(byUnits[0]!.title).toBe('T-shirt');
    expect(byNet[0]!.title).toBe('T-shirt');
    expect(all.products[0]!.title).toBe('Hoodie');
  });

  it('delvis refusion 12.→19. nov. med returvare og kompensation', () => {
    const refunded = computed.orders.filter((o) => o.order.refunds.length > 0);
    expect(refunded).toHaveLength(1);
    const { order, events } = refunded[0]!;
    expect(order.date).toBe('2026-11-12');
    expect(events[1]).toMatchObject({ date: '2026-11-19', totals: { refundGross: 45000, net: -36000, cogs: -7200 } });
    expect(order.refunds[0]!.items.map((i) => i.restockedQuantity)).toEqual([1, 0]);
    expect(events[1]!.totals.refundGross).toBeLessThan(events[0]!.totals.paidGross);
  });

  it('mindst én ekstra dag med annoncer uden salg', () => {
    expect(all.unallocatedDays.map((d) => d.date)).toEqual(['2026-11-07', '2026-11-15']);
  });

  it('annoncekontrol: i alt = fordelt + ufordelt', () => {
    expect(all.adsTotal).toBe(data.adSpend.reduce((a, d) => a + d.ore, 0));
    expect(all.adsTotal).toBe(all.adsAllocated + all.adsUnallocated);
  });

  it('præcis én sweatshirt-linje uden kostpris', () => {
    expect(all.coverage.missing).toBe(1);
    expect(all.coverage.percent).toBeLessThan(100);
    expect(all.products.find((p) => p.title === 'Sweatshirt')!.linesWithoutCost).toBe(1);
    expect(buildReport(computed, LAST_7_DAYS, data).coverage.missing).toBe(1);
  });

  it('T-shirtens kostpris: 95 kr. før 10. nov., 105 kr. fra datoen', () => {
    const costs = (before: boolean) => new Set(data.orders
      .filter((o) => (o.date < '2026-11-10') === before)
      .flatMap((o) => o.lines.filter((l) => l.productId === 't-shirt').map((l) => l.unitCost.ore)));
    expect([...costs(true)]).toEqual([9500]);
    expect([...costs(false)]).toEqual([10500]);
  });

  it('dobbelt import ændrer ingen totaler', () => {
    const once = buildDemoDataset();
    const twice = mergeImport(once, buildImportBatch());
    expect(twice).toEqual(once);
    const ruled = withRules(twice);
    expect(buildReport(computeDataset(ruled), DATA_RANGE, ruled)).toEqual(all);
  });

  it('alle periodens tal hænger sammen', () => {
    const t = all.totals;
    expect(t.paidGross - t.refundGross - t.vat).toBe(t.net);
    expect(t.net - t.heldOut - t.variable).toBe(t.before);
    expect(t.variable).toBe(t.cogs + t.shipping + t.paymentFee + t.packaging + t.pickPack);
    expect(t.before - t.ads).toBe(t.after);
    expect(all.products.reduce((a, p) => a + p.after, 0)).toBe(t.after);
    expect(all.products.reduce((a, p) => a + p.net, 0)).toBe(t.net);
  });
});
