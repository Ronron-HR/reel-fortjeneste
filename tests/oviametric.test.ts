/** OviaMetric: diagrammets hjælpere og forsidens tal, holdt op mod facit og mod hinanden. */
import { resample, ticks } from '@reel/screens/dom';
import { describe, expect, it } from 'vitest';
import { buildDemoFile } from '../demo/data/file.ts';
import { before, createModel, METRIC_KEYS, otherRange, periodRange, valueOf, warnings } from '../demo/src/front/model.ts';

const file = buildDemoFile();
const model = createModel(file);
const sum = (values: (number | null)[]) => values.reduce<number>((a, v) => a + (v ?? 0), 0);

describe('LineChart', () => {
  it('beholder huller, når en serie får en ny længde', () => {
    expect(resample([0, 10, 20], 5)).toEqual([0, 5, 10, 15, 20]);
    expect(resample([0, null, 20], 5)).toEqual([0, null, null, null, 20]);
    expect(resample([], 2)).toEqual([null, null]);
  });
  it('har altid nul på aksen og dækker yderpunkterne', () => {
    for (const [low, high] of [[0, 0], [-28000, 194000], [5, 7], [-300, -10]] as const) {
      const found = ticks(low, high);
      expect(found).toContain(0);
      expect(found[0]!).toBeLessThanOrEqual(Math.min(0, low));
      expect(found.at(-1)!).toBeGreaterThanOrEqual(Math.max(0, high));
      expect(found.length).toBeLessThanOrEqual(9);
    }
  });
});

describe('forsidens tal', () => {
  const range = periodRange('30', file.today);
  const now = model.side(range);

  it('viser facit for 30 dage', () => {
    expect(valueOf(now, 'profit')).toBe(569641);
    expect(valueOf(now, 'margin')).toBe(263);
    expect(valueOf(model.side(otherRange('30', 'aar', file.today)), 'profit')).toBe(668541);
    expect(valueOf(model.side(before(range)), 'profit')).toBe(637392);
  });
  it('har dage, der summerer til periodens tal, for alle beløb', () => {
    for (const key of METRIC_KEYS.filter((k) => k !== 'aov' && k !== 'margin')) {
      expect(sum(model.daily(range, key)), key).toBe(valueOf(now, key));
    }
  });
  it('viser det, der mangler, som null og aldrig som 0', () => {
    const black = model.side(periodRange('bw', file.today));
    expect(black.state).toBe('not-started');
    expect(valueOf(black, 'sales')).toBeNull();
    expect(model.daily(black.range, 'sales').every((v) => v === null)).toBe(true);
    const october = model.daily(otherRange('okt', 'aar', file.today), 'sales');
    // Året før begynder 24. oktober: de første 23 dage er huller.
    expect(october.slice(0, 23).every((v) => v === null)).toBe(true);
    expect(october.slice(23).every((v) => v !== null)).toBe(true);
  });
  it('lægger Black Friday efter afstanden til dagen og advarer om ugedage og manglende data', () => {
    expect(otherRange('bw', 'event', file.today)).toEqual({ from: '2025-11-24', to: '2025-12-01' });
    expect(otherRange('30', 'ugedag', file.today)).toEqual({ from: '2025-10-25', to: '2025-11-23' });
    expect(warnings(model, now, model.side(otherRange('30', 'aar', file.today)), 'aar').join(' ')).toContain('Dag 1 er lør i A og fre i B');
    expect(warnings(model, now, model.side(otherRange('30', 'ugedag', file.today)), 'ugedag').join(' ')).not.toContain('Dag 1');
  });
});
