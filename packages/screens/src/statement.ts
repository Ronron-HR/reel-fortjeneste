/**
 * Bundlinjen: Resultat før skat som en opstilling med konkrete beløb. Beløbene er motorens egne (rapportens totaler);
 * her regnes intet om. Opstillingen deler kun tallene i poster og siger, om hver post hviler på faktiske, skønnede eller
 * manuelle tal, og hvad der mangler. Returer og refusioner er allerede trukket fra i omsætningen og står derfor som en
 * oplysning uden fradrag, så intet trækkes to gange. Summen er altid periodens Resultat før skat (periodProfit).
 */
import { isEstimate, type Dataset, type Known, type Ore, type PeriodReport, type Source } from '@reel/engine';
import { periodProfit } from './bridge.ts';
import { trust } from './trust.ts';

/** Hvad et beløb bygger på: faktisk, skønnet (regel eller nuværende kostpris), manuelt (rettet af dig) eller mangler. */
export type Basis = 'actual' | 'estimated' | 'manual' | 'missing';
export const BASIS_TEXT: Record<Basis, string> = { actual: 'Faktisk', estimated: 'Estimeret', manual: 'Manuel', missing: 'Mangler' };
export type BasisCount = Record<Basis, number>;

export type StatementKey = 'sales' | 'heldOut' | 'cogs' | 'shipping' | 'packaging' | 'paymentFee' | 'ads' | 'refunds' | 'fixed';

export interface StatementLine {
  key: StatementKey;
  label: string;
  /** Med fortegn: plus er omsætning, minus er et fradrag. 0 for oplysningslinjer (refusioner). */
  ore: Ore;
  /** Oplysningslinje: vises, men indgår ikke i summen. */
  memo: boolean;
  /** Antal beløb bag linjen, fordelt efter grundlag. */
  basis: BasisCount;
  /** Hvad der mangler, i klar tekst (tom: intet). */
  missing: string[];
  /** Én sætning om, hvad linjen er. */
  about: string;
  /** Hvor man kan se eller rette det. */
  links: { href: string; text: string }[];
}

export interface Statement {
  lines: StatementLine[];
  /** Summen af linjerne = periodens Resultat før skat. */
  result: Ore;
  /** Foreløbigt, når omkostninger mangler eller salg er holdt ude. */
  preliminary: boolean;
  /** Hvorfor resultatet er foreløbigt (tom ellers). */
  reasons: string[];
}

const empty = (): BasisCount => ({ actual: 0, estimated: 0, manual: 0, missing: 0 });

const basisOf = (source: Source): Basis => (source === 'Simuleret' ? 'manual' : isEstimate({ ore: 0, source }) ? 'estimated' : 'actual');
function count(into: BasisCount, value: Known): void {
  into[value.ore === null ? 'missing' : basisOf(value.source)] += 1;
}
const plural = (n: number, one: string, many: string): string => `${n.toLocaleString('da-DK')} ${n === 1 ? one : many}`;

type Cost = 'cogs' | 'shipping' | 'packaging' | 'paymentFee';

export function statementOf(report: PeriodReport, data: Pick<Dataset, 'adSpend' | 'fixedCosts'>): Statement {
  const t = report.totals;
  const sold = report.orders.filter((o) => o.hasSale);
  const basis: Record<StatementKey, BasisCount> = {
    sales: empty(), heldOut: empty(), cogs: empty(), shipping: empty(), packaging: empty(), paymentFee: empty(), ads: empty(), refunds: empty(), fixed: empty(),
  };
  const lacking: Record<Cost, number> = { cogs: 0, shipping: 0, packaging: 0, paymentFee: 0 };
  for (const { result } of sold) {
    const { order } = result;
    basis.sales[basisOf(order.source)] += 1;
    for (const line of order.lines) {
      count(basis.cogs, line.unitCost);
      if (line.unitCost.ore === null) lacking.cogs += 1;
    }
    for (const key of ['shipping', 'packaging', 'paymentFee'] as const) {
      count(basis[key], order.costs[key]);
      if (order.costs[key].ore === null) lacking[key] += 1;
    }
    // Pluk/pak hører til posten Emballage og pluk/pak.
    count(basis.packaging, order.costs.pickPack);
    if (order.costs.pickPack.ore === null) lacking.packaging += 1;
  }
  const inside = (date: string) => date >= report.from && date <= report.to;
  for (const ad of data.adSpend) if (inside(ad.date)) basis.ads[basisOf(ad.source)] += 1;
  for (const fixed of data.fixedCosts) if (inside(fixed.date)) basis.fixed[basisOf(fixed.source)] += 1;
  basis.refunds.actual = report.orders.reduce((a, o) => a + o.refundsInPeriod, 0);

  const lack = (n: number, one: string, many: string, rest: string): string[] => (n > 0 ? [`${plural(n, one, many)} ${rest}`] : []);
  const rows: [StatementKey, string, Ore, boolean, string[], string, { href: string; text: string }[]][] = [
    ['sales', 'Omsætning ekskl. moms', t.net, false, [], 'Det kunderne betalte, uden moms og efter rabat og refusioner.', [{ href: '#/ordrer', text: 'Se ordrerne' }]],
    ['cogs', 'Vareforbrug', -t.cogs, false, lack(lacking.cogs, 'varelinje', 'varelinjer', 'uden kostpris'),
      'Kostprisen på de solgte varer, som den var på købsdagen.', [{ href: '#/omkostninger', text: 'Se og ret kostpriser' }, { href: '#/produkter', text: 'Se produkterne' }]],
    ['shipping', 'Fragt', -t.shipping, false, lack(lacking.shipping, 'ordre', 'ordrer', 'uden fragtomkostning'),
      'Butikkens fragtomkostning, også returfragt. Ikke det, kunden betalte.', [{ href: '#/omkostninger', text: 'Se og ret fragt' }, { href: '#/ordrer', text: 'Se ordrerne' }]],
    ['packaging', 'Emballage og pluk/pak', -(t.packaging + t.pickPack), false, lack(lacking.packaging, 'ordre', 'ordrer', 'uden emballage eller pluk/pak'),
      'Emballage og arbejdet med at pakke ordrerne.', [{ href: '#/omkostninger', text: 'Se og ret emballage' }]],
    ['paymentFee', 'Betalingsgebyrer', -t.paymentFee, false, lack(lacking.paymentFee, 'ordre', 'ordrer', 'uden betalingsgebyr'),
      'Gebyrerne til betalingsudbyderne.', [{ href: '#/indstillinger?sektion=regler', text: 'Se gebyrreglerne' }, { href: '#/omkostninger', text: 'Se omkostninger' }]],
    ['ads', 'Annoncer', -report.adsTotal, false, [], 'Annonceudgifter, alle kanaler. Trækkes kun her.', [{ href: '#/meta', text: 'Se annoncerne' }]],
    ['refunds', 'Returer og refusioner (oplysning)', 0, true, [], `Refunderet ${(t.refundGross / 100).toLocaleString('da-DK', { maximumFractionDigits: 0 })} kr. inkl. moms er allerede trukket fra i omsætningen, og returfragt står under Fragt. Trækkes ikke en gang til.`,
      [{ href: '#/ordrer', text: 'Se ordrerne' }]],
    ['fixed', 'Faste og øvrige udgifter', -report.fixed, false, [], 'Registrerede faste udgifter i perioden. Udgifter, du ikke har registreret, er ikke med.', [{ href: '#/omkostninger', text: 'Se faste udgifter' }]],
  ];
  const lines: StatementLine[] = rows.map(([key, label, ore, memo, missing, about, links]) => ({ key, label, ore, memo, basis: basis[key], missing, about, links }));
  if (t.heldOut > 0) {
    lines.splice(lines.length - 1, 0, {
      key: 'heldOut', label: 'Salg uden kendt omkostning (holdt ude)', ore: -t.heldOut, memo: false, basis: empty(),
      missing: ['Salg på linjer, hvor en omkostning mangler, tælles ikke som resultat, før prisen er skrevet'],
      about: 'Omsætning på ordrer, hvor en omkostning mangler. Holdt ude, så ukendt aldrig regnes som 0 kr.', links: [{ href: '#/omkostninger', text: 'Udfyld manglende kostpriser' }],
    });
  }
  const result = lines.reduce((a, l) => a + l.ore, 0);
  const quality = trust(report);
  return { lines, result, preliminary: quality.level === 'preliminary', reasons: quality.level === 'preliminary' ? [quality.detail] : [] };
}

/** Skal være lig motorens tal; bruges af test og af visningen som kontrol. */
export const statementMatchesEngine = (statement: Statement, report: PeriodReport): boolean => statement.result === periodProfit(report);
