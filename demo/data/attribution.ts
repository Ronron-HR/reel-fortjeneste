/** Opdigtet kobling mellem ordre og kampagne. Den deler kun salget op; ingen beløb eller totaler ændres. */
import type { Order } from '@reel/engine';
import type { AdInfo, AdSetInfo, Attribution, CampaignInfo } from '@reel/screens';
import { channelOf } from './channels.ts';
import { CAMPAIGNS, type Campaign } from './concept.ts';

/** Den kampagne, ordren regnes til: efter kanal og første vare. */
export function campaignOf(order: Order): Campaign | null {
  const channel = channelOf(order);
  if (!channel) return null;
  const own = CAMPAIGNS.filter((c) => c.channel === channel);
  return own.find((c) => c.products.includes(order.lines[0]?.productId ?? '')) ?? own.at(-1)!;
}

/**
 * Opdigtede annoncesæt og annoncer pr. betalt kampagne. Vægtene fordeler kampagnens forbrug (største rest i øre), og hver ordre
 * hører til præcis én annonce, så alle niveauer summerer til kampagnen og kanalen. Rigtige sæt og annoncer kræver kildedata.
 */
const SETS: { campaignId: string; name: string; weight: number; ads: [string, number][] }[] = [
  { campaignId: 'meta-tshirt', name: 'Lookalike 1 % · Danmark', weight: 60, ads: [['Video: T-shirt i sol', 55], ['Billede: tre farver', 45]] },
  { campaignId: 'meta-tshirt', name: 'Genmarkedsføring 30 dage', weight: 40, ads: [['Karrusel: bestsællere', 70], ['Billede: fri fragt', 30]] },
  { campaignId: 'meta-overdele', name: 'Interesser: streetwear', weight: 50, ads: [['Video: hoodie i detaljer', 60], ['Billede: sweatshirt i sand', 40]] },
  { campaignId: 'meta-overdele', name: 'Genmarkedsføring: forladt kurv', weight: 50, ads: [['Dynamisk produktannonce', 100]] },
  { campaignId: 'meta-tilbehoer', name: 'Bred målgruppe · Danmark', weight: 100, ads: [['Billede: kasket', 50], ['Billede: mulepose', 50]] },
  { campaignId: 'google-overdele', name: 'Søgeord: hoodie', weight: 60, ads: [['Responsiv søgeannonce 1', 55], ['Responsiv søgeannonce 2', 45]] },
  { campaignId: 'google-overdele', name: 'Søgeord: sweatshirt', weight: 40, ads: [['Responsiv søgeannonce 3', 100]] },
  { campaignId: 'google-basis', name: 'Shopping: alle varer', weight: 100, ads: [['Produktfeed: basisvarer', 100]] },
];

export const AD_SETS: AdSetInfo[] = SETS.map((s, i) => ({ id: `sæt-${i + 1}`, campaignId: s.campaignId, name: s.name, weight: s.weight }));
export const ADS: AdInfo[] = SETS.flatMap((s, i) => s.ads.map(([name, weight], j): AdInfo => ({ id: `annonce-${i + 1}-${j + 1}`, adSetId: `sæt-${i + 1}`, name, weight })));

/** E-mail er ikke annoncering: ingen forbrug, men sin egen tilskrevne omsætning (eksempeldata). Flows og nyhedsbreve deler ordrerne. */
export const EMAIL_CAMPAIGNS: CampaignInfo[] = [
  { id: 'klaviyo-flow', channel: 'Klaviyo', name: 'Flows (velkomst, forladt kurv)', weight: 1, kind: 'owned' },
  { id: 'klaviyo-nyhedsbrev', channel: 'Klaviyo', name: 'Nyhedsbreve', weight: 1, kind: 'owned' },
];

/** De ordrer, e-mail får: hver syvende (nummer med rest 4), så de ikke overlapper de betalte kanaler. */
const emailCampaign = (order: Order): string | null => (order.number % 7 === 4 ? (Math.floor(order.number / 7) % 2 === 0 ? 'klaviyo-flow' : 'klaviyo-nyhedsbrev') : null);

/** Annoncen, en betalt ordre regnes til: jævnt fordelt over kampagnens annoncer efter ordrenummer, så det er det samme hver gang. */
function adOf(order: Order, campaignId: string): string | null {
  const own = ADS.filter((a) => AD_SETS.find((s) => s.id === a.adSetId)?.campaignId === campaignId);
  return own.length ? own[Math.floor(order.number / 7) % own.length]!.id : null;
}

export function buildAttribution(orders: readonly Order[]): Attribution {
  const paid = new Map(orders.map((o) => [o.id, campaignOf(o)?.id ?? null]));
  const campaignFor = (o: Order) => paid.get(o.id) ?? emailCampaign(o);
  return {
    campaigns: [...CAMPAIGNS.map(({ id, channel, name, weight }) => ({ id, channel, name, weight })), ...EMAIL_CAMPAIGNS],
    orders: Object.fromEntries(orders.map((o) => [o.id, campaignFor(o)])),
    adSets: AD_SETS,
    ads: ADS,
    orderAds: Object.fromEntries(orders.map((o) => [o.id, paid.get(o.id) ? adOf(o, paid.get(o.id)!) : null])),
  };
}
