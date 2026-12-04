/**
 * Datafilen og de fælles modeller. De forventede beløb (i øre) er regnet af et særskilt script direkte fra
 * data.json uden regnemotoren og skrevet ind her. Fejler en test, undersøges beregningen først.
 */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, type Range } from '@reel/engine';
import {
  AMOUNTS, amountParts, aroundBlackFriday, BLACK_FRIDAY_WINDOWS, blackFriday, christmas, dataHealth, healthSummary,
  januarySale, periodState, productParts, rangeText, refundStatus, sourceOf, visibleKpis, whyOrder, yearBefore, type AmountKey,
} from '@reel/screens';
import { buildDemoFile } from '../demo/data/file.ts';
import { buildFullDataset } from '../demo/data/history.ts';
import { DATA_RANGE, FACIT_RANGE, FULL_RANGE, LAST_7_DAYS, LAST_YEAR_RANGE } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';
import { kpis } from '../demo/src/model.ts';

const file = buildDemoFile();
const current = withRules(file);
const lastYear = withRules(file.lastYear, undefined, LAST_YEAR_RANGE);
const computed = computeDataset(current);
const computedLast = computeDataset(lastYear);
const now = (range: Range) => buildReport(computed, range, current);
const then = (range: Range) => buildReport(computedLast, range, lastYear);

describe('datafilen', () => {
  it('2026-data er de samme som før', () => {
    const before = buildFullDataset();
    expect(file.orders).toEqual(before.orders);
    expect(file.adSpend).toEqual(before.adSpend);
    expect(file.fixedCosts).toEqual(before.fixedCosts);
    expect(kpis(now(DATA_RANGE)).profit).toBe(569_641);
    expect(kpis(now(FACIT_RANGE)).profit).toBe(11_900);
  });

  it('er ens ved hver build', () => expect(buildDemoFile()).toEqual(file));

  it('året før har egne ordrenumre og kun datoer i sin periode', () => {
    const { orders, adSpend, fixedCosts } = file.lastYear;
    expect(orders).toHaveLength(376);
    expect(Math.min(...orders.map((o) => o.number))).toBe(425);
    expect(Math.max(...orders.map((o) => o.number))).toBe(800);
    expect(Math.min(...file.orders.map((o) => o.number))).toBeGreaterThan(800);
    for (const entry of [...orders, ...adSpend, ...fixedCosts]) {
      expect(entry.date >= LAST_YEAR_RANGE.from && entry.date <= LAST_YEAR_RANGE.to, entry.date).toBe(true);
    }
    expect(orders.flatMap((o) => o.refunds)).toHaveLength(27);
    expect(computedLast.orders.filter((o) => o.missing.length > 0)).toEqual([]);
  });

  // [periode, salg, betalt, refunderet, moms, ordrer, salg uden moms, varekøb, fragt, gebyr, emballage, pluk, annoncer, faste, fortjeneste]
  const EXPECTED: [string, Range, number[]][] = [
    ['samme 30 dage 2025', { from: '2025-10-24', to: '2025-11-22' }, [3_116_250, 65_000, 610_250, 86, 2_441_000, 775_000, 366_300, 78_659, 45_500, 78_800, 396_200, 32_000, 668_541]],
    ['optakten 2025', aroundBlackFriday(2025, BLACK_FRIDAY_WINDOWS.runUp), [786_250, 55_000, 146_250, 19, 585_000, 161_100, 88_500, 18_786, 10_100, 17_600, 82_800, 8_000, 198_114]],
    ['Black Week 2025', aroundBlackFriday(2025, BLACK_FRIDAY_WINDOWS.week), [1_875_100, 0, 375_020, 53, 1_500_080, 569_600, 219_900, 47_903, 28_400, 50_000, 241_600, 16_000, 326_677]],
    ['Black Friday 2025', { from: '2025-11-28', to: '2025-11-28' }, [427_850, 0, 85_570, 13, 342_280, 133_200, 54_300, 12_119, 6_900, 12_000, 43_800, 0, 79_961]],
    ['jul 2025', christmas(2025), [3_788_450, 167_500, 724_190, 103, 2_896_760, 928_800, 457_200, 93_119, 54_800, 95_600, 367_300, 32_000, 867_941]],
    ['januar 2026', januarySale(2026), [4_144_780, 176_890, 793_578, 118, 3_174_312, 1_372_900, 534_300, 105_084, 63_500, 112_400, 452_600, 32_000, 501_528]],
  ];
  it.each(EXPECTED)('%s stemmer til øret', (_name, range, e) => {
    const report = then(range);
    const t = report.totals;
    expect([t.paidGross, t.refundGross, t.vat, report.orders.filter((o) => o.hasSale).length, t.net, t.cogs, t.shipping,
      t.paymentFee, t.packaging, t.pickPack, report.adsTotal, report.fixed, kpis(report).profit]).toEqual(e);
    expect(t.heldOut).toBe(0);
  });
});

describe('forklaring ned til ordrerne', () => {
  const ranges = [DATA_RANGE, FACIT_RANGE, LAST_7_DAYS, FULL_RANGE, { from: '2026-11-15', to: '2026-11-15' }, { from: '2026-11-19', to: '2026-11-19' }];

  it('posterne summerer til rapportens tal i alle perioder', () => {
    for (const range of ranges) {
      const report = now(range);
      const t = report.totals;
      const k = kpis(report);
      const expected: Record<AmountKey, number> = {
        paid: t.paidGross, refund: t.refundGross, vat: t.vat, sales: t.net,
        saleNet: report.orders.filter((o) => o.hasSale).reduce((a, o) => a + o.result.events[0]!.totals.net, 0),
        heldOut: t.heldOut, cogs: t.cogs, shipping: t.shipping, paymentFee: t.paymentFee,
        fees: t.paymentFee + t.packaging + t.pickPack, variable: t.variable, cm1: t.net - t.heldOut - t.cogs, before: t.before,
        ads: report.adsTotal, result: report.result, after: t.after, profit: k.profit, expenses: k.expenses, fixed: report.fixed,
      };
      for (const key of Object.keys(AMOUNTS) as AmountKey[]) {
        const parts = amountParts(key, sourceOf(report, current));
        expect(parts.total.ore, `${key} ${rangeText(range)}`).toBe(expected[key]);
        expect(parts.items.reduce((a, i) => a + i.ore!, 0)).toBe(parts.total.ore);
      }
    }
  });

  it('varens poster summerer til produktets tal', () => {
    for (const range of ranges) {
      for (const row of now(range).products) {
        expect(productParts(row, 'after', range).total.ore, row.title).toBe(row.after);
        expect(productParts(row, 'net', range).total.ore).toBe(row.net);
        expect(productParts(row, 'units', range).total.ore).toBe(row.units);
        expect(productParts(row, 'returned', range).total.ore).toBe(row.returnedUnits);
        expect(productParts(row, 'beforeReturns', range).total.ore! + productParts(row, 'refundEffect', range).total.ore!).toBe(row.after);
      }
    }
  });
});

describe('hvorfor', () => {
  it('hver ordre i begge år får et svar, og svaret passer til resultatet', () => {
    for (const result of [...computed.orders, ...computedLast.orders]) {
      const why = whyOrder(result);
      const after = result.events.reduce((a, e) => a + e.totals.after, 0);
      const expected = result.missing.length ? 'unknown' : after < 0 ? 'loss' : after === 0 ? 'zero' : 'profit';
      expect(why.kind, String(result.order.number)).toBe(expected);
      expect(why.text.length).toBeGreaterThan(20);
      expect(why.short.length).toBeGreaterThan(5);
    }
  });

  it('#1042: salget dækkede varen, fragten og annoncerne', () => {
    const why = whyOrder(computed.orders.find((o) => o.order.number === 1042)!);
    expect(why.text).toBe('Omsætningen ekskl. moms på 300,00 kr. dækkede varen 72,00 kr., fragt, gebyr og pakning 59,00 kr. og annoncer 40,00 kr.');
    expect(why.short).toBe('Størst udgift: varen 72,00 kr.');
  });
});

describe('datasundhed', () => {
  const health = (range: Range) => dataHealth(now(range), current.orders, file.checks);

  it('30 dage: en ordre mangler, en kostpris mangler og et køb fejler to steder', () => {
    const checks = health(DATA_RANGE);
    expect(checks.map((c) => [c.key, c.status, c.headline])).toEqual([
      ['orders', 'wrong', '69 af 70 ordrer stemmer'],
      ['refunds', 'ok', '1 af 1 refundering stemmer'],
      ['costs', 'check', '1 af 86 varelinjer mangler kostpris'],
      ['purchases', 'check', '48 af 50 køb med samtykke sendt præcis én gang'],
      ['consent', 'ok', '50 af 69 gav samtykke, 0 sendt uden'],
    ]);
    expect(healthSummary(checks)).toBe('1 passer ikke, 2 skal tjekkes, 2 i orden');
    expect(checks[0]!.items[0]).toEqual({ label: '#1082 · 22. nov.', value: 'Findes i Shopify (350,00 kr.), mangler her' });
    for (const check of checks) expect(check.fix === null, check.key).toBe(check.status === 'ok');
  });

  it('facitugen er i orden hele vejen', () => {
    expect(health(FACIT_RANGE).map((c) => c.status)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
  });

  it('uden data er svaret "Mangler", aldrig i orden', () => {
    expect(health({ from: '2027-01-01', to: '2027-01-31' }).map((c) => c.status)).toEqual(Array(5).fill('missing'));
  });

  it('et andet beløb i udtrækket og et køb uden samtykke vises', () => {
    const checks = structuredClone(file.checks);
    checks.shop.find((s) => s.number === 1042)!.paidGross += 100;
    const sent = checks.purchases.find((p) => p.number === 1042)!;
    sent.consent = false;
    const found = dataHealth(now(FACIT_RANGE), current.orders, checks);
    expect(found[0]).toMatchObject({ status: 'wrong', headline: '2 af 3 ordrer stemmer' });
    expect(found[0]!.items[0]!.value).toBe('Her 375,00 kr., i Shopify 376,00 kr.');
    expect(found[4]).toMatchObject({ status: 'wrong', headline: '2 af 3 gav samtykke, 1 sendt uden' });
  });
});

describe('sammenligning', () => {
  it('Black Friday er dagen efter den fjerde torsdag i november', () => {
    expect([2024, 2025, 2026, 2027].map(blackFriday)).toEqual(['2024-11-29', '2025-11-28', '2026-11-27', '2027-11-26']);
  });

  it('optakten flyttes efter dagen, ikke datoen', () => {
    expect(aroundBlackFriday(2026, BLACK_FRIDAY_WINDOWS.runUp)).toEqual(LAST_7_DAYS);
    expect(aroundBlackFriday(2025, BLACK_FRIDAY_WINDOWS.runUp)).toEqual({ from: '2025-11-17', to: '2025-11-23' });
    expect(aroundBlackFriday(2025, BLACK_FRIDAY_WINDOWS.week)).toEqual({ from: '2025-11-24', to: '2025-12-01' });
    expect(yearBefore('2028-02-29')).toBe('2027-02-28');
  });

  it('det, der ikke er sket, er "Ikke begyndt"', () => {
    const covered = [FULL_RANGE, LAST_YEAR_RANGE];
    const today = DATA_RANGE.to;
    expect(periodState(christmas(2026), today, covered)).toBe('not-started');
    expect(periodState(januarySale(2027), today, covered)).toBe('not-started');
    expect(periodState(aroundBlackFriday(2026, BLACK_FRIDAY_WINDOWS.week), today, covered)).toBe('not-started');
    expect(periodState({ from: '2026-11-01', to: '2026-11-30' }, today, covered)).toBe('ongoing');
    expect(periodState(christmas(2025), today, covered)).toBe('data');
    expect(periodState({ from: '2025-09-01', to: '2025-09-30' }, today, covered)).toBe('missing');
  });

  it('sidste års refunderinger er færdige; årets er ikke', () => {
    const last = refundStatus(computedLast, { from: '2025-10-24', to: '2025-11-22' }, DATA_RANGE.to);
    expect(last.complete).toBe(true);
    expect(last.orders).toBe(86);
    const own = refundStatus(computed, DATA_RANGE, DATA_RANGE.to);
    expect(own).toMatchObject({ complete: false, open: 69, orders: 69, during: 45_000, later: 0 });
  });
});

describe('niveauer', () => {
  const known = ['a', 'b', 'c', 'd', 'e', 'f'] as const;
  it('enkel viser højst fem i brugerens rækkefølge; avanceret alle', () => {
    expect(visibleKpis('enkel', ['f', 'a', 'a', 'x', 'b', 'c', 'd', 'e'], known)).toEqual(['f', 'a', 'b', 'c', 'd']);
    expect(visibleKpis('avanceret', ['f', 'a', 'a', 'x', 'b', 'c', 'd', 'e'], known)).toEqual(['f', 'a', 'b', 'c', 'd', 'e']);
  });
});
