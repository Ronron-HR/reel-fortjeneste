import { formatKr, formatTenths, marginTenths, type PeriodReport, type ProductOrder, type ProductRow } from '@reel/engine';
import { productTrend } from '../pilot/productTrend.ts';
import { miniBar } from '../charts.ts';
import { h, type Child } from '../dom.ts';
import { explainLink, explainProduct } from '../explain.ts';
import { carrierFrom, link } from '../state.ts';
import { returnInsight, returnsByProduct } from '../analysis.ts';
import { productAmount, productParts } from '@reel/screens';
import { figureButton, showBreakdown } from '@reel/screens/dom';
import { buildReport } from '@reel/engine';
import { filtersFrom, matches, productCosts, productSource, productsCsv } from '../advanced.ts';
import { markSimulated } from '../scenario.ts';
import { activeFilters, chooseTable, exportTool, filterTool, sourceTag, toolRow } from './tools.ts';
import {
  answer, carrierSelect, day, empty, invalidPeriod, keepInAddress, marginValue, marked, money, orderLink, plural, rangeText, result,
  sortFrom, sortRows, table, tag, type Column, type Context, type Sort,
} from '../ui.ts';

const units = (row: { units: number; returnedUnits: number }) =>
  [h('span', { class: 'count' }, row.units), row.returnedUnits > 0 && h('small', {}, `${row.returnedUnits} retur`)];

/** Sorterbar tabel, der gemmer valget i adressen. */
function sortable<T>(
  name: string, path: string, query: URLSearchParams, columns: Column<T>[], rows: T[], fallback: Sort,
  href: (row: T) => string, tiebreak: (a: T, b: T) => number,
): HTMLElement {
  const holder = h('div', {});
  const draw = (sort: Sort) => holder.replaceChildren(table({
    name, columns, sort, href, rows: sortRows(rows, columns, sort, tiebreak),
    onSort: (next) => {
      keepInAddress(path, query, { sortering: next.key, retning: next.descending ? '' : 'op' });
      draw(next);
    },
  }));
  draw(sortFrom(query, columns, fallback));
  return holder;
}

export function products(context: Context): Child {
  const { period, query } = context;
  if (!period.range) return [h('h1', {}, 'Produkter'), invalidPeriod()];
  const carrier = carrierFrom(query);
  const all = context.report(period.range, carrier);
  let report = all;
  const chosen = filtersFrom(query);
  const keep = new Set(all.orders.filter((o) => matches(o, chosen)).map((o) => o.result.order.id));
  if (keep.size < all.orders.length) {
    const computed = { orders: context.computed.orders.filter((o) => keep.has(o.order.id)), unallocatedAds: new Map() };
    report = markSimulated(buildReport(computed, period.range, context.data));
  }
  const filter = carrierSelect(carrier, (next) => {
    const target = new URLSearchParams(query);
    if (next) target.set('fragt', next);
    else target.delete('fragt');
    location.hash = `#/produkter${target.size ? `?${target}` : ''}`;
  });
  return [
    h('h1', {}, 'Produkter'),
    h('div', { class: 'toolbar' }, filter),
    carrier && h('p', { class: 'muted' }, `Kun ordrer sendt med ${carrier}. Fragtfirmaer er demodata.`),
    report.products.length === 0
      ? [
        toolRow('produkter', [filterTool(context, '/produkter', redraw)], activeFilters(query) ? 'filtre' : ''),
        empty('Ingen salg i perioden', 'Vælg en anden periode, et andet fragtfirma eller andre filtre.'),
      ]
      : productList(context, report),
  ];
}

/** Filtrene ændrer tallene øverst, så hele siden tegnes om. */
const redraw = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

function productList(context: Context, report: PeriodReport): Child {
  const rows = report.products;
  const sellsMost = [...rows].sort((a, b) => b.units - a.units)[0]!;
  const topRevenue = [...rows].sort((a, b) => b.net - a.net)[0]!;
  const earnsMost = rows[0]!;
  const differ = topRevenue !== earnsMost;
  const simulated = rows.some((r) => r.simulated);
  const largest = Math.max(...rows.map((r) => Math.abs(r.after)));
  const returns = returnsByProduct(report);
  const share = (r: ProductRow) => returns.get(r.productId)?.share ?? null;
  const insight = returnInsight(report);

  const earnsLeast = rows.length > 1 ? rows.at(-1)! : null;
  const columns: Column<ProductRow>[] = [
    {
      key: 'produkt', label: 'Produkt', value: (r) => r.title,
      cell: (r) => [r.title,
        differ && r === topRevenue && tag('Højeste omsætning'),
        differ && r === earnsMost && tag('Højeste fortjeneste'),
        r === earnsLeast && tag(r.after < 0 ? 'Laveste fortjeneste · tab' : 'Laveste fortjeneste'),
        r.incomplete && tag(r.linesWithoutCost > 0 ? `Kostpris mangler på ${plural(r.linesWithoutCost, 'linje', 'linjer')}` : 'Ufuldstændigt', 'tag-missing')],
    },
    { key: 'solgt', label: 'Solgt', value: (r) => r.units, cell: units },
    { key: 'salg', label: 'Omsætning', value: (r) => r.net, cell: (r) => money(r.net) },
    {
      key: 'fortjeneste', label: 'Fortjeneste efter returer', value: (r) => r.after,
      cell: (r) => [marked(result(r.after), r.simulated), miniBar(r.after, largest)],
    },
    { key: 'retur', label: 'Returandel', value: share, cell: (r) => formatTenths(share(r)) },
    {
      key: 'margin', label: 'Margin', value: (r) => marginTenths(r.after, r.net),
      cell: (r) => marked(marginValue(marginTenths(r.after, r.net)), r.simulated),
    },
    { key: 'stk', label: 'Pr. stk.', value: (r) => r.perUnit, cell: (r) => (r.perUnit === null ? '–' : marked(result(r.perUnit), r.simulated)) },
  ];

  return [
    answer(sellsMost === earnsMost
      ? `${earnsMost.title} sælger mest og tjener mest.`
      : `${sellsMost.title} sælger mest, men ${earnsMost.title} tjener mest.`,
    [`${earnsMost.title} tjente `, marked(result(earnsMost.after), simulated && earnsMost.simulated),
      ` · ${sellsMost.title} solgte ${sellsMost.units} stk. · ${rangeText(report)}`]),
    explainLink(earnsMost.title, () => explainProduct(earnsMost)),
    insight && h('p', { class: 'card advice-card', 'data-test': 'return-insight' }, tag('Forslag', 'tag-advice'), ' ', insight),
    h('section', { class: 'product-table', 'aria-label': 'Fortjeneste pr. produkt' },
      h('h2', {}, 'Fortjeneste pr. produkt'),
      choosableList(context, report, columns, rows)),
    returnsCard(context, report),
    h('p', { class: 'note-line' }, 'Åbn en vare for at se ordrerne bag tallet.'),
    h('p', { class: 'muted' }, 'Margin er fortjeneste i forhold til omsætning ekskl. moms. Returandel er den del af de solgte varer, der er kommet retur på lager.',
      report.adsUnallocated > 0
        ? ` Annoncer på dage uden salg (${formatKr(report.adsUnallocated)}) hører ikke til et produkt.`
        : ''),
  ];
}

/** Hvad returer og refusioner kostede pr. vare: fortjenesten før og efter. */
function returnsCard(context: Context, report: PeriodReport): Child {
  const found = report.products.map((row) => ({
    row,
    before: row.orders.reduce((a, o) => a + productAmount(row.productId, o.order, 'beforeReturns', report), 0),
    effect: row.orders.reduce((a, o) => a + productAmount(row.productId, o.order, 'refundEffect', report), 0),
  })).filter((r) => r.effect !== 0).sort((a, b) => a.effect - b.effect);
  const open = (row: ProductRow, key: 'beforeReturns' | 'refundEffect' | 'after') => () => showBreakdown({
    title: row.title, meaning: 'Varens egen andel af hver ordre i perioden.', rows: [], parts: [productParts(row, key, report)],
  }, orderLink(context));
  return h('section', { class: 'card returns', 'data-test': 'returns-cost' },
    h('h2', {}, 'Tab efter returer'),
    found.length === 0 ? h('p', { class: 'muted' }, 'Ingen returer eller refusioner i perioden.')
      : h('ul', {}, found.map(({ row, before, effect }) => h('li', {},
        h('strong', {}, row.title),
        h('span', {}, 'Før returer ', figureButton(formatKr(before), `fortjeneste før returer, ${row.title}`, open(row, 'beforeReturns'))),
        h('span', { class: 'loss' }, 'Returer ', figureButton(formatKr(effect), `virkningen af returer, ${row.title}`, open(row, 'refundEffect'))),
        h('span', {}, 'Efter ', figureButton(formatKr(row.after), `fortjeneste efter returer, ${row.title}`, open(row, 'after')))))));
}

/** Værktøjer og tabel. Standardkolonnerne er `base`; kostposter og datagrundlag vælges til. */
function choosableList(context: Context, report: PeriodReport, base: Column<ProductRow>[], rows: ProductRow[]): Child {
  const { query } = context;
  const part = (key: 'cogs' | 'pool' | 'ads' | 'heldOut', label: string): Column<ProductRow> =>
    ({ key, label, value: (r) => productCosts(r, report)[key], cell: (r) => money(productCosts(r, report)[key]) });
  const columns: Column<ProductRow>[] = [
    base[0]!, base[1]!, base[2]!, part('cogs', 'Kostpris'), part('pool', 'Fragt, gebyr, pakning'), part('ads', 'Annoncer'),
    part('heldOut', 'Ikke regnet med'), ...base.slice(3),
    { key: 'data', label: 'Datagrundlag', value: productSource, cell: (r) => sourceTag(productSource(r)) },
  ];
  let sort = sortFrom(query, columns, { key: 'fortjeneste', descending: true });
  const chosen = chooseTable<ProductRow>({
    name: 'produkter', list: 'products', columns, standard: base.map((c) => c.key),
    sort: () => sort, href: (r) => link(`/produkt/${r.productId}`, query),
    rows: (by) => sortRows(rows, columns, by, (a, b) => a.title.localeCompare(b.title, 'da')),
    onSort: (next) => {
      sort = next;
      keepInAddress('/produkter', query, { sortering: next.key, retning: next.descending ? '' : 'op' });
    },
  });
  return [
    toolRow('produkter', [
      filterTool(context, '/produkter', redraw),
      chosen.tool,
      exportTool([['Produkter (CSV)', 'produkter', () => productsCsv(report)]], report),
    ], activeFilters(query) ? 'filtre' : ''),
    chosen.element,
  ];
}

export function productDetail(id: string, context: Context): Child {
  const { period, query } = context;
  const known = context.data.orders.flatMap((o) => o.lines).find((l) => l.productId === id);
  if (!known) {
    return [h('h1', {}, 'Produktet findes ikke'), empty('Vælg et produkt fra listen', 'Det produkt, du søgte, findes ikke i butikken.',
      h('a', { class: 'button primary', href: link('/produkter', query) }, 'Se alle produkter'))];
  }
  const report = period.range && context.report(period.range);
  const row = report ? report.products.find((p) => p.productId === id) : undefined;

  const columns: Column<ProductOrder>[] = [
    { key: 'ordre', label: 'Ordre', value: (e) => e.order.result.order.number, cell: (e) => `#${e.order.result.order.number}` },
    { key: 'dato', label: 'Dato', value: (e) => e.order.result.order.date, cell: (e) => day(e.order.result.order.date) },
    { key: 'solgt', label: 'Solgt', value: (e) => e.units, cell: units },
    { key: 'salg', label: 'Omsætning', value: (e) => e.net, cell: (e) => money(e.net) },
    {
      key: 'fortjeneste', label: 'Fortjeneste', value: (e) => (e.incomplete ? null : e.after),
      cell: (e) => [marked(result(e.after, e.incomplete), e.order.simulated), e.incomplete && h('small', {}, 'Ufuldstændigt')],
    },
    {
      key: 'margin', label: 'Margin', value: (e) => (e.incomplete ? null : marginTenths(e.after, e.net)),
      cell: (e) => marked(marginValue(e.incomplete ? null : marginTenths(e.after, e.net)), e.order.simulated),
    },
  ];

  return [
    h('p', { class: 'crumb' }, h('a', { href: link('/produkter', query) }, 'Tilbage til produkter')),
    h('h1', {}, known.title),
    !report && invalidPeriod(),
    report && !row && empty('Ingen salg i perioden', 'Vælg en anden periode i toppen.'),
    report && row && [
      answer([`${row.title} ${row.after < 0 ? 'tabte' : 'tjente'} `, marked(formatKr(Math.abs(row.after)), row.simulated)], [
        `Fortjeneste efter returer · margin ${formatTenths(marginTenths(row.after, row.net))} · ${row.units} solgt${row.returnedUnits ? ` (${row.returnedUnits} retur)` : ''} · returandel ${formatTenths(returnsByProduct(report).get(id)?.share ?? null)} · omsætning ekskl. moms ${formatKr(row.net)}`,
        row.perUnit === null ? '' : ` · ${formatKr(row.perUnit)} pr. stk.`, ` · ${rangeText(report)}`,
      ]),
      explainLink(row.title, () => explainProduct(row)),
      row.incomplete && h('p', { class: 'muted' },
        tag(row.linesWithoutCost > 0 ? `Kostpris mangler på ${plural(row.linesWithoutCost, 'linje', 'linjer')}` : 'Ufuldstændigt', 'tag-missing'),
        ' Salget uden kostpris er ikke regnet med som fortjeneste.'),
      productTrend(context, id, row.title),
      h('h2', {}, 'Ordrerne bag tallet'),
      sortable('product-orders', `/produkt/${encodeURIComponent(id)}`, query, columns, row.orders, { key: 'dato', descending: true },
        (e) => link(`/ordre/${e.order.result.order.number}`, query),
        (a, b) => b.order.result.order.number - a.order.result.order.number),
      h('p', { class: 'muted' }, 'Kun varens egen andel af hver ordre er talt med.'),
    ],
  ];
}
