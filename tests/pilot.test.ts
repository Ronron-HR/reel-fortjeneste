/**
 * Pilotoplevelsen: tidslinjen, sammenligningerne, kostpriserne, udviklingen, likviditeten og Meta-tallene.
 * Alt regnes af motoren; her kontrolleres, at de nye data og modeller hænger sammen med de låste data.
 */
import { buildReport, computeDataset, emptyDataset, mergeImport, type Dataset, type Range } from '@reel/engine';
import {
  applyCostBook, applyExtras, cashPlan, comparison, emptyBook, figures, forecast, leads, metaPeriod, missingProducts, monthly,
  seasons, trust, years, campaignRows, periodProfit, contribution, type CostBook,
} from '@reel/screens';
import { describe, expect, it } from 'vitest';
import { buildAttribution } from '../demo/data/attribution.ts';
import { buildDemoFile } from '../demo/data/file.ts';
import { methodOf } from '../demo/data/payments.ts';
import { CAMPAIGN_PERIODS, CASH, PILOT_MISSING } from '../demo/data/pilot.ts';
import { DATA_RANGE } from '../demo/data/periods.ts';
import { DEMO_RULES, withRules } from '../demo/data/rules.ts';
import { buildEarlierHistory, TIMELINE } from '../demo/data/timeline.ts';

const file = buildDemoFile();
const current = withRules(mergeImport(emptyDataset(), file), DEMO_RULES);
const lastYear = withRules(file.lastYear, DEMO_RULES, file.covered.lastYear);
const earlier = buildEarlierHistory();
const merged = (): Dataset => mergeImport(mergeImport(mergeImport(emptyDataset(), earlier), file.lastYear), mergeImport(emptyDataset(), file));
const timeline = withRules(merged(), DEMO_RULES, TIMELINE);
const computed = computeDataset(timeline);
const report = (range: Range) => buildReport(computed, range, timeline);
const only = (data: Dataset, range: Range) => buildReport(computeDataset(data), range, data);

describe('tidslinjen', () => {
  it('dækker 1. jan. 2025 til sidste datadag uden huller i den nye historik', () => {
    const covered = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
    const dates = new Set(earlier.adSpend.filter((a) => a.channel === 'Meta').map((a) => a.date));
    expect(dates.size).toBe(covered('2025-01-01', '2025-10-23') + covered('2026-02-01', '2026-09-23'));
    expect(TIMELINE).toEqual({ from: '2025-01-01', to: file.today });
  });

  it('flytter ikke de låste perioder: samme totaler som datafilens egne rapporter', () => {
    for (const [range, data] of [[DATA_RANGE, current], [file.covered.lastYear, lastYear], [{ from: '2026-09-24', to: '2026-10-23' }, current]] as const) {
      const [a, b] = [report(range), only(data, range)];
      expect(a.totals).toEqual(b.totals);
      expect(periodProfit(a)).toBe(periodProfit(b));
      expect(a.fixed).toBe(b.fixed);
      expect(a.adsTotal).toBe(b.adsTotal);
    }
  });

  it('har ingen ordre-id to gange og ingen refusion, der lander i de eksisterende data', () => {
    const ids = timeline.orders.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const order of earlier.orders) {
      for (const refund of order.refunds) {
        expect(refund.date < '2025-10-24' || (refund.date >= '2026-02-01' && refund.date < '2026-09-24')).toBe(true);
      }
    }
  });

  it('er sæsonbestemt: flere hoodies end kasketter om vinteren, omvendt om sommeren', () => {
    const months = monthly(report, TIMELINE);
    const units = (y: number, m: number, id: string) => months.find((x) => x.year === y && x.month === m)!.units[id] ?? 0;
    const sum = (id: string, list: number[]) => list.reduce((a, m) => a + units(2025, m, id), 0);
    expect(sum('hoodie', [12, 1, 2])).toBeGreaterThan(sum('hoodie', [6, 7, 8]));
    expect(sum('kasket', [6, 7, 8])).toBeGreaterThan(sum('kasket', [12, 1, 2]));
  });
});

describe('sammenligninger', () => {
  const covered = TIMELINE;
  const today = file.today;
  const mode = (id: Parameters<typeof comparison>[0], options = {}) => comparison(id, today, covered, options);

  it('lægger den nuværende måned ved siden af lige så mange dage i forrige måned', () => {
    expect(mode('maaned')).toMatchObject({ ready: true, a: { from: '2026-11-01', to: '2026-11-22' }, b: { from: '2026-10-01', to: '2026-10-22' } });
  });
  it('lægger samme måned sidste år ved siden af med de samme datoer', () => {
    expect(mode('samme-maaned')).toMatchObject({ a: { from: '2026-11-01', to: '2026-11-22' }, b: { from: '2025-11-01', to: '2025-11-22' } });
  });
  it('tager sidste hele måned mod måneden før', () => {
    expect(mode('sidste-maaned')).toMatchObject({ a: { from: '2026-10-01', to: '2026-10-31' }, b: { from: '2026-09-01', to: '2026-09-30' } });
  });
  it('sammenligner år til dato med samme datoer sidste år', () => {
    expect(mode('aar-til-dato')).toMatchObject({ a: { from: '2026-01-01', to: '2026-11-22' }, b: { from: '2025-01-01', to: '2025-11-22' } });
  });
  it('kan ikke sammenligne hele 2025 med 2024, og siger hvorfor', () => {
    expect(mode('helaar')).toMatchObject({ ready: false, instead: 'aar-til-dato' });
    expect(mode('helaar').note).toContain('2024');
  });
  it('følger Black Friday-dagen og kalder det, der ikke er begyndt, "ikke begyndt" i stedet for 0', () => {
    const friday = mode('black-friday');
    expect(friday).toMatchObject({ ready: false, instead: 'optakt', a: { from: '2026-11-27', to: '2026-11-27' }, b: { from: '2025-11-28', to: '2025-11-28' } });
    expect(friday.note).toContain('begynder');
    expect(mode('black-week')).toMatchObject({ ready: false, b: { from: '2025-11-24', to: '2025-12-01' } });
  });
  it('lægger optakten ved siden af optakten sidste år efter afstanden til Black Friday', () => {
    expect(mode('optakt')).toMatchObject({ ready: true, a: { from: '2026-11-16', to: '2026-11-22' }, b: { from: '2025-11-17', to: '2025-11-23' } });
  });
  it('tæller lige mange dage, når en kampagne stadig kører', () => {
    const found = mode('kampagner', { pick: ['optakt-26', 'black-25'], campaigns: CAMPAIGN_PERIODS });
    expect(found.ready).toBe(true);
    expect(found.a).toEqual({ from: '2026-11-16', to: '2026-11-22' });
    expect(found.b).toEqual({ from: '2025-11-24', to: '2025-11-30' });
    expect(found.note).toContain('stadig');
  });
  it('afviser to ens kampagner og perioder uden data', () => {
    expect(mode('kampagner', { pick: ['black-25', 'black-25'], campaigns: CAMPAIGN_PERIODS }).ready).toBe(false);
    expect(mode('egen', { custom: { a: { from: '2024-01-01', to: '2024-01-31' }, b: { from: '2025-01-01', to: '2025-01-31' } } }).ready).toBe(false);
    expect(mode('egen', { custom: { a: { from: '2026-11-10', to: '2026-11-01' }, b: { from: '2025-11-01', to: '2025-11-10' } } }).ready).toBe(false);
  });
  it('klipper en egen periode, der kører, til i dag og stiller den anden lige lang', () => {
    const found = mode('egen', { custom: { a: { from: '2026-11-15', to: '2026-12-15' }, b: { from: '2025-11-15', to: '2025-12-15' } } });
    expect(found).toMatchObject({ ready: true, a: { from: '2026-11-15', to: '2026-11-22' }, b: { from: '2025-11-15', to: '2025-11-22' } });
  });
});

describe('kostpriser', () => {
  const full = (data: Dataset, range: Range) => only(data, range);
  const book = (partial: Partial<CostBook> = {}): CostBook => ({ ...emptyBook(), ...partial });
  const lacking = book({ missing: PILOT_MISSING });

  it('lader data være, når intet er skrevet', () => {
    expect(applyCostBook(current, emptyBook())).toBe(current);
  });
  it('holder salg uden kostpris ude af fortjenesten og kalder tallet foreløbigt', () => {
    const base = full(current, DATA_RANGE);
    const gap = full(applyCostBook(current, lacking), DATA_RANGE);
    expect(gap.totals.heldOut).toBeGreaterThan(base.totals.heldOut);
    expect(periodProfit(gap)).toBeLessThan(periodProfit(base));
    expect(trust(gap).level).toBe('preliminary');
    expect(trust(base).level).not.toBe('complete');
  });
  it('giver samme fortjeneste som facit, når alle priser er skrevet som prislisten', () => {
    const entries = Object.fromEntries(PILOT_MISSING.map((id) => [id, { now: file.orders.find((o) => o.lines.some((l) => l.productId === id))!.lines.find((l) => l.productId === id)!.unitCost.ore! }]));
    const filled = applyCostBook(current, book({ missing: PILOT_MISSING, entries }));
    // Kostprisen på #1071 mangler i selve datafilen; en pris på varen udfylder den linje.
    expect(full(filled, DATA_RANGE).totals.heldOut).toBe(0);
    expect(trust(full(filled, DATA_RANGE)).level).not.toBe('preliminary');
    const sweatshirt = filled.orders.flatMap((o) => o.lines).filter((l) => l.productId === 'sweatshirt' && l.unitCost.ore !== null);
    expect(sweatshirt.length).toBeGreaterThan(0);
  });
  it('arver aldrig dagens pris tavst: sidste år mangler, til butiksejeren bekræfter eller skriver en pris', () => {
    const now = { hoodie: { now: 7200 } };
    const before = (v: CostBook['entries']) => applyCostBook(lastYear, book({ missing: ['hoodie'], entries: v })).orders
      .filter((o) => o.date < '2026-01-01').flatMap((o) => o.lines).filter((l) => l.productId === 'hoodie');
    expect(before(now).every((l) => l.unitCost.ore === null)).toBe(true);
    const same = before({ hoodie: { now: 7200, before: 'same' } });
    expect(same.every((l) => l.unitCost.ore === 7200 && l.unitCost.source === 'Skøn: nuværende kostpris')).toBe(true);
    const own = before({ hoodie: { now: 7200, before: 6900 } });
    expect(own.every((l) => l.unitCost.ore === 6900)).toBe(true);
  });
  it('rangerer de varer, der betyder mest for salget, først', () => {
    const rows = missingProducts([applyCostBook(current, lacking), applyCostBook(lastYear, lacking)], DATA_RANGE, file.covered.lastYear);
    expect(rows.map((r) => r.productId).sort()).toEqual([...PILOT_MISSING].sort());
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.now + rows[i - 1]!.before).toBeGreaterThanOrEqual(rows[i]!.now + rows[i]!.before);
  });
  it('lægger egne udgifter til som skøn og lader dem summere præcist pr. måned', () => {
    const extra = applyExtras(current, { fixedMonthly: 300_000, adsMonthly: 150_000 }, { from: '2026-11-01', to: '2026-11-30' });
    const added = extra.fixedCosts.filter((f) => f.id.startsWith('egen-'));
    expect(added).toHaveLength(30);
    expect(added.reduce((a, f) => a + f.ore, 0)).toBe(300_000);
    expect(added.every((f) => f.source === 'Skøn: regel')).toBe(true);
    expect(extra.adSpend.filter((a) => a.channel === 'Andet').reduce((a, x) => a + x.ore, 0)).toBe(150_000);
  });
});

describe('udvikling', () => {
  const months = monthly(report, TIMELINE);
  it('har 23 måneder, hvor kun den sidste ikke er slut, og månederne summerer til hele perioden', () => {
    expect(months).toHaveLength(23);
    expect(months.filter((m) => m.partial).map((m) => `${m.year}-${m.month}`)).toEqual(['2026-11']);
    const all = report(TIMELINE);
    expect(months.reduce((a, m) => a + m.sales, 0)).toBe(all.totals.net);
    expect(months.reduce((a, m) => a + m.profit, 0)).toBe(periodProfit(all));
    expect(months.reduce((a, m) => a + m.contribution, 0)).toBe(contribution(all));
  });
  it('skelner dækningsbidrag fra fortjeneste efter faste udgifter', () => {
    const f = figures(report(DATA_RANGE));
    expect(f.contribution - f.profit).toBe(report(DATA_RANGE).fixed);
  });
  it('år til dato og hele 2025 stemmer med månederne', () => {
    const y = years(report, file.today);
    expect(y.last.figures.sales).toBe(months.filter((m) => m.year === 2025).reduce((a, m) => a + m.sales, 0));
    expect(y.now.range).toEqual({ from: '2026-01-01', to: '2026-11-22' });
    expect(y.same.range).toEqual({ from: '2025-01-01', to: '2025-11-22' });
  });
  it('finder sæson for hver vare og et skøn for december, der ikke er en garanti', () => {
    const found = seasons(months, 2025);
    const hoodie = found.find((s) => s.productId === 'hoodie')!;
    expect(hoodie.units).toHaveLength(12);
    expect(hoodie.peak.share).toBeGreaterThan(25);
    const next = forecast(months, file.today)!;
    expect(next).toMatchObject({ month: 12, year: 2026 });
    expect(next.low).toBeLessThan(next.mid);
    expect(next.mid).toBeLessThan(next.high);
  });
});

describe('hvad bør jeg undersøge', () => {
  it('lægger manglende data øverst og siger ikke hvorfor noget skete', () => {
    const data = applyCostBook(current, { missing: PILOT_MISSING, entries: {} });
    const a = only(data, { from: '2026-11-01', to: '2026-11-22' });
    const b = only(data, { from: '2026-10-01', to: '2026-10-22' });
    const found = leads(a, b, { a: 'november', b: 'oktober' }, 3);
    expect(found[0]!.kind).toBe('data');
    expect(found.length).toBeLessThanOrEqual(4);
    expect(found.some((l) => l.kind === 'returns')).toBe(true);
    // Det, der ses i tallene, må ikke påstå en årsag; "se, om det skyldes" er en opfordring, ikke en påstand.
    for (const lead of found.filter((l) => l.kind !== 'data')) expect(lead.observed).not.toMatch(/fordi|skyldes|på grund af/);
  });
});

describe('likviditet', () => {
  const plan = (own: number | null = null, salesPercent = 100) => cashPlan(timeline, CASH, file.today, methodOf, { own, salesPercent, extra: [], weeks: 15 });
  it('regner saldoen fra startsaldoen og ikke fra fortjenesten', () => {
    const base = plan();
    expect(base.history[0]!.date).toBe(CASH.opening.date);
    expect(base.history.at(-1)!.ore).toBe(base.computed);
    expect(base.balance).toBe(base.computed);
    expect(plan(5_000_000).unexplained).toBe(5_000_000 - base.computed);
  });
  it('viser udbetalinger på vej og næste momsfrist uden at bruge fortjenesten', () => {
    const base = plan();
    expect(base.pending.length).toBeGreaterThan(0);
    expect(base.pending.every((p) => p.date > file.today)).toBe(true);
    expect(base.nextVat).toMatchObject({ due: '2027-03-01', soFar: true });
    expect(base.nextVat.ore).toBeGreaterThan(0);
  });
  it('viser en butik, der tjener penge, men kommer tæt på bunden: positiv saldo hele vejen, og et lavpunkt langt under i dag', () => {
    const base = plan();
    expect(Math.min(...base.history.map((d) => d.ore))).toBeGreaterThan(0);
    expect(base.lowest.ore).toBeGreaterThan(0);
    expect(base.lowest.ore).toBeLessThan(base.balance * 0.6);
  });
  it('har et lavpunkt, og lavere salg giver en lavere slutsaldo', () => {
    const [base, weak] = [plan(), plan(null, 80)];
    expect(base.weeks).toHaveLength(15);
    expect(base.ahead).toHaveLength(15 * 7);
    expect(base.ahead.at(-1)!.ore).toBe(base.weeks.at(-1)!.end);
    expect(Math.min(...base.ahead.map((d) => d.ore))).toBe(base.lowest.ore);
    expect(base.lowest.ore).toBeLessThanOrEqual(base.balance);
    expect(weak.weeks.at(-1)!.end).toBeLessThan(base.weeks.at(-1)!.end);
  });
});

describe('Meta', () => {
  const attribution = buildAttribution(timeline.orders);
  const range = { from: '2026-11-01', to: '2026-11-22' };
  const found = metaPeriod(report(range), timeline.adSpend, timeline.orders, attribution);
  it('fordeler Meta-udgiften på kampagner uden rest og som siden Annoncer og sporing', () => {
    const meta = timeline.adSpend.filter((a) => a.channel === 'Meta' && a.date >= range.from && a.date <= range.to).reduce((a, x) => a + x.ore, 0);
    expect(found.spend).toBe(meta);
    expect(found.campaigns.reduce((a, c) => a + c.spend, 0)).toBe(meta);
    const rows = campaignRows(report(range), timeline.adSpend, attribution);
    for (const c of found.campaigns) expect(rows.find((r) => r.key === c.id)?.spend ?? 0).toBe(c.spend);
  });
  it('holder butikkens salg og Metas tilskrevne værdi adskilt', () => {
    expect(found.storeSales).toBe(report(range).totals.net);
    expect(found.value).toBe(found.campaigns.reduce((a, c) => a + c.value, 0));
    expect(found.allAds).toBe(report(range).adsTotal);
    expect(found.mer).toBe(Math.round((report(range).totals.net * 100) / report(range).adsTotal));
  });
});
