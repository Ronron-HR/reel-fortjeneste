/**
 * Meta-annoncer: hvad Meta har brugt, og hvad Meta selv tilskriver annoncerne. Metas køb og værdi er ikke
 * ekstra salg; butikkens salg kommer kun fra ordrerne. Annonceudgiften trækkes kun fra én gang, i motoren.
 */
import { saleRevenue, type AdSpend, type Order, type Ore, type PeriodReport, type Range } from '@reel/engine';
import { campaignRows, type Attribution } from './channels.ts';

export interface MetaCampaign {
  id: string;
  name: string;
  spend: Ore;
  /** Køb, Meta tilskriver kampagnen, og deres værdi inkl. moms uden refusioner. */
  purchases: number;
  value: Ore;
  /** Tilskrevet værdi pr. annoncekrone i hundrededele. */
  roas: number | null;
  costPerPurchase: Ore | null;
}

export interface MetaPeriod {
  range: Range;
  spend: Ore;
  purchases: number;
  value: Ore;
  roas: number | null;
  /** Butikkens salg uden moms pr. krone brugt på alle annoncer. */
  mer: number | null;
  storeSales: Ore;
  allAds: Ore;
  campaigns: MetaCampaign[];
  daily: { date: string; ore: Ore }[];
}

const ratio = (a: Ore, b: Ore) => (b > 0 ? Math.round((a * 100) / b) : null);

export function metaPeriod(
  report: PeriodReport, adSpend: readonly AdSpend[], orders: readonly Order[], attribution: Attribution,
): MetaPeriod {
  const range = { from: report.from, to: report.to };
  const inside = (d: string) => d >= range.from && d <= range.to;
  const meta = adSpend.filter((a) => a.channel === 'Meta' && inside(a.date));
  const spend = meta.reduce((a, x) => a + x.ore, 0);
  const metaIds = new Set(attribution.campaigns.filter((c) => c.channel === 'Meta').map((c) => c.id));
  // Samme fordeling af udgiften på kampagner som på siden Annoncer og sporing.
  const shares = campaignRows(report, adSpend, attribution).filter((r) => metaIds.has(r.key));
  const campaigns = attribution.campaigns.filter((c) => c.channel === 'Meta').map((c): MetaCampaign => {
    const own = orders.filter((o) => inside(o.date) && attribution.orders[o.id] === c.id);
    const value = own.reduce((a, o) => a + saleRevenue(o).paidGross, 0);
    const used = shares.find((s) => s.key === c.id)?.spend ?? 0;
    return {
      id: c.id, name: c.name, spend: used, purchases: own.length, value, roas: ratio(value, used),
      costPerPurchase: own.length ? Math.round(used / own.length) : null,
    };
  }).sort((a, b) => b.spend - a.spend);
  const purchases = campaigns.reduce((a, c) => a + c.purchases, 0);
  const value = campaigns.reduce((a, c) => a + c.value, 0);
  const byDay = new Map<string, Ore>();
  for (const a of meta) byDay.set(a.date, (byDay.get(a.date) ?? 0) + a.ore);
  return {
    range, spend, purchases, value, roas: ratio(value, spend), mer: ratio(report.totals.net, report.adsTotal),
    storeSales: report.totals.net, allAds: report.adsTotal, campaigns,
    daily: [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, ore]) => ({ date, ore })),
  };
}
