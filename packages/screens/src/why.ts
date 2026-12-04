/** "Hvorfor?": én sætning om, hvad der afgjorde en ordres resultat. Rene funktioner på motorens ordreresultat. */
import { formatKr, sumTotals, type Ore, type OrderEvent, type OrderResult } from '@reel/engine';

export type Cause = 'smaa' | 'refusion' | 'annoncer';

export const CAUSE_LABEL: Record<Cause, string> = { smaa: 'Små ordrer', refusion: 'Refusioner', annoncer: 'Annoncer' };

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
  if (net <= 0) return 'Ordren gav ingen omsætning ekskl. moms, så alle omkostninger blev til tab.';
  if (costs <= 0) return `Varen kostede ${formatKr(sale.cogs)}, mere end ordren solgte for uden moms (${formatKr(net)}).`;
  const share = costs * 2 > net ? 'over halvdelen' : `${Math.floor((costs * 100) / net)} %`;
  return `Ordren er for lille: fragt, pakning og gebyr (${formatKr(costs)}) æder ${share} af salget på ${formatKr(net)} uden moms.`;
}

export interface Why {
  kind: 'profit' | 'loss' | 'zero' | 'unknown';
  /** Spørgsmålet foran sætningen. */
  question: string;
  /** Hele sætningen. */
  text: string;
  /** Få ord til en liste. */
  short: string;
}

const list = (parts: readonly string[]) =>
  (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} og ${parts.at(-1)}`);

const MISSING: Record<OrderResult['missing'][number], string> = {
  unitCost: 'kostprisen', shippingCharge: 'fragtdata', shipping: 'butiksfragten', paymentFee: 'betalingsgebyret',
  packaging: 'emballagen', pickPack: 'pluk/pak',
};

/** Alle ordrer får et svar. Er noget ukendt, påstås der hverken overskud eller tab. */
export function whyOrder(result: OrderResult): Why {
  const { events, missing } = result;
  if (missing.length > 0) {
    const what = list(missing.map((part) => MISSING[part]));
    return {
      kind: 'unknown', question: 'Hvorfor intet svar?', short: `Mangler ${what}`,
      text: `Resultatet kan ikke afgøres, fordi ${what} mangler. Salg uden fuld data tæller ikke som fortjeneste.`,
    };
  }
  const totals = sumTotals(events.map((e) => e.totals));
  if (totals.after < 0) {
    const { cause, refund, ads, costs } = lossCause(events);
    const short = cause === 'refusion' ? `Refusionen trak ${formatKr(refund)}`
      : cause === 'annoncer' ? `Annoncerne kostede ${formatKr(ads)}`
        : costs > 0 ? `Lille ordre: fragt, gebyr og pakning ${formatKr(costs)}` : `Varen kostede ${formatKr(totals.cogs)}`;
    return { kind: 'loss', question: 'Hvorfor tab?', short, text: whyLoss(result)! };
  }
  const handling = totals.shipping + totals.paymentFee + totals.packaging + totals.pickPack;
  const used = ([['varen', totals.cogs], ['fragt, gebyr og pakning', handling], ['annoncer', totals.ads]] as const)
    .filter(([, ore]) => ore > 0);
  const largest = [...used].sort((a, b) => b[1] - a[1])[0];
  const refunded = totals.refundGross > 0 ? ` efter refusion på ${formatKr(totals.refundGross)}` : '';
  const spent = list(used.map(([label, ore]) => `${label} ${formatKr(ore)}`)) || 'ingen udgifter';
  const short = largest ? `Størst udgift: ${largest[0]} ${formatKr(largest[1])}` : 'Ingen udgifter';
  // Beløb ender på "kr.", så der sættes ikke et punktum mere.
  const end = (text: string) => (text.endsWith('.') ? text : `${text}.`);
  const sales = `Omsætningen ekskl. moms på ${formatKr(totals.net)}${refunded}`;
  return totals.after === 0
    ? { kind: 'zero', question: 'Hvorfor i nul?', short, text: end(`${sales} gik lige op med udgifterne: ${spent}`) }
    : { kind: 'profit', question: 'Hvorfor overskud?', short, text: end(`${sales} dækkede ${spent}`) };
}
