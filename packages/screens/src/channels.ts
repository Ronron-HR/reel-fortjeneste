/**
 * Fortjeneste pr. annoncekanal og kampagne. Koblingen mellem ordre og kampagne er input (i demoen opdigtet,
 * i pilotappen findes den ikke endnu). Rækkerne summerer til rapportens salg, annoncer og resultat.
 */
import { allocate, formatKr, type AdSpend, type Ore, type PeriodOrder, type PeriodReport } from '@reel/engine';
import { orderLabel, type Breakdown, type Item } from './breakdown.ts';
import { day } from './format.ts';

export interface CampaignInfo {
  id: string;
  channel: string;
  name: string;
  /** Kampagnens andel af kanalens annoncebeløb. */
  weight: number;
  /** Egne kanaler (e-mail) har omsætning men intet annonceforbrug og indgår ikke i fortjeneste pr. annoncekanal. */
  kind?: 'owned';
}

/** Annoncesæt (Google: annoncegruppe) under en kampagne. Kampagnens forbrug fordeles på sættene efter vægt. */
export interface AdSetInfo {
  id: string;
  campaignId: string;
  name: string;
  weight: number;
}

/** En enkelt annonce under et annoncesæt. Sættets forbrug fordeles på annoncerne efter vægt. */
export interface AdInfo {
  id: string;
  adSetId: string;
  name: string;
  weight: number;
}

export interface Attribution {
  campaigns: CampaignInfo[];
  /** Ordre-id til kampagne-id; null = ingen annoncekanal. */
  orders: Record<string, string | null>;
  /** Annoncesæt og annoncer under betalte kampagner. Tomme, når kilden ikke har dem. Hver ordre i en betalt kampagne hører til præcis én annonce. */
  adSets: AdSetInfo[];
  ads: AdInfo[];
  /** Ordre-id til annonce-id; null = ordren hører ikke til en annonce (fx e-mail eller ingen kanal). */
  orderAds: Record<string, string | null>;
}

export interface ChannelRow {
  key: string;
  label: string;
  orders: PeriodOrder[];
  /** Annonceudgiftens poster pr. dag. */
  ads: AdSpend[];
  spend: Ore;
  /** Salg uden moms efter rabat og refusion. */
  sales: Ore;
  /** Fortjeneste før annoncer på de samme ordrer. */
  before: Ore;
  /** Fortjeneste efter annoncer, før faste udgifter. */
  profit: Ore;
  /** Fortjeneste før annoncer pr. annoncekrone i hundrededele. null uden udgift. */
  perKrone: number | null;
  /** Salg uden moms pr. annoncekrone i hundrededele. null uden udgift. */
  roas: number | null;
}

const sum = <T>(rows: readonly T[], value: (row: T) => number) => rows.reduce((a, r) => a + value(r), 0);
/** Beløb pr. krone i hundrededele; null uden forbrug (aldrig 0 eller uendelig). Bruges af kanaler, Meta og attributionstabellen. */
export const ratioOf = (amount: Ore, spend: Ore): number | null => (spend > 0 ? Math.round((amount * 100) / spend) : null);

function row(key: string, label: string, orders: PeriodOrder[], ads: AdSpend[], spend: Ore): ChannelRow {
  const sales = sum(orders, (o) => o.totals.net);
  const before = sum(orders, (o) => o.totals.before);
  return { key, label, orders, ads, spend, sales, before, profit: before - spend, perKrone: ratioOf(before, spend), roas: ratioOf(sales, spend) };
}

export function channelRows(report: PeriodReport, adSpend: readonly AdSpend[], attribution: Attribution) {
  const ads = adSpend.filter((a) => a.date >= report.from && a.date <= report.to);
  const paid = attribution.campaigns.filter((c) => c.kind !== 'owned');
  const channelOf = new Map(paid.map((c) => [c.id, c.channel]));
  const of = (order: PeriodOrder) => channelOf.get(attribution.orders[order.result.order.id] ?? '') ?? null;
  const names = [...new Set([...paid.map((c) => c.channel), ...ads.map((a) => a.channel)])];
  const rows = names.map((name) => {
    const own = ads.filter((a) => a.channel === name);
    return row(name, name, report.orders.filter((o) => of(o) === name), own, sum(own, (a) => a.ore));
  });
  const none = row('ingen', 'Uden annoncer', report.orders.filter((o) => of(o) === null), [], 0);
  const total = row('i-alt', 'I alt', [...report.orders], ads, sum(ads, (a) => a.ore));
  return { rows, none, total };
}

/** Kanalens udgift fordeles på dens kampagner efter vægt (største rest i øre). Bedste fortjeneste står øverst. */
export function campaignRows(report: PeriodReport, adSpend: readonly AdSpend[], attribution: Attribution): ChannelRow[] {
  return channelRows(report, adSpend, attribution).rows.flatMap((channel) => {
    const own = attribution.campaigns.filter((c) => c.channel === channel.key && c.kind !== 'owned');
    if (own.length === 0) return [];
    const shares = allocate(channel.spend, own.map((c) => c.weight));
    return own.map((campaign, i) => row(campaign.id, `${campaign.channel} · ${campaign.name}`,
      channel.orders.filter((o) => attribution.orders[o.result.order.id] === campaign.id), channel.ads, shares[i]!));
  }).filter((r) => r.spend !== 0 || r.before !== 0).sort((a, b) => b.profit - a.profit);
}

export type ChannelFigure = 'spend' | 'sales' | 'profit' | 'perKrone' | 'roas';

/** Tal pr. annoncekrone: hundrededele vist med to decimaler, uden "kr.". */
export const perKroneText = (hundredths: number | null): string =>
  (hundredths === null ? '–' : formatKr(hundredths).replace(' kr.', ''));

const orderItems = (orders: readonly PeriodOrder[], value: (o: PeriodOrder) => Ore): Item[] =>
  orders.map((o) => ({ label: orderLabel(o), order: o.result.order.number, ore: value(o), value: formatKr(value(o)) }))
    .filter((i) => i.ore !== 0);

/** Regnestykket bag ét tal i kanaltabellen, ned til ordrerne og annoncedagene. */
export function channelBreakdown(row: ChannelRow, figure: ChannelFigure, isCampaign = false): Breakdown {
  const money = (label: string, ore: Ore, total = false) => ({ label, ore, value: formatKr(ore), total });
  const parts = (title: string, label: string, items: Item[], ore: Ore) =>
    ({ title, items, total: { label, ore, value: formatKr(ore), total: true } });
  const before = parts('Fortjeneste før annoncer, ordre for ordre', 'Før annoncer', orderItems(row.orders, (o) => o.totals.before), row.before);
  const sales = parts('Salg uden moms, ordre for ordre', 'Salg uden moms', orderItems(row.orders, (o) => o.totals.net), row.sales);
  const ads = parts('Annoncer dag for dag', 'Annoncer',
    row.ads.map((a) => ({ label: `${a.channel}, ${day(a.date)}`, ore: a.ore, value: formatKr(a.ore) })), row.ads.reduce((a, x) => a + x.ore, 0));
  const spendNote = isCampaign
    ? 'Kampagnens udgift er dens andel af kanalens annoncedage. Andelen er opdigtet.'
    : 'Koblingen mellem ordre og annoncekanal er opdigtet i demoen.';
  const common = { note: spendNote };
  if (figure === 'spend') {
    return { ...common, title: `Annoncer: ${row.label}`, meaning: 'Det, der er brugt på annoncer i perioden.',
      rows: [money('Annoncer', row.spend, true)], parts: isCampaign ? [] : [ads] };
  }
  if (figure === 'sales') {
    return { ...common, title: `Salg uden moms: ${row.label}`, meaning: 'Salget på ordrerne, uden moms og efter refusioner.',
      rows: [money('Salg uden moms', row.sales, true)], parts: [sales] };
  }
  if (figure === 'roas') {
    return { ...common, title: `Salg pr. annoncekrone: ${row.label}`, meaning: 'Kroner solgt uden moms for hver krone i annoncer. Siger intet om fortjenesten.',
      rows: [money('Salg uden moms', row.sales), money('Delt med annoncer', row.spend),
        { label: 'Salg pr. annoncekrone', value: perKroneText(row.roas), total: true }], parts: [sales] };
  }
  if (figure === 'perKrone') {
    return { ...common, title: `Fortjeneste pr. annoncekrone: ${row.label}`,
      meaning: 'Fortjeneste før annoncer delt med annonceudgiften. Under 1,00 taber kanalen penge.',
      rows: [money('Fortjeneste før annoncer', row.before), money('Delt med annoncer', row.spend),
        { label: 'Fortjeneste pr. annoncekrone', value: perKroneText(row.perKrone), total: true }], parts: [before] };
  }
  return { ...common, title: `Fortjeneste efter annoncer: ${row.label}`, meaning: 'Det, ordrerne gav, når annoncerne er betalt. Faste udgifter er ikke med.',
    rows: [money('Fortjeneste før annoncer', row.before), money('Annoncer', 0 - row.spend), money('Fortjeneste efter annoncer', row.profit, true)],
    parts: isCampaign ? [before] : [before, ads] };
}
