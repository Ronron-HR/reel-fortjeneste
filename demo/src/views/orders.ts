import { formatKr, marginTenths, perUnit, type Order, type PeriodOrder, type PeriodReport } from '@reel/engine';
import { shipmentOf } from '../../data/carriers.ts';
import { FULL_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { explained, explainOrderStats } from '../explain.ts';
import { incompleteOrders, lossOrders } from '../model.ts';
import { carrierFrom, link } from '../state.ts';
import {
  answer, carrierSelect, day, empty, invalidPeriod, keepInAddress, marginValue, marked, missingTags, money, plural, rangeText, result,
  sortFrom, sortRows, table, tag, type Column, type Context, type Sort,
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
      missingTags(o.result.missing)],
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

type Filter = 'tab' | 'mangler' | 'uden-salg';

export function orders(context: Context): Child {
  const { period, query } = context;
  const requested = query.get('vis');
  let filter: Filter | null = requested === 'tab' || requested === 'mangler' || requested === 'uden-salg' ? requested : null;
  let search = query.get('q') ?? '';
  let carrier = carrierFrom(query);
  source = new Map(context.source.orders.map((order) => [order.id, order]));
  let sort = sortFrom(query, COLUMNS, NEWEST);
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
    const found = searching
      ? report.orders.filter((o) => needle !== '' && String(o.result.order.number).includes(needle))
      : filter === 'tab' ? lossOrders(report) : filter === 'mangler' ? incompleteOrders(report) : report.orders;

    summary.replaceChildren(headline(found, searching, report));
    if (found.length === 0) {
      const clear = h('button', {
        type: 'button', class: 'button primary',
        onclick: () => { input.value = ''; search = ''; update(); input.focus(); },
      }, 'Ryd søgning');
      results.replaceChildren(searching
        ? empty('Ingen ordrer matcher', `Ingen ordrenumre indeholder "${search}".`, clear)
        : filter ? showAll() : empty('Ingen ordrer i perioden', 'Vælg en anden periode i toppen.'));
      return;
    }
    results.replaceChildren(...[
      filter && showAll(),
      table({
        name: 'orders', columns: COLUMNS, sort,
        rows: sortRows(found, COLUMNS, sort, (a, b) => b.result.order.number - a.result.order.number),
        href: (o) => link(`/ordre/${o.result.order.number}`, query),
        onSort: (next) => { sort = next; update(); },
      }),
    ].filter((node): node is HTMLElement => !!node));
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
        stat('Antal ordrer', found.length, 'count'),
        stat('Gns. fortjeneste pr. ordre', average === null ? '–' : marked(result(average), simulated), 'average'),
        stat('Ordrer med tab', losses, 'losses')),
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
  draw();
  return [
    h('h1', {}, 'Ordrer'),
    summary,
    toolbar,
    results,
  ];
}
