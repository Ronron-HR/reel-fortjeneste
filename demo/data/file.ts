/** Demoens ene datafil: alle tal på skærmene regnes ud fra den. */
import type { Dataset, Range } from '@reel/engine';
import type { Attribution, CheckData } from '@reel/screens';
import { buildAttribution } from './attribution.ts';
import { buildChecks } from './checks.ts';
import { buildFullDataset } from './history.ts';
import { buildLastYearDataset } from './lastYear.ts';
import { DATA_RANGE, FULL_RANGE, LAST_YEAR_RANGE } from './periods.ts';

/** Prisen er ikke besluttet. Kun det, der er besluttet om prisen, står her. */
export interface PricingData {
  /** null = ikke besluttet. */
  price: null;
  averagingMonths: null;
  /** Regneeksemplet bruger måneder på så mange dage, så Black Friday kan vises i hele data. */
  exampleStart: string;
  exampleMonths: number;
}

export interface DemoMeta {
  store: string;
  /** Seneste datadag; fungerer som "i dag". */
  today: string;
  /** De datoer, kilderne dækker helt. */
  covered: { current: Range; lastYear: Range };
  attribution: Attribution;
  pricing: PricingData;
}

/** 2026-data øverst, som motoren læser dem; året før, kontrollerne og skærmenes øvrige oplysninger for sig. */
export type DemoFile = Dataset & { lastYear: Dataset; checks: CheckData } & DemoMeta;

export function buildDemoFile(): DemoFile {
  const current = buildFullDataset();
  return {
    ...current, lastYear: buildLastYearDataset(), checks: buildChecks(current),
    store: 'Fjordlin',
    today: DATA_RANGE.to,
    covered: { current: FULL_RANGE, lastYear: LAST_YEAR_RANGE },
    attribution: buildAttribution(current.orders),
    pricing: { price: null, averagingMonths: null, exampleStart: '2025-10-25', exampleMonths: 3 },
  };
}
