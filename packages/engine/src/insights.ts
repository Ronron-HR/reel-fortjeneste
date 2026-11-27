/** Nøgletal med en færdig sætning, der også passer, når tallene er 0 eller negative. */
import { formatKr, type Ore } from './money.ts';
import type { PeriodReport } from './report.ts';

export interface AdEfficiency {
  /** Salg uden moms i perioden. */
  sales: Ore;
  /** Al annonceudgift i perioden, også på dage uden salg. */
  ads: Ore;
  /** Bidrag før annoncer og faste udgifter. */
  contribution: Ore;
  /** Salg pr. annoncekrone i øre (520 = 5,20 kr.). null uden annonceudgift eller salg. */
  mer: number | null;
  /** MER, hvor bidraget lige dækker annoncerne. null, når salg eller bidrag ikke er positivt. */
  breakEven: number | null;
  text: string;
  verdict: 'over' | 'under' | 'even' | 'unknown';
}

const ratio = (a: Ore, b: Ore): number => Math.round((a * 100) / b);

export function adEfficiency(report: Pick<PeriodReport, 'totals' | 'adsTotal'>): AdEfficiency {
  const sales = report.totals.net;
  const ads = report.adsTotal;
  const contribution = report.totals.before;
  const base = { sales, ads, contribution };
  if (sales <= 0) {
    return {
      ...base, mer: null, breakEven: null, verdict: 'unknown',
      text: `Der er intet salg uden moms i perioden${ads > 0 ? `, men ${formatKr(ads)} i annonceudgift` : ''}. Annoncernes effekt kan ikke måles.`,
    };
  }
  const mer = ads > 0 ? ratio(sales, ads) : null;
  const gives = mer === null ? null : `Dine annoncer giver ${formatKr(mer)} i salg pr. krone.`;
  // Salg uden kendte omkostninger giver intet bidrag. Kan det alene vende konklusionen, siges der ingenting.
  const { heldOut } = report.totals;
  if (heldOut > 0 && contribution <= ads && contribution + heldOut > ads) {
    const open = `Hvor grænsen går, kan ikke afgøres, fordi salg for ${formatKr(heldOut)} mangler omkostninger.`;
    return { ...base, mer, breakEven: null, verdict: 'unknown', text: `${gives ?? 'Ingen annonceudgift i perioden.'} ${open}` };
  }
  const breakEven = contribution > 0 ? ratio(sales, contribution) : null;
  if (breakEven === null) {
    const none = 'Salget giver intet bidrag før annoncer, så annoncer kan ikke tjene sig hjem på disse tal.';
    return { ...base, mer, breakEven, verdict: ads > 0 ? 'under' : 'unknown', text: gives ? `${gives} ${none}` : `Ingen annonceudgift i perioden. ${none}` };
  }
  if (mer === null) {
    return {
      ...base, mer, breakEven, verdict: 'unknown',
      text: `Ingen annonceudgift i perioden. Med annoncer skulle hver krone give mindst ${formatKr(breakEven)} i salg for ikke at tabe penge.`,
    };
  }
  const verdict = contribution > ads ? 'over' : contribution < ads ? 'under' : 'even';
  return { ...base, mer, breakEven, verdict, text: `${gives} Under ${formatKr(breakEven)} taber du penge på annoncerne.` };
}

export interface FeeEntry {
  method: string;
  fee: Ore;
}

/** Forskel i gennemsnitligt gebyr pr. ordre mellem to metoder, som én sætning. */
export function feeComparison(entries: readonly FeeEntry[], method = 'MobilePay', reference = 'Kort') {
  const of = (name: string) => entries.filter((e) => e.method === name);
  const [a, b] = [of(method), of(reference)];
  const refName = reference === 'Kort' ? 'kort' : reference;
  if (a.length === 0 || b.length === 0) {
    const missing = [...(a.length === 0 ? [method] : []), ...(b.length === 0 ? [refName] : [])].join(' og ');
    return { count: a.length, referenceCount: b.length, difference: null, text: `Der er ingen ordrer betalt med ${missing} med kendt gebyr i perioden.` };
  }
  const total = (list: readonly FeeEntry[]) => list.reduce((sum, e) => sum + e.fee, 0);
  // Fælles nævner, så forskellen kun rundes én gang.
  const difference = Math.round((total(a) * b.length - total(b) * a.length) / (a.length * b.length)) || 0;
  const text = difference === 0
    ? `${method} og ${refName} koster dig i gennemsnit det samme pr. ordre.`
    : `${method} koster dig ${formatKr(Math.abs(difference))} ${difference > 0 ? 'mere' : 'mindre'} pr. ordre end ${refName}.`;
  return { count: a.length, referenceCount: b.length, difference, text };
}
