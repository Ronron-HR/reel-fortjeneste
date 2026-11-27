import { formatKr, type PeriodReport, type ProductRow } from '@reel/engine';
import { h, type Child } from '../dom.ts';
import { link } from '../state.ts';
import { day, empty, incompleteNotice, marked, money, periodPicker, plural, result, type Context } from '../ui.ts';

export function products(context: Context): Child {
  const { period } = context;
  const report = period.range && context.report(period.range);
  return [
    h('div', { class: 'heading' }, h('h1', {}, 'Produkter')),
    periodPicker('/produkter', context),
    report && (report.products.length === 0
      ? empty('Ingen salg i perioden', 'Vælg en anden periode.')
      : [incompleteNotice(report), productTable(report, context.query)]),
  ];
}

const units = (row: { units: number; returnedUnits: number }) =>
  [String(row.units), row.returnedUnits > 0 && h('small', {}, `${row.returnedUnits} retur`)];

const flags = (row: ProductRow) =>
  row.incomplete && h('span', { class: 'tag tag-missing' },
    row.linesWithoutCost > 0 ? `Kostpris mangler på ${plural(row.linesWithoutCost, 'linje', 'linjer')}` : 'Ufuldstændigt');

function productTable(report: PeriodReport, query: URLSearchParams): Child {
  const topRevenue = [...report.products].sort((a, b) => b.net - a.net)[0]!;
  const topContribution = report.products[0]!;
  const differ = topRevenue.productId !== topContribution.productId;
  const total = report.products.reduce((a, p) => a + p.after, 0);

  return [
    differ && h('p', { class: 'lead' },
      `${topRevenue.title} giver mest omsætning, men ${topContribution.title} giver det højeste bidrag efter annoncer.`),
    h('table', { class: 'list products' },
      h('thead', {}, h('tr', {}, ['Produkt', 'Antal solgt', 'Nettoomsætning', 'Samlet bidrag efter annoncer', 'Bidrag pr. enhed']
        .map((label) => h('th', { scope: 'col' }, label)))),
      h('tbody', {}, report.products.map((row) => h('tr', {},
        h('th', { scope: 'row' }, h('a', { href: link(`/produkt/${row.productId}`, query) }, row.title),
          differ && row === topRevenue && h('span', { class: 'tag tag-top' }, 'Højeste omsætning'),
          differ && row === topContribution && h('span', { class: 'tag tag-top' }, 'Højeste bidrag'),
          flags(row)),
        h('td', { 'data-label': 'Antal solgt' }, units(row)),
        h('td', { 'data-label': 'Nettoomsætning' }, money(row.net)),
        h('td', { 'data-label': 'Bidrag efter annoncer' }, marked(result(row.after), row.simulated)),
        h('td', { 'data-label': 'Bidrag pr. enhed' }, row.perUnit === null ? '–' : marked(result(row.perUnit), row.simulated)))))),
    h('p', { class: 'muted' }, `Produkterne giver tilsammen ${formatKr(total)}`,
      report.adsUnallocated > 0
        ? ` Annoncer på dage uden salg (${formatKr(report.adsUnallocated)}) hører ikke til et produkt og trækkes i overblikket.`
        : ''),
  ];
}

export function productDetail(id: string, context: Context): Child {
  const { period, query } = context;
  const known = context.data.orders.flatMap((o) => o.lines).find((l) => l.productId === id);
  if (!known) {
    return empty('Produktet findes ikke', 'Vælg et produkt fra listen.',
      h('a', { class: 'button primary', href: link('/produkter', query) }, 'Se alle produkter'));
  }
  const row = period.range ? context.report(period.range).products.find((p) => p.productId === id) : undefined;
  return [
    h('p', {}, h('a', { href: link('/produkter', query) }, 'Tilbage til produkter')),
    h('div', { class: 'heading' }, h('h1', {}, known.title)),
    periodPicker(`/produkt/${encodeURIComponent(id)}`, context),
    period.range && !row && empty('Ingen salg i perioden', 'Vælg en anden periode.'),
    row && [
      h('dl', { class: 'kpis' }, ([
        ['Samlet bidrag efter annoncer', marked(result(row.after), row.simulated)],
        ['Antal solgt', units(row)],
        ['Nettoomsætning', money(row.net)],
        ['Bidrag pr. enhed', row.perUnit === null ? '–' : marked(result(row.perUnit), row.simulated)],
      ] as [string, Child][]).map(([label, value]) => h('div', { class: 'kpi' }, h('dt', {}, label), h('dd', {}, value)))),
      flags(row) && h('p', { class: 'notice' }, flags(row), ' Salget uden kostpris er ikke regnet med som fortjeneste.'),
      h('h2', {}, 'Ordrerne bag tallene'),
      h('table', { class: 'list' },
        h('thead', {}, h('tr', {}, ['Ordre', 'Dato', 'Antal', 'Nettoomsætning', 'Bidrag efter annoncer']
          .map((label) => h('th', { scope: 'col' }, label)))),
        h('tbody', {}, [...row.orders].sort((a, b) => a.after - b.after).map((entry) => {
          const { order } = entry.order.result;
          return h('tr', {},
            h('td', {}, h('a', { href: link(`/ordre/${order.number}`, query) }, `#${order.number}`)),
            h('td', {}, day(order.date)),
            h('td', { 'data-label': 'Antal' }, units(entry)),
            h('td', { 'data-label': 'Netto' }, money(entry.net)),
            h('td', { 'data-label': 'Efter annoncer' }, marked(result(entry.after), entry.order.simulated),
              entry.incomplete && h('small', {}, 'Ufuldstændigt')));
        }))),
      h('p', { class: 'muted' }, 'Kun varens egen andel af hver ordre er talt med.'),
    ],
  ];
}
