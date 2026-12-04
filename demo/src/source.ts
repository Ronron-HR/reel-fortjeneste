/**
 * Datakilden: det ene sted, hvor skærmene får at vide, hvor tallene kommer fra, og hvilke kanaler der findes.
 * I dag er den ene kilde eksempeldata (syntetiske ordrer, annoncer og tilskrivning fra demo/data). Når butikkens egne
 * data kommer via autoriserede API'er (Shopify, Meta, Klaviyo), laves en ny DataSource med samme form og skiftes ind her;
 * skærmene ændres ikke. Status: TESTET med syntetiske data; en rigtig kilde KRÆVER rigtige API-forbindelser og er ikke bygget.
 * Skærme, der endnu importerer fra demo/data direkte (se AUDIT-filen), flyttes herind trin for trin.
 */
import type { Order } from '@reel/engine';
import type { Attribution, ChannelDescriptor } from '@reel/screens';
import { buildAttribution } from '../data/attribution.ts';
import { settingsFor, type SettingsStore } from './settings.ts';
import { activeShop, selectShop, SHOPS, type ShopInfo } from './shops.ts';

export interface DataSource {
  readonly id: string;
  /** Eksempeldata: tallene er opdigtede og må ikke fremstilles som butikkens egne. */
  readonly synthetic: boolean;
  /** Kort navn til mærkater: "Eksempeldata". */
  readonly label: string;
  /** Koblingen mellem ordre og kampagne/kanal. Platformens egen tilskrivning kommer herfra, aldrig fra Shopify-tallene. */
  attribution(orders: readonly Order[]): Attribution;
  /** Kanalerne i attributionstabellen, i den rækkefølge de vises. */
  channels(state: { metaConnected: boolean; emailConnected?: boolean }): ChannelDescriptor[];
  /** Butikkerne kontoen har, og den valgte. */
  shops(): readonly ShopInfo[];
  activeShop(): ShopInfo;
  selectShop(id: string): void;
  /** Den valgte butiks indstillinger: gebyrregler, kostpriser, øvrige regler og dashboard. Alle nye læse-/skrivehandlinger går herigennem. */
  settings(): SettingsStore;
}

export const syntheticSource: DataSource = {
  id: 'eksempeldata',
  synthetic: true,
  label: 'Eksempeldata',
  attribution: buildAttribution,
  channels: ({ metaConnected, emailConnected = true }) => [
    { key: 'Meta', label: 'Meta', kind: 'paid', connected: metaConnected, note: metaConnected ? undefined : 'Meta er ikke forbundet. Forbind for at se forbrug, tilskrevet omsætning og ROAS.' },
    { key: 'Google', label: 'Google Ads', kind: 'paid', connected: true, note: 'Eksempeldata: Google er ikke en rigtig forbindelse endnu.' },
    { key: 'Klaviyo', label: 'E-mail (Klaviyo)', kind: 'owned', connected: emailConnected, note: emailConnected ? 'Eksempeldata: e-mail har intet annonceforbrug, så ROAS er ikke relevant. Omsætningen vises alligevel.' : 'Klaviyo er ikke forbundet. E-mail har intet annonceforbrug; ROAS er ikke relevant.' },
  ],
  shops: () => SHOPS,
  activeShop,
  selectShop,
  settings: () => settingsFor(),
};

let current: DataSource = syntheticSource;

/** Den kilde, skærmene bruger. */
export const source = (): DataSource => current;

/** Skift kilde (fx til en API-kilde). Bruges af opstarten, ikke af skærmene. */
export function useSource(next: DataSource): void { current = next; }
