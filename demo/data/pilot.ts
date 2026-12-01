/**
 * Opdigtede oplysninger, som pilotoplevelsen bruger ud over ordrerne: varenumre, kampagneperioder,
 * annoncekonti, banksaldo og planlagte betalinger. I en rigtig butik kommer de fra Shopify, Meta, banken og
 * butiksejeren selv (typerne står i packages/screens/src/contracts.ts). Ingen beløb her ændrer salg eller
 * fortjeneste.
 */
import type { CashInput, CampaignPeriod, CatalogEntry, MetaAccount } from '@reel/screens';
import { PRODUCTS } from './generate.ts';
import { COSTS_2025 } from './lastYear.ts';

const META: Record<string, { sku: string; variants: string; mark: string }> = {
  't-shirt': { sku: 'FJ-TS-01', variants: 'S–XL, hvid og sort', mark: '#b57f22' },
  hoodie: { sku: 'FJ-HD-01', variants: 'S–XL, mørkegrøn', mark: '#006f4d' },
  stroemper: { sku: 'FJ-ST-02', variants: '2-pak, str. 39–46', mark: '#2f6d9f' },
  kasket: { sku: 'FJ-KA-01', variants: 'Én størrelse', mark: '#6a559c' },
  sweatshirt: { sku: 'FJ-SW-01', variants: 'S–XL, sand', mark: '#b83a6b' },
  mulepose: { sku: 'FJ-MU-01', variants: 'Natur', mark: '#7d8a85' },
};

/** Varerne, som butikken kender dem. Kostprisen "i dag" og i 2025 er demoens prisliste. */
export const CATALOG: CatalogEntry[] = PRODUCTS.map((p) => ({
  productId: p.id, title: p.title, ...META[p.id]!, price: p.price,
  listCostNow: p.costs.at(-1)!.ore, listCostBefore: COSTS_2025[p.id]!,
  since: p.costs.at(-1)!.from, source: 'CSV-import (demo)',
}));

/** Øvelsen i opsætningen: her har butikken ikke udfyldt kostpriser. */
export const PILOT_MISSING = ['hoodie', 'sweatshirt', 'kasket', 'mulepose'];

/** Kampagner, butiksejeren selv har markeret. Perioderne er opdigtede. */
export const CAMPAIGN_PERIODS: CampaignPeriod[] = [
  { id: 'optakt-26', name: 'Optakt til Black Friday 2026', inText: 'optakten til Black Friday 2026', from: '2026-11-16', to: '2026-11-29' },
  { id: 'optakt-25', name: 'Optakt til Black Friday 2025', inText: 'optakten til Black Friday 2025', from: '2025-11-17', to: '2025-11-30' },
  { id: 'black-25', name: 'Black Week 2025', inText: 'Black Week 2025', from: '2025-11-24', to: '2025-12-01' },
  { id: 'jul-25', name: 'Julegaver 2025', inText: 'julehandlen 2025', from: '2025-12-08', to: '2025-12-21' },
  { id: 'januar-26', name: 'Januarudsalg 2026', inText: 'januarudsalget 2026', from: '2026-01-02', to: '2026-01-15' },
  { id: 'sommer-26', name: 'Sommerudsalg 2026', inText: 'sommerudsalget 2026', from: '2026-07-01', to: '2026-07-14' },
  { id: 'sommer-25', name: 'Sommer 2025', inText: 'sommeren 2025', from: '2025-07-01', to: '2025-07-14' },
];

export const META_ACCOUNTS: MetaAccount[] = [
  { id: 'fjordlin-dkk', name: 'Fjordlin annoncekonto', detail: 'DKK · aktiv', outcome: 'ok' },
  { id: 'fjordlin-gammel', name: 'Fjordlin (gammel konto)', detail: 'DKK · synkronisering fejler i demoen', outcome: 'sync-failed' },
  { id: 'bureau', name: 'Bureauets konto', detail: 'EUR · du har ikke læseadgang i demoen', outcome: 'no-permission' },
];

export const META_SYNCED = { date: '2026-11-22', time: '06.00' };

/**
 * Banken: en saldo, butiksejeren selv har skrevet, og betalinger, der ikke kan udledes af ordrerne.
 * Resten (udbetalinger, annoncer, fragt, faste udgifter og moms) regnes ud fra demoens data.
 */
export const CASH: CashInput = {
  opening: { date: '2026-07-01', ore: 3_300_000 },
  purchases: [
    { date: '2026-07-20', label: 'Varekøb: sommervarer', ore: 1_050_000, certainty: 'betalt' },
    { date: '2026-08-24', label: 'Varekøb: efterår, 1. rate', ore: 1_400_000, certainty: 'betalt' },
    { date: '2026-10-12', label: 'Varekøb: efterår, 2. rate', ore: 1_650_000, certainty: 'betalt' },
    { date: '2026-12-02', label: 'Varekøb: hoodies til vinter', ore: 3_800_000, certainty: 'aftalt' },
    { date: '2027-01-11', label: 'Varekøb: forårsprøver', ore: 600_000, certainty: 'skøn' },
  ],
  planned: [
    { date: '2026-12-15', label: 'Julegaver til pakker og ekstra pakkehjælp', ore: 220_000, certainty: 'skøn' },
    { date: '2027-01-20', label: 'Revisor, årsafslutning', ore: 650_000, certainty: 'aftalt' },
  ],
  payoutDays: { Kort: 3, MobilePay: 2, Klarna: 14 },
  /** Halvårsmoms: 2. halvår 2026 skal betales 1. marts 2027 (skat.dk, hentet 1. dec. 2026). */
  vat: [
    { from: '2026-01-01', to: '2026-06-30', due: '2026-09-01', label: 'Moms for 1. halvår 2026' },
    { from: '2026-07-01', to: '2026-12-31', due: '2027-03-01', label: 'Moms for 2. halvår 2026' },
  ],
};
