/**
 * Modellerne bag Sammenligning, Annoncer og sporing, Pris og forklaringerne. De forventede tal er regnet af et
 * særskilt script direkte fra data.json uden skærmpakken og skrevet ind her.
 */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, type Range } from '@reel/engine';
import {
  averageOrders, campaignRows, changeSentence, channelBreakdown, channelRows, dayPairs, explainAdShare, explainCost, explainVat,
  monthValues, monthVolumes, orderAdvice, periodProfit, presetPair, productPairs, profitBridge, tracking, type ChannelFigure,
} from '@reel/screens';
import { buildDemoFile } from '../demo/data/file.ts';
import { DATA_RANGE, FACIT_RANGE, FULL_RANGE, LAST_7_DAYS, LAST_YEAR_RANGE } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';
import { campaignRows as conceptCampaigns } from '../demo/src/concept.ts';
import { kpis } from '../demo/src/model.ts';

const file = buildDemoFile();
const current = withRules(file);
const lastYear = withRules(file.lastYear, undefined, LAST_YEAR_RANGE);
const computed = computeDataset(current);
const computedLast = computeDataset(lastYear);
const now = (range: Range) => buildReport(computed, range, current);
const then = (range: Range) => buildReport(computedLast, range, lastYear);
const RANGES = [DATA_RANGE, FACIT_RANGE, LAST_7_DAYS, FULL_RANGE, { from: '2026-11-15', to: '2026-11-15' }, { from: '2026-11-19', to: '2026-11-19' }];

describe('hvad ændrede sig', () => {
  const before = { from: '2025-10-24', to: '2025-11-22' };

  it('periodens fortjeneste er den samme som overblikkets', () => {
    for (const range of RANGES) expect(periodProfit(now(range))).toBe(kpis(now(range)).profit);
    expect(periodProfit(now(DATA_RANGE))).toBe(569_641);
  });

  it('trinene summerer til forskellen til øre, også på tværs af år', () => {
    for (const [a, b] of [[now(DATA_RANGE), then(before)], [now(LAST_7_DAYS), now(FACIT_RANGE)], [then(before), now(DATA_RANGE)]] as const) {
      expect(profitBridge(a, b).reduce((s, x) => s + x.effect, 0)).toBe(periodProfit(a) - periodProfit(b));
    }
    expect(periodProfit(now(DATA_RANGE)) - periodProfit(then(before))).toBe(569_641 - 668_541);
  });

  it('sætningen siger retningen og det største bidrag i samme retning', () => {
    const text = changeSentence(now(DATA_RANGE), then(before), 'samme dage 2025');
    expect(text).toContain('989,00 kr. lavere end samme dage 2025');
    expect(text).toContain('Største bidrag: mindre omsætning ekskl. moms');
    expect(changeSentence(now(DATA_RANGE), now(DATA_RANGE), 'sidst')).toBe('Fortjenesten er den samme som sidst.');
  });
});

describe('kanaler', () => {
  it('rækkerne summerer til salg, annoncer og resultat i alle perioder', () => {
    for (const range of RANGES) {
      const report = now(range);
      const { rows, none, total } = channelRows(report, current.adSpend, file.attribution);
      const sum = (key: 'sales' | 'spend' | 'profit') => [...rows, none].reduce((a, r) => a + r[key], 0);
      expect(sum('sales')).toBe(report.totals.net);
      expect(sum('spend')).toBe(report.adsTotal);
      expect(sum('profit')).toBe(report.result);
      expect([total.sales, total.spend, total.profit]).toEqual([report.totals.net, report.adsTotal, report.result]);
    }
  });

  it.each([
    ['30 dage', DATA_RANGE, [837_400, 284_500], [324_800, 56_900], 1_004_000],
    ['7 dage', LAST_7_DAYS, [253_000, 76_800], [103_000, 14_900], 248_000],
    ['facit', FACIT_RANGE, [28_000, 15_000], [0, 0], 50_000],
  ] as const)('salg og annoncer stemmer med facit: %s', (_name, range, meta, google, rest) => {
    const { rows, none } = channelRows(now(range), current.adSpend, file.attribution);
    expect(rows.map((r) => [r.key, r.sales, r.spend])).toEqual([['Meta', ...meta], ['Google', ...google]]);
    expect(none.sales).toBe(rest);
  });

  it('kampagnerne deler kanalens udgift uden rest og svarer til konceptsidens kobling', () => {
    const report = now(DATA_RANGE);
    const rows = campaignRows(report, current.adSpend, file.attribution);
    expect(rows.reduce((a, r) => a + r.spend, 0)).toBe(report.adsTotal);
    const concept = conceptCampaigns(report, current);
    expect(rows.map((r) => [r.key, r.spend, r.profit])).toEqual(concept.map((c) => [c.campaign.id, c.spend, c.profit]));
  });

  it('posterne bag hvert tal summerer til tallet', () => {
    const { rows, none } = channelRows(now(DATA_RANGE), current.adSpend, file.attribution);
    for (const row of [...rows, none]) {
      for (const figure of ['spend', 'sales', 'profit', 'perKrone', 'roas'] as ChannelFigure[]) {
        for (const part of channelBreakdown(row, figure).parts ?? []) {
          expect(part.items.reduce((a, i) => a + (i.ore ?? 0), 0), `${row.label} ${figure}`).toBe(part.total.ore);
        }
      }
    }
  });
});

describe('sporing', () => {
  it.each([
    ['30 dage', DATA_RANGE, [70, 69, 49, 43, 6, 42, 1, 50, 19, 1, 49, 45]],
    ['7 dage', LAST_7_DAYS, [21, 20, 11, 8, 3, 7, 1, 12, 8, 1, 11, 11]],
    ['facit', FACIT_RANGE, [3, 3, 3, 3, 0, 3, 0, 3, 0, 0, 3, 3]],
  ] as const)('%s', (_name, range, expected) => {
    const t = tracking(file.checks, range);
    expect([t.shop, t.orders.length, t.server.length, t.browser.length, t.extra.length, t.deduplicated.length, t.doubled.length,
      t.consented.length, t.declined.length, t.unsent.length, t.sent.length, t.matched.length]).toEqual(expected);
  });
});

describe('sammenligningens valg', () => {
  const today = file.today;

  it('Black Friday sammenlignes efter dagen, jul og januar efter datoen', () => {
    expect(presetPair('optakt', DATA_RANGE, today)).toEqual({ a: { from: '2026-11-16', to: '2026-11-22' }, b: { from: '2025-11-17', to: '2025-11-23' } });
    expect(presetPair('black-week', DATA_RANGE, today)).toEqual({ a: { from: '2026-11-23', to: '2026-11-30' }, b: { from: '2025-11-24', to: '2025-12-01' } });
    expect(presetPair('januar', DATA_RANGE, today)).toEqual({ a: { from: '2027-01-01', to: '2027-01-31' }, b: { from: '2026-01-01', to: '2026-01-31' } });
    expect(presetPair('maaned', DATA_RANGE, today)).toEqual({ a: { from: '2026-11-01', to: '2026-11-22' }, b: { from: '2026-10-01', to: '2026-10-22' } });
    expect(presetPair('sidste-aar', DATA_RANGE, today).b).toEqual({ from: '2025-10-24', to: '2025-11-22' });
  });

  it('dagene parres i rækkefølge, og den korte periode står tom til sidst', () => {
    const pairs = dayPairs({ a: { from: '2026-11-16', to: '2026-11-18' }, b: { from: '2025-11-17', to: '2025-11-18' } });
    expect(pairs).toEqual([{ a: '2026-11-16', b: '2025-11-17' }, { a: '2026-11-17', b: '2025-11-18' }, { a: '2026-11-18', b: null }]);
  });

  it('varerne i begge perioder står side om side og summerer', () => {
    const [a, b] = [now(DATA_RANGE), then({ from: '2025-10-24', to: '2025-11-22' })];
    const rows = productPairs(a, b);
    expect(rows.reduce((s, r) => s + (r.a?.profit ?? 0), 0)).toBe(a.products.reduce((s, r) => s + r.after, 0));
    expect(rows.reduce((s, r) => s + (r.b?.units ?? 0), 0)).toBe(b.products.reduce((s, r) => s + r.units, 0));
  });

  it('måneder uden data er tomme, og delvise måneder er mærket', () => {
    const months = monthValues(2026, [file.covered.current, file.covered.lastYear], (range) =>
      (range.from >= FULL_RANGE.from ? now(range) : range.to <= LAST_YEAR_RANGE.to ? then(range) : null));
    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({ month: 1, partial: false, range: { from: '2026-01-01', to: '2026-01-31' } });
    expect(months[0]!.profit).toBe(501_528);
    expect(months[5]).toMatchObject({ month: 6, profit: null, range: null });
    expect(months[8]).toMatchObject({ month: 9, partial: true });
    expect(months[11]).toMatchObject({ month: 12, profit: null });
  });
});

describe('prisprincippet uden priser', () => {
  it('Black Friday-måneden og gennemsnittet stemmer med facit', () => {
    const months = monthVolumes(file.lastYear.orders, file.pricing.exampleStart, file.pricing.exampleMonths);
    expect(months.map((m) => [m.from, m.to, m.orders.length])).toEqual(
      [['2025-10-25', '2025-11-23', 85], ['2025-11-24', '2025-12-23', 150], ['2025-12-24', '2026-01-22', 104]]);
    expect(averageOrders(months)).toBe(113);
    expect(averageOrders([])).toBe(0);
  });

  it('datafilen rummer ingen priser', () => {
    expect(file.pricing.price).toBeNull();
    expect(file.pricing.averagingMonths).toBeNull();
  });
});

describe('ordrens linjer', () => {
  const of = (number: number) => computed.orders.find((o) => o.order.number === number)!;

  it('dagens annonceandele summerer til dagens udgift på alle salgsdage', () => {
    for (const order of computed.orders) {
      const sameDay = computed.orders.filter((o) => o.order.date === order.order.date);
      const spend = current.adSpend.filter((a) => a.date === order.order.date).reduce((s, a) => s + a.ore, 0);
      expect(explainAdShare(order, sameDay, spend).parts![0]!.total.ore).toBe(spend);
    }
  });

  it('moms og kostpris stemmer med motorens ordreresultat', () => {
    expect(explainVat(of(1056)).rows.at(-1)!.ore).toBe(6_000);
    expect(explainVat(of(1042)).rows.at(-1)!.ore).toBe(7_500);
    const order = of(1042);
    expect(explainCost(order, order.order.lines[0]!.id).rows.at(-1)!.ore).toBe(order.events[0]!.totals.cogs);
  });

  it('forslag kun ved tab, og aldrig når data mangler', () => {
    const facts = { minimum: 17_545, returns: new Map() };
    expect(orderAdvice(of(1062), facts)).toContain('175,45 kr.');
    expect(orderAdvice(of(1042), facts)).toBeNull();
    for (const order of computed.orders.filter((o) => o.missing.length > 0)) expect(orderAdvice(order, facts)).toBeNull();
    const returns = (returned: number, sold: number, share: number) => ({ minimum: null, returns: new Map([['hoodie', { sold, returned, share }]]) });
    expect(orderAdvice(of(1056), returns(1, 26, 38))).toContain('ikke et mønster');
    expect(orderAdvice(of(1056), returns(5, 26, 192))).toContain('størrelsesguiden');
  });
});
