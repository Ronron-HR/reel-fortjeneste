/** Præsentationens opsummeringer. Alle tal kommer fra motorens rapport; her grupperes de kun. */
import { allocate, type Ore, type PeriodOrder, type PeriodReport } from '@reel/engine';

export interface Segment {
  key: 'refund' | 'vat' | 'goods' | 'shipping' | 'fees' | 'ads' | 'fixed' | 'unknown' | 'profit';
  label: string;
  ore: Ore;
}

export interface MoneyFlow {
  /**
   * overskud: segmenterne summerer til det, kunderne betalte.
   * underskud: udgifterne er større end betalingen, så segmenterne summerer til udgifterne.
   * tilbagefoersel: mindst ét segment er negativt (fx kun refusioner), så der kan ikke tegnes en bjælke.
   */
  mode: 'overskud' | 'underskud' | 'tilbagefoersel';
  segments: Segment[];
  paid: Ore;
  /** Det beløb, segmenterne summerer til. */
  total: Ore;
  profit: Ore;
  /** Andele i tiendedele procent, der tilsammen giver præcis 1000. null uden bjælke. */
  shares: number[] | null;
}

export function moneyFlow(report: PeriodReport): MoneyFlow {
  const t = report.totals;
  const profit = report.afterFixed;
  const costs: Segment[] = ([
    { key: 'refund', label: 'Refunderet til kunder', ore: t.refundGross },
    { key: 'vat', label: 'Moms', ore: t.vat },
    { key: 'goods', label: 'Varekøb', ore: t.cogs },
    { key: 'shipping', label: 'Fragt', ore: t.shipping },
    { key: 'fees', label: 'Gebyrer, emballage og pluk/pak', ore: t.paymentFee + t.packaging + t.pickPack },
    { key: 'ads', label: 'Annoncer', ore: report.adsTotal },
    { key: 'fixed', label: 'Faste udgifter', ore: report.fixed },
    { key: 'unknown', label: `Ikke regnet med (${report.ordersMissingOther > 0 ? 'data' : 'kostpris'} mangler)`, ore: t.heldOut },
  ] satisfies Segment[]).filter((s) => s.ore !== 0);

  const reversed = costs.some((s) => s.ore < 0);
  const mode = reversed ? 'tilbagefoersel' : profit < 0 ? 'underskud' : 'overskud';
  const segments: Segment[] = mode === 'underskud' ? costs : [...costs, { key: 'profit', label: 'Reel fortjeneste', ore: profit }];
  const total = segments.reduce((a, s) => a + s.ore, 0);
  const shares = mode === 'tilbagefoersel' || total <= 0 ? null : allocate(1000, segments.map((s) => s.ore));
  return { mode, segments, paid: t.paidGross, total, profit, shares };
}

/** "Du beholder 21 kr. af hver 100 kr." Rundet, så det aldrig lyder bedre, end det er. */
export function perHundred(profit: Ore, paid: Ore): string {
  if (paid <= 0) return 'Kunderne har ikke betalt noget i perioden.';
  if (profit >= 0) {
    const kept = Math.floor((profit * 100) / paid);
    return `Du beholder ${kept} kr. af hver 100 kr., kunderne betaler.`;
  }
  const lost = Math.ceil((-profit * 100) / paid);
  return `Du taber ${lost} kr. for hver 100 kr., kunderne betaler.`;
}

/** Ordrer med et kendt tab i perioden. Ordrer med manglende tal tælles for sig. */
export const lossOrders = (report: PeriodReport): PeriodOrder[] =>
  report.orders.filter((o) => !o.incomplete && o.totals.after < 0);

export const incompleteOrders = (report: PeriodReport): PeriodOrder[] =>
  report.orders.filter((o) => o.hasSale && o.incomplete);
