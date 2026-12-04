/**
 * Finansbroen: fra forrige periodes Resultat før skat til nuværende, trin for trin. Rene funktioner af motorens rapporter;
 * trinene summerer til forskellen i hele øre (se tests/f1-core.test.ts). Bundresultatet er Resultat før skat. Dækningsbidraget
 * (før faste udgifter) står som en kontrol, aldrig som slutresultatet. "Vareforbrug" er kostprisen på det, der er solgt,
 * ikke det, der er købt ind (varekøb/lagerindkøb); salg uden kendt kostpris holdes ude og står som "Manglende omkostninger".
 */
import { type Ore, type PeriodReport } from '@reel/engine';
import { contribution, periodProfit } from '@reel/screens';

export type BridgeKind = 'sales' | 'cogs' | 'shipping' | 'ads' | 'fees' | 'other' | 'missing';

export interface BridgeRow {
  kind: BridgeKind;
  label: string;
  /** Virkningen på Resultat før skat: plus er bedre, minus er værre. */
  effect: Ore;
  before: Ore;
  after: Ore;
  /** Hvad posten består af, når den er mere end ét beløb. */
  detail: string | null;
}

export interface FinanceBridge {
  before: Ore;
  after: Ore;
  rows: BridgeRow[];
  /** Dækningsbidrag (før faste udgifter) i de to perioder, som kontrol og forklaring. */
  contribution: { before: Ore; after: Ore };
  /** De faste udgifters ændring: forskellen mellem ændringen i dækningsbidrag og i resultat. */
  fixed: { before: Ore; after: Ore };
}

const LABELS: Record<BridgeKind, string> = {
  sales: 'Omsætning', cogs: 'Vareforbrug', shipping: 'Fragt', ads: 'Annoncer', fees: 'Betalingsgebyrer', other: 'Øvrige omkostninger', missing: 'Manglende omkostninger',
};

export function financeBridge(now: PeriodReport, before: PeriodReport): FinanceBridge {
  const other = (r: PeriodReport): Ore => r.totals.variable - r.totals.cogs - r.totals.shipping - r.totals.paymentFee + r.fixed;
  const parts: { kind: BridgeKind; sign: 1 | -1; value: (r: PeriodReport) => Ore; detail: string | null }[] = [
    { kind: 'sales', sign: 1, value: (r) => r.totals.net, detail: 'Omsætning ekskl. moms, efter rabat og refusioner.' },
    { kind: 'cogs', sign: -1, value: (r) => r.totals.cogs, detail: 'Kostprisen på de varer, der er solgt (ikke indkøb til lager).' },
    { kind: 'shipping', sign: -1, value: (r) => r.totals.shipping, detail: 'Butikkens fragtomkostning.' },
    { kind: 'ads', sign: -1, value: (r) => r.adsTotal, detail: 'Annoncer, alle kanaler.' },
    { kind: 'fees', sign: -1, value: (r) => r.totals.paymentFee, detail: null },
    { kind: 'other', sign: -1, value: other, detail: 'Emballage, pluk/pak og faste udgifter.' },
    { kind: 'missing', sign: -1, value: (r) => r.totals.heldOut, detail: 'Salg uden kendt omkostning er holdt ude af resultatet, til prisen er skrevet.' },
  ];
  return {
    before: periodProfit(before),
    after: periodProfit(now),
    rows: parts.map((p) => ({
      kind: p.kind, label: LABELS[p.kind], effect: p.sign * (p.value(now) - p.value(before)), before: p.value(before), after: p.value(now), detail: p.detail,
    })),
    contribution: { before: contribution(before), after: contribution(now) },
    fixed: { before: before.fixed, after: now.fixed },
  };
}

/** Summen af trinene: skal være præcis forskellen i resultat. */
export const bridgeSum = (bridge: FinanceBridge): Ore => bridge.rows.reduce((sum, row) => sum + row.effect, 0);

/** Én sætning om bundresultatet: Resultat før skat, ikke dækningsbidrag. Procenten udelades, når forrige periode var 0 eller negativ. */
export function bridgeVerdict(bridge: FinanceBridge, bName: string, money: (ore: Ore) => string): string {
  const change = bridge.after - bridge.before;
  if (change === 0) return `Resultat før skat er det samme som i ${bName}.`;
  const pct = bridge.before > 0 ? ` (${change > 0 ? '+' : '−'}${(Math.abs(change / bridge.before) * 100).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %)` : '';
  return `Resultat før skat ${change > 0 ? 'steg' : 'faldt'} ${money(Math.abs(change))}${pct} mod ${bName}.`;
}
