/** Betalingsgebyrregler med gyldighed og grundlag, og versionerede øvrige regler. Forventningerne er regnet ud i hånden. */
import { describe, expect, it } from 'vitest';
import {
  applyFeeRules, applyRuleVersions, estimateFee, feeBase, feeOf, feeOrigin, previewFee, ruleOn, supersede, validateFeeRule,
  type Dataset, type Order, type PaymentFeeRule, type RuleVersion,
} from '@reel/engine';

/** 1.000 kr. inkl. moms i varer, evt. 100 kr. inkl. moms i betalt fragt. */
const order = (id: string, date: string, shipping: Order['shippingCharge'] = { status: 'free' }, fee: Order['costs']['paymentFee'] = { ore: null, source: 'Shopify' }): Order => ({
  id, number: Number(id.replace(/\D/g, '')) || 1, date, source: 'Shopify',
  lines: [{ id: `${id}-l`, productId: 'p', title: 'Vare', quantity: 1, listGross: 100_000, discountGross: 0, unitCost: { ore: 20_000, source: 'Shopify' } }],
  shippingCharge: shipping,
  costs: { shipping: { ore: 4_000, source: 'Import (CSV)' }, paymentFee: fee, packaging: { ore: 500, source: 'Import (CSV)' }, pickPack: { ore: 800, source: 'Import (CSV)' } },
  refunds: [],
});
const dataset = (...orders: Order[]): Dataset => ({ orders, adSpend: [], fixedCosts: [] });

const mobilepay = (over: Partial<PaymentFeeRule> = {}): PaymentFeeRule => ({
  id: 'mp1', method: 'MobilePay', basisPoints: 160, fixedOre: 0, extraOre: 0, includeVat: true, includeShipping: true,
  basisConfirmed: false, currency: 'DKK', validFrom: '2026-01-01', validTo: null, ...over,
});
const method = (m: string | null) => () => m;
const feeAfter = (data: Dataset, i = 0) => data.orders[i]!.costs.paymentFee;

describe('gebyr af grundlag', () => {
  it('1,6 % af 1.000 kr. er 16 kr.', () => {
    expect(feeOf(100_000, { basisPoints: 160, fixedOre: 0, extraOre: 0 })).toBe(1_600);
    expect(previewFee(100_000, { basisPoints: 160, fixedOre: 0, extraOre: 0 }).total).toBe(1_600);
    expect(feeAfter(applyFeeRules(dataset(order('o1', '2026-03-01')), [mobilepay()], method('MobilePay')))).toEqual({ ore: 1_600, source: 'Skøn: regel' });
  });

  it('fast beløb og tillæg lægges til procenten', () => {
    const rule = { basisPoints: 160, fixedOre: 100, extraOre: 25 };
    expect(feeOf(100_000, rule)).toBe(1_725);
    expect(previewFee(100_000, rule)).toMatchObject({ percentPart: 1_600, total: 1_725 });
  });

  it('afrunder til nærmeste øre', () => {
    expect(feeOf(12_345, { basisPoints: 160, fixedOre: 0, extraOre: 0 })).toBe(198); // 197,52
    expect(feeOf(12_340, { basisPoints: 160, fixedOre: 0, extraOre: 0 })).toBe(197); // 197,44
  });

  it('grundlag: inkl./ekskl. moms og med/uden fragt, valgt pr. regel', () => {
    const o = order('o1', '2026-03-01', { status: 'charged', gross: 10_000 });
    expect(feeBase(o, { includeVat: true, includeShipping: true })).toBe(110_000);
    expect(feeBase(o, { includeVat: true, includeShipping: false })).toBe(100_000);
    expect(feeBase(o, { includeVat: false, includeShipping: false })).toBe(80_000);
    expect(feeBase(o, { includeVat: false, includeShipping: true })).toBe(88_000);
    const fee = (includeVat: boolean, includeShipping: boolean) =>
      feeAfter(applyFeeRules(dataset(o), [mobilepay({ includeVat, includeShipping })], method('MobilePay'))).ore;
    expect(fee(true, true)).toBe(1_760);
    expect(fee(false, false)).toBe(1_280);
  });

  it('mangler fragtdata, kan et grundlag med fragt ikke regnes (ukendt), men et uden fragt kan', () => {
    const o = order('o1', '2026-03-01', { status: 'missing' });
    expect(feeAfter(applyFeeRules(dataset(o), [mobilepay({ includeShipping: true })], method('MobilePay'))).ore).toBeNull();
    expect(feeAfter(applyFeeRules(dataset(o), [mobilepay({ includeShipping: false })], method('MobilePay'))).ore).toBe(1_600);
    expect(feeOrigin(o, 'MobilePay', [mobilepay()])).toEqual({ kind: 'unknown', reason: 'no-shipping-data' });
  });
});

describe('prioritet og afgrænsning', () => {
  it('faktisk gebyr slår reglen og trækkes kun én gang', () => {
    const actual = order('o1', '2026-03-01', { status: 'free' }, { ore: 999, source: 'Shopify' });
    const out = applyFeeRules(dataset(actual), [mobilepay()], method('MobilePay'));
    expect(feeAfter(out)).toEqual({ ore: 999, source: 'Shopify' });
    expect(feeOrigin(actual, 'MobilePay', [mobilepay()])).toEqual({ kind: 'actual', source: 'Shopify' });
    // Anvendt to gange giver det samme: den første udfyldning er nu et kendt beløb, ikke et nyt fradrag.
    const first = applyFeeRules(dataset(order('o2', '2026-03-01')), [mobilepay()], method('MobilePay'));
    expect(applyFeeRules(first, [mobilepay({ basisPoints: 500 })], method('MobilePay'))).toEqual(first);
  });

  it('en regel for én metode rammer ikke en anden metode, og ukendt metode giver ukendt gebyr', () => {
    const rules = [mobilepay(), mobilepay({ id: 'k1', method: 'Kort', basisPoints: 140 })];
    const data = dataset(order('o1', '2026-03-01'), order('o2', '2026-03-01'), order('o3', '2026-03-01'));
    const methods = ['MobilePay', 'Kort', null];
    const out = applyFeeRules(data, rules, (o) => methods[Number(o.id.slice(1)) - 1] ?? null);
    expect(out.orders.map((o) => o.costs.paymentFee.ore)).toEqual([1_600, 1_400, null]);
  });

  it('en regel uden gyldighed på ordrens dato giver ukendt, aldrig 0', () => {
    const rule = mobilepay({ validFrom: '2026-02-01', validTo: '2026-02-28' });
    const out = applyFeeRules(dataset(order('a', '2026-01-31'), order('b', '2026-02-01'), order('c', '2026-02-28'), order('d', '2026-03-01')), [rule], method('MobilePay'));
    expect(out.orders.map((o) => o.costs.paymentFee.ore)).toEqual([null, 1_600, 1_600, null]);
    expect(feeOrigin(order('a', '2026-01-31'), 'MobilePay', [rule])).toEqual({ kind: 'unknown', reason: 'no-rule' });
    expect(feeOrigin(order('a', '2026-01-31'), null, [rule])).toEqual({ kind: 'unknown', reason: 'no-method' });
  });

  it('en regel i en anden valuta bruges ikke på kroneordrer', () => {
    expect(ruleOn([mobilepay({ currency: 'EUR' })], 'MobilePay', '2026-03-01')).toBeNull();
    expect(estimateFee(order('o1', '2026-03-01'), 'MobilePay', [mobilepay({ currency: 'EUR' })])).toBeNull();
  });
});

describe('ændring af en regel påvirker ikke gamle ordrer', () => {
  const old = mobilepay({ id: 'mp-old', validFrom: '2025-01-01', basisPoints: 160 });
  const data = dataset(order('a', '2026-05-31'), order('b', '2026-06-01'), order('c', '2026-07-15'));

  it('den gamle regel afsluttes dagen før, og ordrer før datoen får uændret gebyr', () => {
    const before = applyFeeRules(data, [old], method('MobilePay'));
    const next = mobilepay({ id: 'mp-new', validFrom: '2026-06-01', basisPoints: 190 });
    const { rules, closed, replaced } = supersede([old], next);
    expect(closed).toEqual(['mp-old']);
    expect(replaced).toEqual([]);
    expect(rules.find((r) => r.id === 'mp-old')?.validTo).toBe('2026-05-31');
    const after = applyFeeRules(data, rules, method('MobilePay'));
    expect(after.orders[0]).toEqual(before.orders[0]); // 31. maj uændret
    expect(after.orders.map((o) => o.costs.paymentFee.ore)).toEqual([1_600, 1_900, 1_900]);
    expect(before.orders.map((o) => o.costs.paymentFee.ore)).toEqual([1_600, 1_600, 1_600]);
  });

  it('en ny regel med samme startdato erstatter den gamle; andre metoder røres ikke', () => {
    const kort = mobilepay({ id: 'k', method: 'Kort', validFrom: '2025-01-01' });
    const same = mobilepay({ id: 'mp-new', validFrom: '2025-01-01', basisPoints: 200 });
    const { rules, replaced, closed } = supersede([old, kort], same);
    expect(replaced).toEqual(['mp-old']);
    expect(closed).toEqual([]);
    expect(rules.map((r) => r.id).sort()).toEqual(['k', 'mp-new']);
  });

  it('redigering af en regel (samme id) skaber ikke dubletter', () => {
    const edited = { ...old, basisPoints: 170 };
    const { rules } = supersede([old], edited);
    expect(rules).toEqual([edited]);
  });
});

describe('kontrol af regler', () => {
  it('afviser forkerte tal og datoer', () => {
    expect(validateFeeRule(mobilepay())).toEqual([]);
    expect(validateFeeRule(mobilepay({ basisPoints: 10_001 })).map((p) => p.field)).toEqual(['basisPoints']);
    expect(validateFeeRule(mobilepay({ validFrom: '2026-02-30' })).map((p) => p.field)).toEqual(['validFrom']);
    expect(validateFeeRule(mobilepay({ validTo: '2025-12-31' })).map((p) => p.field)).toEqual(['validTo']);
    expect(validateFeeRule(mobilepay({ method: ' ' })).map((p) => p.field)).toEqual(['method']);
    expect(validateFeeRule(mobilepay({ fixedOre: -1 })).map((p) => p.field)).toEqual(['fixedOre']);
  });
});

describe('øvrige regler med gyldighed', () => {
  const version = (validFrom: string, packagingOre: number, fixedMonthlyOre?: number): RuleVersion => ({
    validFrom, rules: { packagingOre, ...(fixedMonthlyOre === undefined ? {} : { fixedMonthlyOre }), shipping: {} },
  });
  const bare = (id: string, date: string): Order => {
    const o = order(id, date);
    return { ...o, costs: { ...o.costs, packaging: { ore: null, source: 'Import (CSV)' } } };
  };
  const facts = () => ({ method: null, carrier: null });

  it('hver ordre får den version, der gjaldt på dens dato; før første version er ukendt', () => {
    const versions = [version('2026-01-01', 500), version('2026-06-01', 700)];
    const out = applyRuleVersions(dataset(bare('a', '2025-12-31'), bare('b', '2026-05-31'), bare('c', '2026-06-01')), versions, facts, { from: '2026-01-01', to: '2026-12-31' });
    expect(out.orders.map((o) => o.costs.packaging.ore)).toEqual([null, 500, 700]);
  });

  it('kendte værdier overskrives aldrig', () => {
    const out = applyRuleVersions(dataset(order('a', '2026-02-01')), [version('2026-01-01', 999)], facts, { from: '2026-01-01', to: '2026-12-31' });
    expect(out.orders[0]!.costs.packaging).toEqual({ ore: 500, source: 'Import (CSV)' });
  });

  it('faste udgifter pr. måned følger versionernes perioder og summerer til månedsbeløbet', () => {
    const versions = [version('2026-01-01', 500, 3_100_00), version('2026-02-01', 500, 2_800_00)];
    const out = applyRuleVersions(dataset(), versions, facts, { from: '2026-01-01', to: '2026-02-28' });
    const sum = (prefix: string) => out.fixedCosts.filter((f) => f.date.startsWith(prefix)).reduce((a, f) => a + f.ore, 0);
    expect(sum('2026-01')).toBe(3_100_00);
    expect(sum('2026-02')).toBe(2_800_00);
  });
});
