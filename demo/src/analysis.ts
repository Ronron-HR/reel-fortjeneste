/**
 * Hvorfor en ordre gav tab, og hvad ejeren kan gøre. Rene funktioner oven på motorens resultater:
 * ingen beløb ændres, de grupperes og forklares kun.
 */
import { formatKr, sumTotals, type Ore, type OrderEvent, type OrderResult } from '@reel/engine';

export type Cause = 'smaa' | 'refusion' | 'annoncer';

export interface CauseParts {
  cause: Cause;
  /** Det, refusionerne trak fra resultatet (inkl. returfragt og tilbageført kostpris). */
  refund: Ore;
  /** Annonceudgiften på ordren. */
  ads: Ore;
  /** Fragt, betalingsgebyr, emballage og pluk/pak ved salget. */
  costs: Ore;
}

const after = (events: readonly OrderEvent[]) => events.reduce((a, e) => a + e.totals.after, 0);

/** Den post, der flyttede mest: refusion, annoncer eller ordrens egne omkostninger (i den rækkefølge ved lighed). */
export function lossCause(events: readonly OrderEvent[]): CauseParts {
  const sale = sumTotals(events.filter((e) => e.kind === 'sale').map((e) => e.totals));
  const refund = 0 - after(events.filter((e) => e.kind === 'refund'));
  const ads = sale.ads;
  const costs = sale.shipping + sale.paymentFee + sale.packaging + sale.pickPack;
  const largest = Math.max(refund, ads, costs);
  const cause = largest <= 0 ? 'smaa' : refund === largest ? 'refusion' : ads === largest ? 'annoncer' : 'smaa';
  return { cause, refund, ads, costs };
}

/** Én sætning om den største årsag. Kun for en ordre med kendt tab. */
export function whyLoss(result: OrderResult): string | null {
  const { events, missing } = result;
  const total = after(events);
  if (missing.length > 0 || total >= 0) return null;
  const { cause, refund, ads, costs } = lossCause(events);
  const sale = events[0]!.totals;

  if (cause === 'refusion') {
    const refunds = events.slice(1);
    const gross = refunds.reduce((a, e) => a + e.totals.refundGross, 0);
    const freight = refunds.reduce((a, e) => a + (e.refund?.returnShipping?.ore ?? 0), 0);
    const what = [gross > 0 ? `refusionen på ${formatKr(gross)}` : 'returneringen', freight > 0 && `returfragt (${formatKr(freight)})`]
      .filter(Boolean).join(' og ');
    const first = what[0]!.toUpperCase() + what.slice(1);
    if (sale.after > 0) return `${first} vendte en fortjeneste på ${formatKr(sale.after)} til tab.`;
    if (sale.after === 0) return `${first} gjorde en ordre uden overskud til et tab.`;
    return `Ordren gav allerede tab ved salget, og ${what} gjorde tabet ${formatKr(refund)} større.`;
  }
  if (cause === 'annoncer') {
    const left = total + ads;
    const spent = events.length > 1 ? 'vare, fragt, gebyr, pakning og refusion' : 'vare, fragt, gebyr og pakning';
    return left > 0
      ? `Annoncerne den dag kostede ${formatKr(ads)} på ordren, mere end de ${formatKr(left)}, der var tilbage efter ${spent}.`
      : `Annoncerne den dag kostede ${formatKr(ads)} på ordren, og der var intet tilbage efter ${spent} til at betale dem.`;
  }
  const net = sale.net;
  if (net <= 0) return 'Ordren gav intet salg uden moms, så alle omkostninger blev til tab.';
  if (costs <= 0) return `Varen kostede ${formatKr(sale.cogs)}, mere end ordren solgte for uden moms (${formatKr(net)}).`;
  const share = costs * 2 > net ? 'over halvdelen' : `${Math.floor((costs * 100) / net)} %`;
  return `Ordren er for lille: fragt, pakning og gebyr (${formatKr(costs)}) æder ${share} af salget på ${formatKr(net)} uden moms.`;
}
