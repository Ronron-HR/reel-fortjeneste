/** Facitdata for 2.–8. november 2026 (sandhedsgrundlaget). Alle beløb i øre. Kun disse poster ligger i perioden. */
import type { Dataset, Known, Order, OrderLine, ShippingCharge } from '@reel/engine';

const known = (ore: number): Known => ({ ore, source: 'Demodata' });

const line = (id: string, productId: string, title: string, listGross: number, discountGross: number, cost: number): OrderLine => ({
  id, productId, title, quantity: 1, listGross, discountGross, unitCost: known(cost),
});

const order = (
  number: number, date: string, lines: OrderLine[], shippingCharge: ShippingCharge,
  [shipping, paymentFee, packaging, pickPack]: [number, number, number, number],
): Order => ({
  id: `ordre-${number}`, number, date, source: 'Demodata', lines, shippingCharge, refunds: [],
  costs: { shipping: known(shipping), paymentFee: known(paymentFee), packaging: known(packaging), pickPack: known(pickPack) },
});

export const FACIT: Dataset = {
  orders: [
    order(1041, '2026-11-03', [
      line('1041-1', 'stroemper', 'Strømper', 10000, 0, 3000),
      line('1041-2', 'kasket', 'Kasket', 11250, 0, 4000),
    ], { status: 'charged', gross: 3750 }, [4500, 700, 600, 1200]),
    order(1042, '2026-11-04', [line('1042-1', 'hoodie', 'Hoodie', 37500, 0, 7200)], { status: 'free' }, [3900, 700, 500, 800]),
    order(1043, '2026-11-06', [line('1043-1', 't-shirt', 'T-shirt', 37500, 6250, 9500)], { status: 'charged', gross: 3750 }, [4500, 700, 500, 800]),
  ],
  adSpend: [
    { date: '2026-11-03', channel: 'Meta', ore: 3000, source: 'Demodata' },
    { date: '2026-11-04', channel: 'Meta', ore: 4000, source: 'Demodata' },
    { date: '2026-11-06', channel: 'Meta', ore: 5000, source: 'Demodata' },
    { date: '2026-11-07', channel: 'Meta', ore: 3000, source: 'Demodata' },
  ],
  fixedCosts: [{ id: 'fast-2026-11-02', date: '2026-11-02', label: 'Abonnement og apps', ore: 8000, source: 'Demodata' }],
};
