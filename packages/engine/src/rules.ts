/**
 * Omkostningsregler. Rækkefølgen pr. beløb er: faktisk (API eller import), ellers skøn (regel),
 * ellers mangler. En regel udfylder kun det, der er ukendt, og overskriver aldrig en værdi.
 */
import { saleRevenue } from './calc.ts';
import type { Range } from './report.ts';
import { allocate, formatKr, parseKr, type Ore } from './money.ts';
import { COST_KEYS, type CostKey, type Dataset, type FixedCost, type IsoDate, type Order } from './types.ts';

export const PAYMENT_METHODS = ['Kort', 'MobilePay', 'Klarna', 'Andet'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const CARRIERS = ['GLS', 'PostNord', 'DAO'] as const;
export type Carrier = (typeof CARRIERS)[number];
/** S = én vare, M = flere varer. */
export const PARCELS = ['S', 'M'] as const;
export type Parcel = (typeof PARCELS)[number];

export interface FeeRule {
  /** Hundrededele af en procent: 140 = 1,40 %. */
  basisPoints: number;
  fixedOre: Ore;
}

/** Alle beløb ekskl. moms. Et udeladt felt er "ingen regel". */
export interface CostRules {
  packagingOre?: Ore;
  pickPackOrderOre?: Ore;
  pickPackItemOre?: Ore;
  fees: Partial<Record<PaymentMethod, FeeRule>>;
  shipping: Partial<Record<Carrier, Partial<Record<Parcel, Ore>>>>;
  fixedMonthlyOre?: Ore;
}

export const noRules = (): CostRules => ({ fees: {}, shipping: {} });

/** Det, reglerne skal vide om en ordre. null = ukendt, så der er ingen regel at bruge. */
export interface OrderFacts {
  method: PaymentMethod | null;
  carrier: Carrier | null;
}

export const unitsOf = (order: Order): number => order.lines.reduce((a, l) => a + l.quantity, 0);
export const parcelOf = (order: Order): Parcel => (unitsOf(order) > 1 ? 'M' : 'S');

/** Gebyr af det, kunden betalte, rundet til nærmeste øre. */
export function ruleFee(paidGross: Ore, rule: FeeRule): Ore {
  const scaled = paidGross * rule.basisPoints + 5000;
  return (scaled - (scaled % 10_000)) / 10_000 + rule.fixedOre;
}

function estimate(key: CostKey, order: Order, rules: CostRules, facts: OrderFacts): Ore | undefined {
  if (key === 'packaging') return rules.packagingOre;
  if (key === 'pickPack') {
    if (rules.pickPackOrderOre === undefined && rules.pickPackItemOre === undefined) return undefined;
    return (rules.pickPackOrderOre ?? 0) + (rules.pickPackItemOre ?? 0) * unitsOf(order);
  }
  if (key === 'shipping') return facts.carrier ? rules.shipping[facts.carrier]?.[parcelOf(order)] : undefined;
  const rule = facts.method ? rules.fees[facts.method] : undefined;
  // Uden fragtdata kendes det betalte beløb ikke, og så kan gebyret heller ikke skønnes.
  return rule && order.shippingCharge.status !== 'missing' ? ruleFee(saleRevenue(order).paidGross, rule) : undefined;
}

export function applyToOrder(order: Order, rules: CostRules, facts: OrderFacts): Order {
  const costs = { ...order.costs };
  for (const key of COST_KEYS) {
    if (costs[key].ore !== null) continue;
    const ore = estimate(key, order, rules, facts);
    if (ore !== undefined) costs[key] = { ore, source: 'Skøn: regel' };
  }
  return { ...order, costs };
}

const daysInMonth = (date: IsoDate): number =>
  new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();

/**
 * Månedens faste udgift fordelt på dagene i perioden. Bruges kun for måneder uden en faktisk fast
 * udgift. Overskydende øre lægges på månedens første dage.
 */
export function fixedFromRules(rules: CostRules, period: Range, actual: readonly FixedCost[] = []): FixedCost[] {
  const monthly = rules.fixedMonthlyOre;
  if (monthly === undefined) return [];
  const covered = new Set(actual.map((f) => f.date.slice(0, 7)));
  const result: FixedCost[] = [];
  const day = new Date(`${period.from}T00:00:00Z`);
  for (let date = period.from; date <= period.to; date = day.toISOString().slice(0, 10)) {
    if (!covered.has(date.slice(0, 7))) {
      const ore = allocate(monthly, Array<number>(daysInMonth(date)).fill(1))[Number(date.slice(8)) - 1]!;
      result.push({ id: `regel-${date}`, date, label: 'Faste udgifter (regel)', ore, source: 'Skøn: regel' });
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return result;
}

export function applyRules(data: Dataset, rules: CostRules, facts: (order: Order) => OrderFacts, period: Range): Dataset {
  return {
    ...data,
    orders: data.orders.map((order) => applyToOrder(order, rules, facts(order))),
    fixedCosts: [...data.fixedCosts, ...fixedFromRules(rules, period, data.fixedCosts)]
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/** Felterne på siden Indstillinger, ens i demo og app. */
export interface RuleField {
  key: string;
  group: 'Emballage og pluk/pak' | 'Betalingsgebyr pr. metode' | 'Fragt pr. fragtfirma og pakke' | 'Faste udgifter';
  label: string;
  unit: 'kr.' | '%';
}

export const RULE_FIELDS: readonly RuleField[] = [
  { key: 'packaging', group: 'Emballage og pluk/pak', label: 'Emballage pr. ordre', unit: 'kr.' },
  { key: 'pickPackOrder', group: 'Emballage og pluk/pak', label: 'Pluk/pak pr. ordre', unit: 'kr.' },
  { key: 'pickPackItem', group: 'Emballage og pluk/pak', label: 'Pluk/pak pr. vare', unit: 'kr.' },
  ...PAYMENT_METHODS.flatMap((method): RuleField[] => [
    { key: `fee.${method}.percent`, group: 'Betalingsgebyr pr. metode', label: `${method}: procent`, unit: '%' },
    { key: `fee.${method}.fixed`, group: 'Betalingsgebyr pr. metode', label: `${method}: fast beløb`, unit: 'kr.' },
  ]),
  ...CARRIERS.flatMap((carrier) => PARCELS.map((parcel): RuleField => ({
    key: `ship.${carrier}.${parcel}`, group: 'Fragt pr. fragtfirma og pakke',
    label: `${carrier}, ${parcel === 'S' ? 'lille pakke (1 vare)' : 'større pakke (2+ varer)'}`, unit: 'kr.',
  }))),
  { key: 'fixedMonthly', group: 'Faste udgifter', label: 'Faste udgifter pr. måned', unit: 'kr.' },
];

export type RuleValues = Record<string, string>;

/** "1.234,50 kr." → "1234,50", så tallet kan rettes i et felt. */
const plain = (ore: Ore | undefined): string => (ore === undefined ? '' : formatKr(ore).replace(/ kr\.|\./g, ''));

export function rulesToValues(rules: CostRules): RuleValues {
  const values: RuleValues = {
    packaging: plain(rules.packagingOre),
    pickPackOrder: plain(rules.pickPackOrderOre),
    pickPackItem: plain(rules.pickPackItemOre),
    fixedMonthly: plain(rules.fixedMonthlyOre),
  };
  for (const method of PAYMENT_METHODS) {
    values[`fee.${method}.percent`] = plain(rules.fees[method]?.basisPoints);
    values[`fee.${method}.fixed`] = plain(rules.fees[method]?.fixedOre);
  }
  for (const carrier of CARRIERS) {
    for (const parcel of PARCELS) values[`ship.${carrier}.${parcel}`] = plain(rules.shipping[carrier]?.[parcel]);
  }
  return values;
}

/** Tomt felt = ingen regel. Én fejl, og ingen regler gemmes. */
export function rulesFromValues(values: Readonly<RuleValues>): { ok: true; rules: CostRules } | { ok: false; errors: string[] } {
  const parsed = new Map<string, Ore>();
  const errors: string[] = [];
  for (const field of RULE_FIELDS) {
    const text = (values[field.key] ?? '').trim();
    if (text === '') continue;
    const value = parseKr(field.unit === '%' ? text.replace(/\s*%$/, '') : text);
    if (value === null || (field.unit === '%' && value > 10_000)) {
      errors.push(`${field.label}: skriv et tal som ${field.unit === '%' ? '1,40' : '12,50'}.`);
    } else parsed.set(field.key, value);
  }
  if (errors.length > 0) return { ok: false, errors };

  const rules = noRules();
  const single = [
    ['packaging', 'packagingOre'], ['pickPackOrder', 'pickPackOrderOre'],
    ['pickPackItem', 'pickPackItemOre'], ['fixedMonthly', 'fixedMonthlyOre'],
  ] as const;
  for (const [key, target] of single) {
    const value = parsed.get(key);
    if (value !== undefined) rules[target] = value;
  }
  for (const method of PAYMENT_METHODS) {
    const percent = parsed.get(`fee.${method}.percent`);
    const fixed = parsed.get(`fee.${method}.fixed`);
    // Er kun det ene felt udfyldt, er det andet 0.
    if (percent !== undefined || fixed !== undefined) rules.fees[method] = { basisPoints: percent ?? 0, fixedOre: fixed ?? 0 };
  }
  for (const carrier of CARRIERS) {
    for (const parcel of PARCELS) {
      const value = parsed.get(`ship.${carrier}.${parcel}`);
      if (value !== undefined) (rules.shipping[carrier] ??= {})[parcel] = value;
    }
  }
  return { ok: true, rules };
}
