/** Værktøjerne over tabellerne: filtre, kolonnevalg og eksport, altid tilgængelige. */
import { formatKr, type Known, type Ore, type Range } from '@reel/engine';
import { DEFAULT_PAGE_SIZE, pageOf } from '@reel/screens';
import { METHODS } from '../../data/payments.ts';
import { download, filtersFrom, sourceKind, type SourceKind } from '../advanced.ts';
import { h, type Child } from '../dom.ts';
import { columnChoice } from '../state.ts';
import { keepInAddress, money, rangeText, table, type Column, type Context, type Sort } from '../ui.ts';

export const sourceTag = (kind: SourceKind | string) => h('small', { class: `src src-${kind.split(' ')[0]}` }, kind);

/** Et beløb med sin kilde under sig. */
export const sourced = (ore: Ore | null, values: readonly Known[]) =>
  [ore === null ? '–' : money(ore), sourceTag(sourceKind(values))];

export const krText = (ore: Ore | null) => (ore === null ? '–' : formatKr(ore));

export interface Tool {
  key: string;
  label: string;
  panel: () => Child;
}

/** Hvilket værktøj der står åbent pr. side, så det bliver stående, når siden tegnes om. */
const open = new Map<string, string>();

/** En række små knapper; hver åbner sit panel lige under rækken. Højst ét ad gangen. */
export function toolRow(page: string, tools: Tool[], initially = ''): HTMLElement {
  const panel = h('div', { class: 'tool-panel card' });
  const buttons = tools.map((tool) => h('button', {
    type: 'button', class: 'button small', 'data-tool': tool.key,
    onclick: () => { open.set(page, open.get(page) === tool.key ? '' : tool.key); draw(); },
  }, tool.label));
  const draw = () => {
    const chosen = tools.find((t) => t.key === (open.get(page) ?? initially));
    open.set(page, chosen?.key ?? '');
    for (const button of buttons) button.setAttribute('aria-expanded', String(button.dataset['tool'] === chosen?.key));
    panel.hidden = !chosen;
    panel.replaceChildren(...(chosen ? [h('div', { role: 'group', 'aria-label': chosen.label.replace(/ \(\d+\)$/, '') }, chosen.panel())] : []));
  };
  draw();
  return h('div', { class: 'tools-row' }, h('div', { class: 'tool-buttons' }, buttons), panel);
}

/** Eksport af periodens tal. Filen dannes og gemmes i browseren. */
export const exportTool = (files: [label: string, name: string, build: () => string][], range: Range): Tool => ({
  key: 'eksport', label: 'Eksportér',
  panel: () => [
    h('p', { class: 'muted' }, `CSV-filer for ${rangeText(range)}.`),
    h('div', { class: 'exports' }, files.map(([label, name, build]) => h('button', {
      type: 'button', class: 'button',
      onclick: () => download(`reel-fortjeneste-${name}-${range.from}-${range.to}.csv`, build()),
    }, label))),
  ],
});

const FILTER_PARAMS = ['vare', 'betaling', 'resultat', 'data'];
export const activeFilters = (query: URLSearchParams): number => FILTER_PARAMS.filter((p) => query.get(p)).length;

/** Filtre til ordre- og produkttabellen. Valget ligger i adressen. */
export function filterTool(context: Context, path: string, changed: () => void): Tool {
  const { query } = context;
  const count = activeFilters(query);
  return {
    key: 'filtre', label: count ? `Filtre (${count})` : 'Filtre',
    panel: () => {
      const now = filtersFrom(query);
      const products = [...new Map(context.data.orders.flatMap((o) => o.lines).map((l) => [l.productId, l.title]))]
        .sort((a, b) => a[1].localeCompare(b[1], 'da'));
      const choose = (param: string, label: string, value: string, options: [string, string][]) => {
        const select = h('select', {
          'aria-label': label, onchange: () => { keepInAddress(path, query, { [param]: select.value }); changed(); },
        }, h('option', { value: '' }, `${label}: alle`), options.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));
        return select;
      };
      return [
        h('div', { class: 'toolbar filters' },
          choose('vare', 'Produkt', now.product, products),
          choose('betaling', 'Betaling', now.method, METHODS.map((m) => [m, m])),
          choose('resultat', 'Resultat', now.result, [['tab', 'Tab'], ['overskud', 'Overskud']]),
          choose('data', 'Data', now.data, [['skoen', 'Har skøn'], ['mangler', 'Mangler data']])),
        count > 0 && h('button', {
          type: 'button', class: 'link',
          onclick: () => { keepInAddress(path, query, Object.fromEntries(FILTER_PARAMS.map((p) => [p, '']))); changed(); },
        }, 'Ryd filtre'),
      ];
    },
  };
}

/**
 * En tabel med valgfrie kolonner. Med standardkolonnerne er det den enkle liste; vælges andre til eller fra,
 * bliver den en bred tabel (kort på mobil). Første kolonne er altid med.
 */
const nr = (n: number): string => n.toLocaleString('da-DK');

export function chooseTable<T>(options: {
  name: 'ordrer' | 'produkter';
  /** Klassen på den enkle liste. */
  list: string;
  columns: Column<T>[];
  standard: readonly string[];
  rows: (sort: Sort) => T[];
  sort: () => Sort;
  href: (row: T) => string;
  onSort: (sort: Sort) => void;
}): { tool: Tool; element: HTMLElement; draw: () => void } {
  const store = columnChoice[options.name];
  const [first, ...optional] = options.columns;
  const chosen = () => {
    const saved = store.read();
    return saved.length ? saved : [...options.standard];
  };
  const element = h('div', {});
  // Én side ad gangen (som API-v1): tabellen tegner kun siden, uanset hvor mange rækker der er. Ændres antallet, startes forfra.
  let page = 1;
  let lastKey = '';
  const draw = () => {
    const keys = chosen();
    const columns = options.columns.filter((c) => c === first || keys.includes(c.key));
    const simple = columns.length === options.standard.length && columns.every((c) => options.standard.includes(c.key));
    const sort = options.sort();
    const all = options.rows(sort);
    // Ændres antallet eller sorteringen, startes forfra på side 1.
    const key = `${all.length}|${sort.key}|${sort.descending}`;
    if (key !== lastKey) { page = 1; lastKey = key; }
    const view = pageOf(all, { page, pageSize: DEFAULT_PAGE_SIZE });
    page = view.page;
    const built = table({
      name: simple ? options.list : `wide-${options.name}`, base: simple ? 'list' : 'wide', columns, sort,
      href: options.href, rows: view.rows, onSort: (next) => { options.onSort(next); page = 1; draw(); },
    });
    const go = (next: number) => { page = next; draw(); element.querySelector<HTMLElement>('[data-test="page-status"]')?.focus(); };
    const pager = view.pages > 1 ? h('nav', { class: 'cx-pager', 'aria-label': `Sider i ${options.name}`, 'data-test': 'pager' },
      h('button', { type: 'button', class: 'button', disabled: view.page <= 1, 'data-test': 'page-prev', onclick: () => go(view.page - 1) }, 'Forrige'),
      h('span', { 'data-test': 'page-status', role: 'status', tabindex: '-1' }, `Viser ${nr(view.first)}-${nr(view.last)} af ${nr(view.total)} (side ${nr(view.page)} af ${nr(view.pages)})`),
      h('button', { type: 'button', class: 'button', disabled: view.page >= view.pages, 'data-test': 'page-next', onclick: () => go(view.page + 1) }, 'Næste')) : null;
    element.replaceChildren(simple ? built
      : h('div', { class: 'scroll-x', tabindex: '0', role: 'region', 'aria-label': `Tabel med ${options.name}` }, built), ...(pager ? [pager] : []));
  };
  const tool: Tool = {
    key: 'kolonner', label: 'Kolonner',
    panel: () => {
      const list = h('div', { class: 'column-list' });
      const boxes = () => list.replaceChildren(...optional.map((column) => {
        const box = h('input', {
          type: 'checkbox', checked: chosen().includes(column.key),
          onchange: () => {
            const keys = box.checked ? [...chosen(), column.key] : chosen().filter((k) => k !== column.key);
            // Første kolonne gemmes med, så et tomt valg ikke forveksles med "standard".
            store.write([first!.key, ...keys.filter((k) => k !== first!.key)]);
            draw();
          },
        });
        return h('label', { class: 'switch' }, box, h('span', {}, column.label));
      }));
      boxes();
      return [
        list,
        h('div', { class: 'column-foot' },
          h('button', { type: 'button', class: 'button small', onclick: () => { store.write([]); boxes(); draw(); } }, 'Nulstil kolonner'),
          h('p', { class: 'local-note' }, h('span', {}, 'Gemmes kun i denne browser i demoen'))),
      ];
    },
  };
  draw();
  return { tool, element, draw };
}
