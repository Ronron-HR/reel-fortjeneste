/** "Hvorfor tab?", tabsgrupper og afledte forslag. Forventningerne er regnet ud i hånden. */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, computeOrder, formatKr, sumTotals, type Order } from '@reel/engine';
import { buildFullDataset } from '../demo/data/history.ts';
import { DATA_RANGE, FACIT_RANGE, LAST_7_DAYS } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';
import { breakEvenOrder, lossCause, whyLoss } from '../demo/src/analysis.ts';

const data = withRules(buildFullDataset());
const computed = computeDataset(data);
const order = (number: number) => computed.orders.find((o) => o.order.number === number)!;
const total = (o: (typeof computed.orders)[number]) => sumTotals(o.events.map((e) => e.totals)).after;

/** 100 kr. uden moms; kostpris og omkostninger sættes pr. test. */
const synthetic = (cogs: number, costs: number, refundGross = 0): Order => ({
  id: 'x', number: 1, date: '2026-11-01', source: 'Demodata',
  lines: [{ id: 'l', productId: 'p', title: 'Vare', quantity: 1, listGross: 12500, discountGross: 0, unitCost: { ore: cogs, source: 'Demodata' } }],
  shippingCharge: { status: 'free' },
  costs: {
    shipping: { ore: costs, source: 'Demodata' }, paymentFee: { ore: 0, source: 'Demodata' },
    packaging: { ore: 0, source: 'Demodata' }, pickPack: { ore: 0, source: 'Demodata' },
  },
  refunds: refundGross ? [{ id: 'r', date: '2026-11-02', items: [{ lineId: 'l', amountGross: refundGross, restockedQuantity: 0, note: '' }] }] : [],
});

describe('hvorfor tab', () => {
  it('refusionen vendte en fortjeneste til tab (#1056)', () => {
    expect(whyLoss(order(1056))).toBe(
      'Refusionen på 450,00 kr. og returfragt (39,00 kr.) vendte en fortjeneste på 271,41 kr. til tab.');
  });

  it('en for lille ordre (#1062): 61,90 af 120,00 kr.', () => {
    expect(whyLoss(order(1062))).toBe(
      'Ordren er for lille: fragt, pakning og gebyr (61,90 kr.) æder over halvdelen af salget på 120,00 kr. uden moms.');
  });

  it('annoncerne (#971): 93,91 mod 18,10 kr. tilbage', () => {
    expect(whyLoss(order(971))).toBe(
      'Annoncerne den dag kostede 93,91 kr. på ordren, mere end de 18,10 kr., der var tilbage efter vare, fragt, gebyr og pakning.');
  });

  it('hver tabsordre i alle data får en sætning, og årsagen er den største post', () => {
    const losses = computed.orders.filter((o) => o.missing.length === 0 && total(o) < 0);
    expect(losses.length).toBeGreaterThan(20);
    for (const found of losses) {
      const { cause, refund, ads, costs } = lossCause(found.events);
      const value = { refusion: refund, annoncer: ads, smaa: costs }[cause];
      expect(value).toBe(Math.max(refund, ads, costs));
      expect(whyLoss(found), `#${found.order.number}`).toContain(formatKr(
        cause === 'refusion' ? found.events.slice(1).reduce((a, e) => a + e.totals.refundGross, 0) : value));
    }
  });

  it('ingen sætning ved overskud eller manglende data', () => {
    expect(whyLoss(order(1042))).toBeNull();
    expect(order(1071).missing).toContain('unitCost');
    expect(whyLoss(order(1071))).toBeNull();
  });

  it('tab allerede ved salget, før en stor refusion', () => {
    expect(whyLoss(computeOrder(synthetic(9000, 2000, 5000), 0))).toBe(
      'Ordren gav allerede tab ved salget, og refusionen på 50,00 kr. gjorde tabet 40,00 kr. større.');
  });

  it('annoncer uden noget tilbage at betale dem med', () => {
    expect(whyLoss(computeOrder(synthetic(9000, 2000), 5000))).toBe(
      'Annoncerne den dag kostede 50,00 kr. på ordren, og der var intet tilbage efter vare, fragt, gebyr og pakning til at betale dem.');
  });

  it('andel under halvdelen vises i hele procent; uden omkostninger er det varen', () => {
    expect(whyLoss(computeOrder(synthetic(9000, 2599), 0))).toContain('æder 25 % af salget');
    expect(whyLoss(computeOrder(synthetic(12000, 0), 0))).toBe(
      'Varen kostede 120,00 kr., mere end ordren solgte for uden moms (100,00 kr.).');
  });
});

describe('mindste ordre med overskud', () => {
  const of = (range: { from: string; to: string }) => breakEvenOrder(buildReport(computed, range, data));

  it('30 dage: (4.557,26 / 68 + 3.414 / 69) / 66,4 % = 175,45 kr.', () => {
    expect(of(DATA_RANGE)).toEqual({ minimum: 17545, gross: 21932, orders: 68, costs: 6702, ads: 4948, kept: 66 });
  });

  it('7 dage: 180,52 kr.', () => expect(of(LAST_7_DAYS)!.minimum).toBe(18052));

  it('skjules med få ordrer (regneeksemplet har tre)', () => expect(of(FACIT_RANGE)).toBeNull());

  it('skjules, når varen koster mindst lige så meget, som den sælges for', () => {
    const orders = [1, 2, 3, 4, 5].map((n) => ({ ...synthetic(10000, 100), id: `x${n}`, number: n }));
    const source = { orders, adSpend: [], fixedCosts: [] };
    expect(breakEvenOrder(buildReport(computeDataset(source), DATA_RANGE, source))).toBeNull();
  });
});
