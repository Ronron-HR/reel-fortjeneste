/** "Hvorfor tab?", tabsgrupper og afledte forslag. Forventningerne er regnet ud i hånden. */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, computeOrder, formatKr, sumTotals, type Order } from '@reel/engine';
import { buildFullDataset } from '../demo/data/history.ts';
import { DATA_RANGE, FACIT_RANGE, LAST_7_DAYS } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';
import { adLossDays, monthForecast, monthToDate, breakEvenOrder, DEFAULT_WARNINGS, warnings, type WarningRules, returnInsight, returnsByProduct, weekSummary, lossCause, lossGroups, suggestion, whyLoss } from '../demo/src/analysis.ts';
import { explainKpi, explainLosses, explainOrder } from '../demo/src/explain.ts';
import { datesIn, lossOrders } from '../demo/src/model.ts';
import { search } from '../demo/src/search.ts';
import { COUNT_MS, partway } from '../demo/src/count.ts';
import {
  channelRoas, compareRange, csv, filtersFrom, hasData, matches, metrics, ordersCsv, productCosts, productsCsv, statementCsv,
} from '../demo/src/advanced.ts';

const data = withRules(buildFullDataset());
const computed = computeDataset(data);
const order = (number: number) => computed.orders.find((o) => o.order.number === number)!;
const total = (o: (typeof computed.orders)[number]) => sumTotals(o.events.map((e) => e.totals)).after;

/** 100 kr. uden moms; kostpris og omkostninger sættes pr. test. */
const synthetic = (cogs: number, costs: number, refundGross = 0): Order => ({
  id: 'x', number: 1, date: '2026-11-01', source: 'Demodata',
  lines: [{ id: 'l', productId: 'p', title: 'Vare', quantity: 1, listGross: 12500, discountGross: 0, unitCost: { ore: cogs, source: 'Demodata' } }],
  shippingCharge: { status: 'free' },
  costs: {
    shipping: { ore: costs, source: 'Demodata' }, paymentFee: { ore: 0, source: 'Demodata' },
    packaging: { ore: 0, source: 'Demodata' }, pickPack: { ore: 0, source: 'Demodata' },
  },
  refunds: refundGross ? [{ id: 'r', date: '2026-11-02', items: [{ lineId: 'l', amountGross: refundGross, restockedQuantity: 0, note: '' }] }] : [],
});

describe('hvorfor tab', () => {
  it('refusionen vendte en fortjeneste til tab (#1056)', () => {
    expect(whyLoss(order(1056))).toBe(
      'Refusionen på 450,00 kr. og returfragt (39,00 kr.) vendte en fortjeneste på 271,41 kr. til tab.');
  });

  it('en for lille ordre (#1062): 61,90 af 120,00 kr.', () => {
    expect(whyLoss(order(1062))).toBe(
      'Ordren er for lille: fragt, pakning og gebyr (61,90 kr.) æder over halvdelen af salget på 120,00 kr. uden moms.');
  });

  it('annoncerne (#971): 93,91 mod 18,10 kr. tilbage', () => {
    expect(whyLoss(order(971))).toBe(
      'Annoncerne den dag kostede 93,91 kr. på ordren, mere end de 18,10 kr., der var tilbage efter vare, fragt, gebyr og pakning.');
  });

  it('hver tabsordre i alle data får en sætning, og årsagen er den største post', () => {
    const losses = computed.orders.filter((o) => o.missing.length === 0 && total(o) < 0);
    expect(losses.length).toBeGreaterThan(20);
    for (const found of losses) {
      const { cause, refund, ads, costs } = lossCause(found.events);
      const value = { refusion: refund, annoncer: ads, smaa: costs }[cause];
      expect(value).toBe(Math.max(refund, ads, costs));
      expect(whyLoss(found), `#${found.order.number}`).toContain(formatKr(
        cause === 'refusion' ? found.events.slice(1).reduce((a, e) => a + e.totals.refundGross, 0) : value));
    }
  });

  it('ingen sætning ved overskud eller manglende data', () => {
    expect(whyLoss(order(1042))).toBeNull();
    expect(order(1071).missing).toContain('unitCost');
    expect(whyLoss(order(1071))).toBeNull();
  });

  it('tab allerede ved salget, før en stor refusion', () => {
    expect(whyLoss(computeOrder(synthetic(9000, 2000, 5000), 0))).toBe(
      'Ordren gav allerede tab ved salget, og refusionen på 50,00 kr. gjorde tabet 40,00 kr. større.');
  });

  it('annoncer uden noget tilbage at betale dem med', () => {
    expect(whyLoss(computeOrder(synthetic(9000, 2000), 5000))).toBe(
      'Annoncerne den dag kostede 50,00 kr. på ordren, og der var intet tilbage efter vare, fragt, gebyr og pakning til at betale dem.');
  });

  it('andel under halvdelen vises i hele procent; uden omkostninger er det varen', () => {
    expect(whyLoss(computeOrder(synthetic(9000, 2599), 0))).toContain('æder 25 % af salget');
    expect(whyLoss(computeOrder(synthetic(12000, 0), 0))).toBe(
      'Varen kostede 120,00 kr., mere end ordren solgte for uden moms (100,00 kr.).');
  });
});

describe('mindste ordre med overskud', () => {
  const of = (range: { from: string; to: string }) => breakEvenOrder(buildReport(computed, range, data));

  it('30 dage: (4.557,26 / 68 + 3.414 / 69) / 66,4 % = 175,45 kr.', () => {
    expect(of(DATA_RANGE)).toEqual({ minimum: 17545, gross: 21932, orders: 68, costs: 6702, ads: 4948, kept: 66 });
  });

  it('7 dage: 180,52 kr.', () => expect(of(LAST_7_DAYS)!.minimum).toBe(18052));

  it('skjules med få ordrer (regneeksemplet har tre)', () => expect(of(FACIT_RANGE)).toBeNull());

  it('skjules, når varen koster mindst lige så meget, som den sælges for', () => {
    const orders = [1, 2, 3, 4, 5].map((n) => ({ ...synthetic(10000, 100), id: `x${n}`, number: n }));
    const source = { orders, adSpend: [], fixedCosts: [] };
    expect(breakEvenOrder(buildReport(computeDataset(source), DATA_RANGE, source))).toBeNull();
  });
});

describe('tab-analyse', () => {
  const report = (from: string, to: string) => buildReport(computed, { from, to }, data);

  it('hver tabsordre står i præcis én gruppe, og antal og tab summerer til totalen i alle perioder', () => {
    const dates = datesIn({ from: '2026-09-24', to: '2026-11-22' });
    for (let i = 0; i < dates.length; i += 3) {
      for (let j = i; j < dates.length; j += 5) {
        const found = report(dates[i]!, dates[j]!);
        const { groups, count, total } = lossGroups(found);
        const grouped = groups.flatMap((g) => g.orders);
        const expected = lossOrders(found);
        expect(new Set(grouped).size).toBe(grouped.length);
        expect(grouped.length).toBe(expected.length);
        expect(count).toBe(expected.length);
        expect(total).toBe(0 - expected.reduce((a, o) => a + o.totals.after, 0));
        expect(groups.reduce((a, g) => a + g.share, 0)).toBe(groups.length ? 100 : 0);
      }
    }
  });

  it('30 dage: 9 små ordrer og 1 refusion, 129,43 kr. i alt', () => {
    const found = lossGroups(report(DATA_RANGE.from, DATA_RANGE.to));
    expect([found.count, found.total, found.unknown.map((o) => o.result.order.number)]).toEqual([10, 12943, [1071]]);
    expect(found.groups.map((g) => [g.cause, g.orders.length, g.loss])).toEqual([['smaa', 9, 7384], ['refusion', 1, 5559]]);
    expect(found.groups.map((g) => g.share)).toEqual([57, 43]);
  });

  it('forslagene regnes af perioden', () => {
    const month = report(DATA_RANGE.from, DATA_RANGE.to);
    const [small, refund] = lossGroups(month).groups;
    expect(suggestion(small!, month)).toBe(
      'Ordrer under 175,45 kr. uden moms giver i gennemsnit tab (12 ordrer, −5,58 kr. pr. ordre). Overvej en minimumsgrænse for gratis fragt eller pakketilbud.');
    expect(suggestion(refund!, month)).toBe(
      '43 % af tabet kommer fra ordrer, hvor refusionen var den største årsag. Se hvilke produkter der returneres mest.');
  });

  it('uden tal for mindste ordre bygger forslaget på gruppens egne ordrer', () => {
    const day = report('2026-11-16', '2026-11-16');
    const [small] = lossGroups(day).groups;
    expect(breakEvenOrder(day)).toBeNull();
    expect(suggestion(small!, day)).toContain('Tabsordrerne her havde i gennemsnit et salg på 115,00 kr. uden moms.');
  });

  it('annoncedage: kun dage, hvor annoncerne oversteg det, salget gav, og uden manglende data', () => {
    // 15. nov. har 173 kr. annoncer og intet salg.
    expect(adLossDays(report('2026-11-15', '2026-11-15'))).toBe(1);
    // 18. nov. har en ordre uden kostpris og kan ikke afgøres.
    expect(adLossDays(report('2026-11-18', '2026-11-18'))).toBe(0);
  });
});

describe('forklar tallet', () => {
  const adds = (rows: { ore?: number; total?: boolean }[]) =>
    [rows.filter((r) => !r.total).reduce((a, r) => a + r.ore!, 0), rows.at(-1)!.ore];

  it.each([DATA_RANGE, LAST_7_DAYS, FACIT_RANGE, { from: '2026-11-15', to: '2026-11-15' }])(
    'regnestykkerne summerer til tallet: %j', (range) => {
      const report = buildReport(computed, range, data);
      for (const key of ['profit', 'sales', 'expenses'] as const) {
        const [parts, total] = adds(explainKpi(key, report).rows);
        expect(parts, key).toBe(total);
      }
      const [parts, total] = adds(explainLosses(report).rows);
      expect(parts).toBe(total);
    });

  it('hver ordre kan efterregnes', () => {
    for (const found of computed.orders) {
      const [parts, total] = adds(explainOrder(found).rows);
      expect(parts, `#${found.order.number}`).toBe(total);
    }
  });
});

describe('månedsmål og prognose', () => {
  const to = (today: string) => buildReport(computed, monthToDate(today), data);

  it('"nu" er seneste datadag: 22 af 30 dage i november, lineært', () => {
    const found = monthForecast(to('2026-11-22'));
    // 30 dage fra 24. okt. minus 24.-31. okt. giver november til og med den 22.
    const october = buildReport(computed, { from: '2026-10-24', to: '2026-10-31' }, data);
    expect(found.profit).toBe(569_641 - october.afterFixed);
    expect(found).toMatchObject({ month: 'november', days: 22, monthDays: 30 });
    expect(found.forecast).toBe(Math.round((found.profit * 30) / 22));
  });

  it('en hel måned forudsiger sig selv', () => {
    const found = monthForecast(to('2026-10-31'));
    expect(found.forecast).toBe(found.profit);
  });
});

describe('advarsler', () => {
  const month = buildReport(computed, DATA_RANGE, data);
  const on = (change: Partial<Record<keyof WarningRules, number>>) => {
    const rules = structuredClone(DEFAULT_WARNINGS);
    for (const [key, limit] of Object.entries(change)) rules[key as keyof WarningRules] = { on: true, limit: limit! };
    return rules;
  };

  it('intet udløses, når alt er slået fra', () => expect(warnings(month, DEFAULT_WARNINGS)).toEqual([]));

  it('margin: kun under grænsen, dateret med seneste datadag', () => {
    expect(warnings(month, on({ margin: 263 }))).toEqual([]);
    expect(warnings(month, on({ margin: 300 }))).toEqual([
      { key: 'margin', date: '2026-11-22', path: '/', text: 'Fortjenstmarginen er 26,3 %, under din grænse på 30,0 %' },
    ]);
  });

  it('tab pr. ordre: antal, største ordre og datoen for den seneste', () => {
    const [found] = warnings(month, on({ loss: 5000 }));
    expect(found).toEqual({
      key: 'loss', date: '2026-11-19', path: '/ordre/1056',
      text: '1 ordre har tabt over 50,00 kr. Størst: #1056 med 55,59 kr.',
    });
    expect(warnings(month, on({ loss: 1000 }))[0]!.text).toMatch(/^5 ordrer har tabt over 10,00 kr. Størst/); // 15,61 · 55,59 · 10,61 · 12,51 · 12,92
    expect(warnings(month, on({ loss: 100_000 }))).toEqual([]);
  });

  it('annoncer: kun under grænsen', () => expect(warnings(month, on({ ads: 0 }))).toEqual([]));

  it('kostpris: dato og ordre fra data', () => {
    expect(warnings(month, on({ cost: 1 }))).toEqual([
      { key: 'cost', date: '2026-11-18', path: '/ordre/1071', text: 'Kostpris mangler på 1 varelinje, senest ordre #1071' },
    ]);
    expect(warnings(month, on({ cost: 2 }))).toEqual([]);
  });
});

describe('ugerapport', () => {
  const week = buildReport(computed, LAST_7_DAYS, data);
  const previous = buildReport(computed, { from: '2026-11-09', to: '2026-11-15' }, data);

  it('16.-22. nov.: tal, produkter, største tab og anbefaling', () => {
    const found = weekSummary(week, previous);
    expect(found).toMatchObject({ profit: 113912, margin: 189, change: 35, marginChange: -32, worstCause: 'refusion' });
    expect([found.best!.title, found.worst!.title, found.worstOrder!.result.order.number]).toEqual(['Hoodie', 'Sweatshirt', 1056]);
    expect(found.advice).toContain('af tabet kommer fra ordrer, hvor refusionen var den største årsag.');
  });

  it('uden tab nævnes ingen tabsgruppe', () => {
    const facit = buildReport(computed, FACIT_RANGE, data);
    expect(weekSummary(facit, previous).advice).toContain('Ingen ordrer gav tab.');
  });
});

describe('returer', () => {
  it('andelen er retur på lager af de solgte i perioden; demoens ene retur giver ingen advarsel', () => {
    const month = buildReport(computed, DATA_RANGE, data);
    const hoodie = returnsByProduct(month).get('hoodie')!;
    expect(hoodie.returned).toBe(1);
    expect(hoodie.share).toBe(Math.round(1000 / hoodie.sold));
    expect(returnInsight(month)).toBeNull();
    // Kompensationen på T-shirten er ikke en returvare.
    expect(returnsByProduct(month).get('t-shirt')!.returned).toBe(0);
  });

  const returned = (orders: number, back: number) => {
    const list = Array.from({ length: orders }, (_, i) => ({
      ...synthetic(1000, 100, i < back ? 12500 : 0), id: `r${i}`, number: i + 1,
    }));
    for (const o of list.slice(0, back)) o.refunds[0]!.items[0]!.restockedQuantity = 1;
    const source = { orders: list, adSpend: [], fixedCosts: [] };
    return returnInsight(buildReport(computeDataset(source), DATA_RANGE, source));
  };

  it('vises først med nok salg, nok returer og høj andel', () => {
    expect(returned(9, 3)).toBeNull();
    expect(returned(20, 1)).toBeNull();
    expect(returned(30, 2)).toBeNull();
    expect(returned(10, 2)).toBe('Vare returneres ofte: 2 af 10 solgte kom retur (20,0 %). Tjek beskrivelsen, størrelsesguiden og kvaliteten.');
  });
});

describe('søg overalt', () => {
  const hit = (group: 'Sider' | 'Nøgletal' | 'Ordrer', label: string, detail = '', words = '') =>
    ({ group, label, detail, words, icon: 'info' as const, run: () => {} });
  const index = [hit('Sider', 'Ordrer'), hit('Nøgletal', 'Mindste ordre med overskud', '', 'break-even'),
    ...Array.from({ length: 12 }, (_, i) => hit('Ordrer', `Ordre #${1040 + i}`, i === 2 ? '3. nov. · Hoodie' : '3. nov. · T-shirt'))];

  it('uden tekst vises siderne', () => expect(search(index, '  ').map((h) => h.label)).toEqual(['Ordrer']));
  it('finder ordrenummer med og uden #, varenavn og skjulte ord', () => {
    expect(search(index, '#1042').map((h) => h.label)).toEqual(['Ordre #1042']);
    expect(search(index, 'hoodie nov').map((h) => h.label)).toEqual(['Ordre #1042']);
    expect(search(index, 'BREAK-EVEN').map((h) => h.label)).toEqual(['Mindste ordre med overskud']);
    expect(search(index, 'findes ikke')).toEqual([]);
  });
  it('højst otte pr. gruppe', () => expect(search(index, 't-shirt')).toHaveLength(8));
});

describe('tal, der tæller op', () => {
  it('højst 400 ms, samme talformat undervejs og præcis til sidst', () => {
    expect(COUNT_MS).toBeLessThanOrEqual(400);
    expect(partway('5.696,41', 1)).toBe('5.696,41');
    expect(partway('5.696,41', 0.5)).toBe('2.848,21');
    expect(partway('−23,2 %', 0.5)).toBe('−11,6 %');
    expect(partway('21.662,00', 0)).toBe('0,00');
    expect(partway('–', 0.5)).toBe('–');
  });
});

describe('avanceret', () => {
  const facit = buildReport(computed, FACIT_RANGE, data);
  const month = buildReport(computed, DATA_RANGE, data);

  it('facitugen: CM1 543, CM2 349, CM3 199, ordreværdi 260, 66,33 pr. ordre, MER 5,20 og break-even 2,23', () => {
    const m = metrics(facit);
    expect([m.orders, m.cm1, m.cm2, m.cm3, m.orderValue, m.orderValueGross, m.profitPerOrder, m.ads.mer, m.ads.breakEven])
      .toEqual([3, 54300, 34900, 19900, 26000, 32500, 6633, 520, 223]);
  });

  it('kanalerne deler kun annoncebeløbet: summen er periodens annoncer, og salget er højst alt salg', () => {
    for (const report of [facit, month, buildReport(computed, LAST_7_DAYS, data)]) {
      const rows = channelRoas(report, data);
      expect(rows.reduce((a, r) => a + r.spend, 0)).toBe(report.adsTotal);
      expect(rows.reduce((a, r) => a + r.sales, 0)).toBeLessThanOrEqual(report.totals.paidGross - report.totals.vat + report.totals.refundGross);
    }
    // Kun #1043 (280 kr. uden moms) tilskrives Meta i regneeksemplet: 280 / 150 = 1,87.
    expect(channelRoas(facit, data)).toEqual([{ channel: 'Meta', spend: 15000, sales: 28000, roas: 187 }]);
  });

  it('sammenligning: forrige, valgfri og samme periode sidste år', () => {
    expect(compareRange('forrige', LAST_7_DAYS, { from: '', to: '' })).toEqual({ from: '2026-11-09', to: '2026-11-15' });
    expect(compareRange('valg', LAST_7_DAYS, { from: '2026-10-01', to: '2026-10-07' })).toEqual({ from: '2026-10-01', to: '2026-10-07' });
    expect(compareRange('valg', LAST_7_DAYS, { from: '2026-10-07', to: '2026-10-01' })).toBeNull();
    const year = compareRange('sidsteaar', DATA_RANGE, { from: '', to: '' })!;
    expect(year).toEqual({ from: '2025-10-24', to: '2025-11-22' });
    expect(compareRange('sidsteaar', { from: '2028-02-29', to: '2028-02-29' }, { from: '', to: '' })!.from).toBe('2027-02-28');
    expect([hasData(year), hasData(LAST_7_DAYS), hasData({ from: '2026-09-01', to: '2026-09-30' })]).toEqual([false, true, false]);
  });

  it('filtre: tab, overskud, mangler, skøn, vare og betaling', () => {
    const count = (query: string) => month.orders.filter((o) => matches(o, filtersFrom(new URLSearchParams(query)))).length;
    expect(count('resultat=tab')).toBe(10);
    expect(count('resultat=tab') + count('resultat=overskud') + count('data=mangler')).toBe(month.orders.length);
    expect(count('data=mangler')).toBe(1);
    expect(count('data=skoen')).toBe(66);
    expect(count('betaling=Kort') + count('betaling=MobilePay') + count('betaling=Klarna')).toBe(69);
    expect(count('vare=hoodie')).toBeGreaterThan(0);
    expect(count('vare=findes-ikke')).toBe(0);
  });

  it('CSV: dansk komma, semikolon, kilder og ingen formler', () => {
    expect(csv([['a;b', '=1+1', '-12,50', '-farlig', 'x"y']])).toBe('"a;b";\'=1+1;-12,50;\'-farlig;"x""y"\r\n');
    const orders = ordersCsv(facit.orders).trim().split('\r\n');
    expect(orders).toHaveLength(4);
    expect(orders[2]).toBe('1042;2026-11-04;1 x Hoodie;Kort;375,00;75,00;300,00;72,00;faktisk;39,00;faktisk;7,00;faktisk;5,00;faktisk;8,00;faktisk;40,00;0,00;129,00;faktisk');
    expect(productsCsv(facit).trim().split('\r\n')).toHaveLength(1 + facit.products.length);
    expect(statementCsv(facit)).toContain('Resultat før skat;119,00;beregnet;2026-11-02;2026-11-08');
    expect(statementCsv(month)).toContain('Betalingsgebyrer;-678,59;skøn på 66 af 69 ordrer');
  });

  it('produktets poster summerer til resultatet', () => {
    for (const row of month.products) {
      const c = productCosts(row, month);
      expect(row.net - c.heldOut - c.cogs - c.pool - c.ads).toBe(row.after);
    }
  });
});
