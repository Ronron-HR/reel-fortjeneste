/**
 * "Hvad ændrede sig?": forskellen i fortjeneste mellem to perioder delt på de poster, den består af.
 * Trinene summerer altid til forskellen, til øre.
 */
import { formatKr, type Ore, type PeriodReport } from '@reel/engine';

/** Resultat før skat = omsætning ekskl. moms − vare og ordreomkostninger − annoncer − faste udgifter − salg holdt ude. */
export const periodProfit = (report: PeriodReport): Ore =>
  report.totals.net - report.totals.variable - report.adsTotal - report.fixed - report.totals.heldOut;

export type BridgeKey = 'sales' | 'cogs' | 'shipping' | 'fees' | 'ads' | 'fixed' | 'heldOut';

export interface BridgeStep {
  key: BridgeKey;
  /** Hvad der skete, fx "Mindre salg" eller "Lavere annonceudgift". */
  label: string;
  /** Virkningen på fortjenesten: plus er bedre, minus er værre. */
  effect: Ore;
}

const PARTS: [BridgeKey, (r: PeriodReport) => Ore, 1 | -1, string, string][] = [
  // [nøgle, beløb, fortegn i fortjenesten, tekst når beløbet er steget, tekst når det er faldet]
  ['sales', (r) => r.totals.net, 1, 'Mere omsætning ekskl. moms', 'Mindre omsætning ekskl. moms'],
  ['cogs', (r) => r.totals.cogs, -1, 'Højere varekøb', 'Lavere varekøb'],
  ['shipping', (r) => r.totals.shipping, -1, 'Dyrere fragt', 'Billigere fragt'],
  ['fees', (r) => r.totals.paymentFee + r.totals.packaging + r.totals.pickPack, -1,
    'Højere gebyrer og pakning', 'Lavere gebyrer og pakning'],
  ['ads', (r) => r.adsTotal, -1, 'Højere annonceudgift', 'Lavere annonceudgift'],
  ['fixed', (r) => r.fixed, -1, 'Højere faste udgifter', 'Lavere faste udgifter'],
  ['heldOut', (r) => r.totals.heldOut, -1, 'Mere salg uden kendt omkostning', 'Mindre salg uden kendt omkostning'],
];

/** Fra periode `before` til `after`. Poster uden ændring udelades. */
export function profitBridge(after: PeriodReport, before: PeriodReport): BridgeStep[] {
  return PARTS.flatMap(([key, amount, sign, up, down]) => {
    const change = amount(after) - amount(before);
    return change === 0 ? [] : [{ key, label: change > 0 ? up : down, effect: sign * change }];
  });
}

export const signedKr = (ore: Ore): string => `${ore > 0 ? '+' : ''}${formatKr(ore)}`;

/** Én sætning: hvor meget fortjenesten flyttede sig, og hvad der bidrog mest i samme retning. */
export function changeSentence(after: PeriodReport, before: PeriodReport, against: string): string {
  const difference = periodProfit(after) - periodProfit(before);
  if (difference === 0) return `Fortjenesten er den samme som ${against}.`;
  const largest = profitBridge(after, before)
    .filter((step) => Math.sign(step.effect) === Math.sign(difference))
    .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))[0];
  const first = `Fortjenesten er ${formatKr(Math.abs(difference))} ${difference > 0 ? 'højere' : 'lavere'} end ${against}.`;
  if (!largest) return first;
  return `${first} Største bidrag: ${largest.label.toLowerCase()} (${signedKr(largest.effect)}).`;
}
