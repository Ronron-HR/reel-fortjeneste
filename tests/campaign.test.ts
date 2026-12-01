/**
 * Kampagnen mod sidste år. Beløbene for optakten er regnet uafhængigt af motoren (direkte af datafilen),
 * og fortjenesten er den samme som sammenligningens låste tests bruger.
 */
import { buildReport, computeDataset, emptyDataset, mergeImport, type Range } from '@reel/engine';
import { campaign, campaignFlow, campaignResult, gapSentence, profitAnswer, threadUnit, type CampaignResult } from '@reel/screens';
import { describe, expect, it } from 'vitest';
import { buildDemoFile } from '../demo/data/file.ts';
import { DATA_RANGE } from '../demo/data/periods.ts';
import { DEMO_RULES, withRules } from '../demo/data/rules.ts';

const file = buildDemoFile();
const covered = [file.covered.current, file.covered.lastYear];
const found = (key: Parameters<typeof campaign>[0], custom?: Range) => campaign(key, DATA_RANGE, file.today, covered, custom);

function report(range: Range) {
  const lastYear = range.from < '2026-01-01';
  const data = lastYear ? withRules(file.lastYear, DEMO_RULES, file.covered.lastYear)
    : withRules(mergeImport(emptyDataset(), file), DEMO_RULES);
  return buildReport(computeDataset(data), range, data);
}
const resultOf = (key: Parameters<typeof campaign>[0]) => {
  const { pair } = found(key);
  return campaignResult(report(pair.a), report(pair.b));
};

describe('perioderne', () => {
  it('foreslår optakten med de præcise datoer i begge år', () => {
    expect(found('optakt')).toMatchObject({
      pair: { a: { from: '2026-11-16', to: '2026-11-22' }, b: { from: '2025-11-17', to: '2025-11-23' } }, ready: true,
    });
  });
  it('kan ikke undersøge en uge, der ikke er begyndt', () => {
    expect(found('black-week')).toMatchObject({ states: ['not-started', 'data'], ready: false });
  });
  it('lægger en egen periode ved siden af samme datoer året før, og kun med data i begge år', () => {
    expect(found('egen', { from: '2026-11-02', to: '2026-11-08' }).pair.b).toEqual({ from: '2025-11-02', to: '2025-11-08' });
    expect(found('egen', { from: '2026-09-24', to: '2026-09-30' }).ready).toBe(false);
  });
});

describe('resultatet for optakten', () => {
  const result = resultOf('optakt');

  it('viser salg, dækningsbidrag og fortjeneste til øre', () => {
    expect(result.sales).toEqual({ now: 604000, before: 585000, change: 19000 });
    expect(result.contribution).toEqual({ now: 121912, before: 206114, change: -84202 });
    expect(result.profit).toEqual({ now: 113912, before: 198114, change: -84202 });
    expect(result.gap).toBe(103202);
  });
  it('deler forskellen på poster, der summerer til den', () => {
    expect(Object.fromEntries(result.costs.map((s) => [s.key, s.effect]))).toEqual({
      cogs: -(213400 - 161100), heldOut: -35000, ads: -(91700 - 82800), fees: -(50488 - 46486), shipping: -(91500 - 88500),
    });
    expect(result.costs.reduce((a, s) => a + s.effect, 0)).toBe(-result.gap);
  });
  it('siger svaret og forskellen i ord', () => {
    expect(profitAnswer(result)).toBe('Nej. Fortjenesten var 842,02 kr. lavere end sidste år.');
    expect(gapSentence(result)).toEqual({
      happened: 'Salget steg 190,00 kr., men dækningsbidraget faldt 842,02 kr.',
      open: 'Se, hvor forskellen på 1.032,02 kr. blev af',
    });
  });
});

/** Et opdigtet regneeksempel til ordlyden: 10.000 kr. mere i salg, 3.000 kr. mere i dækningsbidrag. */
const example = (sales: number, kept: number): CampaignResult => {
  const change = (before: number, moved: number) => ({ before, now: before + moved, change: moved });
  return {
    sales: change(10_000_000, sales), contribution: change(2_000_000, kept), fixed: change(0, 0), profit: change(2_000_000, kept),
    gap: sales - kept, costs: sales === kept ? [] : [{ key: 'cogs', label: 'Højere varekøb', effect: kept - sales }],
  };
};

describe('ordlyd', () => {
  it('spørger efter de øvrige penge, når kun en del af mersalget blev', () => {
    expect(gapSentence(example(1_000_000, 300_000))).toEqual({
      happened: 'Salget steg 10.000,00 kr., men dækningsbidraget steg kun 3.000,00 kr.',
      open: 'Se, hvor de øvrige 7.000,00 kr. gik hen',
    });
  });
  it('lover ikke et tab af penge, når salget faldt', () => {
    expect(gapSentence(example(-100_000, -40_000)).open).toBe('Se, hvad forskellen på 600,00 kr. består af');
    expect(profitAnswer(example(0, 0))).toBe('Fortjenesten var den samme som sidste år.');
  });
});

describe('tråde', () => {
  const sum = (threads: { ore: number }[]) => threads.reduce((a, t) => a + t.ore, 0);

  it.each(['optakt', 'sidste-aar'] as const)('summerer for hver kilde og hvert mål (%s)', (key) => {
    const result = resultOf(key);
    const flow = campaignFlow(result)!;
    const { before, now } = result.contribution;
    expect(sum(flow.threads.filter((t) => t.from === 'base'))).toBe(before);
    expect(sum(flow.threads.filter((t) => t.to === 'end'))).toBe(now);
    for (const join of flow.joins) expect(sum(flow.threads.filter((t) => t.from === join.key)), join.key).toBe(join.ore);
    for (const leave of flow.leaves) expect(sum(flow.threads.filter((t) => t.to === leave.key)), leave.key).toBe(leave.ore);
    expect(flow.threads.every((t) => t.ore > 0 && t.ore <= flow.unit)).toBe(true);
    // Den største post går først og ligger yderst til højre.
    expect(flow.threads.at(-1)!.to).toBe(flow.leaves[0]!.key);
  });
  it('tegner ikke tråde af et negativt dækningsbidrag', () => {
    const result = example(0, -3_000_000);
    expect(campaignFlow(result)).toBeNull();
  });
  it('vælger en rund trådværdi', () => {
    expect(threadUnit(225_114, 60)).toBe(5000);
    expect(threadUnit(2_166_200, 110)).toBe(20000);
    expect(threadUnit(50, 60)).toBe(100);
  });
});
