/** Demoens ene datafil: alle tal på skærmene regnes ud fra den. */
import type { Dataset } from '@reel/engine';
import type { CheckData } from '@reel/screens';
import { buildChecks } from './checks.ts';
import { buildFullDataset } from './history.ts';
import { buildLastYearDataset } from './lastYear.ts';

/** 2026-data øverst, som motoren læser dem; året før og kontrollerne for sig. */
export type DemoFile = Dataset & { lastYear: Dataset; checks: CheckData };

export function buildDemoFile(): DemoFile {
  const current = buildFullDataset();
  return { ...current, lastYear: buildLastYearDataset(), checks: buildChecks(current) };
}
