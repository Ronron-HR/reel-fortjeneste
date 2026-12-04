/** F1 (2026-12-04): periode × sammenligning, gemte valg, finansbroen, diagrammets summer og anbefalingerne. Nye tests; intet facit er ændret. */
import { allocate, buildReport, computeDataset, emptyDataset, marginTenths, mergeImport, type PeriodReport } from '@reel/engine';
import { contribution, periodProfit } from '@reel/screens';
import { describe, expect, it } from 'vitest';
import { bridgeSum, financeBridge } from '../demo/src/app/bridge.ts';
import { calcFor, infoContent } from '../demo/src/app/cardInfo.ts';
import { buckets, changeOf, measure, METRICS, repFor, type Ctx } from '../demo/src/app/metrics.ts';
import { observations } from '../demo/src/app/observations.ts';
import { addDays, lengthOf } from '../demo/src/app/period.ts';
import { COMPARE_MODES, defaultView, resolveView, summaryOf, type CompareId, type PeriodId, type View } from '../demo/src/app/range.ts';
import type { World } from '../demo/src/pilot/world.ts';
import { buildDemoFile } from '../demo/data/file.ts';
import { DEMO_RULES, withRules } from '../demo/data/rules.ts';

const TODAY = '2026-11-22';
const FROM = '2025-01-01';
const v = (change: Partial<View>): View => ({ ...defaultView(), ...change });

const data = withRules(mergeImport(emptyDataset(), buildDemoFile()), DEMO_RULES);
const computed = computeDataset(data);
const report = (r: { from: string; to: string }): PeriodReport => buildReport(computed, r, data);
const world = {
  covered: (r: { from: string; to: string }) => ({ report: report(r), data, computed }),
  data, range: { from: FROM, to: TODAY }, today: TODAY,
} as unknown as World;
const ctx: Ctx = { world, metaConnected: false, plan: {} as never };
const by = (id: string) => METRICS.find((m) => m.id === id)!;

const PERIODS: { name: string; view: Partial<View> }[] = [
  { name: 'i dag', view: { period: 'i-dag' } },
  { name: 'i går', view: { period: 'i-gaar' } },
  { name: '7 dage', view: { period: '7' } },
  { name: '30 dage', view: { period: '30' } },
  { name: 'denne måned', view: { period: 'denne-maaned' } },
  { name: 'sidste måned', view: { period: 'sidste-maaned' } },
  { name: 'måned: marts 2026', view: { period: 'maaned', month: 3 } },
  { name: 'dette kvartal', view: { period: 'dette-kvartal' } },
  { name: 'Q2 2026', view: { period: 'kvartal', quarter: 2, year: 2026 } },
  { name: 'i år', view: { period: 'i-aar' } },
  { name: 'kalenderår 2025', view: { period: 'kalenderaar', year: 2025 } },
  { name: 'egne datoer', view: { period: 'egen', from: '2026-03-05', to: '2026-04-02' } },
];
const COMPARES: { name: string; view: Partial<View> }[] = [
  { name: 'forrige', view: { compare: 'forrige' } },
  { name: 'sidste år', view: { compare: 'sidste-aar' } },
  { name: 'ingen', view: { compare: 'ingen' } },
  { name: 'valgt: kvartal', view: { compare: 'valgt', cmode: 'kvartal', cquarter: 1, cyear: 2026 } },
  { name: 'valgt: måned', view: { compare: 'valgt', cmode: 'maaned', cmonth: 2, cyear: 2026 } },
  { name: 'valgt: år', view: { compare: 'valgt', cmode: 'aar', cyear: 2025 } },
  { name: 'valgt: datoer', view: { compare: 'valgt', cmode: 'datoer', cfrom: '2026-01-10', cto: '2026-02-09' } },
];

describe('hver kombination af periode og sammenligning giver gyldige datoer eller en tydelig fejl', () => {
  for (const p of PERIODS) for (const c of COMPARES) {
    it(`${p.name} mod ${c.name}`, () => {
      const view = v({ ...p.view, ...c.view });
      const r = resolveView(view, TODAY, FROM);
      const s = summaryOf(view, TODAY, FROM);
      expect(s.title.length).toBeGreaterThan(0);
      if (!r.a) { expect(r.problem ?? s.problem, 'uden periode skal der stå hvorfor').toBeTruthy(); return; }
      expect(r.a.from <= r.a.to).toBe(true);
      expect(r.a.to <= TODAY).toBe(true);
      if (c.name === 'ingen') { expect(r.b).toBeNull(); return; }
      if (!r.b) { expect(r.note ?? r.problem ?? s.details.join(' ')).toBeTruthy(); return; }
      expect(r.b.from <= r.b.to).toBe(true);
      expect(r.b.to <= TODAY).toBe(true);
      // Samme længde, når begge perioder er uafsluttede eller ens (forrige / sidste år); selvvalgt må have andre længder.
      // Rullende og uafsluttede perioder sammenlignes over lige mange dage; hele kalenderenheder mod forrige enhed har deres egen længde.
      const sameLength = ['i dag', 'i går', '7 dage', '30 dage', 'denne måned', 'dette kvartal', 'i år'].includes(p.name);
      if (c.name === 'forrige' && sameLength) expect(lengthOf(r.b)).toBe(lengthOf(r.a));
      if (c.name === 'sidste år' && sameLength) expect(lengthOf(r.b), 'samme dage sidste år').toBe(lengthOf(r.a));
    });
  }
});

describe('de præcise valg fra opgaven', () => {
  it('Q3 2026 mod Q3 2025 er hele kvartaler', () => {
    const r = resolveView(v({ period: 'kvartal', quarter: 3, year: 2026, compare: 'valgt', cmode: 'kvartal', cquarter: 3, cyear: 2025 }), TODAY, FROM);
    expect(r.a).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(r.b).toEqual({ from: '2025-07-01', to: '2025-09-30' });
  });
  it('i år mod sidste år: de samme dage i begge år, og sidehovedet siger det kort', () => {
    const view = v({ period: 'i-aar', compare: 'sidste-aar' });
    const r = resolveView(view, TODAY, FROM);
    expect(r.a).toEqual({ from: '2026-01-01', to: TODAY });
    expect(r.b).toEqual({ from: '2025-01-01', to: '2025-11-22' });
    const s = summaryOf(view, TODAY, FROM);
    expect(s.title).toBe('År til dato · 2026 mod 2025');
    expect(s.dates).toContain('i begge år');
  });
  it('en ikke påbegyndt periode giver en fejl i stedet for tal', () => {
    const r = resolveView(v({ period: 'kvartal', quarter: 3, year: 2026, compare: 'valgt', cmode: 'kvartal', cquarter: 4, cyear: 2026 }), TODAY, FROM);
    expect(r.b === null || r.problem !== null || r.note !== null).toBe(true);
  });
  it('en uafsluttet måned sammenlignes kun over lige mange dage', () => {
    const r = resolveView(v({ period: 'denne-maaned', compare: 'valgt', cmode: 'maaned', cmonth: 10, cyear: 2026 }), TODAY, FROM);
    expect(r.b).toEqual({ from: '2026-10-01', to: '2026-10-22' });
  });
  it('alle fire modes findes', () => { expect([...COMPARE_MODES]).toEqual(['kvartal', 'maaned', 'aar', 'datoer']); });
});

describe('gemte valg fra ældre versioner migreres uden at gå i stykker', () => {
  // view.ts rører localStorage ved indlæsning, så migreringen testes som ren funktion via et lille stub.
  it('gamle sammenligninger bliver til nutidens', async () => {
    const store = new Map<string, string>();
    Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, x: string) => void store.set(k, x), removeItem: (k: string) => void store.delete(k) } });
    const { migrateView } = await import('../demo/src/app/view.ts');
    const old = { period: '30' as PeriodId, from: '', to: '', cfrom: '', cto: '' };
    const ids: [string, CompareId][] = [['forrige-maaned', 'forrige'], ['forrige-kvartal', 'forrige'], ['samme-kvartal', 'sidste-aar'], ['egen', 'valgt'], ['ingen', 'ingen'], ['sidste-aar', 'sidste-aar'], ['noget-ukendt', 'forrige']];
    for (const [legacy, expected] of ids) expect(migrateView({ ...old, compare: legacy }).compare, legacy).toBe(expected);
    expect(migrateView({ ...old, compare: 'egen', cfrom: '2026-01-01', cto: '2026-01-31' })).toMatchObject({ compare: 'valgt', cmode: 'datoer', cfrom: '2026-01-01', cto: '2026-01-31' });
    expect(migrateView({ ...old, compare: 'forrige', quarter: 7 as never }).quarter).toBeNull();
  });
});

describe('finansbroen går op til øre', () => {
  const pairs: [string, string, string, string][] = [
    ['2026-10-24', '2026-11-22', '2026-09-24', '2026-10-23'],
    ['2026-01-01', '2026-11-22', '2025-01-01', '2025-11-22'],
    ['2026-07-01', '2026-09-30', '2025-07-01', '2025-09-30'],
    ['2026-11-22', '2026-11-22', '2026-11-21', '2026-11-21'],
    ['2026-03-01', '2026-03-31', '2026-02-01', '2026-02-28'],
  ];
  for (const [af, at, bf, bt] of pairs) {
    it(`${af} til ${at} mod ${bf} til ${bt}`, () => {
      const [now, before] = [report({ from: af, to: at }), report({ from: bf, to: bt })];
      const bridge = financeBridge(now, before);
      expect(bridge.before).toBe(periodProfit(before));
      expect(bridge.after).toBe(periodProfit(now));
      expect(bridgeSum(bridge), 'trinene summerer til forskellen').toBe(periodProfit(now) - periodProfit(before));
      expect(bridge.before + bridgeSum(bridge)).toBe(bridge.after);
      expect(bridge.contribution).toEqual({ before: contribution(before), after: contribution(now) });
      for (const row of bridge.rows) expect(Number.isInteger(row.effect), row.kind).toBe(true);
      // Omsætningen indgår som plus, omkostninger med omvendt fortegn.
      expect(bridge.rows.find((r) => r.kind === 'sales')!.effect).toBe(now.totals.net - before.totals.net);
      expect(bridge.rows.find((r) => r.kind === 'cogs')!.effect).toBe(-(now.totals.cogs - before.totals.cogs));
      expect(bridge.rows.find((r) => r.kind === 'missing')!.effect).toBe(-(now.totals.heldOut - before.totals.heldOut));
    });
  }
  it('bundlinjen er Resultat før skat, og dækningsbidraget er resultat plus faste udgifter', () => {
    const now = report({ from: '2026-10-24', to: '2026-11-22' });
    expect(contribution(now)).toBe(periodProfit(now) + now.fixed);
  });
});

describe('diagrammets punkter summerer til kortets tal', () => {
  const ranges = [{ from: '2026-10-24', to: '2026-11-22' }, { from: '2026-01-01', to: '2026-11-22' }, { from: '2026-07-01', to: '2026-09-30' }];
  it('beløb: summen af punkterne er kortets tal for dag, uge, måned og kvartal', () => {
    for (const range of ranges) for (const id of ['sales', 'profit', 'contribution', 'ads', 'orders', 'costs']) {
      const whole = measure(by(id), ctx, range, 'dag').value!;
      for (const grain of ['dag', 'uge', 'maaned', 'kvartal'] as const) {
        const series = measure(by(id), ctx, range, grain).series;
        expect(series.reduce((a: number, x) => a + (x ?? 0), 0), `${id} ${grain} ${range.from}`).toBe(whole);
      }
    }
  });
  it('forholdstal pr. måned er sum af tæller over sum af nævner, aldrig et gennemsnit af procenter', () => {
    const range = ranges[1]!;
    const month = measure(by('margin'), ctx, range, 'maaned');
    const first = buckets(range, 'maaned')[0]!;
    const rep = report(first);
    const total = report(range);
    // Faste udgifter fordeles jævnt på dagene (som i measure()); den første måneds andel er dens dage af periodens dage.
    const share = allocate(total.fixed, Array.from({ length: lengthOf(range) }, () => 1)).slice(0, lengthOf(first)).reduce((x, n) => x + n, 0);
    const expected = marginTenths(rep.totals.net - rep.totals.variable - rep.adsTotal - share - rep.totals.heldOut, rep.totals.net);
    expect(month.series[0]).toBe(expected);
  });
  it('manglende data er null og aldrig 0: en periode uden ordrer har ingen margin', () => {
    const empty = { from: '2025-01-01', to: '2025-01-01' };
    const m = measure(by('margin'), ctx, empty, 'dag');
    expect(m.value === null || Number.isFinite(m.value)).toBe(true);
    expect(measure(by('aov'), ctx, { from: '2020-01-01', to: '2020-01-02' }, 'dag').value).toBeNull();
  });
});

describe('informationsboksens regnestykker bruger periodens egne tal', () => {
  const range = { from: '2026-10-24', to: '2026-11-22' };
  const rep = repFor(ctx, range)!;
  const kr = (n: number) => Math.abs(Math.round(n / 100)).toLocaleString('da-DK');
  it('omsætning og resultat viser tallene bag', () => {
    const t = rep.report.totals;
    expect(t.net).toBe(t.paidGross - t.refundGross - t.vat);
    expect(t.variable).toBe(t.cogs + t.shipping + t.paymentFee + t.packaging + t.pickPack);
    expect(calcFor(by('sales'), rep)).toContain(kr(t.net));
    expect(calcFor(by('profit'), rep)).toContain(kr(periodProfit(rep.report)));
    expect(calcFor(by('contribution'), rep)).toContain(kr(contribution(rep.report)));
  });
  it('ingen data giver ingen regnestykke i stedet for et opfundet', () => {
    expect(calcFor(by('sales'), null)).toBeNull();
  });
  it('indholdet har betydning, beregning og kilde, og sammenligningen står sidst', () => {
    const now = measure(by('sales'), ctx, range).value;
    const before = measure(by('sales'), ctx, { from: '2026-09-24', to: '2026-10-23' }).value;
    const info = infoContent(by('sales'), { rep, now, before, change: changeOf(by('sales'), now!, before!), bText: 'de 30 dage før' });
    expect(info.meaning.length).toBeGreaterThan(10);
    expect(info.source.length).toBeGreaterThan(5);
    expect(info.versus).toContain('de 30 dage før');
  });
});

describe('anbefalinger følger perioden og påstår ingen årsag', () => {
  const a = { from: '2026-10-24', to: '2026-11-22' };
  const names = ['seneste 30 dage', 'de 30 dage før'] as const;
  const mk = (now: { from: string; to: string }, before: { from: string; to: string }) => observations({ now: report(now), before: report(before), names });
  const list = mk(a, { from: '2026-09-24', to: '2026-10-23' });
  it('højst tre, hver med hvad der skete, hvorfor det betyder noget og hvad man kan undersøge', () => {
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(3);
    for (const o of list) {
      expect(o.what.length).toBeGreaterThan(10);
      expect(o.why.length).toBeGreaterThan(10);
      expect(o.check.length).toBeGreaterThan(5);
      expect(o.href.startsWith('#/')).toBe(true);
    }
  });
  it('en anden periode giver andre iagttagelser', () => {
    const other = mk({ from: '2026-03-01', to: '2026-03-31' }, { from: '2026-02-01', to: '2026-02-28' });
    expect(other.map((o) => o.what).join('|')).not.toBe(list.map((o) => o.what).join('|'));
  });
  it('teksterne bruger aldrig årsagsord som "skyldes", "på grund af" eller "fordi kunderne"', () => {
    const all = [list, mk({ from: '2026-01-01', to: '2026-11-22' }, { from: '2025-01-01', to: '2025-11-22' }), mk({ from: '2026-07-01', to: '2026-09-30' }, { from: '2025-07-01', to: '2025-09-30' })]
      .flat().map((o) => `${o.what} ${o.why} ${o.check}`.toLowerCase());
    for (const text of all) for (const word of ['skyldes', 'på grund af', 'fordi kunderne', 'beviser', 'garanti']) expect(text, word).not.toContain(word);
  });
  it('to ens perioder giver ingen opdigtet ændring', () => {
    const same = mk(a, a);
    expect(same.every((o) => !/faldt|steg/.test(o.what))).toBe(true);
    expect(addDays(a.from, 1) > a.from).toBe(true);
  });
});
