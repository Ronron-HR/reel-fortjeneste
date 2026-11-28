/** Konceptsiderne skal stemme med motorens totaler, og svarene skal være sande, også når spørgsmålet ikke er det. */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, formatKr, withShippingScenario, type Range } from '@reel/engine';
import { assignCustomers, tiktokExample } from '../demo/data/concept.ts';
import { buildFullDataset } from '../demo/data/history.ts';
import { DATA_RANGE, FACIT_RANGE, FULL_RANGE, LAST_7_DAYS } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';
import { lossGroups, monthToDate, otherReasons, typicalCostShare } from '../demo/src/analysis.ts';
import {
  campaignRows, channelProfit, cohorts, customerStats, daySummary, merSeries, profitEffects, QUESTIONS, replyTo,
  weeklyBuyers, type Facts,
} from '../demo/src/concept.ts';
import { datesIn, graphSeries, kpis, previousRange } from '../demo/src/model.ts';

const data = withRules(buildFullDataset());
const computed = computeDataset(data);
const report = (range: Range) => buildReport(computed, range, data);
const ids = assignCustomers(data.orders);
const dates = datesIn(FULL_RANGE);
const RANGES: Range[] = [DATA_RANGE, FACIT_RANGE, LAST_7_DAYS, FULL_RANGE,
  ...dates.flatMap((from, i) => (i % 4 ? [] : dates.filter((_, j) => j >= i && (j - i) % 9 === 0).map((to) => ({ from, to }))))];
const sum = (values: number[]) => values.reduce((a, v) => a + v, 0);
const facts = (range: Range, goal = 0): Facts => {
  const previous = previousRange(range, FULL_RANGE.from);
  return { report: report(range), previous: previous && report(previous), month: report(monthToDate(DATA_RANGE.to)), goal, computed };
};

describe('annoncer', () => {
  it('kanaler og kampagner summerer til periodens annoncer og "Tilbage efter annoncer"', () => {
    for (const range of RANGES) {
      const found = report(range);
      const { rows, none, all } = channelProfit(found, data);
      expect(sum(rows.map((r) => r.spend))).toBe(found.adsTotal);
      expect(sum([...rows, none].map((r) => r.contribution))).toBe(found.totals.before);
      expect(sum([...rows, none].map((r) => r.profit))).toBe(found.result);
      expect(all.profit).toBe(found.result);
      const campaigns = campaignRows(found, data);
      expect(sum(campaigns.map((r) => r.spend))).toBe(found.adsTotal);
      expect(sum(campaigns.map((r) => r.profit))).toBe(sum(rows.map((r) => r.profit)));
    }
  });

  it('30 dage ændrer ingen totaler, og TikTok-eksemplet er fast og uden for tallene', () => {
    const found = channelProfit(report(DATA_RANGE), data);
    expect(found.rows.map((r) => [r.channel, r.spend])).toEqual([['Meta', 284500], ['Google', 56900]]);
    expect(tiktokExample()).toEqual(tiktokExample());
  });

  it('salg pr. annoncekrone vises kun med syv dages data', () => {
    const series = merSeries(report, { from: '2026-09-24', to: '2026-10-02' }, FULL_RANGE.from);
    expect(series.slice(0, 6).every((d) => d.mer === null)).toBe(true);
    expect(series[6]!.mer).not.toBeNull();
  });
});

describe('kunder', () => {
  it('samme frø, samme kunder; en kunde køber højst én gang pr. dag', () => {
    expect([...assignCustomers(data.orders)]).toEqual([...ids]);
    const keys = data.orders.map((o) => `${ids.get(o.id)}|${o.date}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('nye og tilbagevendende summerer til periodens ordrer og fortjeneste', () => {
    for (const range of RANGES) {
      const found = report(range);
      const stats = customerStats(found, data.orders, ids);
      expect(stats.new.orders + stats.returning.orders).toBe(found.orders.filter((o) => o.hasSale).length);
      expect(stats.new.customers + stats.returning.customers).toBe(stats.customers);
      expect(stats.new.profit + stats.returning.profit + stats.earlierRefunds - found.adsUnallocated).toBe(found.result);
      expect(sum(weeklyBuyers(found, data.orders, ids).map((w) => w.first + w.again))).toBe(stats.new.orders + stats.returning.orders);
    }
  });

  it('kohorter dækker alle kunder, og seneste måned er summen af deres ordrer', () => {
    const found = cohorts(computed, ids, DATA_RANGE.to);
    expect(found.map((c) => c.month)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(found.map((c) => c.values.length)).toEqual([3, 2, 1]);
    expect(sum(found.map((c) => c.customers))).toBe(new Set(ids.values()).size);
    const total = sum(computed.orders.flatMap((o) => o.events).map((e) => e.totals.after));
    // Gennemsnittet er afrundet til hele øre pr. kunde.
    expect(Math.abs(sum(found.map((c) => c.values.at(-1)! * c.customers)) - total)).toBeLessThan(sum(found.map((c) => c.customers)));
  });
});

/** Det viste beløb i hele øre, læst fra teksten, som brugeren ser den. */
const ore = (shown: string) => Math.round(Number(shown.replace('−', '-').replace(/[^0-9,-]/g, '').replace(',', '.')) * 100);

describe('spørg dine tal: broer og regnestykker summerer præcist til slutbeløbet', () => {
  // Demoens data og de samme data med fragten på #1042 sat til 59 kr.
  const scenarios = [data, withShippingScenario(data, { 'ordre-1042': 5900 })].map((own) => {
    const worked = computeDataset(own);
    const of = (range: Range) => buildReport(worked, range, own);
    return (range: Range): Facts => {
      const previous = previousRange(range, FULL_RANGE.from);
      return { report: of(range), previous: previous && of(previous), month: of(monthToDate(DATA_RANGE.to)), goal: 800000, computed: worked };
    };
  });
  const each = (check: (f: Facts) => void) => scenarios.forEach((of) => RANGES.forEach((range) => check(of(range))));

  it('"Hvorfor faldt fortjenesten?": alle syv poster, før + virkninger = efter', () => {
    each((f) => {
      if (!f.previous) return;
      const values = replyTo('fald', f).rows.map(([, value]) => ore(value));
      expect(values).toHaveLength(9);
      expect(sum(values.slice(0, -1))).toBe(values.at(-1));
      expect(values[0]).toBe(kpis(f.previous).profit);
      expect(values.at(-1)).toBe(kpis(f.report).profit);
    });
  });

  it('30 dage: faste udgifter står med 0 kr., fordi de er 320 kr. i begge perioder', () => {
    const f = scenarios[0]!(DATA_RANGE);
    expect([f.report.fixed, f.previous!.fixed]).toEqual([32000, 32000]);
    expect(replyTo('fald', f).rows).toContainEqual(['Virkning: faste udgifter', '0,00 kr.']);
  });

  it('"Hvor går pengene hen?": salg − poster = reel fortjeneste', () => {
    each((f) => {
      const values = replyTo('penge', f).rows.map(([, value]) => ore(value));
      expect(sum(values.slice(0, -1))).toBe(values.at(-1));
      expect(values.at(-1)).toBe(kpis(f.report).profit);
    });
  });

  it('"Hvorfor gav nogle ordrer tab?": årsagerne summerer til det samlede tab', () => {
    each((f) => {
      const reply = replyTo('tab', f);
      const stated = /på ([\d.]+,\d\d) kr\. i alt/.exec(reply.text);
      const groups = reply.rows.filter(([label]) => label.startsWith('Største årsag'));
      expect(0 - sum(groups.map(([, value]) => ore(value)))).toBe(stated ? ore(stated[1]!) : 0);
    });
  });

  it('målet: prognosen er fortjenesten ganget op til hele måneden', () => {
    each((f) => {
      const [[label, profit], , [, forecast]] = replyTo('maal', f).rows as [[string, string], [string, string], [string, string]];
      const [, days, month] = /(\d+) af (\d+) dage/.exec(label)!;
      expect(ore(forecast)).toBe(Math.round((ore(profit) * Number(month)) / Number(days)));
    });
  });
});

describe('spørg dine tal', () => {
  it('virkningerne summerer til ændringen i fortjeneste', () => {
    for (const range of RANGES) {
      const { report: now, previous } = facts(range);
      if (!previous) continue;
      expect(sum(profitEffects(now, previous).map((e) => e.effect))).toBe(kpis(now).profit - kpis(previous).profit);
    }
  });

  it('påstår kun et fald, når der er et fald', () => {
    const seen = new Set<string>();
    for (const range of RANGES) {
      const f = facts(range);
      const { text } = replyTo('fald', f);
      if (!f.previous) expect(text).toContain('kan ikke afgøres');
      else {
        const difference = kpis(f.report).profit - kpis(f.previous).profit;
        seen.add(String(Math.sign(difference)));
        expect(text.startsWith('Fortjenesten faldt ikke')).toBe(difference >= 0);
        if (difference < 0) expect(text).toContain(formatKr(0 - difference));
      }
    }
    expect([...seen].sort()).toEqual(['-1', '1']);
  });

  it('peger kun på en vare at stoppe med, hvis den taber penge', () => {
    for (const range of RANGES) {
      const f = facts(range);
      const { text } = replyTo('stop', f);
      const losers = f.report.products.filter((p) => !p.incomplete && p.units > 0 && p.after < 0);
      expect(text.startsWith('Se på annoncerne for'), text).toBe(losers.length > 0 && f.report.adsTotal > 0);
    }
  });

  it('målet: ikke sat, nået, på vej og ikke på vej', () => {
    const say = (goal: number) => replyTo('maal', facts(DATA_RANGE, goal)).text;
    expect(say(0)).toContain('Du har ikke sat et mål');
    expect(say(100)).toContain('Målet er nået');
    expect(say(100_000_000)).toContain('Ikke med samme tempo');
  });

  it('alle spørgsmål har et svar uden dobbelt punktum i alle perioder', () => {
    for (const range of RANGES) {
      const f = facts(range, 800000);
      for (const { id } of QUESTIONS) {
        const reply = replyTo(id, f);
        expect(reply.text.length, id).toBeGreaterThan(20);
        expect(`${reply.text} ${reply.note ?? ''}`, id).not.toMatch(/\.\.|undefined|NaN|null/);
        expect(reply.links.length, id).toBeGreaterThan(0);
      }
    }
  });
});

describe('rabat og høj kostpris', () => {
  const typical = typicalCostShare(computed.orders);
  const reasons = (number: number) => otherReasons(computed.orders.find((o) => o.order.number === number)!, typical);

  it('nævnes ved siden af den største årsag og ændrer ikke grupperne', () => {
    expect(reasons(1046).map((r) => r.cause)).toContain('rabat');
    expect(reasons(940).map((r) => r.cause)).toContain('rabat');
    expect(reasons(1062)).toEqual([expect.objectContaining({ cause: 'kostpris' })]);
    expect(reasons(1056)).toEqual([]);
    expect(lossGroups(report(DATA_RANGE)).groups.map((g) => g.cause)).toEqual(['smaa', 'refusion']);
  });

  it('"havde givet overskud" siges kun, når merkostprisen er større end tabet', () => {
    for (const order of computed.orders) {
      const loss = 0 - sum(order.events.map((e) => e.totals.after));
      for (const reason of otherReasons(order, typical)) {
        expect(loss).toBeGreaterThan(0);
        if (!reason.text.includes('havde ordren givet overskud')) continue;
        const list = Math.round((sum(order.order.lines.map((l) => l.listGross)) * 4) / 5);
        expect(order.events[0]!.totals.cogs - Math.round(typical * list)).toBeGreaterThan(loss);
      }
    }
  });
});

describe('daglig opsummering', () => {
  it('hver dag er overblikkets graf for samme periode, også uden salg', () => {
    for (const range of [DATA_RANGE, LAST_7_DAYS, FACIT_RANGE]) {
      const series = graphSeries(report, range);
      for (const entry of series) {
        const found = daySummary(report({ from: entry.date, to: entry.date }), entry);
        expect([found.sales, found.expenses, found.excluded, found.profit, found.margin])
          .toEqual([entry.sales, entry.expenses, entry.excluded, entry.profit, entry.margin]);
        expect(found.sales - found.expenses - found.excluded).toBe(found.profit);
        expect(`${found.headline} ${found.status} ${found.advice.text}`).not.toMatch(/\.\.|undefined|NaN/);
      }
      // Dagene summerer til periodens tal.
      expect(sum(series.map((d) => d.profit))).toBe(kpis(report(range)).profit);
      expect(sum(series.map((d) => d.expenses))).toBe(kpis(report(range)).expenses);
    }
    const empty = graphSeries(report, DATA_RANGE).find((d) => d.date === '2026-11-15')!;
    expect(daySummary(report({ from: empty.date, to: empty.date }), empty).headline).toContain('Ingen salg');
  });
});
