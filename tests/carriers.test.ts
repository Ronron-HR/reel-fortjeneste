/** Fragtfirmaer er et rent tillæg: facit og alle beløb er uændrede, og summerne stemmer. */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, sumTotals, withShippingScenario, type Dataset } from '@reel/engine';
import { CARRIERS, FREIGHT_PRICES, shipmentOf } from '../demo/data/carriers.ts';
import { buildFullDataset } from '../demo/data/history.ts';
import { DATA_RANGE, FACIT_RANGE, FULL_RANGE, LAST_7_DAYS } from '../demo/data/periods.ts';
import { byCarrier, datesIn } from '../demo/src/model.ts';

const data = buildFullDataset();
const order = (number: number) => data.orders.find((o) => o.number === number)!;

describe('fragtfirmaer', () => {
  it('facitordrerne har fragtfirmaer med præcis deres nuværende priser', () => {
    for (const [number, price] of [[1041, 4500], [1042, 3900], [1043, 4500]] as const) {
      const { carrier, parcel } = shipmentOf(order(number))!;
      expect(order(number).costs.shipping.ore).toBe(price);
      expect(FREIGHT_PRICES[carrier][parcel]).toBe(price);
    }
  });

  it('hver ordre har et firma, hvis pris for pakken er ordrens fragtomkostning', () => {
    for (const o of data.orders) {
      const shipment = shipmentOf(o)!;
      expect(shipment, `#${o.number}`).not.toBeNull();
      expect(FREIGHT_PRICES[shipment.carrier][shipment.parcel]).toBe(o.costs.shipping.ore);
    }
  });

  it('alle tre firmaer bruges, og prisen varierer efter firma og pakke', () => {
    const used = new Set(data.orders.map((o) => shipmentOf(o)!.carrier));
    expect([...used].sort()).toEqual([...CARRIERS].sort());
    expect(FREIGHT_PRICES.GLS.S).not.toBe(FREIGHT_PRICES.GLS.M);
    expect(FREIGHT_PRICES.PostNord.S).not.toBe(FREIGHT_PRICES.DAO.S);
  });

  const sumPerCarrier = (source: Dataset, from: string, to: string) => {
    const computed = computeDataset(source);
    const whole = buildReport(computed, { from, to }, source);
    // Firmaet findes altid ud fra de oprindelige data, som i demoen.
    const parts = CARRIERS.map((carrier) => buildReport(byCarrier(computed, data, carrier), { from, to }, source));
    return { whole, parts };
  };

  it.each([
    ['30 dage', data, DATA_RANGE], ['7 dage', data, LAST_7_DAYS], ['facit', data, FACIT_RANGE], ['alt', data, FULL_RANGE],
    ['med simuleret fragt', withShippingScenario(data, { 'ordre-1042': 5900 }), FACIT_RANGE],
  ] as const)('fragtsummen pr. firma = periodens samlede fragt: %s', (_name, source, range) => {
    const { whole, parts } = sumPerCarrier(source, range.from, range.to);
    expect(sumTotals(parts.map((p) => p.totals)).shipping).toBe(whole.totals.shipping);
    expect(parts.reduce((a, p) => a + p.orders.length, 0)).toBe(whole.orders.length);
  });

  it('summen stemmer også dag for dag', () => {
    for (const date of datesIn(DATA_RANGE)) {
      const { whole, parts } = sumPerCarrier(data, date, date);
      expect(parts.reduce((a, p) => a + p.totals.shipping, 0)).toBe(whole.totals.shipping);
    }
  });

  it('filtrering beholder hver ordres andel af annoncerne', () => {
    const computed = computeDataset(data);
    const gls = byCarrier(computed, data, 'GLS');
    for (const result of gls.orders) {
      expect(result).toBe(computed.orders.find((o) => o.order.id === result.order.id));
    }
  });

  it('en simuleret fragtpris flytter ikke ordren til et andet firma', () => {
    const simulated = withShippingScenario(data, { 'ordre-1042': 5900 });
    expect(byCarrier(computeDataset(simulated), data, shipmentOf(order(1042))!.carrier).orders
      .some((o) => o.order.number === 1042)).toBe(true);
  });
});
