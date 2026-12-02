/** Periodevalget, historiske kostpriser og nøgletal: nye tests; ingen eksisterende test eller facit er ændret. */
import { emptyDataset, mergeImport } from '@reel/engine';
import { applyCostBook, emptyBook, type CostBook } from '@reel/screens';
import { describe, expect, it } from 'vitest';
import { defaultView, resolveView, type View } from '../demo/src/app/range.ts';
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
