/**
 * Runde 2: metrik-ordbogen, semantik (farve efter betydning), bundlinjen mod motoren, tæller/nævner i grafen, aflæsningens
 * tekster, valglistens tastaturnavigation og interval-/diagramregler. Tallene er motorens; ingen finanstest er ændret.
 */
import { allocate, buildReport, computeDataset, emptyDataset, marginTenths, mergeImport, type Dataset, type Range } from '@reel/engine';
import { cashPlan, figures, metaPeriod, periodProfit, statementOf, trust } from '@reel/screens';
import { describe, expect, it } from 'vitest';
import { buildAttribution } from '../demo/data/attribution.ts';
import { buildDemoFile } from '../demo/data/file.ts';
import { methodOf } from '../demo/data/payments.ts';
import { CASH } from '../demo/data/pilot.ts';
import { DEMO_RULES, withRules } from '../demo/data/rules.ts';
import { buildEarlierHistory, TIMELINE } from '../demo/data/timeline.ts';
import { DEFINITIONS, METRIC_IDS, toneOf, toneText } from '../demo/src/app/dictionary.ts';
import { infoRows, missingNow, statusOf } from '../demo/src/app/cardInfo.ts';
import { pointTip, tipText } from '../demo/src/app/chartTip.ts';
import { bucketDates, buckets, changeOf, grainsFor, measure, METRICS, metric, metricOf, repFor, type Ctx } from '../demo/src/app/metrics.ts';
import { nextEnabled, typeAhead, type SelectOption } from '../demo/src/app/select.ts';
import { grainReason, grainsShown, kindReason, pickGrain, pickKind } from '../demo/src/app/trendCard.ts';
import { adjustmentNote } from '../demo/src/pilot/shared.ts';
import type { World } from '../demo/src/pilot/world.ts';

const file = buildDemoFile();
const merged: Dataset = mergeImport(mergeImport(mergeImport(emptyDataset(), buildEarlierHistory()), file.lastYear), mergeImport(emptyDataset(), file));
const data = withRules(merged, DEMO_RULES, TIMELINE);
const computed = computeDataset(data);
const report = (range: Range) => buildReport(computed, range, data);
const within = (range: Range) => range.from >= TIMELINE.from && range.to <= file.today;
const world: World = {
  data, computed, range: TIMELINE, today: file.today, attribution: buildAttribution(data.orders), report,
  covered: (range) => (within(range) ? { report: report(range), data, computed } : null),
};
const plan = cashPlan(data, CASH, file.today, methodOf, { own: null, salesPercent: 100, extra: [], weeks: 15 });
const ctx = (metaConnected: boolean): Ctx => ({ world, metaConnected, plan });

const REQUIRED = [
  'Omsætning', 'Resultat før skat', 'Dækningsbidrag', 'Fortjenstmargin', 'Ordrer', 'Gns. ordreværdi', 'Annoncekøb', 'ROAS (Meta)', 'MER',
  'Betalingsgebyrer', 'Fragt', 'Vareforbrug', 'Returer og refusioner', 'Faste udgifter',
];

describe('metrik-ordbogen', () => {
  it('rummer alle de krævede nøgletal, og hvert har alle felter udfyldt', () => {
    const names = METRIC_IDS.map((id) => DEFINITIONS[id].name);
    for (const name of REQUIRED) expect(names, name).toContain(name);
    for (const id of METRIC_IDS) {
      const d = DEFINITIONS[id];
      expect(d.id).toBe(id);
      for (const field of ['name', 'short', 'meaning', 'calculation', 'costs', 'source', 'period', 'missing'] as const) {
        expect(d[field].trim().length, `${id}.${field}`).toBeGreaterThan(2);
      }
      expect(['higher-better', 'higher-worse', 'neutral']).toContain(d.semantics);
      expect(['sum', 'ratio', 'stock']).toContain(d.aggregation);
      expect(d.kinds.length, `${id} diagramtyper`).toBeGreaterThan(0);
      // Én kort forklaring under tallet: én til to sætninger.
      expect(d.short.length, `${id}.short`).toBeLessThan(110);
    }
  });

  it('hvert nøgletal på kortene kommer fra ordbogen (samme navne og forklaringer), og ingen står to gange', () => {
    expect(METRICS.map((m) => m.id)).toEqual([...METRIC_IDS]);
    expect(new Set(METRICS.map((m) => m.name)).size).toBe(METRICS.length);
    for (const m of METRICS) {
      expect(m.name).toBe(DEFINITIONS[m.id].name);
      expect(m.meaning).toBe(DEFINITIONS[m.id].meaning);
    }
  });

  it('Resultat før skat er ikke nettoresultat efter skat og ikke likviditet; likviditet er ikke resultat', () => {
    const profit = DEFINITIONS.profit;
    expect(profit.meaning).toMatch(/ikke nettoresultat efter skat/);
    expect(profit.meaning).toMatch(/ikke likviditet/);
    expect(profit.short).toMatch(/ikke penge på kontoen/);
    expect(DEFINITIONS.liquidity.meaning).toMatch(/ikke resultat/);
    for (const id of METRIC_IDS) if (id !== 'profit') expect(DEFINITIONS[id].meaning.toLowerCase(), id).not.toMatch(/nettoresultat efter skat/);
  });

  it('MER forklarer formlen og grundlaget; ROAS er Metas tilskrevne værdi og ikke ekstra salg', () => {
    expect(DEFINITIONS.mer.calculation).toMatch(/Omsætning uden moms ÷ alle annoncer/);
    expect(DEFINITIONS.mer.ratio).toEqual({ numerator: 'Omsætning', denominator: 'Annoncekøb (alle kanaler)' });
    expect(DEFINITIONS.roas.meaning).toMatch(/ikke ekstra salg/);
    expect(DEFINITIONS.roas.calculation).toMatch(/inkl\. moms og uden refusioner/);
  });

  it('forholdstal er markeret som forholdstal og tegnes kun som linje; summer kan også være søjler', () => {
    for (const id of ['margin', 'aov', 'roas', 'mer', 'cpo'] as const) {
      expect(DEFINITIONS[id].aggregation, id).toBe('ratio');
      expect(DEFINITIONS[id].kinds, id).toEqual(['line']);
      expect(DEFINITIONS[id].ratio, id).toBeDefined();
    }
    for (const id of ['sales', 'profit', 'ads', 'orders', 'cogs'] as const) expect(DEFINITIONS[id].kinds, id).toEqual(['line', 'bar']);
  });
});

describe('metrik-semantik: farven følger betydningen, ikke retningen', () => {
  const m = (id: Parameters<typeof metricOf>[0]) => metricOf(id);
  it('omsætning op er godt, ned er dårligt', () => {
    expect(changeOf(m('sales'), 120_00, 100_00)?.tone).toBe('gain');
    expect(changeOf(m('sales'), 80_00, 100_00)?.tone).toBe('loss');
  });
  it('returer og refusioner op er dårligt, ned er godt', () => {
    expect(changeOf(m('refunds'), 120_00, 100_00)?.tone).toBe('loss');
    expect(changeOf(m('refunds'), 80_00, 100_00)?.tone).toBe('gain');
  });
  it('annoncer op eller ned er hverken godt eller dårligt', () => {
    expect(changeOf(m('ads'), 120_00, 100_00)?.tone).toBe('');
    expect(changeOf(m('ads'), 80_00, 100_00)?.tone).toBe('');
  });
  it('faste udgifter og annoncer pr. ordre op er dårligt', () => {
    expect(changeOf(m('fixed'), 120_00, 100_00)?.tone).toBe('loss');
    expect(changeOf(m('cpo'), 120_00, 100_00)?.tone).toBe('loss');
    expect(changeOf(m('cpo'), 80_00, 100_00)?.tone).toBe('gain');
  });
  it('uændret og ukendt har ingen farve; ukendt er ingen ændring, aldrig 0', () => {
    expect(changeOf(m('sales'), 100_00, 100_00)?.tone).toBe('');
    expect(changeOf(m('sales'), null, 100_00)).toBeNull();
    expect(changeOf(m('sales'), 100_00, null)).toBeNull();
  });
  it('toneOf og toneText hænger sammen for alle tre semantikker', () => {
    expect(toneOf('higher-better', 5)).toBe('gain');
    expect(toneOf('higher-better', -5)).toBe('loss');
    expect(toneOf('higher-worse', 5)).toBe('loss');
    expect(toneOf('higher-worse', -5)).toBe('gain');
    expect(toneOf('neutral', 5)).toBe('');
    expect(toneText('neutral', '')).toBe('ingen vurdering');
    expect(toneText('higher-better', 'loss')).toBe('værre');
  });
});

describe('bundlinjen stemmer med motoren', () => {
  const ranges: Range[] = [
    { from: '2026-10-24', to: '2026-11-22' }, { from: '2025-04-01', to: '2025-06-30' }, { from: '2025-01-01', to: '2025-12-31' },
    { from: '2026-11-22', to: '2026-11-22' }, { from: '2026-10-01', to: '2026-11-22' }, { from: '2025-11-24', to: '2025-12-01' },
  ];
  it('summen af opstillingens poster er periodens Resultat før skat, til øre, i alle perioder', () => {
    for (const range of ranges) {
      const r = report(range);
      const statement = statementOf(r, data);
      expect(statement.result, `${range.from}..${range.to}`).toBe(periodProfit(r));
      expect(statement.result).toBe(r.afterFixed);
      expect(statement.lines.reduce((a, l) => a + l.ore, 0)).toBe(periodProfit(r));
    }
  });
  it('posterne er motorens totaler; omsætning først, og intet trækkes to gange', () => {
    const r = report({ from: '2026-10-24', to: '2026-11-22' });
    const s = statementOf(r, data);
    const get = (key: string) => s.lines.find((l) => l.key === key)!;
    expect(s.lines[0]!.key).toBe('sales');
    expect(get('sales').ore).toBe(r.totals.net);
    expect(get('cogs').ore).toBe(-r.totals.cogs);
    expect(get('shipping').ore).toBe(-r.totals.shipping);
    expect(get('packaging').ore).toBe(-(r.totals.packaging + r.totals.pickPack));
    expect(get('paymentFee').ore).toBe(-r.totals.paymentFee);
    expect(get('ads').ore).toBe(-r.adsTotal);
    expect(get('fixed').ore).toBe(-r.fixed);
    // Refusioner er allerede trukket i omsætningen: oplysningslinjen er 0 og tæller ikke med.
    expect(get('refunds').memo).toBe(true);
    expect(get('refunds').ore).toBe(0);
    expect(r.totals.refundGross).toBeGreaterThan(0);
  });
  it('foreløbigt, når omkostninger mangler; ikke foreløbigt, når alt er kendt; manglende står som mangler', () => {
    const missing = report({ from: '2026-10-24', to: '2026-11-22' });
    expect(trust(missing).level).toBe('preliminary');
    const s = statementOf(missing, data);
    expect(s.preliminary).toBe(true);
    expect(s.reasons.length).toBeGreaterThan(0);
    const held = s.lines.find((l) => l.key === 'heldOut')!;
    expect(held.ore).toBe(-missing.totals.heldOut);
    expect(held.missing.length).toBeGreaterThan(0);
    expect(s.lines.find((l) => l.key === 'cogs')!.basis.missing).toBeGreaterThan(0);
    const complete = ranges.map(report).find((r) => trust(r).level !== 'preliminary');
    if (complete) {
      const c = statementOf(complete, data);
      expect(c.preliminary).toBe(false);
      expect(c.lines.some((l) => l.key === 'heldOut')).toBe(false);
    }
  });
  it('grundlaget tæller beløbene: faktisk, estimeret, manuelt og mangler', () => {
    const r = report({ from: '2025-04-01', to: '2025-06-30' });
    const s = statementOf(r, data);
    const sold = r.orders.filter((o) => o.hasSale);
    const lines = sold.reduce((a, o) => a + o.result.order.lines.length, 0);
    const cogs = s.lines.find((l) => l.key === 'cogs')!.basis;
    expect(cogs.actual + cogs.estimated + cogs.manual + cogs.missing).toBe(lines);
    const fees = s.lines.find((l) => l.key === 'paymentFee')!.basis;
    expect(fees.actual + fees.estimated + fees.manual + fees.missing).toBe(sold.length);
    // Gebyrer er skøn efter regler i demoen.
    expect(fees.estimated).toBeGreaterThan(0);
  });
});

describe('graf: forholdstal af tæller og nævner, ikke gennemsnit af dagsprocenter', () => {
  const range: Range = { from: '2025-04-01', to: '2025-06-30' };
  const days = buckets(range, 'dag');
  const months = buckets(range, 'maaned');

  it('ROAS pr. måned er månedens værdi delt med månedens forbrug', () => {
    const series = measure(metricOf('roas'), ctx(true), range, 'maaned').series;
    expect(series).toHaveLength(3);
    months.forEach((month, i) => {
      const parts = buckets(month, 'dag').map((d) => metaPeriod(report(d), data.adSpend, data.orders, world.attribution));
      const [value, spend] = [parts.reduce((a, p) => a + p.value, 0), parts.reduce((a, p) => a + p.spend, 0)];
      expect(series[i]).toBe(Math.round((value * 100) / spend));
    });
    const dailyRoas = days.map((d) => metaPeriod(report(d), data.adSpend, data.orders, world.attribution).roas).filter((v): v is number => v !== null);
    const mean = Math.round(dailyRoas.reduce((a, v) => a + v, 0) / dailyRoas.length);
    expect(series).not.toContain(mean);
  });

  it('gns. ordreværdi pr. uge er ugens omsætning delt med ugens ordrer', () => {
    const series = measure(metricOf('aov'), ctx(true), range, 'uge').series;
    buckets(range, 'uge').forEach((week, i) => {
      const f = figures(report(week));
      expect(series[i]).toBe(f.orders ? f.orderValue : null);
      if (f.orders && series[i] !== null) expect(Math.abs(series[i]! - f.sales / f.orders)).toBeLessThanOrEqual(1);
    });
  });

  it('margin pr. måned er månedens samlede resultat delt med månedens samlede omsætning (faste udgifter fordelt jævnt)', () => {
    const series = measure(metricOf('margin'), ctx(true), range, 'maaned').series;
    const whole = report(range);
    const shares = allocate(whole.fixed, days.map(() => 1));
    months.forEach((month, i) => {
      const inMonth = report(month);
      const fixed = days.reduce((sum, d, k) => (d.from >= month.from && d.from <= month.to ? sum + shares[k]! : sum), 0);
      expect(series[i]).toBe(marginTenths(periodProfit({ ...inMonth, fixed }), inMonth.totals.net));
    });
    const dailyMargins = days.map((d, k) => { const r = report(d); return marginTenths(periodProfit({ ...r, fixed: shares[k]! }), r.totals.net); }).filter((v): v is number => v !== null);
    const mean = Math.round(dailyMargins.reduce((a, v) => a + v, 0) / dailyMargins.length);
    expect(series).not.toContain(mean);
  });

  it('beløb summerer: ugernes og månedernes omsætning er periodens omsætning', () => {
    for (const grain of ['uge', 'maaned'] as const) {
      const series = measure(metricOf('sales'), ctx(true), range, grain).series;
      expect(series.reduce<number>((a, v) => a + (v ?? 0), 0)).toBe(figures(report(range)).sales);
    }
  });

  it('kvartalsinterval for et helt år: fire punkter, sidste punkt kan være delvist, og punkterne summerer', () => {
    const year: Range = { from: '2025-01-01', to: '2026-11-22' };
    expect(grainsFor(year)).toContain('kvartal');
    const m = measure(metricOf('sales'), ctx(true), year, 'kvartal');
    expect(m.labels).toEqual(['Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026']);
    expect(m.partial).toEqual([false, false, false, false, false, false, false, true]);
    expect(m.series.reduce<number>((a, v) => a + (v ?? 0), 0)).toBe(figures(report(year)).sales);
  });

  it('hele året er læsbart: måneder og kvartaler er fornuftige, dag er slået fra', () => {
    const days365 = 365;
    expect(grainReason('dag', days365)).not.toBeNull();
    expect(grainReason('uge', days365)).toBeNull();
    expect(grainReason('maaned', days365)).toBeNull();
    expect(grainReason('kvartal', days365)).toBeNull();
    expect(grainsShown(days365)).toEqual(['dag', 'uge', 'maaned', 'kvartal']);
    expect(grainsShown(30)).toEqual(['dag', 'uge', 'maaned']);
    expect(grainReason('kvartal', 90)).toMatch(/mindst 180 dage/);
    expect(pickGrain(365, undefined, 'maaned')).toBe('maaned');
    expect(pickGrain(365, 'dag', 'maaned')).toBe('maaned');
    expect(pickGrain(30, 'kvartal', 'dag')).toBe('dag');
    expect(pickGrain(365, 'kvartal', 'maaned')).toBe('kvartal');
  });

  it('søjler passer kun til beløb og antal; forholdstal falder tilbage til linje', () => {
    expect(pickKind(metricOf('sales'), 'bar')).toBe('bar');
    expect(pickKind(metricOf('margin'), 'bar')).toBe('line');
    expect(pickKind(metricOf('roas'), undefined)).toBe('line');
    expect(kindReason(metricOf('mer'), 'bar')).toMatch(/Søjler passer ikke/);
    expect(kindReason(metricOf('sales'), 'bar')).toBeNull();
  });

  it('negative værdier bevares, og ukendt er null, aldrig 0', () => {
    const neg = measure(metricOf('profit'), ctx(true), { from: '2026-10-24', to: '2026-11-22' }, 'dag').series;
    expect(neg.some((v) => v !== null && v < 0)).toBe(true);
    const outside = measure(metricOf('sales'), ctx(true), { from: '2024-01-01', to: '2024-03-31' }, 'maaned');
    expect(outside.value).toBeNull();
    expect(outside.series).toEqual([]);
  });
});

describe('aflæsningens tekster (tooltip)', () => {
  const sales = metricOf('sales');
  it('viser begge perioders faktiske datoer, tal og forskel i kroner og procent', () => {
    const tip = pointTip(sales, { name: 'Q3 2026', dates: '1.–7. jul. 2026', value: 120_000_00 }, { name: 'Q3 2025', dates: '1.–7. jul. 2025', value: 100_000_00 }, null);
    expect(tip.head).toBe('1.–7. jul. 2026');
    expect(tip.rows).toEqual([
      { name: 'Q3 2026', dates: '1.–7. jul. 2026', value: '120.000 kr.' },
      { name: 'Q3 2025', dates: '1.–7. jul. 2025', value: '100.000 kr.' },
    ]);
    expect(tip.diff).toBe('Forskel: +20.000 kr. (+20 %)');
    expect(tipText(tip)).toContain('Q3 2025, 1.–7. jul. 2025: 100.000 kr.');
  });
  it('en periode uden data er "ingen data" og forskellen er ukendt, ikke 0', () => {
    const tip = pointTip(sales, { name: 'Nu', dates: '5. jan. 2026', value: 100_00 }, { name: 'Før', dates: '5. jan. 2025', value: null }, null);
    expect(tip.rows[1]!.value).toBe('ingen data');
    expect(tip.diff).toBe('Forskel: ukendt, fordi en af perioderne mangler data');
    expect(tip.diff).not.toMatch(/0 kr/);
  });
  it('negative værdier får minus, og delvise punkter står som hidtil', () => {
    const tip = pointTip(metricOf('profit'), { name: 'Nu', dates: 'nov. 2026', value: -500_00, partial: true }, { name: 'Før', dates: 'okt. 2026', value: 200_00 }, null);
    expect(tip.rows[0]!.value).toBe('−500 kr. (hidtil)');
    expect(tip.diff).toBe('Forskel: −700 kr. (−350 %)');
  });
  it('noten om forløbne dage følger kun med, når der er en sammenligning', () => {
    const note = 'Justeret efter forløbne dage: kun de første 53 dage af Q4 2025 er med, så begge perioder er lige lange.';
    expect(pointTip(sales, { name: 'a', dates: 'x', value: 1 }, { name: 'b', dates: 'y', value: 2 }, note).note).toBe(note);
    expect(pointTip(sales, { name: 'a', dates: 'x', value: 1 }, null, note).note).toBeNull();
    expect(pointTip(sales, { name: 'a', dates: 'x', value: 1 }, null, note).diff).toBeNull();
  });
  it('procenttal og forholdstal vises i procentpoint og uden enhed', () => {
    const margin = pointTip(metricOf('margin'), { name: 'a', dates: 'x', value: 263 }, { name: 'b', dates: 'y', value: 253 }, null);
    expect(margin.diff).toContain('procentpoint');
    const mer = pointTip(metricOf('mer'), { name: 'a', dates: 'x', value: 635 }, { name: 'b', dates: 'y', value: 500 }, null);
    expect(mer.rows[0]!.value).toBe('6,35');
  });
  it('de faktiske datoer i intervallerne har år, også over årsskifte', () => {
    expect(bucketDates({ from: '2026-11-12', to: '2026-11-12' })).toBe('12. nov. 2026');
    expect(bucketDates({ from: '2026-11-12', to: '2026-11-18' })).toBe('12.–18. nov. 2026');
    expect(bucketDates({ from: '2026-10-28', to: '2026-11-03' })).toBe('28. okt. – 3. nov. 2026');
    expect(bucketDates({ from: '2025-12-29', to: '2026-01-04' })).toBe('29. dec. 2025 – 4. jan. 2026');
  });
  it('noten om justering: forløbne dage, eller forskellig længde', () => {
    const a = { from: '2026-10-01', to: '2026-11-22' };
    const b = { from: '2025-10-01', to: '2025-11-22' };
    expect(adjustmentNote({ a, b, bName: 'Q4 2025', full: { adjusted: true } })).toBe('Justeret efter forløbne dage: kun de første 53 dage af Q4 2025 er med, så begge perioder er lige lange.');
    expect(adjustmentNote({ a, b, bName: 'x', full: { adjusted: false } })).toBeNull();
    expect(adjustmentNote({ a, b: { from: '2025-10-01', to: '2025-11-10' }, bName: 'x', full: { adjusted: false } })).toMatch(/ikke lige lange \(53 og 41 dage\)/);
    expect(adjustmentNote({ a, b: null, bName: '', full: { adjusted: false } })).toBeNull();
  });
});

describe('kortets status og forklaring', () => {
  const range = { from: '2026-10-24', to: '2026-11-22' };
  it('forklaringen har alle felter: betydning, beregning, omkostninger, kilde, periode, mangler, opdateret', () => {
    const rep = repFor(ctx(true), range);
    const rows = infoRows(metricOf('profit'), { rep, a: range, b: null, today: file.today, aText: 'seneste 30 dage', bText: '' });
    expect(rows.map((r) => r.label)).toEqual(['Betydning', 'Beregning', 'Omkostninger', 'Datakilde', 'Periode', 'Hvad mangler', 'Opdateret']);
    for (const row of rows) expect(row.value.length, row.label).toBeGreaterThan(5);
    expect(rows.find((r) => r.label === 'Opdateret')!.value).toContain('22. nov. 2026');
    expect(rows.find((r) => r.label === 'Hvad mangler')!.value).toMatch(/mangler/);
  });
  it('forholdstal viser tæller og nævner i beregningen', () => {
    const rows = infoRows(metricOf('mer'), { rep: repFor(ctx(true), range), a: range, b: null, today: file.today, aText: 'x', bText: '' });
    expect(rows.find((r) => r.label === 'Beregning')!.value).toMatch(/Tæller: Omsætning\. Nævner: Annoncekøb \(alle kanaler\)/);
  });
  it('status: foreløbigt når omkostninger mangler; ukendt (ikke 0) uden data; ingen status for tal uden omkostninger', () => {
    const rep = repFor(ctx(true), range)!;
    expect(statusOf(metricOf('profit'), rep, 5)?.level).toBe('preliminary');
    expect(statusOf(metricOf('sales'), rep, 5)).toBeNull();
    // Samme formulering for alle niveauer, og tallet siger hvad der tælles.
    expect(statusOf(metricOf('profit'), rep, 5)?.detail).toMatch(/^Foreløbigt: [0-9]+ omkostning(er)? mangler$|^Foreløbigt: salg holdt ude$/);
    const none = statusOf(metricOf('profit'), null, null);
    expect(none?.level).toBe('unknown');
    expect(none?.text).toMatch(/Ukendt/);
    expect(missingNow(metricOf('profit'), null)).toBe('Ingen data for perioden.');
    expect(metric('roas')!.unavailable?.(ctx(false))).toMatch(/Meta er ikke forbundet/);
  });
});

describe('valglistens tastatur', () => {
  const options: SelectOption[] = [
    { value: 'a', label: 'Omsætning' }, { value: 'b', label: 'Ordrer', disabled: 'ikke her' }, { value: 'c', label: 'Resultat' }, { value: 'd', label: 'ROAS' },
  ];
  it('pile springer over valg, der ikke kan vælges, og går ikke rundt', () => {
    expect(nextEnabled(options, 0, 'ArrowDown')).toBe(2);
    expect(nextEnabled(options, 2, 'ArrowUp')).toBe(0);
    expect(nextEnabled(options, 3, 'ArrowDown')).toBe(3);
    expect(nextEnabled(options, 0, 'ArrowUp')).toBe(0);
    expect(nextEnabled(options, 2, 'Home')).toBe(0);
    expect(nextEnabled(options, 0, 'End')).toBe(3);
  });
  it('første bogstav hopper til næste valg, der kan vælges', () => {
    expect(typeAhead(options, 0, 'r')).toBe(2);
    expect(typeAhead(options, 2, 'r')).toBe(3);
    expect(typeAhead(options, 3, 'o')).toBe(0);
    expect(typeAhead(options, 0, 'z')).toBe(-1);
  });
});
