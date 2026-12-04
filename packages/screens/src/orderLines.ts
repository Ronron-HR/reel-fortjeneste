/** Regnestykket bag linjerne på en ordre, og ét forslag, når ordren gav tab. Rene funktioner på motorens ordreresultat. */
import { formatKr, formatTenths, sumTotals, type FeeRule, type Ore, type OrderResult } from '@reel/engine';
import type { Breakdown, Line } from './breakdown.ts';
import { dayYear } from './format.ts';
import { lossCause } from './why.ts';

const line = (label: string, ore: Ore, total = false): Line => ({ label, ore, value: formatKr(ore), total });

/** Momsen på ordren: salget og hver refusion for sig, så øre ikke forsvinder. */
export function explainVat(found: OrderResult): Breakdown {
  const rows = found.events.map((e) => line(e.kind === 'sale' ? `Moms ved salget ${dayYear(e.date)}` : `Moms tilbage ved refusion ${dayYear(e.date)}`, e.totals.vat));
  return {
    title: `Moms på ordre #${found.order.number}`,
    meaning: '25 % moms svarer til en femtedel af beløbet inkl. moms. Der rundes op til hele øre ved salget og ned ved en refusion.',
    rows: [...rows, line('Moms i alt', sumTotals(found.events.map((e) => e.totals)).vat, true)],
  };
}

export function explainCost(found: OrderResult, lineId: string): Breakdown {
  const item = found.order.lines.find((l) => l.id === lineId)!;
  const unit = item.unitCost.ore;
  return {
    title: `Kostpris, ${item.title}`,
    meaning: `Kostprisen uden moms, som den var ${dayYear(found.order.date)}.`,
    rows: unit === null ? [{ label: 'Kostpris pr. stk.', value: 'Mangler', total: true }] : [
      { label: 'Kostpris pr. stk.', value: formatKr(unit) }, { label: 'Antal', value: `${item.quantity} stk.` }, line('Kostpris', unit * item.quantity, true),
    ],
    note: `Kilde: ${item.unitCost.source}.`,
  };
}

/** Annoncer: dagens udgift fordeles på dagens ordrer efter omsætning ekskl. moms. */
export function explainAdShare(found: OrderResult, sameDay: readonly OrderResult[], daySpend: Ore): Breakdown {
  const own = found.events[0]!.totals.ads;
  const sales = sameDay.reduce((a, o) => a + o.events[0]!.totals.net, 0);
  return {
    title: `Annoncer på ordre #${found.order.number}`,
    meaning: `Dagens annonceudgift ${dayYear(found.order.date)} fordeles på dagens ordrer efter deres omsætning ekskl. moms.`,
    rows: [
      { label: 'Dagens annonceudgift', value: formatKr(daySpend) },
      { label: 'Ordrens omsætning ekskl. moms', value: formatKr(found.events[0]!.totals.net) },
      { label: 'Dagens omsætning ekskl. moms', value: formatKr(sales) },
      line('Ordrens andel', own, true),
    ],
    parts: [{
      title: 'Dagens ordrer og deres andel',
      items: sameDay.map((o) => ({ label: `#${o.order.number}`, order: o.order.number, ore: o.events[0]!.totals.ads, value: formatKr(o.events[0]!.totals.ads) })),
      total: line('Fordelt', sameDay.reduce((a, o) => a + o.events[0]!.totals.ads, 0), true),
    }],
    note: 'Fordelingen følger salget, uanset hvilken annoncekanal en ordre kobles til. Overskydende øre går til den største brøkdel.',
  };
}

export function explainFee(found: OrderResult, method: string, rule: FeeRule | undefined): Breakdown {
  const fee = found.order.costs.paymentFee;
  const paid = found.events[0]!.totals.paidGross;
  const estimate = fee.source.startsWith('Skøn') && rule;
  return {
    title: `Betalingsgebyr på ordre #${found.order.number}`,
    meaning: estimate ? `Et skøn efter butikkens sats for ${method}.` : fee.ore === null ? 'Gebyret mangler i data.' : 'Det faktiske beløb i data.',
    rows: fee.ore === null ? [{ label: 'Betalingsgebyr', value: 'Mangler', total: true }] : [
      ...(estimate ? [
        { label: 'Kunden betalte', value: formatKr(paid) },
        { label: 'Sats', value: `${formatTenths(rule.basisPoints / 10).replace(' %', '')} % + ${formatKr(rule.fixedOre)}` },
      ] : []),
      line('Betalingsgebyr', fee.ore, true),
    ],
    note: `Kilde: ${fee.source}.`,
  };
}

/** Så mange returer og så stor en andel (tiendedele procent) skal der til, før det kaldes et mønster. */
const PATTERN = { returned: 2, tenths: 100 };

export interface AdviceFacts {
  /** Mindste ordre uden moms, der typisk giver overskud. */
  minimum: Ore | null;
  /** Solgte og returnerede stk. pr. vare i den periode, der ses på. */
  returns: ReadonlyMap<string, { sold: number; returned: number; share: number | null }>;
}

/** Ét konkret forslag til en tabsordre. null, når der intet tab er, eller data ikke bærer et forslag. */
export function orderAdvice(found: OrderResult, facts: AdviceFacts): string | null {
  const total = found.events.reduce((a, e) => a + e.totals.after, 0);
  if (found.missing.length > 0 || total >= 0) return null;
  const { cause } = lossCause(found.events);
  if (cause === 'refusion') {
    const returned = found.events.slice(1).flatMap((e) => e.lines).find((l) => l.returnedUnits > 0);
    const back = returned && facts.returns.get(returned.productId);
    if (!back || back.share === null) return null;
    const counted = `${returned.title}: ${back.returned} af ${back.sold} solgte er kommet retur de seneste 30 dage (${formatTenths(back.share)}).`;
    // Et råd gives kun, når der er mere end en enkelt sag at bygge det på.
    return back.returned >= PATTERN.returned && back.share >= PATTERN.tenths
      ? `${counted} Tjek beskrivelsen og størrelsesguiden.`
      : `${counted} Det ligner ikke et mønster endnu.`;
  }
  if (cause === 'annoncer') return 'Se, om annoncerne den dag tjener sig hjem, før budgettet skrues op.';
  const net = found.events[0]!.totals.net;
  return facts.minimum !== null && net < facts.minimum
    ? `Ordrer under ${formatKr(facts.minimum)} uden moms giver typisk tab. Overvej gratis fragt først ved et højere beløb.`
    : null;
}
