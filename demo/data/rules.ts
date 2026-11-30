/**
 * Demobutikkens omkostningsregler. Alle satser er opdigtede. En regel bruges kun, hvor demodata
 * ikke har en faktisk værdi.
 */
import { applyRules, type CostRules, type Dataset, type Order, type OrderFacts, type Range } from '@reel/engine';
import { FREIGHT_PRICES, shipmentOf } from './carriers.ts';
import { methodOf } from './payments.ts';
import { FULL_RANGE } from './periods.ts';

export const DEMO_RULES: CostRules = {
  packagingOre: 500,
  pickPackOrderOre: 600,
  pickPackItemOre: 200,
  fees: {
    Kort: { basisPoints: 140, fixedOre: 180 },
    MobilePay: { basisPoints: 190, fixedOre: 250 },
    Klarna: { basisPoints: 300, fixedOre: 300 },
  },
  shipping: FREIGHT_PRICES,
};

export const factsOf = (order: Order): OrderFacts => ({
  method: methodOf(order),
  carrier: shipmentOf(order)?.carrier ?? null,
});

/** `range` er den periode, faste udgifter fra en regel lægges i. */
export const withRules = (data: Dataset, rules: CostRules = DEMO_RULES, range: Range = FULL_RANGE): Dataset =>
  applyRules(data, rules, factsOf, range);
