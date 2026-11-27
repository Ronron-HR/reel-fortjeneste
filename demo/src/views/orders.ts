import type { PeriodOrder } from '@reel/engine';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { link } from '../state.ts';
import { day, empty, marked, missingTags, money, periodPicker, plural, result, type Context } from '../ui.ts';

const SORTS = {
  lavest: 'Lavest bidrag efter annoncer',
  hoejest: 'Højest bidrag efter annoncer',
  nyeste: 'Nyeste først',
} as const;
type Sort = keyof typeof SORTS;

function compare(sort: Sort) {
  return (a: PeriodOrder, b: PeriodOrder): number => {
    const newest = b.result.order.number - a.result.order.number;
    if (sort === 'nyeste') return newest;
    // Ordrer med manglende data har ikke et sammenligneligt tal og står sidst.
    const byData = Number(a.incomplete) - Number(b.incomplete);
    const direction = sort === 'lavest' ? 1 : -1;
    return byData || direction * (a.totals.after - b.totals.after) || newest;
  };
}

export function orders(context: Context): Child {
  const { period, query } = context;
  const results = h('div', {});
  let search = query.get('q') ?? '';
  const requested = query.get('sortering') ?? '';
  let sort: Sort = Object.hasOwn(SORTS, requested) ? (requested as Sort) : 'lavest';

  const input = h('input', {
    type: 'search', id: 'search', inputmode: 'numeric', autocomplete: 'off', placeholder: 'fx 1042', value: search,
    oninput: () => update(input.value, sort),
  });

  function update(nextSearch: string, nextSort: Sort) {
    search = nextSearch;
    sort = nextSort;
    for (const [name, value] of [['q', search], ['sortering', sort === 'lavest' ? '' : sort]] as const) {
      if (value) query.set(name, value);
      else query.delete(name);
    }
    history.replaceState(null, '', `#/ordrer${query.size ? `?${query}` : ''}`);
    draw();
  }

  function draw() {
    const needle = search.replace(/[#\s]/g, '');
    const searching = search.trim() !== '';
    // En søgning på ordrenummer gælder alle datoer, så en ordre ikke gemmer sig uden for perioden.
    const range = searching ? DATA_RANGE : period.range;
    if (!range) return results.replaceChildren();
    const found = context.report(range).orders
      .filter((o) => !searching || (needle !== '' && String(o.result.order.number).includes(needle)))
      .sort(compare(sort));

    if (found.length === 0) {
      const clear = h('button', {
        type: 'button', class: 'button primary',
        onclick: () => { input.value = ''; update('', sort); input.focus(); },
      }, 'Ryd søgning');
      results.replaceChildren(searching
        ? empty('Ingen ordrer matcher', `Ingen ordrenumre indeholder "${search}".`, clear)
        : empty('Ingen ordrer i perioden', 'Vælg en anden periode.'));
      return;
    }
    results.replaceChildren(
      h('p', { class: 'muted', role: 'status' },
        plural(found.length, 'ordre', 'ordrer'), searching ? ' · søgningen gælder alle datoer' : ''),
      table(found, query));
  }

  draw();
  return [
    h('div', { class: 'heading' }, h('h1', {}, 'Ordrer')),
    periodPicker('/ordrer', context),
    h('div', { class: 'filters' },
      h('label', { for: 'search' }, 'Søg ordrenummer', input),
      h('label', {}, 'Sortering', h('select', {
        id: 'sort', onchange: (event: Event) => update(search, (event.target as HTMLSelectElement).value as Sort),
      }, Object.entries(SORTS).map(([value, label]) => h('option', { value, selected: value === sort }, label))))),
    results,
  ];
}

function table(rows: PeriodOrder[], query: URLSearchParams): HTMLElement {
  return h('table', { class: 'list' },
    h('thead', {}, h('tr', {},
      ['Ordre', 'Dato', 'Varer', 'Nettoomsætning', 'Bidrag efter annoncer'].map((label) => h('th', { scope: 'col' }, label)))),
    h('tbody', {}, rows.map((row) => {
      const { order, missing } = row.result;
      return h('tr', {},
        h('td', {}, h('a', { href: link(`/ordre/${order.number}`, query) }, `#${order.number}`)),
        h('td', {}, day(order.date)),
        h('td', {}, order.lines.map((l) => (l.quantity > 1 ? `${l.quantity} × ${l.title}` : l.title)).join(', '),
          row.refundsInPeriod > 0 && h('span', { class: 'tag' }, row.hasSale ? 'Refunderet' : 'Kun refusion i perioden'),
          row.refundsOutside > 0 && h('span', { class: 'tag' }, 'Refusion uden for perioden'),
          missingTags(missing)),
        h('td', { 'data-label': 'Netto' }, money(row.totals.net)),
        h('td', { 'data-label': 'Efter annoncer' }, marked(result(row.totals.after), row.simulated),
          row.incomplete && h('small', {}, 'Ufuldstændigt')));
    })));
}
