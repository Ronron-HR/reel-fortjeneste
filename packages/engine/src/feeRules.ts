/**
 * Betalingsgebyrregler med gyldighed og valgfrit beregningsgrundlag, og versionerede øvrige omkostningsregler.
 *
 * Rækkefølgen pr. ordre er: faktisk gebyr (Shopify/import) går altid forud; ellers den regel for ordrens betalingsmetode,
 * der gælder på ordrens dato; ellers ukendt (null, aldrig 0). En regel overskriver aldrig en kendt værdi, og en ændring af en
 * regel afslutter den gamle dagen før den nye gælder fra, så ordrer før den dato regnes som før.
 * Satser står aldrig i motoren: de kommer fra den, der bruger den.
 */
import { applyToOrder, fixedFromRules, type CostRules, type OrderFacts } from './rules.ts';
import { vatOnSale, type Ore } from './money.ts';
import type { Dataset, IsoDate, Order } from './types.ts';
import type { Range } from './report.ts';

export interface PaymentFeeRule {
  id: string;
  /** Betalingsmetode som butikken kender den: MobilePay, Shopify Payments, Stripe, PayPal, Klarna, Kort, andet. */
  method: string;
  /** Hundrededele af en procent: 160 = 1,60 %. */
  basisPoints: number;
  /** Fast beløb pr. transaktion. */
  fixedOre: Ore;
  /** Yderligere tillæg pr. ordre (fx valutaomkostning). */
  extraOre: Ore;
  /** Beregnes procenten af beløbet inkl. moms (true) eller ekskl. moms (false)? */
  includeVat: boolean;
  /** Indgår kundens betalte fragt i grundlaget? */
  includeShipping: boolean;
  /** Er grundlaget bekræftet af butiksejeren/udbyderens aftale? Ellers er resultatet et skøn. */
  basisConfirmed: boolean;
  currency: string;
  validFrom: IsoDate;
  /** null = gælder til den afløses. */
  validTo: IsoDate | null;
}

/** Beløbet, procenten regnes af: kundens betaling for varer (og evt. fragt), inkl. eller ekskl. moms. */
export function feeBase(order: Order, rule: Pick<PaymentFeeRule, 'includeVat' | 'includeShipping'>): Ore {
  const goodsGross = order.lines.reduce((a, l) => a + l.listGross - l.discountGross, 0);
  const shippingGross = order.shippingCharge.status === 'charged' ? order.shippingCharge.gross : 0;
  const gross = goodsGross + (rule.includeShipping ? shippingGross : 0);
  return rule.includeVat ? gross : gross - vatOnSale(gross);
}

/** Procent af et grundlag, rundet til nærmeste øre, plus fast beløb og tillæg. Ren funktion til forhåndsvisning. */
export function feeOf(base: Ore, rule: Pick<PaymentFeeRule, 'basisPoints' | 'fixedOre' | 'extraOre'>): Ore {
  const scaled = base * rule.basisPoints + 5000;
  return (scaled - (scaled % 10_000)) / 10_000 + rule.fixedOre + rule.extraOre;
}

export const isActiveOn = (rule: Pick<PaymentFeeRule, 'validFrom' | 'validTo'>, date: IsoDate): boolean =>
  date >= rule.validFrom && (rule.validTo === null || date <= rule.validTo);

/** Reglen, der gælder for metoden på datoen. Ved overlap vinder den, der gælder fra senest. */
export function ruleOn(rules: readonly PaymentFeeRule[], method: string, date: IsoDate, currency = 'DKK'): PaymentFeeRule | null {
  const hits = rules.filter((r) => r.method === method && r.currency === currency && isActiveOn(r, date));
  return hits.sort((a, b) => b.validFrom.localeCompare(a.validFrom) || b.id.localeCompare(a.id))[0] ?? null;
}

export interface FeeEstimate {
  rule: PaymentFeeRule;
  ore: Ore;
}

/** Skønnet gebyr for en ordre, eller null, når metoden er ukendt, ingen regel gælder, eller fragtdata mangler og grundlaget kræver dem. */
export function estimateFee(order: Order, method: string | null, rules: readonly PaymentFeeRule[]): FeeEstimate | null {
  if (method === null) return null;
  const rule = ruleOn(rules, method, order.date);
  if (!rule) return null;
  // Mangler fragtdata, kendes det betalte beløb ikke, og så kan et grundlag med fragt ikke regnes.
  if (rule.includeShipping && order.shippingCharge.status === 'missing') return null;
  return { rule, ore: feeOf(feeBase(order, rule), rule) };
}

/** Udfylder kun ordrer, hvor gebyret er ukendt. Faktiske gebyrer røres aldrig, og intet trækkes to gange. */
export function applyFeeRules(data: Dataset, rules: readonly PaymentFeeRule[], methodOf: (order: Order) => string | null): Dataset {
  if (rules.length === 0) return data;
  return {
    ...data,
    orders: data.orders.map((order) => {
      if (order.costs.paymentFee.ore !== null) return order;
      const found = estimateFee(order, methodOf(order), rules);
      return found ? { ...order, costs: { ...order.costs, paymentFee: { ore: found.ore, source: 'Skøn: regel' } } } : order;
    }),
  };
}

/** Hvilken regel der gav ordrens gebyr, eller hvorfor der ingen er. Til forklaring i UI. */
export type FeeOrigin =
  | { kind: 'actual'; source: string }
  | { kind: 'rule'; rule: PaymentFeeRule }
  | { kind: 'unknown'; reason: 'no-method' | 'no-rule' | 'no-shipping-data' };

export function feeOrigin(order: Order, method: string | null, rules: readonly PaymentFeeRule[]): FeeOrigin {
  if (order.costs.paymentFee.ore !== null) return { kind: 'actual', source: order.costs.paymentFee.source };
  if (method === null) return { kind: 'unknown', reason: 'no-method' };
  const rule = ruleOn(rules, method, order.date);
  if (!rule) return { kind: 'unknown', reason: 'no-rule' };
  return estimateFee(order, method, rules) ? { kind: 'rule', rule } : { kind: 'unknown', reason: 'no-shipping-data' };
}

const dayBefore = (date: IsoDate): IsoDate => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export type RuleProblem = { field: 'basisPoints' | 'fixedOre' | 'extraOre' | 'validFrom' | 'validTo' | 'method' | 'currency'; message: string };

const isIso = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** Kontrol af én regel (ikke overlap). Tom liste = gyldig. */
export function validateFeeRule(rule: PaymentFeeRule): RuleProblem[] {
  const problems: RuleProblem[] = [];
  if (rule.method.trim() === '') problems.push({ field: 'method', message: 'Vælg eller skriv en betalingsmetode.' });
  if (rule.currency.trim() === '') problems.push({ field: 'currency', message: 'Vælg en valuta.' });
  if (!Number.isSafeInteger(rule.basisPoints) || rule.basisPoints < 0 || rule.basisPoints > 10_000) problems.push({ field: 'basisPoints', message: 'Procenten skal være mellem 0 og 100.' });
  for (const field of ['fixedOre', 'extraOre'] as const) {
    if (!Number.isSafeInteger(rule[field]) || rule[field] < 0 || rule[field] > 100_000_000) problems.push({ field, message: 'Beløbet skal være 0 kr. eller mere.' });
  }
  if (!isIso(rule.validFrom)) problems.push({ field: 'validFrom', message: 'Skriv en gyldig startdato.' });
  if (rule.validTo !== null && !isIso(rule.validTo)) problems.push({ field: 'validTo', message: 'Skriv en gyldig slutdato.' });
  if (rule.validTo !== null && isIso(rule.validFrom) && isIso(rule.validTo) && rule.validTo < rule.validFrom) problems.push({ field: 'validTo', message: 'Slutdatoen må ikke ligge før startdatoen.' });
  return problems;
}

export interface Superseded {
  rules: PaymentFeeRule[];
  /** Regler, der blev afsluttet dagen før den nye regel gælder. */
  closed: string[];
  /** Regler, der lå helt efter den nye regels start og blev erstattet. */
  replaced: string[];
}

/**
 * Indsætter en regel. Gælder en anden regel for samme metode og valuta på den nye startdato, afsluttes den dagen før,
 * så ingen ordre før startdatoen ændres. Regler, der først starter på eller efter den nye startdato og ligger inde i den nye
 * regels periode, erstattes (samme dag) eller beholdes (senere start, når den nye regel har slutdato).
 */
export function supersede(existing: readonly PaymentFeeRule[], next: PaymentFeeRule): Superseded {
  const closed: string[] = [];
  const replaced: string[] = [];
  const kept: PaymentFeeRule[] = [];
  for (const rule of existing) {
    if (rule.method !== next.method || rule.currency !== next.currency || rule.id === next.id) {
      if (rule.id !== next.id) kept.push(rule);
      continue;
    }
    const overlaps = rule.validFrom <= (next.validTo ?? '9999-12-31') && (rule.validTo ?? '9999-12-31') >= next.validFrom;
    if (!overlaps) { kept.push(rule); continue; }
    if (rule.validFrom < next.validFrom) {
      closed.push(rule.id);
      kept.push({ ...rule, validTo: dayBefore(next.validFrom) });
    } else if (next.validTo === null || rule.validFrom <= next.validTo) {
      replaced.push(rule.id);
    } else kept.push(rule);
  }
  return { rules: [...kept, next].sort((a, b) => a.method.localeCompare(b.method, 'da') || a.validFrom.localeCompare(b.validFrom)), closed, replaced };
}

// ---------------------------------------------------------------------------------------------------------------
// Øvrige regler (fragt, emballage, pluk/pak, faste udgifter) med gyldighed.

export interface RuleVersion {
  validFrom: IsoDate;
  rules: Omit<CostRules, 'fees'>;
}

/** Versionen, der gælder på datoen: den seneste med validFrom <= datoen. null, hvis datoen ligger før den første. */
export function versionOn(versions: readonly RuleVersion[], date: IsoDate): RuleVersion | null {
  let found: RuleVersion | null = null;
  for (const v of versions) if (v.validFrom <= date && (!found || v.validFrom > found.validFrom)) found = v;
  return found;
}

/** Hver ordre får skønnene fra den version, der gjaldt på dens dato. Faste udgifter pr. måned følger versionernes perioder. */
export function applyRuleVersions(data: Dataset, versions: readonly RuleVersion[], facts: (order: Order) => OrderFacts, period: Range): Dataset {
  if (versions.length === 0) return data;
  const sorted = [...versions].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  const orders = data.orders.map((order) => {
    const version = versionOn(sorted, order.date);
    return version ? applyToOrder(order, { ...version.rules, fees: {} }, facts(order)) : order;
  });
  const fixed = sorted.flatMap((version, i) => {
    const next = sorted[i + 1];
    const from = version.validFrom > period.from ? version.validFrom : period.from;
    const toRaw = next ? dayBefore(next.validFrom) : period.to;
    const to = toRaw < period.to ? toRaw : period.to;
    return from <= to ? fixedFromRules({ ...version.rules, fees: {} }, { from, to }, data.fixedCosts) : [];
  });
  return { ...data, orders, fixedCosts: [...data.fixedCosts, ...fixed].sort((a, b) => a.date.localeCompare(b.date)) };
}

/** Antal ordrer en regelændring fra en dato kan påvirke: ordrer fra datoen, hvor omkostningen er ukendt (faktiske værdier røres aldrig). */
export function affectedOrders(data: Dataset, from: IsoDate, to: IsoDate | null, applies: (order: Order) => boolean): { affected: number; untouched: number } {
  let affected = 0;
  let untouched = 0;
  for (const order of data.orders) {
    const inside = order.date >= from && (to === null || order.date <= to);
    if (!inside) { untouched++; continue; }
    if (applies(order)) affected++; else untouched++;
  }
  return { affected, untouched };
}

/** Til forhåndsvisning: "1,6 % af 1.000 kr. = 16 kr." for et givet grundlag. */
export function previewFee(base: Ore, rule: Pick<PaymentFeeRule, 'basisPoints' | 'fixedOre' | 'extraOre'>): { percentPart: Ore; fixedOre: Ore; extraOre: Ore; total: Ore } {
  const total = feeOf(base, rule);
  return { percentPart: total - rule.fixedOre - rule.extraOre, fixedOre: rule.fixedOre, extraOre: rule.extraOre, total };
}

