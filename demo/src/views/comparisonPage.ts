/**
 * Sammenligning: en periode (A) mod en anden (B), dag for dag. Det, der ikke er sket, hedder "Ikke begyndt",
 * og det, data ikke dækker, hedder "Ingen data". Intet af det vises som 0.
 */
import { formatKr, formatTenths, isIsoDate, marginTenths, type PeriodReport, type Range } from '@reel/engine';
import {
  amountParts, changeSentence, countParts, dayPairs, lengthOf, monthValues, periodProfit, periodState, PRESET_KEYS, PRESET_NAMES,
  presetPair, productPairs, profitBridge, rangeText, refundStatus, RETURN_DAYS, signedKr, sourceOf, STATE_TEXT, weekday,
  type AmountKey, type Breakdown, type BridgeKey, type DayPair, type Pair, type PeriodState, type PresetKey,
} from '@reel/screens';
import { delta, figureButton, pairBars, segmented, showBreakdown, tile } from '@reel/screens/dom';
import { csv, download } from '../advanced.ts';
import { h, type Child } from '../dom.ts';
import { change, graphSeries, type Day } from '../model.ts';
import {
  dataTable, day, dayYear, folded, keepInAddress, orderLink, plural, tag, type Context, type Covered,
} from '../ui.ts';

const METRICS = [['fortjeneste', 'Fortjeneste'], ['salg', 'Salg'], ['margin', 'Margin'], ['ordrer', 'Ordrer']] as const;
type Metric = (typeof METRICS)[number][0];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Maj', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dec'];

export interface Side {
  range: Range;
  state: PeriodState;
  /** Kun når data dækker hele perioden. */
  found: Covered | null;
}

export function sideOf(context: Context, range: Range): Side {
  const state = periodState(range, context.file.today, [context.file.covered.current, context.file.covered.lastYear]);
  return { range, state, found: state === 'data' ? context.covered(range) : null };
}

const sold = (report: PeriodReport) => report.orders.filter((o) => o.hasSale);
const discount = (report: PeriodReport) =>
  sold(report).reduce((a, o) => a + o.result.order.lines.reduce((b, l) => b + l.discountGross, 0), 0);
const margin = (report: PeriodReport) => marginTenths(periodProfit(report), report.totals.net);

/** Valget og egne datoer ligger i adressen, så en sammenligning kan deles og genindlæses. */
function chosen(context: Context): { preset: PresetKey; pair: Pair | null; swapped: boolean; custom: Pair } {
  const { query, file } = context;
  const preset = PRESET_KEYS.find((k) => k === query.get('valg')) ?? 'sidste-aar';
  const selected = context.period.range ?? file.covered.current;
  const fallback = presetPair('sidste-aar', selected, file.today);
  const custom: Pair = {
    a: { from: query.get('a-fra') ?? fallback.a.from, to: query.get('a-til') ?? fallback.a.to },
    b: { from: query.get('b-fra') ?? fallback.b.from, to: query.get('b-til') ?? fallback.b.to },
  };
  const valid = (r: Range) => isIsoDate(r.from) && isIsoDate(r.to) && r.from <= r.to && lengthOf(r) <= 366;
  const pair = preset === 'egen' ? (valid(custom.a) && valid(custom.b) ? custom : null)
    : context.period.range || preset !== 'sidste-aar' ? presetPair(preset, selected, file.today) : null;
  const swapped = query.get('byt') === '1';
  return { preset, pair: pair && swapped ? { a: pair.b, b: pair.a } : pair, swapped, custom };
}

export function comparisonPage(context: Context, redraw: () => void): Child {
  const { preset, pair, swapped, custom } = chosen(context);
  const go = (values: Record<string, string>) => {
    keepInAddress('/sammenligning', context.query, values);
    redraw();
  };
  const presets = segmented('Periode eller begivenhed', PRESET_KEYS.map((k) => [k, PRESET_NAMES[k]] as const), preset, (key) => {
    go({ valg: key === 'sidste-aar' ? '' : key, byt: '' });
    document.querySelector<HTMLButtonElement>(`.presets-row [data-value="${key}"]`)?.focus();
  });
  presets.classList.add('presets-row');
  const head = [
    h('h1', {}, 'Sammenligning'),
    h('p', { class: 'muted' }, 'Dag 1 lægges ved siden af dag 1. Black Friday sammenlignes efter afstanden til dagen, så fredag møder fredag.'),
    presets,
    preset === 'egen' && customForm(custom, go),
  ];
  if (!pair) return [...head, h('p', { class: 'state error', role: 'alert' }, 'Ugyldig periode: vælg en fra-dato før eller samme dag som til-datoen (højst et år).')];

  const [a, b] = [sideOf(context, pair.a), sideOf(context, pair.b)];
  return [
    ...head,
    periodCard(a, b, swapped, go, () => exportCsv(a, b)),
    status(context, a, b),
    h('div', { 'data-answer': true }, tiles(context, a, b)),
    h('div', { class: 'board compare-board' }, changes(context, a, b), dayChart(context, a, b)),
    products(context, a, b),
    yearChart(context),
    h('p', { class: 'muted' }, `Opdigtede data. Året før dækker ${rangeText(context.file.covered.lastYear)}; i år dækker ${rangeText(context.file.covered.current)}.`),
  ];
}

function customForm(custom: Pair, go: (values: Record<string, string>) => void): HTMLElement {
  const field = (name: string, label: string, value: string) =>
    h('label', {}, label, h('input', { type: 'date', name, value, required: true }));
  const lengths = isIsoDate(custom.a.from) && isIsoDate(custom.a.to) && isIsoDate(custom.b.from) && isIsoDate(custom.b.to)
    ? `${plural(lengthOf(custom.a), 'dag', 'dage')} mod ${plural(lengthOf(custom.b), 'dag', 'dage')}.` : '';
  return h('form', {
    class: 'custom-periods', 'data-test': 'custom-periods',
    onsubmit: (event: Event) => {
      event.preventDefault();
      const form = new FormData(event.target as HTMLFormElement);
      go(Object.fromEntries(['a-fra', 'a-til', 'b-fra', 'b-til'].map((n) => [n, String(form.get(n))])));
    },
  },
    h('fieldset', { class: 'card' }, h('legend', {}, 'Periode A'), field('a-fra', 'Startdato', custom.a.from), field('a-til', 'Slutdato', custom.a.to)),
    h('fieldset', { class: 'card' }, h('legend', {}, 'Periode B'), field('b-fra', 'Startdato', custom.b.from), field('b-til', 'Slutdato', custom.b.to)),
    h('p', { class: 'note-line' }, lengths),
    h('p', {}, h('button', { type: 'submit', class: 'button primary' }, 'Anvend sammenligning')));
}

function periodCard(a: Side, b: Side, swapped: boolean, go: (v: Record<string, string>) => void, exporting: () => void): HTMLElement {
  const side = (label: string, kind: string, s: Side) => h('div', { class: 'period-side' },
    h('p', { class: 'muted' }, h('span', { class: `swatch ${kind}`, 'aria-hidden': 'true' }), ` ${label}`),
    h('p', { class: 'period-range' }, rangeText(s.range)),
    s.state !== 'data' && h('p', {}, tag(STATE_TEXT[s.state], 'tag-missing')));
  return h('section', { class: 'card period-card', 'aria-label': 'Valgte perioder', 'data-test': 'periods' },
    side('Periode A', 'a', a), h('span', { class: 'versus' }, 'mod'), side('Periode B', 'b', b),
    h('div', { class: 'period-actions' },
      h('button', { type: 'button', class: 'button', 'aria-pressed': String(swapped), onclick: () => go({ byt: swapped ? '' : '1' }) }, 'Byt om'),
      h('button', { type: 'button', class: 'button', disabled: !a.found && !b.found, 'aria-describedby': !a.found && !b.found ? 'export-why' : undefined, onclick: exporting }, 'Eksportér'),
      !a.found && !b.found ? h('small', { class: 'muted', id: 'export-why' }, 'Eksport kræver data for mindst én af perioderne.') : null));
}

/** Hvad man skal vide, før tallene læses: ikke begyndt, manglende data og refusioner, der stadig kan komme. */
export function status(context: Context, a: Side, b: Side, names: readonly [string, string] = ['A', 'B']): Child {
  const lines: Child[] = [];
  for (const [name, side] of [[names[0], a], [names[1], b]] as const) {
    if (side.state === 'not-started') lines.push(h('li', {}, h('strong', {}, `Periode ${name} er ikke begyndt. `), `Den starter ${dayYear(side.range.from)}.`));
    else if (side.state === 'ongoing') lines.push(h('li', {}, h('strong', {}, `Periode ${name} er ikke afsluttet. `), `Data går til og med ${dayYear(context.file.today)}.`));
    else if (side.state === 'missing') lines.push(h('li', {}, h('strong', {}, `Periode ${name} har ikke data hele vejen. `), 'Derfor vises ingen tal for den.'));
    else if (side.found) {
      const refunds = refundStatus(side.found.computed, side.range, context.file.today);
      lines.push(h('li', { 'data-refunds': refunds.complete ? 'done' : 'open' },
        h('strong', {}, refunds.complete ? `Refunderingerne for ${name} er færdige. ` : `Refunderingerne for ${name} er ikke færdige. `),
        refunds.complete
          ? `Returfristen er udløbet for alle ${refunds.orders} ordrer.`
          : `${refunds.open} af ${plural(refunds.orders, 'ordre', 'ordrer')} kan stadig blive refunderet.`,
        refunds.later > 0 ? ` ${formatKr(refunds.later)} er refunderet efter periodens slut og er ikke med i periodens tal.` : ''));
    }
  }
  const done = [a, b].map((s) => (s.found ? refundStatus(s.found.computed, s.range, context.file.today).complete : null));
  const uneven = done[0] !== null && done[1] !== null && done[0] !== done[1];
  return h('section', { class: uneven ? 'card notice uneven' : 'card notice', 'data-test': 'compare-status', 'aria-label': 'Det skal du vide om tallene' },
    uneven && h('p', {}, h('strong', {}, 'Ikke på lige vilkår endnu: '), `den ene periodes refunderinger er færdige, den andens ikke. Fortjenesten i den nye periode kan stadig falde.`),
    h('ul', {}, lines),
    h('p', { class: 'muted' }, tag('Skøn', 'tag-demo'), ` En ordre regnes som mulig at refundere i ${RETURN_DAYS} dage.`));
}

const reports = (a: Side, b: Side) => [a.found?.report ?? null, b.found?.report ?? null] as const;
const missingText = (s: Side) => (s.state === 'data' ? 'Ingen data' : STATE_TEXT[s.state]);

/** Regnestykket for et tal i begge perioder, ned til ordrerne. */
export function both(
  title: string, key: AmountKey, a: Side, b: Side, value: (r: PeriodReport) => number,
  names: readonly [string, string] = ['Periode A', 'Periode B'],
): Breakdown {
  const named = [[names[0], a], [names[1], b]] as const;
  return {
    title, meaning: 'Tallet i hver periode og posterne bag det.',
    rows: named.map(([name, s]) => ({
      label: `${name}, ${rangeText(s.range)}`, value: s.found ? formatKr(value(s.found.report)) : missingText(s),
    })),
    parts: named.filter(([, s]) => s.found).map(([name, s]) => {
      const parts = amountParts(key, sourceOf(s.found!.report, s.found!.data));
      return { ...parts, title: `${name}: ${parts.title}` };
    }),
  };
}

/** Beløbet bag hver post i "Hvad ændrede sig?". Nøglerne er de samme som regnestykkets. */
export const STEP_AMOUNT: Record<BridgeKey, (r: PeriodReport) => number> = {
  sales: (r) => r.totals.net, cogs: (r) => r.totals.cogs, shipping: (r) => r.totals.shipping,
  fees: (r) => r.totals.paymentFee + r.totals.packaging + r.totals.pickPack, ads: (r) => r.adsTotal, fixed: (r) => r.fixed,
  heldOut: (r) => r.totals.heldOut,
};

/** Kun ordrer fra i år har en ordreside; ordrer fra året før står uden link. */
export const currentOrder = (context: Context) => (order: number) =>
  (context.data.orders.some((o) => o.number === order) ? orderLink(context)(order) : null);

function tiles(context: Context, a: Side, b: Side): HTMLElement {
  const [now, before] = reports(a, b);
  const orderHref = currentOrder(context);
  type Row = {
    label: string; name: string; value: (r: PeriodReport) => number | null; show: (v: number | null) => string;
    goodWhenUp: boolean; points?: boolean; open?: () => void;
  };
  const kr = (v: number | null) => (v === null ? '–' : formatKr(v));
  const open = (title: string, key: AmountKey, value: (r: PeriodReport) => number) => () =>
    showBreakdown(both(title, key, a, b, value), orderHref);
  const counted = (title: string, rows: (r: PeriodReport) => string, parts: (r: PeriodReport) => PeriodReport['orders']) => () =>
    showBreakdown({
      title, meaning: 'Ordrerne, tallet er talt eller regnet af.',
      rows: [a, b].map((s, i) => ({ label: `Periode ${'AB'[i]}`, value: s.found ? rows(s.found.report) : missingText(s) })),
      parts: [a, b].flatMap((s, i) => (s.found ? [countParts(`Periode ${'AB'[i]}`, parts(s.found.report))] : [])),
    }, orderHref);
  const list: Row[] = [
    { label: 'Resultat før skat', name: 'profit', value: periodProfit, show: kr, goodWhenUp: true, open: open('Resultat før skat', 'profit', periodProfit) },
    { label: 'Omsætning (ekskl. moms)', name: 'sales', value: (r) => r.totals.net, show: kr, goodWhenUp: true, open: open('Omsætning (ekskl. moms)', 'sales', (r) => r.totals.net) },
    {
      label: 'Fortjenstmargin', name: 'margin', value: margin, show: formatTenths, goodWhenUp: true, points: true,
      open: () => showBreakdown({
        title: 'Fortjenstmargin', meaning: 'Resultat før skat delt med omsætning ekskl. moms.',
        rows: [a, b].flatMap((s, i) => (s.found ? [
          { label: `Periode ${'AB'[i]}: resultat før skat`, value: formatKr(periodProfit(s.found.report)) },
          { label: `Periode ${'AB'[i]}: omsætning ekskl. moms`, value: formatKr(s.found.report.totals.net) },
          { label: `Periode ${'AB'[i]}: margin`, value: formatTenths(margin(s.found.report)), total: true },
        ] : [{ label: `Periode ${'AB'[i]}`, value: missingText(s) }])),
      }),
    },
    { label: 'Ordrer', name: 'orders', value: (r) => sold(r).length, show: (v) => (v === null ? '–' : String(v)), goodWhenUp: true, open: counted('Ordrer', (r) => String(sold(r).length), sold) },
    {
      label: 'Rabat givet (inkl. moms)', name: 'discount', value: discount, show: kr, goodWhenUp: false,
      open: counted('Ordrer med rabat', (r) => formatKr(discount(r)), (r) => sold(r).filter((o) => o.result.order.lines.some((l) => l.discountGross > 0))),
    },
    { label: 'Annoncer', name: 'ads', value: (r) => r.adsTotal, show: kr, goodWhenUp: false, open: open('Annoncer', 'ads', (r) => r.adsTotal) },
  ];
  return h('dl', { class: 'tiles six' }, list.map((row, i) => {
    const x = now ? row.value(now) : null;
    const y = before ? row.value(before) : null;
    const difference = x === null || y === null ? null : row.points ? x - y : change(x, y);
    const size = difference === null ? '' : formatTenths(Math.abs(difference));
    return tile({
      label: row.label, name: `cmp-${row.name}`, kind: i === 0 ? 'primary' : '',
      value: now ? row.show(x) : missingText(a),
      open: now || before ? row.open : undefined,
      change: delta(difference === null ? null : {
        text: row.points ? size.replace(' %', ' pp') : size,
        direction: Math.sign(difference) as -1 | 0 | 1,
        good: (difference > 0) === row.goodWhenUp,
      }, `B: ${before ? row.show(y) : missingText(b)}`),
    });
  }));
}

function changes(context: Context, a: Side, b: Side): HTMLElement {
  const [now, before] = reports(a, b);
  const card = (...children: Child[]) => h('section', { class: 'card changes', 'data-test': 'changes' }, h('h2', {}, 'Hvad ændrede sig?'), ...children);
  if (!now || !before) {
    return card(h('p', {}, 'Der er intet at sammenligne, før begge perioder har tal.'));
  }
  const steps = profitBridge(now, before);
  const total = periodProfit(now) - periodProfit(before);
  return card(
    h('p', { class: 'muted' }, `Fra ${formatKr(periodProfit(before))} (B) til ${formatKr(periodProfit(now))} (A) i fortjeneste`),
    h('ul', { class: 'bridge' }, steps.map((step) => h('li', {}, h('span', {}, step.label),
      h('span', { class: `amount ${step.effect > 0 ? 'gain' : 'loss'}` }, figureButton(signedKr(step.effect), step.label.toLowerCase(),
        () => showBreakdown(both(step.label, step.key, a, b, STEP_AMOUNT[step.key]), currentOrder(context))))))),
    h('p', { class: 'bridge-total' }, h('span', {}, 'Samlet ændring'),
      h('span', { class: `amount ${total > 0 ? 'gain' : total < 0 ? 'loss' : ''}`, 'data-test': 'change-total' }, signedKr(total))),
    h('p', { class: 'summary-line' }, changeSentence(now, before, 'periode B')));
}

type DayValue = Day & { orders: number };

function dayValues(context: Context, side: Side): DayValue[] | null {
  if (!side.found) return null;
  const report = (r: Range) => context.covered(r)!.report;
  return graphSeries(report, side.range).map((d) => ({ ...d, orders: sold(report({ from: d.date, to: d.date })).length }));
}

function dayChart(context: Context, a: Side, b: Side): HTMLElement {
  const values = [dayValues(context, a), dayValues(context, b)] as const;
  const pairs = dayPairs({ a: a.range, b: b.range });
  const metric = METRICS.find(([k]) => k === context.query.get('vis'))?.[0] ?? 'fortjeneste';
  const body = h('div', {});
  const pick = (v: DayValue | undefined, m: Metric): number | null =>
    (!v ? null : m === 'fortjeneste' ? v.profit : m === 'salg' ? v.sales : m === 'ordrer' ? v.orders : v.margin);
  const shown = (v: number | null, m: Metric) => (v === null ? 'Ingen data' : m === 'ordrer' ? String(v) : m === 'margin' ? formatTenths(v) : formatKr(v));
  const label = (iso: string | null) => (iso ? `${weekday(iso)} ${day(iso)}` : '–');

  const openDay = (pair: DayPair) => () => {
    const sides = ([['A', pair.a], ['B', pair.b]] as const).map(([name, date]) =>
      ({ name, date, found: date ? context.covered({ from: date, to: date }) : null }));
    showBreakdown({
      title: 'Fortjeneste dag mod dag', meaning: 'Dagens fortjeneste med de faste udgifter på den dag, de er dateret.',
      rows: sides.map((s) => ({ label: `${s.name}: ${s.date ? dayYear(s.date) : 'ingen dag'}`, value: s.found ? formatKr(periodProfit(s.found.report)) : 'Ingen data' })),
      parts: sides.filter((s) => s.found).map((s) => {
        const parts = amountParts('profit', sourceOf(s.found!.report, s.found!.data));
        return { ...parts, title: `${s.name}, ${dayYear(s.date!)}: post for post` };
      }),
    }, currentOrder(context));
  };

  const draw = (m: Metric) => {
    const rows = pairs.map((pair, i) => {
      const x = pick(values[0]?.[i], m);
      const y = pick(values[1]?.[i], m);
      return {
        // Korte perioder får ugedagen under søjlerne, lange får datoen.
        label: pairs.length <= 10 ? weekday((pair.a ?? pair.b)!) : day((pair.a ?? pair.b)!), a: x, b: y,
        title: `A ${label(pair.a)}: ${shown(x, m)} · B ${label(pair.b)}: ${shown(y, m)}`, open: openDay(pair),
      };
    });
    body.replaceChildren(
      values[0] || values[1] ? pairBars(rows) : h('p', {}, 'Ingen af perioderne har data endnu.'),
      h('p', { class: 'legend-line muted' }, h('span', { class: 'swatch a', 'aria-hidden': 'true' }), ' Periode A ',
        h('span', { class: 'swatch b', 'aria-hidden': 'true' }), ' Periode B'),
      m === 'fortjeneste' ? h('p', { class: 'muted' }, 'Dagene er regnet med de faste udgifter fordelt jævnt, så de summerer til periodens tal.') : '',
      folded('more', 'Tallene dag for dag', false, () => dataTable('compare-days', ['Dag A', 'A', 'Dag B', 'B'],
        pairs.map((pair, i) => {
          const value = (side: 0 | 1, date: string | null) => {
            const v = pick(values[side]?.[i], m);
            return v === null ? (date ? missingText(side === 0 ? a : b) : '–') : shown(v, m);
          };
          return {
            head: label(pair.a),
            cells: [figureButton(value(0, pair.a), `dag A ${label(pair.a)}`, openDay(pair)), label(pair.b),
              figureButton(value(1, pair.b), `dag B ${label(pair.b)}`, openDay(pair))],
          };
        }))));
  };
  const select = h('select', {
    'aria-label': 'Vis i grafen',
    onchange: () => { keepInAddress('/sammenligning', context.query, { vis: select.value === 'fortjeneste' ? '' : select.value }); draw(select.value as Metric); },
  }, METRICS.map(([value, text]) => h('option', { value, selected: value === metric }, text)));
  draw(metric);
  return h('section', { class: 'card day-compare', 'data-test': 'day-chart' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Dag for dag'), h('label', { class: 'inline' }, 'Vis', select)),
    body);
}

function products(context: Context, a: Side, b: Side): Child {
  const [now, before] = reports(a, b);
  if (!now && !before) return null;
  const rows = productPairs(now, before);
  const cell = (side: Side, value: { units: number; profit: number } | null, key: 'units' | 'profit') =>
    (!side.found ? missingText(side) : !value ? 'Ikke solgt' : key === 'units' ? `${value.units} stk.` : formatKr(value.profit));
  const open = (productId: string, title: string) => () => showBreakdown({
    title, meaning: 'Varens egen andel af hver ordre efter returer, udgifter og annoncer.',
    rows: [a, b].map((s, i) => {
      const row = s.found?.report.products.find((p) => p.productId === productId);
      return { label: `Periode ${'AB'[i]}`, value: !s.found ? missingText(s) : row ? formatKr(row.after) : 'Ikke solgt' };
    }),
    parts: [a, b].flatMap((s, i) => {
      const row = s.found?.report.products.find((p) => p.productId === productId);
      return row ? [{
        title: `Periode ${'AB'[i]}, ordre for ordre`,
        items: row.orders.map((o) => ({ label: `#${o.order.result.order.number} · ${day(o.order.result.order.date)}`, order: o.order.result.order.number, ore: o.after, value: formatKr(o.after) })),
        total: { label: 'Fortjeneste', ore: row.after, value: formatKr(row.after), total: true },
      }] : [];
    }),
  }, currentOrder(context));
  return h('section', { class: 'card compare-products', 'data-test': 'compare-products' },
    h('h2', {}, 'Varerne i de to perioder'),
    dataTable('compare-product-table', ['Produkt', 'Solgt A', 'Solgt B', 'Fortjeneste A', 'Fortjeneste B', 'Ændring'],
      rows.map((r) => {
        const difference = r.a && r.b ? change(r.a.profit, r.b.profit) : null;
        return {
          head: r.title,
          cells: [cell(a, r.a, 'units'), cell(b, r.b, 'units'),
            figureButton(cell(a, r.a, 'profit'), `fortjeneste A, ${r.title}`, open(r.productId, r.title)),
            figureButton(cell(b, r.b, 'profit'), `fortjeneste B, ${r.title}`, open(r.productId, r.title)),
            difference === null ? '–' : h('span', { class: difference > 0 ? 'gain' : difference < 0 ? 'loss' : '' },
              `${difference > 0 ? '+' : ''}${formatTenths(difference)}`)],
        };
      })),
    h('p', { class: 'muted' }, 'Varernes fortjeneste er før faste udgifter og annoncer på dage uden salg.'));
}

function yearChart(context: Context): HTMLElement {
  const covered = [context.file.covered.current, context.file.covered.lastYear];
  const year = Number(context.file.today.slice(0, 4));
  const report = (range: Range) => context.covered(range)?.report ?? null;
  const [now, before] = [monthValues(year, covered, report), monthValues(year - 1, covered, report)];
  const text = (m: (typeof now)[number], y: number) => {
    if (m.profit === null) return `${y}-${String(m.month).padStart(2, '0')}-01` > context.file.today ? STATE_TEXT['not-started'] : 'Ingen data';
    return `${formatKr(m.profit)}${m.partial ? ` (kun ${rangeText(m.range!)})` : ''}`;
  };
  const open = (m: (typeof now)[number], y: number) => () => {
    const found = context.covered(m.range!)!;
    showBreakdown({
      title: `Fortjeneste ${MONTHS[m.month - 1]!.toLowerCase()}. ${y}`, meaning: m.partial ? `Kun ${rangeText(m.range!)} har data.` : 'Hele måneden.',
      rows: [{ label: 'Resultat før skat', value: formatKr(m.profit!), total: true }],
      parts: [amountParts('profit', sourceOf(found.report, found.data))],
    }, currentOrder(context));
  };
  return h('section', { class: 'card year-compare', 'data-test': 'year-chart' },
    h('h2', {}, 'Hele året: fortjeneste pr. måned'),
    pairBars(MONTHS.map((name, i) => ({
      label: `${name}${now[i]!.partial || before[i]!.partial ? '*' : ''}`, a: now[i]!.profit, b: before[i]!.profit,
      title: `${name}: ${year} ${text(now[i]!, year)} · ${year - 1} ${text(before[i]!, year - 1)}`,
    }))),
    h('p', { class: 'legend-line muted' }, h('span', { class: 'swatch a', 'aria-hidden': 'true' }), ` ${year} `,
      h('span', { class: 'swatch b', 'aria-hidden': 'true' }), ` ${year - 1}`),
    h('p', { class: 'muted' }, 'En stjerne betyder, at kun en del af måneden har data. Der vises ingen prognose.'),
    folded('more', 'Tallene måned for måned', false, () => dataTable('compare-months', ['Måned', String(year), String(year - 1)],
      MONTHS.map((name, i) => ({
        head: name,
        cells: [[now[i]!, year] as const, [before[i]!, year - 1] as const].map(([m, y]) =>
          (m.profit === null ? text(m, y) : figureButton(text(m, y), `${name} ${y}`, open(m, y)))),
      })))));
}

function exportCsv(a: Side, b: Side): void {
  const [now, before] = reports(a, b);
  const rows: [string, (r: PeriodReport) => number | null, (v: number) => string][] = [
    ['Resultat før skat', periodProfit, formatKr], ['Omsætning (ekskl. moms)', (r) => r.totals.net, formatKr], ['Fortjenstmargin', margin, (v) => formatTenths(v)],
    ['Ordrer', (r) => sold(r).length, String], ['Rabat givet (inkl. moms)', discount, formatKr], ['Annoncer', (r) => r.adsTotal, formatKr],
    ['Varekøb', (r) => r.totals.cogs, formatKr], ['Fragt', (r) => r.totals.shipping, formatKr], ['Faste udgifter', (r) => r.fixed, formatKr],
  ];
  const cell = (side: Side, report: PeriodReport | null, value: (r: PeriodReport) => number | null, show: (v: number) => string) => {
    if (!report) return missingText(side);
    const v = value(report);
    return v === null ? '–' : show(v);
  };
  download(`reel-fortjeneste-sammenligning-${a.range.from}-${b.range.from}.csv`, csv([
    ['Tal', `A ${rangeText(a.range)}`, `B ${rangeText(b.range)}`],
    ...rows.map(([label, value, show]) => [label, cell(a, now, value, show), cell(b, before, value, show)]),
  ]));
}
