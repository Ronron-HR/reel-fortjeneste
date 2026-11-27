import { formatKr, formatTenths, marginTenths, type PeriodOrder, type PeriodReport } from '@reel/engine';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { incompleteOrders, lossOrders } from '../model.ts';
import { link } from '../state.ts';
import {
  answer, day, empty, invalidPeriod, keepInAddress, marked, missingTags, money, plural, rangeText, result, sortFrom,
  sortRows, table, tag, type Column, type Context, type Sort,
} from '../ui.ts';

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
  { key: 'betalt', label: 'Kunden betalte', value: (o) => o.totals.paidGross, cell: (o) => money(o.totals.paidGross) },
  {
    key: 'fortjeneste', label: 'Fortjeneste', value: (o) => (o.incomplete ? null : o.totals.after),
    cell: (o) => [marked(result(o.totals.after), o.simulated), o.incomplete && h('small', {}, 'Ufuldstændigt')],
  },
  { key: 'margin', label: 'Margin', value: margin, cell: (o) => marked(formatTenths(margin(o)), o.simulated) },
];

type Filter = 'tab' | 'mangler' | 'uden-salg';

export function orders(context: Context): Child {
  const { period, query } = context;
  const requested = query.get('vis');
  let filter: Filter | null = requested === 'tab' || requested === 'mangler' || requested === 'uden-salg' ? requested : null;
  let search = query.get('q') ?? '';
  let sort = sortFrom(query, COLUMNS, NEWEST);
  const summary = h('div', {});
  const results = h('div', {});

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
      q: search, vis: filter ?? '', sortering: isDefault ? '' : sort.key, retning: isDefault || sort.descending ? '' : 'op',
    });
    draw();
  }

  function draw() {
    const known = SORT_CHOICES.find(([, , s]) => s.key === sort.key && s.descending === sort.descending);
    select.replaceChildren(...SORT_CHOICES.map(([value, label]) => h('option', { value }, label)),
      ...(known ? [] : [h('option', { value: '', disabled: true }, 'Efter kolonne')]));
    select.value = known?.[0] ?? '';

    const needle = search.replace(/[#\s]/g, '');
    const searching = search.trim() !== '';
    // En søgning på ordrenummer gælder alle datoer, så en ordre ikke gemmer sig uden for perioden.
    const range = searching ? DATA_RANGE : period.range;
    if (!range) {
      summary.replaceChildren();
      results.replaceChildren(invalidPeriod());
      return;
    }
    const report = context.report(range);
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

  function headline(found: PeriodOrder[], searching: boolean, report: PeriodReport): HTMLElement {
    const total = found.reduce((a, o) => a + o.totals.after, 0);
    const simulated = found.some((o) => o.simulated);
    const where = searching ? 'Søgningen gælder alle datoer' : rangeText(report);
    if (searching) return answer(found.length === 0 ? 'Ingen ordrer fundet' : `${plural(found.length, 'ordre', 'ordrer')} fundet`, where);
    if (filter === 'tab') {
      return answer(found.length === 0 ? 'Ingen ordrer gav tab'
        : [`${plural(found.length, 'ordre gav', 'ordrer gav')} tab: `, marked(result(total), simulated)], where);
    }
    if (filter === 'mangler') {
      return answer(found.length === 0 ? 'Ingen ordrer mangler data' : plural(found.length, 'ordre mangler data', 'ordrer mangler data'),
        `${where}. Salg uden kendte omkostninger er ikke regnet med som fortjeneste.`);
    }
    return answer(['Ordrerne gav ', marked(result(total), simulated)],
      `${plural(found.length, 'ordre', 'ordrer')} · ${where} · før faste udgifter og annoncer på dage uden salg`);
  }

  function adDays(report: PeriodReport): HTMLElement {
    return h('div', {},
      answer(`${formatKr(report.adsUnallocated)} i annoncer på dage uden salg`, rangeText(report)),
      report.unallocatedDays.length === 0 ? h('p', {}, 'Alle dage med annoncer havde salg.') : [
        h('p', {}, 'Der var ingen ordrer de dage, så udgiften hører ikke til en ordre. Den er trukket fra i overblikket.'),
        h('table', { class: 'days' }, h('tbody', {}, report.unallocatedDays.map((d) =>
          h('tr', {}, h('th', { scope: 'row' }, day(d.date)), h('td', {}, money(d.ore)))))),
      ]);
  }

  draw();
  return [
    h('h1', {}, 'Ordrer'),
    summary,
    h('div', { class: 'toolbar' }, input, select),
    results,
  ];
}
