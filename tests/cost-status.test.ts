/** Oversigten på Omkostninger: faktisk, skønnet og manglende tælles hver for sig, og ukendt er aldrig 0. */
import { describe, expect, it } from 'vitest';
import type { Order, PaymentFeeRule } from '@reel/engine';
import { countFees, countOrderCost, countUnitCost, levelOf, total } from '../demo/src/costs/status.ts';

const order = (id: string, fee: Order['costs']['paymentFee'], unit: Order['lines'][number]['unitCost']): Order => ({
  id, number: 1, date: '2026-03-01', source: 'Shopify',
  lines: [{ id: `${id}l`, productId: 'p', title: 'V', quantity: 1, listGross: 1000, discountGross: 0, unitCost: unit }],
  shippingCharge: { status: 'free' },
  costs: { shipping: { ore: null, source: 'Import (CSV)' }, paymentFee: fee, packaging: { ore: 5, source: 'Shopify' }, pickPack: { ore: 5, source: 'Skøn: regel' } },
  refunds: [],
});
const rule = (confirmed: boolean): PaymentFeeRule => ({ id: 'r', method: 'MobilePay', basisPoints: 160, fixedOre: 0, extraOre: 0, includeVat: true, includeShipping: true, basisConfirmed: confirmed, currency: 'DKK', validFrom: '2026-01-01', validTo: null });

const orders = [
  order('a', { ore: 100, source: 'Shopify' }, { ore: 10, source: 'Shopify' }),
  order('b', { ore: 16, source: 'Skøn: regel' }, { ore: 10, source: 'Skøn: nuværende kostpris' }),
  order('c', { ore: null, source: 'Shopify' }, { ore: null, source: 'Shopify' }),
];

describe('oversigt', () => {
  it('tæller faktisk, skønnet og manglende hver for sig', () => {
    expect(countOrderCost(orders, 'paymentFee')).toEqual({ actual: 1, estimated: 1, missing: 1 });
    expect(countOrderCost(orders, 'shipping')).toEqual({ actual: 0, estimated: 0, missing: 3 });
    expect(countOrderCost(orders, 'pickPack')).toEqual({ actual: 0, estimated: 3, missing: 0 });
    expect(countUnitCost(orders)).toEqual({ actual: 1, estimated: 1, missing: 1 });
    expect(total(countUnitCost(orders))).toBe(3);
  });

  it('en regel med bekræftet grundlag skilles fra et skøn', () => {
    const methodOf = () => 'MobilePay';
    expect(countFees(orders, methodOf, [rule(true)]).confirmedRule).toBe(1);
    expect(countFees(orders, methodOf, [rule(false)]).confirmedRule).toBe(0);
    expect(countFees(orders, () => null, [rule(true)]).confirmedRule).toBe(0);
  });

  it('niveauet er "mangler", så snart ét beløb er ukendt', () => {
    expect(levelOf({ actual: 5, estimated: 2, missing: 1 })).toBe('missing');
    expect(levelOf({ actual: 5, estimated: 2, missing: 0 })).toBe('estimated');
    expect(levelOf({ actual: 5, estimated: 0, missing: 0 })).toBe('complete');
  });
});
