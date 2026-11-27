/**
 * 30 dages ekstra historik før 24. okt., så "forrige periode" findes. Egne frø: data fra
 * 24. okt. og frem er uændrede. Ingen refusioner, og alle poster er dateret før 24. okt.
 */
import { emptyDataset, mergeImport, type Dataset, type Order } from '@reel/engine';
import { buildDemoDataset, days, random, randomOrder } from './generate.ts';
import { HISTORY_RANGE } from './periods.ts';

const SEED = 20260924;

export function buildHistoryBatch(): Dataset {
  const next = random(SEED);
  const drafts = days(HISTORY_RANGE.from, HISTORY_RANGE.to).flatMap((date) => {
    const count = 2 + next(3);
    return Array.from({ length: count }, () => randomOrder(date, next));
  });
  // Numrene slutter ved #1000, så de ligger under de eksisterende ordrer.
  const first = 1001 - drafts.length;
  const orders: Order[] = drafts.map((draft, i) => {
    const number = first + i;
    return { ...draft, id: `ordre-${number}`, number, lines: draft.lines.map((l, n) => ({ ...l, id: `${number}-${n + 1}` })) };
  });

  const ads = random(SEED + 1);
  const adSpend: Dataset['adSpend'] = [];
  for (const date of days(HISTORY_RANGE.from, HISTORY_RANGE.to)) {
    adSpend.push({ date, channel: 'Meta', ore: (70 + ads(90)) * 100, source: 'Demodata' });
    if (ads(100) < 40) adSpend.push({ date, channel: 'Google', ore: (30 + ads(50)) * 100, source: 'Demodata' });
  }
  const fixedCosts: Dataset['fixedCosts'] = ['2026-09-28', '2026-10-05', '2026-10-12', '2026-10-19'].map((date) => ({
    id: `fast-${date}`, date, label: 'Abonnement og apps', ore: 8000, source: 'Demodata',
  }));
  return { orders, adSpend, fixedCosts };
}

/** Det, demoen viser: de oprindelige 30 dage plus historikken. */
export const buildFullDataset = (): Dataset =>
  mergeImport(mergeImport(emptyDataset(), buildHistoryBatch()), buildDemoDataset());
