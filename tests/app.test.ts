/** Periodevalget, historiske kostpriser og nøgletal: nye tests; ingen eksisterende test eller facit er ændret. */
import { allocate, buildReport, computeDataset, emptyDataset, marginTenths, mergeImport } from '@reel/engine';
import { applyCostBook, emptyBook, type CostBook } from '@reel/screens';
import { describe, expect, it } from 'vitest';
import { buckets, measure, METRICS } from '../demo/src/app/metrics.ts';
import { defaultView, resolveView, type View } from '../demo/src/app/range.ts';
import type { World } from '../demo/src/pilot/world.ts';
import { buildDemoFile } from '../demo/data/file.ts';
import { DEMO_RULES, withRules } from '../demo/data/rules.ts';

const TODAY = '2026-11-22';
const v = (change: Partial<View>): View => ({ ...defaultView(), ...change });

describe('periode og sammenligning', () => {
  it('seneste 30 dage mod forrige lige lange periode, med præcise datoer', () => {
    const r = resolveView(v({ period: '30' }), TODAY);
    expect(r.a).toEqual({ from: '2026-10-24', to: '2026-11-22' });
    expect(r.b).toEqual({ from: '2026-09-24', to: '2026-10-23' });
  });
  it('denne måned sammenlignes kun med lige så mange dage af forrige måned', () => {
    const r = resolveView(v({ period: 'denne-maaned' }), TODAY);
    expect(r.a).toEqual({ from: '2026-11-01', to: '2026-11-22' });
    expect(r.b).toEqual({ from: '2026-10-01', to: '2026-10-22' });
    expect(r.note).toContain('lige lange');
  });
  it('sidste måned mod forrige måned hele vejen, og i år mod samme dage sidste år', () => {
    expect(resolveView(v({ period: 'sidste-maaned' }), TODAY).b).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    const year = resolveView(v({ period: 'i-aar', compare: 'sidste-aar' }), TODAY);
    expect(year.a).toEqual({ from: '2026-01-01', to: TODAY });
    expect(year.b).toEqual({ from: '2025-01-01', to: '2025-11-22' });
  });
  it('samme periode sidste år: 29. februar bliver 28., og ugedagene forklares ikke væk', () => {
    const r = resolveView(v({ period: 'egen', from: '2024-02-29', to: '2024-03-02', compare: 'sidste-aar' }), '2026-11-22');
    expect(r.b).toEqual({ from: '2023-02-28', to: '2023-03-02' });
    expect(r.note).toContain('ugedage');
  });
  it('ingen sammenligning, ugyldige datoer og en dag i dag', () => {
    expect(resolveView(v({ compare: 'ingen' }), TODAY).b).toBeNull();
    expect(resolveView(v({ period: 'egen', from: '2026-11-10', to: '2026-11-01' }), TODAY).problem).toContain('før eller samme dag');
    expect(resolveView(v({ period: 'egen', from: '2026-11-01', to: '2026-12-01' }), TODAY).problem).toContain('efter den sidste dag');
    const today = resolveView(v({ period: 'i-dag' }), TODAY);
    expect(today.a).toEqual({ from: TODAY, to: TODAY });
    expect(today.b).toEqual({ from: '2026-11-21', to: '2026-11-21' });
  });
  it('forrige måned kun for måneder; ellers forrige tilsvarende periode', () => {
    expect(resolveView(v({ period: '7', compare: 'forrige-maaned' }), TODAY).b).toEqual({ from: '2026-11-09', to: '2026-11-15' });
  });
});

describe('historiske kostpriser omskrives aldrig tavst', () => {
  const file = buildDemoFile();
  const current = withRules(mergeImport(emptyDataset(), file), DEMO_RULES);
  const book = (entries: CostBook['entries'], missing: string[] = []): CostBook => ({ ...emptyBook(), missing, entries });
  const lines = (data: ReturnType<typeof applyCostBook>, from: string, to: string) =>
    data.orders.filter((o) => o.date >= from && o.date <= to).flatMap((o) => o.lines).filter((l) => l.productId === 'hoodie');

  it('uden dato gælder prisen hele året (som før)', () => {
    const all = lines(applyCostBook(current, book({ hoodie: { now: 7200 } })), '2026-01-01', '2026-12-31');
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((l) => l.unitCost.ore === 7200)).toBe(true);
  });
  it('med en senere dato rammer prisen kun ordrer fra datoen; tidligere ordrer beholder datafilens pris', () => {
    const original = lines(current, '2026-01-01', '2026-10-31');
    const changed = lines(applyCostBook(current, book({ hoodie: { now: 9999, since: '2026-11-01' } })), '2026-01-01', '2026-10-31');
    expect(changed.map((l) => l.unitCost.ore)).toEqual(original.map((l) => l.unitCost.ore));
    const after = lines(applyCostBook(current, book({ hoodie: { now: 9999, since: '2026-11-01' } })), '2026-11-01', '2026-12-31');
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((l) => l.unitCost.ore === 9999)).toBe(true);
  });
  it('mangler varen en pris, er ordrer før datoen ukendte, medmindre en tidligere pris er skrevet', () => {
    const unknown = lines(applyCostBook(current, book({ hoodie: { now: 7200, since: '2026-11-01' } }, ['hoodie'])), '2026-01-01', '2026-10-31');
    expect(unknown.length).toBeGreaterThan(0);
    expect(unknown.every((l) => l.unitCost.ore === null)).toBe(true);
    const earlier = lines(applyCostBook(current, book({ hoodie: { now: 7200, before: 6800, since: '2026-11-01' } }, ['hoodie'])), '2026-01-01', '2026-10-31');
    expect(earlier.every((l) => l.unitCost.ore === 6800)).toBe(true);
  });
});

describe('intervaller på diagrammer: dag, uge og måned', () => {
  const file2 = buildDemoFile();
  const data2 = withRules(mergeImport(emptyDataset(), file2), DEMO_RULES);
  const computed2 = computeDataset(data2);
  const range = { from: '2026-10-24', to: '2026-11-22' };
  const world = {
    covered: (r: { from: string; to: string }) => ({ report: buildReport(computed2, r, data2), data: data2, computed: computed2 }),
    data: data2, range, today: '2026-11-22',
  } as unknown as World;
  const ctx = { world, metaConnected: false, plan: {} as never };
  const by = (id: string) => METRICS.find((m) => m.id === id)!;

  it('dage, uger og måneder summerer til periodens tal (beløb)', () => {
    for (const id of ['sales', 'costs', 'profit', 'contribution', 'ads', 'orders']) {
      const whole = measure(by(id), ctx, range, 'dag').value!;
      for (const grain of ['dag', 'uge', 'maaned'] as const) {
        const series = measure(by(id), ctx, range, grain).series;
        expect(series.reduce((a: number, v) => a + (v ?? 0), 0), `${id} ${grain}`).toBe(whole);
      }
    }
  });
  it('månedens margin regnes af månedens samlede tal, ikke som gennemsnit af procenter', () => {
    const month = measure(by('margin'), ctx, range, 'maaned');
    expect(month.series).toHaveLength(2);
    // Uafhængig forventning: salg og resultat for 24.-31. okt. med faste udgifter fordelt jævnt på de 30 dage.
    const oct = { from: '2026-10-24', to: '2026-10-31' };
    const rep = buildReport(computed2, oct, data2);
    const total = buildReport(computed2, range, data2);
    const share = allocate(total.fixed, Array.from({ length: 30 }, () => 1)).slice(0, 8).reduce((a, n) => a + n, 0);
    const expected = marginTenths(rep.totals.net - rep.totals.variable - rep.adsTotal - share - rep.totals.heldOut, rep.totals.net);
    expect(month.series[0]).toBe(expected);
    const daily = measure(by('margin'), ctx, oct, 'dag').series.filter((v): v is number => v !== null);
    const mean = Math.round(daily.reduce((a, v) => a + v, 0) / daily.length);
    expect(Math.abs(mean - (expected ?? 0))).toBeGreaterThan(0);
    expect(month.partial).toEqual([true, true]);
  });
  it('uger er syv dage fra periodens start, og sidste uge kan være delvis', () => {
    const weeks = buckets(range, 'uge');
    expect(weeks.map((w) => w.from)).toEqual(['2026-10-24', '2026-10-31', '2026-11-07', '2026-11-14', '2026-11-21']);
    expect(weeks.at(-1)).toEqual({ from: '2026-11-21', to: '2026-11-22' });
  });
});

import { roundLarge } from '../demo/src/app/whole.ts';
import { formatRatio } from '../demo/src/app/format.ts';

describe('visning i hele kroner og forholdstal', () => {
  it('runder beløb fra 100 kr. til hele kroner og lader mindre beløb stå', () => {
    expect(roundLarge('6.016,41 kr.')).toBe('6.016 kr.');
    expect(roundLarge('−1.220,00 kr. og +864,50 kr.')).toBe('−1.220 kr. og +865 kr.');
    expect(roundLarge('12.345.678,90 kr.')).toBe('12.345.679 kr.');
    expect(roundLarge('Pr. stk. 42,87 kr. og 99,99 kr.')).toBe('Pr. stk. 42,87 kr. og 99,99 kr.');
    expect(roundLarge('100,49 kr.')).toBe('100 kr.');
  });
  it('viser ROAS/MER som faktor uden enhed: 635 hundrededele er 6,35', () => {
    expect(formatRatio(635)).toBe('6,35');
    expect(formatRatio(588)).toBe('5,88');
    expect(formatRatio(null)).toBe('–');
    expect(formatRatio(1250)).toBe('12,50');
  });
});
