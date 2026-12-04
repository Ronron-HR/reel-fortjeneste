import { formatKr, marginTenths, perUnit, type Order, type PeriodOrder, type PeriodReport } from '@reel/engine';
import { whyOrder } from '@reel/screens';
import { shipmentOf } from '../../data/carriers.ts';
import { FULL_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { explained, explainOrderStats } from '../explain.ts';
import { incompleteOrders, lossOrders } from '../model.ts';
import { filtersFrom, matches, orderSource, ordersCsv } from '../advanced.ts';
import { methodOf } from '../../data/payments.ts';
import { carrierFrom, link } from '../state.ts';
import { activeFilters, chooseTable, exportTool, filterTool, sourced, sourceTag, toolRow } from './tools.ts';
import {
  answer, carrierSelect, day, empty, invalidPeriod, keepInAddress, marginValue, marked, missingTags, money, plural, rangeText, result,
  sortFrom, sortRows, tag, type Column, type Context, type Sort,
} from '../ui.ts';

/** Fragtfirmaet findes ud fra ordrens oprindelige fragtpris, også når den er simuleret. */
let source = new Map<string, Order>();
const sourceOrder = (o: PeriodOrder): Order => source.get(o.result.order.id)!;

const NEWEST: Sort = { key: 'dato', descending: true };
const SORT_CHOICES: [string, string, Sort][] = [
  ['nyeste', 'Nyeste først', NEWEST],
  ['lavest', 'Lavest fortjeneste', { key: 'fortjeneste', descending: false }],
  ['hoejest', 'Højest fortjeneste', { key: 'fortjeneste', descending: true }],
];

const margin = (o: PeriodOrder) => (o.incomplete ? null : marginTenths(o.totals.after, o.totals.net));
const items = (o: PeriodOrder) =>
  o.result.order.lines.map((l) => (l.quantity > 1 ? `${l.quantity} × ${l.title}` : l.title)).join(', ');

const COLUMNS: Column<PeriodOrder>[] = [
  { key: 'ordre', label: 'Ordre', value: (o) => o.result.order.number, cell: (o) => `#${o.result.order.number}` },
  { key: 'dato', label: 'Dato', value: (o) => o.result.order.date, cell: (o) => day(o.result.order.date) },
  {
    key: 'varer', label: 'Varer', value: items,
    cell: (o) => [items(o),
      o.refundsInPeriod > 0 && tag(o.hasSale ? 'Refunderet' : 'Kun refusion i perioden'),
      o.refundsOutside > 0 && tag('Refusion uden for perioden'),
      missingTags(o.result.missing),
      // Hvorfor ordren endte, som den gjorde. Regnet på hele ordren.
      h('small', { class: 'why-short' }, whyOrder(o.result).short)],
  },
  {
    key: 'fragt', label: 'Fragtfirma', value: (o) => shipmentOf(sourceOrder(o))?.carrier ?? null,
    cell: (o) => shipmentOf(sourceOrder(o))?.carrier ?? '–',
  },
  { key: 'betalt', label: 'Kunden betalte', value: (o) => o.totals.paidGross, cell: (o) => money(o.totals.paidGross) },
  {
    key: 'fortjeneste', label: 'Fortjeneste', value: (o) => (o.incomplete ? null : o.totals.after),
    cell: (o) => [marked(result(o.totals.after, o.incomplete), o.simulated), o.incomplete && h('small', {}, 'Ufuldstændigt')],
  },
  { key: 'margin', label: 'Margin', value: margin, cell: (o) => marked(marginValue(margin(o)), o.simulated) },
];

/** De valgfrie poster viser kilden ud for hvert beløb. */
const cost = (key: 'shipping' | 'paymentFee' | 'packaging' | 'pickPack', label: string): Column<PeriodOrder> => ({
  key, label, value: (o) => o.totals[key],
  cell: (o) => sourced(o.result.order.costs[key].ore === null ? null : o.totals[key], [o.result.order.costs[key]]),
});
/** Alle kolonner i den rækkefølge, de vises. COLUMNS er standardvalget. */
const ALL: Column<PeriodOrder>[] = [
  COLUMNS[0]!, COLUMNS[1]!, COLUMNS[2]!, COLUMNS[3]!,
  { key: 'betaling', label: 'Betaling', value: (o) => methodOf(o.result.order), cell: (o) => methodOf(o.result.order) },
  COLUMNS[4]!,
  { key: 'salg', label: 'Omsætning', value: (o) => o.totals.net, cell: (o) => money(o.totals.net) },
  {
    key: 'kostpris', label: 'Kostpris', value: (o) => o.totals.cogs,
    // Den kendte del vises og mærkes "mangler", så rækken kan efterregnes.
    cell: (o) => sourced(o.totals.cogs, o.result.order.lines.map((l) => l.unitCost)),
  },
  cost('shipping', 'Fragt'), cost('paymentFee', 'Gebyr'), cost('packaging', 'Emballage'), cost('pickPack', 'Pluk/pak'),
  { key: 'annoncer', label: 'Annoncer', value: (o) => o.totals.ads, cell: (o) => money(o.totals.ads) },
  { key: 'udenfor', label: 'Ikke regnet med', value: (o) => o.totals.heldOut, cell: (o) => money(o.totals.heldOut) },
  COLUMNS[5]!, COLUMNS[6]!,
  { key: 'data', label: 'Datagrundlag', value: orderSource, cell: (o) => sourceTag(orderSource(o)) },
];
type Filter = 'tab' | 'mangler' | 'uden-salg';

export function orders(context: Context): Child {
  const { period, query } = context;
  const requested = query.get('vis');
  let filter: Filter | null = requested === 'tab' || requested === 'mangler' || requested === 'uden-salg' ? requested : null;
  let search = query.get('q') ?? '';
  let carrier = carrierFrom(query);
  source = new Map(context.source.orders.map((order) => [order.id, order]));
  let sort = sortFrom(query, ALL, NEWEST);
  /** Rækkerne, tabellen og eksporten viser lige nu. */
  let found: PeriodOrder[] = [];
  const summary = h('div', {});
  const results = h('div', {});
  const toolbar = h('div', { class: 'toolbar' });

  const input = h('input', {
    type: 'search', id: 'search', inputmode: 'numeric', autocomplete: 'off', placeholder: 'Søg ordrenummer, fx 1042', value: search,
    'aria-label': 'Søg ordrenummer',
    oninput: () => { search = input.value; if (search) filter = null; update(); },
  });
  const select = h('select', {
    id: 'sort', 'aria-label': 'Sortering',
    onchange: () => { sort = SORT_CHOICES.find(([key]) => key === select.value)![2]; update(); },
  });

  function update() {
    const isDefault = sort.key === NEWEST.key && sort.descending;
    keepInAddress('/ordrer', query, {
      q: search, vis: filter ?? '', fragt: carrier ?? '',
      sortering: isDefault ? '' : sort.key, retning: isDefault || sort.descending ? '' : 'op',
    });
    draw();
  }

  function draw() {
    const known = SORT_CHOICES.find(([, , s]) => s.key === sort.key && s.descending === sort.descending);
    select.replaceChildren(...SORT_CHOICES.map(([value, label]) => h('option', { value }, label)),
      ...(known ? [] : [h('option', { value: '', disabled: true }, 'Efter kolonne')]));
    select.value = known?.[0] ?? '';
    toolbar.hidden = filter === 'uden-salg';

    const needle = search.replace(/[#\s]/g, '');
    const searching = search.trim() !== '';
    // En søgning på ordrenummer gælder alle datoer, så en ordre ikke gemmer sig uden for perioden.
    const range = searching ? FULL_RANGE : period.range;
    if (!range) {
      summary.replaceChildren();
      results.replaceChildren(invalidPeriod());
      return;
    }
    const report = context.report(range, filter === 'uden-salg' ? null : carrier);
    if (filter === 'uden-salg') {
      summary.replaceChildren(adDays(report));
      results.replaceChildren(showAll());
      return;
    }
    const listed = searching
      ? report.orders.filter((o) => needle !== '' && String(o.result.order.number).includes(needle))
      : filter === 'tab' ? lossOrders(report) : filter === 'mangler' ? incompleteOrders(report) : report.orders;
    const chosen = filtersFrom(query);
    found = listed.filter((o) => matches(o, chosen));
    const active = activeFilters(query);
    const button = tools.querySelector('[data-tool="filtre"]');
    if (button) button.textContent = active ? `Filtre (${active})` : 'Filtre';

    summary.replaceChildren(headline(found, searching, report));
    if (found.length === 0) {
      const clear = h('button', {
        type: 'button', class: 'button primary',
        onclick: () => { input.value = ''; search = ''; update(); input.focus(); },
      }, 'Ryd søgning');
      results.replaceChildren(searching
        ? empty('Ingen ordrer matcher', `Ingen ordrenumre indeholder "${search}".`, clear)
        : filter ? showAll() : listed.length > 0 ? empty('Ingen ordrer matcher filtrene', 'Vælg "alle" i et af filtrene.')
          : empty('Ingen ordrer i perioden', 'Vælg en anden periode i toppen.'));
      return;
    }
    chosenColumns.draw();
    results.replaceChildren(...[filter && showAll(), chosenColumns.element].filter((node): node is HTMLElement => !!node));
  }

  const sorted = () => sortRows(found, ALL, sort, (x, y) => y.result.order.number - x.result.order.number);
  const chosenColumns = chooseTable<PeriodOrder>({
    name: 'ordrer', list: 'orders', columns: ALL, standard: COLUMNS.map((c) => c.key),
    rows: sorted, sort: () => sort, href: (o) => link(`/ordre/${o.result.order.number}`, query),
    onSort: (next) => { sort = next; keepSort(); },
  });

  /** Kun tabellen tegnes om, så værktøjerne bliver stående. */
  function keepSort() {
    const isDefault = sort.key === NEWEST.key && sort.descending;
    keepInAddress('/ordrer', query, { sortering: isDefault ? '' : sort.key, retning: isDefault || sort.descending ? '' : 'op' });
    draw();
  }

  const showAll = () => h('p', {}, h('button', {
    type: 'button', class: 'button', onclick: () => { filter = null; update(); },
  }, 'Vis alle ordrer'));

  /** Tre nøgletal for det, tabellen viser. */
  function headline(found: PeriodOrder[], searching: boolean, report: PeriodReport): HTMLElement {
    const total = found.reduce((a, o) => a + o.totals.after, 0);
    const average = perUnit(total, found.length);
    const losses = found.filter((o) => !o.incomplete && o.totals.after < 0).length;
    const incomplete = found.filter((o) => o.incomplete).length;
    const simulated = found.some((o) => o.simulated);
    const where = [searching ? 'Søgningen gælder alle datoer' : rangeText(report), carrier && `kun ${carrier}`]
      .filter(Boolean).join(' · ');
    const shown = filter === 'tab' ? 'Viser ordrer med tab' : filter === 'mangler' ? 'Viser ordrer, der mangler data' : '';
    const stat = (label: string, value: Child, name: 'count' | 'average' | 'losses') =>
      h('div', { class: 'card stat' }, h('dt', {}, label),
        h('dd', { 'data-test': name }, explained(value, label, () => explainOrderStats(name, found))));
    return h('div', {},
      h('dl', { class: 'stats', 'data-answer': true },
        stat('Antal ordrer', found.filter((o) => o.hasSale).length, 'count'),
        stat('Gns. fortjeneste pr. ordre', average === null ? '–' : marked(result(average), simulated), 'average'),
        stat('Ordrer med tab', losses, 'losses')),
      found.some((o) => !o.hasSale) ? h('p', { class: 'muted', 'data-test': 'refund-only' }, `${plural(found.filter((o) => !o.hasSale).length, 'ordre har', 'ordrer har')} kun en refusion i perioden (salget var før). De tæller ikke som salgsordrer, men står på listen.`) : null,
      h('p', { class: 'muted' }, [shown, where].filter(Boolean).join(' · '),
        incomplete > 0 && ` · gennemsnittet tæller ${plural(incomplete, 'ufuldstændig ordre', 'ufuldstændige ordrer')} forsigtigt med`));
  }

  function adDays(report: PeriodReport): HTMLElement {
    return h('div', { class: 'stack' },
      answer(`${formatKr(report.adsUnallocated)} i annoncer på dage uden salg`, rangeText(report)),
      report.unallocatedDays.length === 0 ? h('p', {}, 'Alle dage med annoncer havde salg.') : [
        h('p', {}, 'Der var ingen ordrer de dage, så udgiften hører ikke til en ordre. Den er trukket fra i overblikket.'),
        h('table', { class: 'days' }, h('tbody', {}, report.unallocatedDays.map((d) =>
          h('tr', {}, h('th', { scope: 'row' }, day(d.date)), h('td', {}, money(d.ore)))))),
      ]);
  }

  toolbar.append(input, select, carrierSelect(carrier, (next) => { carrier = next; update(); }));
  const exportRange = period.range ?? FULL_RANGE;
  const tools = toolRow('ordrer', [
    filterTool(context, '/ordrer', () => draw()),
    chosenColumns.tool,
    exportTool([['Ordrer (CSV)', 'ordrer', () => ordersCsv(sorted())]], exportRange),
  ], activeFilters(query) ? 'filtre' : '');
  draw();
  return [
    h('h1', {}, 'Ordrer'),
    summary,
    toolbar,
    tools,
    results,
    h('p', { class: 'muted' }, 'Fortjeneste er efter annoncer og før faste udgifter. Margin er fortjenesten i forhold til omsætningen ekskl. moms.'),
  ];
}
