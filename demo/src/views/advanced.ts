/** Avanceret tilstand på skærmen. Den lægges oven i den enkle og ændrer intet i den. */
import { formatKr, formatTenths, marginTenths, type Known, type Ore, type PeriodReport, type Range } from '@reel/engine';
import { CHANNELS } from '../../data/channels.ts';
import { METHODS } from '../../data/payments.ts';
import {
  channelRoas, compareRange, download, filtersFrom, hasData, metrics, ordersCsv, productsCsv, sourceKind, statementCsv,
  statementRows, type CompareKind, type SourceKind,
} from '../advanced.ts';
import { h } from '../dom.ts';
import { explained, explainMetric } from '../explain.ts';
import { change, kpis } from '../model.ts';
import { hiddenColumns } from '../state.ts';
import { keepInAddress, money, rangeText, table, type Column, type Context, type Sort } from '../ui.ts';

export const sourceTag = (kind: SourceKind | string) => h('small', { class: `src src-${kind.split(' ')[0]}` }, kind);

/** Et beløb med sin kilde under sig. */
export const sourced = (ore: Ore | null, values: readonly Known[]) =>
  [ore === null ? '–' : money(ore), sourceTag(sourceKind(values))];

const ratio = (hundredths: number | null) => (hundredths === null ? '–' : formatKr(hundredths).replace(' kr.', ''));
const kr = (ore: Ore | null) => (ore === null ? '–' : formatKr(ore));

/** Nøgletallene øverst; kanaler, sammenligning, kilder og eksport nederst på siden. */
export function advancedMetrics(report: PeriodReport): HTMLElement {
  const m = metrics(report);
  const share = (ore: Ore) => `${formatTenths(marginTenths(ore, report.totals.net))} af salget`;
  const stat = (key: Parameters<typeof explainMetric>[0], label: string, value: string, note: string) =>
    h('div', { class: 'card stat', 'data-metric': key }, h('dt', {}, label),
      h('dd', {}, explained(h('span', { class: 'amount' }, value), label, () => explainMetric(key, report))),
      h('dd', { class: 'note' }, note));

  return h('section', { class: 'advanced', 'aria-label': 'Avancerede nøgletal' },
    h('h2', {}, 'Avancerede nøgletal'),
    h('dl', { class: 'metrics' },
      stat('mer', 'MER', ratio(m.ads.mer), 'Salg uden moms pr. annoncekrone'),
      stat('breakeven', 'Break-even MER', ratio(m.ads.breakEven), 'Under dette taber annoncerne'),
      stat('cm1', 'CM1', kr(m.cm1), `Efter varekøb · ${share(m.cm1)}`),
      stat('cm2', 'CM2', kr(m.cm2), `Efter fragt, gebyrer og pakning · ${share(m.cm2)}`),
      stat('cm3', 'CM3', kr(m.cm3), `Efter annoncer · ${share(m.cm3)}`),
      stat('aov', 'Gns. ordreværdi', kr(m.orderValue), `Uden moms · ${kr(m.orderValueGross)} med moms`),
      stat('perorder', 'Fortjeneste pr. ordre', kr(m.profitPerOrder), `Efter annoncer, før faste · ${m.orders} ordrer`)));
}

/** Området kan rulles vandret med tastaturet, når tabellen er bredere end skærmen. */
const scroller = (label: string, ...children: Parameters<typeof h>[2][]) =>
  h('div', { class: 'scroll-x', tabindex: '0', role: 'region', 'aria-label': label }, ...children);

export function advancedDetails(context: Context, report: PeriodReport): HTMLElement {
  return h('section', { class: 'advanced', 'aria-label': 'Avancerede detaljer' },
    channels(context, report),
    comparison(context, report),
    h('div', { class: 'card' },
      h('h3', {}, 'Regnestykket med kilder'),
      scroller('Regnestykket med kilder', h('table', { class: 'sources' },
        h('thead', {}, h('tr', {}, ['Post', 'Beløb', 'Kilde'].map((text) => h('th', { scope: 'col' }, text)))),
        h('tbody', {}, statementRows(report).map(([label, ore, source]) =>
          h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, money(ore)), h('td', {}, sourceTag(source)))))))),
    exports([
      ['Ordrer (CSV)', 'ordrer', () => ordersCsv(report.orders)],
      ['Produkter (CSV)', 'produkter', () => productsCsv(report)],
      ['Regnestykket (CSV)', 'regnestykke', () => statementCsv(report)],
    ], report));
}

export function exports(files: [string, string, () => string][], range: Range): HTMLElement {
  return h('div', { class: 'exports', role: 'group', 'aria-label': 'Eksport' },
    h('span', { class: 'muted' }, 'Eksport for perioden:'),
    files.map(([label, name, build]) => h('button', {
      type: 'button', class: 'button',
      onclick: () => download(`reel-fortjeneste-${name}-${range.from}-${range.to}.csv`, build()),
    }, label)));
}

function channels(context: Context, report: PeriodReport): HTMLElement {
  const rows = channelRoas(report, context.data);
  return h('div', { class: 'card' },
    h('h3', {}, 'ROAS pr. annoncekanal ', h('span', { class: 'tag tag-demo' }, 'Demodata')),
    scroller('ROAS pr. annoncekanal', h('table', { class: 'channels' },
      h('thead', {}, h('tr', {}, ['Kanal', 'Annoncer', 'Tilskrevet salg uden moms', 'ROAS'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, r.channel), h('td', {}, money(r.spend)), h('td', {}, money(r.sales)), h('td', {}, ratio(r.roas))))))),
    h('p', { class: 'muted' }, `ROAS = tilskrevet salg delt med annonceudgiften. Hvilke ordrer der hører til ${CHANNELS.join(' og ')}, er opdigtet. Resten tilskrives ingen kanal.`));
}

function comparison(context: Context, report: PeriodReport): HTMLElement {
  const { query } = context;
  const holder = h('div', { class: 'card compare', 'data-test': 'compare' });
  const draw = () => {
    const kind = (['forrige', 'valg', 'sidsteaar'] as const).find((k) => k === query.get('sml')) ?? 'forrige';
    const custom = { from: query.get('sfra') ?? '2026-09-24', to: query.get('stil') ?? '2026-10-23' };
    const other = compareRange(kind, report, custom);
    const covered = other !== null && hasData(other);
    const before = covered ? context.report(other) : null;
    const keep = (values: Record<string, string>) => { keepInAddress('/', query, values); draw(); };
    const select = h('select', { 'aria-label': 'Sammenlign med', onchange: () => keep({ sml: (select.value as CompareKind) === 'forrige' ? '' : select.value }) },
      ([['forrige', 'Forrige periode'], ['valg', 'Valgfri periode'], ['sidsteaar', 'Samme periode sidste år']] as const)
        .map(([value, label]) => h('option', { value, selected: value === kind }, label)));
    const date = (name: 'sfra' | 'stil', label: string, value: string) => {
      const input = h('input', { type: 'date', value, onchange: () => keep({ [name]: input.value }) });
      return h('label', {}, label, input);
    };
    const rows: [string, (r: PeriodReport) => number | null, (v: number | null) => string, boolean][] = [
      ['Salg uden moms', (r) => r.totals.net, kr, true],
      ['Reel fortjeneste', (r) => kpis(r).profit, kr, true],
      ['Profitmargin', (r) => kpis(r).margin, formatTenths, false],
      ['Ordrer', (r) => metrics(r).orders, String, true],
      ['Gns. ordreværdi', (r) => metrics(r).orderValue, kr, true],
      ['Annoncer', (r) => r.adsTotal, kr, true],
      ['MER', (r) => metrics(r).ads.mer, ratio, true],
      ['CM1', (r) => metrics(r).cm1, kr, true],
      ['CM2', (r) => metrics(r).cm2, kr, true],
      ['CM3', (r) => metrics(r).cm3, kr, true],
    ];
    holder.replaceChildren(
      h('h3', {}, 'Sammenligning'),
      h('div', { class: 'toolbar' }, select, kind === 'valg' && [date('sfra', 'Fra', custom.from), date('stil', 'Til', custom.to)]),
      h('p', { class: 'muted' }, other === null ? 'Ugyldig periode.' : `${rangeText(report)} mod ${rangeText(other)}.`,
        other !== null && !covered && ' Demoen har kun data fra 24. sep. til 22. nov. 2026.'),
      scroller('Sammenligning', h('table', { class: 'comparison' },
        h('thead', {}, h('tr', {}, ['Tal', 'Valgt', 'Sammenlignet', 'Ændring'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, rows.map(([label, value, show, relative]) => {
          const now = value(report);
          const then = before ? value(before) : null;
          const difference = now === null || then === null ? null : relative ? change(now, then) : now - then;
          return h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, show(now)), h('td', {}, before ? show(then) : 'Ingen data'),
            h('td', {}, difference === null ? '–' : `${difference > 0 ? '+' : ''}${formatTenths(difference).replace(' %', relative ? ' %' : ' pp')}`));
        })))));
  };
  draw();
  return holder;
}

/** Filtre til ordre- og produkttabellen. Valget ligger i adressen. */
export function filterBar(context: Context, path: string, changed: () => void): HTMLElement {
  const { query } = context;
  const now = filtersFrom(query);
  const products = [...new Map(context.data.orders.flatMap((o) => o.lines).map((l) => [l.productId, l.title]))].sort((a, b) => a[1].localeCompare(b[1], 'da'));
  const choose = (param: string, label: string, value: string, options: [string, string][]) => {
    const select = h('select', { 'aria-label': label, onchange: () => { keepInAddress(path, query, { [param]: select.value }); changed(); } },
      h('option', { value: '' }, `${label}: alle`), options.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));
    return select;
  };
  return h('div', { class: 'toolbar filters', role: 'group', 'aria-label': 'Filtre' },
    choose('vare', 'Produkt', now.product, products),
    choose('betaling', 'Betaling', now.method, METHODS.map((m) => [m, m])),
    choose('resultat', 'Resultat', now.result, [['tab', 'Tab'], ['overskud', 'Overskud']]),
    choose('data', 'Datagrundlag', now.data, [['skoen', 'Har skøn'], ['mangler', 'Mangler data']]));
}

/** Tabel med kolonnevalg. Første kolonne er altid med; skjulte kolonner gemmes i browseren. */
export function wideTable<T>(options: {
  name: 'ordrer' | 'produkter';
  columns: Column<T>[];
  rows: (sort: Sort) => T[];
  sort: () => Sort;
  href: (row: T) => string;
  onSort: (sort: Sort) => void;
}): HTMLElement {
  const holder = h('div', {});
  const store = hiddenColumns[options.name];
  const body = h('div', { class: 'scroll-x', tabindex: '0', role: 'region', 'aria-label': `Tabel med ${options.name}` });
  const draw = () => {
    const hidden = store.read();
    const sort = options.sort();
    body.replaceChildren(table({
      name: `wide-${options.name}`, base: 'wide', sort, href: options.href, rows: options.rows(sort),
      columns: options.columns.filter((c, i) => i === 0 || !hidden.includes(c.key)),
      onSort: (next) => { options.onSort(next); draw(); },
    }));
  };
  const chooser = h('details', { class: 'chooser' }, h('summary', { class: 'button' }, 'Vælg kolonner'),
    h('div', { class: 'card' }, options.columns.slice(1).map((column) => {
      const box = h('input', {
        type: 'checkbox', checked: !store.read().includes(column.key),
        onchange: () => {
          store.write(box.checked ? store.read().filter((k) => k !== column.key) : [...store.read(), column.key]);
          draw();
        },
      });
      return h('label', { class: 'switch' }, box, h('span', {}, column.label));
    })));
  draw();
  holder.append(chooser, body);
  return holder;
}
