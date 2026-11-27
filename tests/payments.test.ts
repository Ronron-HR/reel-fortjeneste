/** Betalingsmetoder: facit er uændret, og summen pr. metode er periodens gebyrer. */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, type Range } from '@reel/engine';
import { buildFullDataset } from '../demo/data/history.ts';
import { methodOf, METHODS } from '../demo/data/payments.ts';
import { DATA_RANGE, FACIT_RANGE, FULL_RANGE, LAST_7_DAYS } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';
import { datesIn, feesByMethod } from '../demo/src/model.ts';

const data = withRules(buildFullDataset());
const computed = computeDataset(data);
const report = (range: Range) => buildReport(computed, range, data);
const order = (number: number) => data.orders.find((o) => o.number === number)!;

describe('betalingsmetoder', () => {
  it('facitordrerne bruger Kort med deres nuværende gebyr', () => {
    for (const number of [1041, 1042, 1043]) {
      expect(methodOf(order(number))).toBe('Kort');
      expect(order(number).costs.paymentFee.ore).toBe(700);
    }
    expect(feesByMethod(report(FACIT_RANGE))).toEqual([{ method: 'Kort', orders: 3, fee: 2100 }]);
  });

  it('alle tre metoder bruges', () => {
    expect(new Set(data.orders.map(methodOf))).toEqual(new Set(METHODS));
  });

  it.each([['30 dage', DATA_RANGE], ['7 dage', LAST_7_DAYS], ['facit', FACIT_RANGE], ['alt', FULL_RANGE]])(
    'gebyrsummen pr. metode = periodens samlede gebyrer: %s', (_name, range) => {
      const rows = feesByMethod(report(range));
      expect(rows.reduce((a, r) => a + r.fee, 0)).toBe(report(range).totals.paymentFee);
      expect(rows.reduce((a, r) => a + r.orders, 0)).toBe(report(range).orders.filter((o) => o.hasSale).length);
    });

  it('summen stemmer også dag for dag', () => {
    for (const date of datesIn(DATA_RANGE)) {
      const day = report({ from: date, to: date });
      expect(feesByMethod(day).reduce((a, r) => a + r.fee, 0)).toBe(day.totals.paymentFee);
    }
  });
});
