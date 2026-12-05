/**
 * Attributionstabellen på Overblik: omsætning og ROAS pr. kanal. Fire lag holdes adskilt:
 *  1. Shopify-omsætning (ordrerne, uden moms) er sandheden; den findes kun på totalrækken og i "Shopify-omsætning".
 *  2. Platformens egen tilskrivning ("Tilskrevet", inkl. moms, uden refusioner) er platformens påstand og summeres ALDRIG:
 *     kanaler kan overlappe, og den er ikke Shopify-omsætning. Totalrækken viser derfor ingen sum af den.
 *  3. Vores konsistente fordeling: hver ordre hører til højst én kanal, så "Shopify-omsætning" pr. kanal summerer til Shopify.
 *  4. Resultat pr. kanal påstås ikke ud fra ROAS alene.
 * ROAS er tilskrevet ÷ forbrug og findes kun for betalte kanaler med forbrug; ellers er den "ikke relevant", aldrig 0.
 * Funktionerne er rene og får kanalerne fra en datakilde (demo/src/source.ts), så rigtige API-data kan skiftes ind.
 */
import { allocate, saleRevenue, type AdSpend, type Ore, type PeriodOrder, type PeriodReport } from '@reel/engine';
import { periodProfit } from './bridge.ts';
import { campaignRows, ratioOf, type Attribution } from './channels.ts';

export type ChannelKind = 'paid' | 'owned';

/** En kanal, datakilden kender: betalt (har forbrug) eller egen (e-mail, har intet forbrug). */
export interface ChannelDescriptor {
  key: string;
  label: string;
  kind: ChannelKind;
  /** Er kanalen forbundet, så den har tal? Ellers vises den med en grund, aldrig med 0. */
  connected: boolean;
  /** Hvorfor kanalen ikke har tal, eller en kort note. */
  note?: string;
}

export type RowStatus = 'data' | 'not-connected' | 'rest' | 'total';
/** Niveauet i træet: kanal, kampagne, annoncesæt eller annonce. */
export type RowLevel = 'channel' | 'campaign' | 'adset' | 'ad';

export interface AttributionRow {
  key: string;
  label: string;
  level: RowLevel;
  status: RowStatus;
  kind: ChannelKind | null;
  spend: Ore | null;
  /** Platformens tilskrevne omsætning (inkl. moms, uden refusioner). Aldrig summeret. */
  claimed: Ore | null;
  /** Shopify-omsætning uden moms for ordrerne, der hører til kanalen. */
  shopify: Ore | null;
  orders: number | null;
  /** Tilskrevet pr. annoncekrone i hundrededele; null = ikke relevant eller ukendt (se roasNote). */
  roas: number | null;
  roasNote: 'ikke-relevant' | 'intet-forbrug' | 'ikke-forbundet' | null;
  cpa: Ore | null;
  /**
   * Finansielt bidrag: de ordrer, der hører til rækken, minus deres egne omkostninger (vare, fragt, emballage, gebyrer) og rækkens
   * annonceforbrug. Faste udgifter fordeles ikke. null, når det ikke kan regnes pålideligt: en omkostning mangler på en af ordrerne,
   * eller ordrerne kan ikke føres til rækken. Aldrig tilskrevet omsætning minus annonceforbrug.
   */
  contribution: Ore | null;
  note: string | null;
  children: AttributionRow[];
}

export interface AttributionTable {
  rows: AttributionRow[];
  total: AttributionRow;
}

const sum = <T>(rows: readonly T[], value: (row: T) => number) => rows.reduce((a, r) => a + value(r), 0);

/** Bidraget for en gruppe ordrer: motorens bidrag før annoncer pr. ordre minus gruppens forbrug. Ukendt, så snart en omkostning mangler. */
export function contributionOf(orders: readonly PeriodOrder[], spend: Ore): Ore | null {
  if (orders.some((o) => o.incomplete || o.totals.heldOut > 0)) return null;
  return sum(orders, (o) => o.totals.before) - spend;
}

function figures(key: string, label: string, kind: ChannelKind | null, status: RowStatus, orders: readonly PeriodOrder[], spend: Ore, note: string | null, level: RowLevel = 'channel'): AttributionRow {
  const sold = orders.filter((o) => o.hasSale);
  const claimed = sum(sold, (o) => saleRevenue(o.result.order).paidGross);
  const paid = kind === 'paid';
  return {
    contribution: contributionOf(orders, paid ? spend : 0),
    key, label, level, status, kind, spend: paid ? spend : null, claimed: kind === null ? null : claimed, shopify: sum(orders, (o) => o.totals.net), orders: sold.length,
    roas: paid ? ratioOf(claimed, spend) : null,
    roasNote: paid ? (spend > 0 ? null : 'intet-forbrug') : 'ikke-relevant',
    cpa: paid && spend > 0 && sold.length > 0 ? Math.round(spend / sold.length) : null,
    note, children: [],
  };
}

const unknown = (d: ChannelDescriptor): AttributionRow => ({
  key: d.key, label: d.label, level: 'channel', status: 'not-connected', kind: d.kind, spend: null, claimed: null, shopify: null, orders: null, roas: null,
  roasNote: 'ikke-forbundet', cpa: null, contribution: null, note: d.note ?? 'Ikke forbundet.', children: [],
});

/** Annoncesæt og annoncer under en kampagne. Forbruget fordeles efter vægt, så hvert niveau summerer til niveauet over. */
function adSetRows(campaignId: string, campaignSpend: Ore, orders: readonly PeriodOrder[], attribution: Attribution): AttributionRow[] {
  const sets = attribution.adSets.filter((x) => x.campaignId === campaignId);
  if (sets.length === 0) return [];
  const spends = allocate(campaignSpend, sets.map((x) => x.weight));
  return sets.map((set, i): AttributionRow => {
    const ads = attribution.ads.filter((a) => a.adSetId === set.id);
    const adIds = new Set(ads.map((a) => a.id));
    const own = orders.filter((o) => adIds.has(attribution.orderAds[o.result.order.id] ?? ''));
    const row = figures(set.id, set.name, 'paid', 'data', own, spends[i]!, null, 'adset');
    const adSpends = allocate(spends[i]!, ads.map((a) => a.weight));
    row.children = ads.map((ad, j) => figures(ad.id, ad.name, 'paid', 'data', orders.filter((o) => attribution.orderAds[o.result.order.id] === ad.id), adSpends[j]!, null, 'ad'));
    return row;
  });
}

export function attributionTable(
  report: PeriodReport, adSpend: readonly AdSpend[], attribution: Attribution, channels: readonly ChannelDescriptor[],
): AttributionTable {
  const campaignOf = (o: PeriodOrder) => attribution.orders[o.result.order.id] ?? null;
  const channelOfCampaign = new Map(attribution.campaigns.map((c) => [c.id, c.channel]));
  const channelOf = (o: PeriodOrder) => channelOfCampaign.get(campaignOf(o) ?? '') ?? null;
  const inRange = adSpend.filter((a) => a.date >= report.from && a.date <= report.to);
  const campaigns = campaignRows(report, adSpend, attribution);
  const known = new Set(channels.filter((c) => c.connected).map((c) => c.key));

  const rows = channels.map((d): AttributionRow => {
    if (!d.connected) return unknown(d);
    const own = report.orders.filter((o) => channelOf(o) === d.key);
    const spend = sum(inRange.filter((a) => a.channel === d.key), (a) => a.ore);
    const row = figures(d.key, d.label, d.kind, 'data', own, spend, d.note ?? null);
    row.children = campaigns.filter((c) => channelOfCampaign.get(c.key) === d.key).map((c) => {
      const orders = report.orders.filter((o) => campaignOf(o) === c.key);
      const campaign = figures(c.key, c.label.split(' · ').slice(1).join(' · ') || c.label, d.kind, 'data', orders, c.spend, null, 'campaign');
      if (d.kind === 'paid') campaign.children = adSetRows(c.key, c.spend, report.orders, attribution);
      return campaign;
    });
    // E-mail og andre egne kanaler uden forbrug har kampagner med omsætning, selv om kampagnerækker uden forbrug ellers ikke vises.
    if (d.kind === 'owned') {
      const ids = attribution.campaigns.filter((c) => c.channel === d.key).map((c) => c.id);
      row.children = ids.map((id) => {
        const info = attribution.campaigns.find((c) => c.id === id)!;
        return figures(id, info.name, 'owned', 'data', report.orders.filter((o) => campaignOf(o) === id), 0, null, 'campaign');
      }).filter((c) => (c.orders ?? 0) > 0 || (c.shopify ?? 0) !== 0);
    }
    return row;
  });
  // Ordrer uden kanal, og ordrer til en kanal, der ikke er forbundet, står samlet: organisk, direkte, e-mail og ukendt kan ikke skilles ad uden kildedata.
  const rest = report.orders.filter((o) => { const c = channelOf(o); return c === null || !known.has(c); });
  const emailOff = channels.some((c) => c.kind === 'owned' && !c.connected);
  rows.push(figures('rest', 'Ikke tilskrevet', null, 'rest', rest, 0,
    emailOff ? 'Organisk, direkte, e-mail (ikke forbundet) og ukendt. Kan først skilles ad med kildedata fra butikken og e-mailsystemet.' : 'Organisk, direkte og ukendt. Kan først skilles ad med kildedata fra butikken.'));

  const total: AttributionRow = {
    key: 'i-alt', label: 'I alt', level: 'channel', status: 'total', kind: null, spend: report.adsTotal, claimed: null, shopify: report.totals.net,
    orders: report.orders.filter((o) => o.hasSale).length, roas: ratioOf(report.totals.net, report.adsTotal),
    roasNote: report.adsTotal > 0 ? null : 'intet-forbrug', cpa: null,
    /** Hele butikkens dækningsbidrag før faste udgifter = Resultat før skat + faste udgifter, altså det samme tal som opstillingen. Annoncekroner, der ikke kan lægges på en ordre (dage uden salg), er med; derfor bruges periodens samlede annonceforbrug og ikke motorens ordrefordelte `totals.after`, som er højere med de ufordelte annoncekroner. Salg uden kendt omkostning er holdt ude, så tallet er foreløbigt, når noget mangler. */
    contribution: periodProfit(report) + report.fixed,
    note: 'Blended ROAS (MER) er Shopify-omsætning uden moms ÷ alle annoncer og står i en egen række: den er regnet uden moms, mens kanalernes ROAS er platformens tal inkl. moms. Platformenes tilskrevne tal summeres ikke.', children: [],
  };
  return { rows, total };
}

export type SortKey = 'label' | 'spend' | 'claimed' | 'shopify' | 'orders' | 'roas' | 'cpa' | 'contribution';

/** Rækkerne sorteret efter en kolonne. Ukendte værdier (null) står altid nederst, uanset retning. Ikke-forbundne kanaler står sidst. */
export function sortRows(rows: readonly AttributionRow[], key: SortKey, direction: 'asc' | 'desc'): AttributionRow[] {
  const sign = direction === 'asc' ? 1 : -1;
  const value = (r: AttributionRow): number | string | null => (key === 'label' ? r.label : r[key]);
  return [...rows].sort((a, b) => {
    const rank = (r: AttributionRow) => (r.status === 'not-connected' ? 2 : r.status === 'rest' ? 1 : 0);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    const [x, y] = [value(a), value(b)];
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return typeof x === 'string' ? sign * x.localeCompare(String(y), 'da-DK') : sign * (x - (y as number));
  });
}
