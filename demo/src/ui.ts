/** Fælles byggeklodser: beløb, datoer, mærker, periodevælger og sorterbar tabel. */
import { formatKr, formatTenths, type Computed, type Dataset, type MissingPart, type Ore, type PeriodReport, type Range } from '@reel/engine';
import { h, type Child } from './dom.ts';
import { CARRIERS, type Carrier } from '../data/carriers.ts';
import { link, type Period, type PeriodKey } from './state.ts';
import type { DemoFile } from '../data/file.ts';
import type { World } from './pilot/world.ts';

import { icon } from './icons.ts';

export { icon };

export interface Context {
  /** Data efter evt. fragtscenarie. */
  data: Dataset;
  /** Data med omkostningsregler, uden scenarie. */
  source: Dataset;
  /** Demodata som de er, uden regler og scenarie. */
  raw: Dataset;
  computed: Computed;
  query: URLSearchParams;
  period: Period;
  /** Med et fragtfirma tælles kun de ordrer, der er sendt med det. */
  report: (range: Range, carrier?: Carrier | null) => PeriodReport;
  /** Datafilens øvrige indhold: året før, kontroldata og oplysninger til skærmene. */
  file: DemoFile;
  /** Rapporten fra den kilde, der dækker hele perioden; null = ingen data. */
  covered: (range: Range) => Covered | null;
  /** Tidslinjen fra 1. jan. 2025 til i dag, som de nye skærme regner fra. Bygges først, når en skærm beder om den. */
  world: () => World;
}

export interface Covered {
  report: PeriodReport;
  data: Dataset;
  computed: Computed;
}

const dayFormat = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const day = (date: string): string => dayFormat.format(new Date(`${date}T00:00:00Z`));
export const dayYear = (date: string): string => `${day(date)} ${date.slice(0, 4)}`;
export const rangeText = (range: Range): string =>
  range.from === range.to ? dayYear(range.from) : `${day(range.from)} til ${dayYear(range.to)}`;

export const tag = (text: string, kind = '') => h('span', { class: `tag ${kind}`.trim() }, text);
export const simTag = () => tag('Simuleret', 'tag-sim');

export const money = (ore: Ore) => h('span', { class: 'amount' }, formatKr(ore));

/** Farveklasse for fortjeneste og margin. Ufuldstændige tal farves ikke. */
export const tone = (value: number | null, neutral = false) =>
  neutral || value === null || value === 0 ? '' : value > 0 ? ' gain' : ' loss';

/** Et resultat: tab vises med minus og tekst, ikke kun farve. */
export const result = (ore: Ore, neutral = false) =>
  h('span', { class: `amount${tone(ore, neutral)}` }, formatKr(ore), ore < 0 ? ' · tab' : '');

/** Stort nøgletal med dæmpet enhed, så beløbet ikke brydes midt over på små skærme. */
export const bigMoney = (ore: Ore, neutral = true) => {
  const [number, unit] = formatKr(ore).split(' ');
  return h('span', { class: `big${tone(ore, neutral)}` },
    h('span', { class: 'amount' }, number, h('span', { class: 'unit' }, ` ${unit}`)),
    ore < 0 ? h('span', { class: 'unit' }, ' · tab') : '');
};

/** Fortjenstmargin i tiendedele procent, vist med én decimal. */
export const marginValue = (tenths: number | null, neutral = false) =>
  h('span', { class: `amount${tone(tenths, neutral)}` }, formatTenths(tenths));

/**
 * Ændring mod forrige periode. Pilen viser retningen; farven viser, om den er god
 * (for udgifter er et fald godt). Teksten "op"/"ned" læses op for skærmlæsere.
 */
export function changeBadge(tenths: number | null, options: { goodWhenUp: boolean; points?: boolean }): HTMLElement {
  if (tenths === null) return h('span', { class: 'badge flat' }, 'Intet at sammenligne');
  const size = formatTenths(Math.abs(tenths));
  const text = options.points ? size.replace(' %', ' pp') : size;
  if (tenths === 0) return h('span', { class: 'badge flat' }, `Uændret ${text}`);
  const up = tenths > 0;
  return h('span', { class: `badge ${up === options.goodWhenUp ? 'good' : 'bad'}`, 'data-direction': up ? 'up' : 'down', title: options.points ? 'pp = procentpoint: forskellen mellem to procenttal' : undefined },
    icon(up ? 'up' : 'down'),
    h('span', { class: 'hidden-text' }, up ? 'op ' : 'ned '), text);
}

/** Et foldet afsnit. Indholdet bygges først, når det åbnes, så siden hurtigt er klar. */
export function folded(kind: string, title: string, open: boolean, build: () => Child): HTMLDetailsElement {
  const body = h('div', { class: 'folded' });
  let built = false;
  const fill = () => {
    if (built) return;
    built = true;
    body.append(h('div', {}, build()));
  };
  const details = h('details', { class: kind, open, ontoggle: () => { if (details.open) fill(); } },
    h('summary', {}, title), body);
  if (open) fill();
  return details;
}

/** Adressen til en ordre, med den valgte periode bevaret. */
export const orderLink = (context: Pick<Context, 'query'>) => (order: number): string => link(`/ordre/${order}`, context.query);

/** Pakker et tal ind med "Simuleret"-markering, når scenariet påvirker det. */
export const marked = (value: Child, simulated: boolean) =>
  simulated ? h('span', { class: 'sim' }, value, ' ', simTag()) : value;

export const MISSING_LABEL: Record<MissingPart, string> = {
  unitCost: 'Kostpris mangler',
  shippingCharge: 'Fragtdata mangler',
  shipping: 'Butiksfragt mangler',
  paymentFee: 'Betalingsgebyr mangler',
  packaging: 'Emballage mangler',
  pickPack: 'Pluk/pak mangler',
};

export const missingTags = (missing: readonly MissingPart[]) => missing.map((part) => tag(MISSING_LABEL[part], 'tag-missing'));

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const empty = (title: string, text: string, action?: Child) =>
  h('div', { class: 'state' }, h('p', {}, h('strong', {}, title)), h('p', {}, text), action);

export const invalidPeriod = () =>
  h('p', { class: 'state error', role: 'alert' }, 'Ugyldig periode: fra-datoen skal være før eller samme dag som til-datoen.');

/** Det, skærmen svarer på: ét stort tal eller én sætning og en forklarende linje. */
export const answer = (headline: Child, detail?: Child) =>
  h('div', { class: 'answer' }, h('p', { class: 'headline', 'data-answer': true }, headline), detail && h('p', { class: 'muted' }, detail));

/** Øverst på hver konceptside, så ingen forveksler den med noget, der virker i drift. */
export const conceptBanner = (text: string, extra?: string) =>
  h('p', { class: 'concept-banner' }, tag('Koncept · demodata', 'tag-concept'), extra && tag(extra, 'tag-concept'), h('span', {}, text));

/** Vises ved alt, der kun huskes lokalt. */
export const localNote = () => h('p', { class: 'local-note' }, icon('info'), h('span', {}, 'Gemmes kun i denne browser i demoen'));

export interface DataRow {
  /** Rækkens navn; står i første kolonne. */
  head: Child;
  cells: Child[];
  kind?: string;
}

/** En lille tabel, der bliver til ét kort pr. række på mobil. */
export const dataTable = (name: string, headers: string[], rows: DataRow[]) =>
  h('table', { class: `cardable ${name}` },
    h('thead', {}, h('tr', {}, headers.map((text) => h('th', { scope: 'col' }, text)))),
    h('tbody', {}, rows.map((r) => h('tr', { class: r.kind ?? '' }, h('th', { scope: 'row' }, r.head),
      r.cells.map((cell, i) => h('td', { 'data-label': headers[i + 1]! }, h('span', {}, cell)))))));

const PERIODS: [Exclude<PeriodKey, 'egen'>, string][] = [['7', '7 dage'], ['30', '30 dage'], ['facit', 'Facitperiode']];

/** Én periodevælger i topbaren, som gælder alle sider. */
export function periodPicker(path: string, period: Period, query: URLSearchParams): HTMLElement {
  const next = (values: Record<string, string>) => {
    const copy = new URLSearchParams(query);
    copy.delete('fra');
    copy.delete('til');
    for (const [name, value] of Object.entries(values)) copy.set(name, value);
    return link(path, copy);
  };
  const label = PERIODS.find(([key]) => key === period.key)?.[1]
    ?? (!period.range ? 'Egen periode'
      : period.range.from === period.range.to ? day(period.range.from) : `${day(period.range.from)} – ${day(period.range.to)}`);

  return h('details', { class: 'dropdown period' },
    h('summary', { 'aria-label': `Periode: ${label}` }, label),
    h('div', { class: 'menu' },
      h('ul', {}, PERIODS.map(([key, text]) => h('li', {},
        h('a', { href: next({ periode: key }), 'aria-current': period.key === key ? 'true' : undefined }, text)))),
      h('form', {
        onsubmit: (event: Event) => {
          event.preventDefault();
          const form = new FormData(event.target as HTMLFormElement);
          const target = next({ periode: 'egen', fra: String(form.get('fra')), til: String(form.get('til')) });
          if (target === location.hash) (event.target as HTMLElement).closest('details')!.open = false;
          else location.hash = target;
        },
      },
        h('p', {}, h('strong', {}, 'Egen periode')),
        h('label', {}, 'Fra', h('input', { type: 'date', name: 'fra', value: period.from, required: true })),
        h('label', {}, 'Til', h('input', { type: 'date', name: 'til', value: period.to, required: true })),
        h('button', { type: 'submit', class: 'button' }, 'Vis periode'))));
}

export const carrierSelect = (selected: Carrier | null, onChange: (carrier: Carrier | null) => void): HTMLSelectElement => {
  const select = h('select', {
    id: 'carrier', 'aria-label': 'Fragtfirma',
    onchange: () => onChange(CARRIERS.find((c) => c === select.value) ?? null),
  }, h('option', { value: '' }, 'Alle fragtfirmaer'),
  CARRIERS.map((c) => h('option', { value: c, selected: c === selected }, c)));
  return select;
};

export interface Column<T> {
  key: string;
  label: string;
  cell: (row: T) => Child;
  /** null = intet sammenligneligt tal; rækken står sidst uanset retning. */
  value: (row: T) => number | string | null;
}

export interface Sort {
  key: string;
  descending: boolean;
}

export function sortFrom<T>(query: URLSearchParams, columns: Column<T>[], fallback: Sort): Sort {
  const key = query.get('sortering');
  if (!key || !columns.some((c) => c.key === key)) return fallback;
  return { key, descending: query.get('retning') !== 'op' };
}

/** Gemmer søgning og sortering i adressen uden en ny post i historikken. */
export function keepInAddress(path: string, query: URLSearchParams, values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) {
    if (value) query.set(name, value);
    else query.delete(name);
  }
  history.replaceState(null, '', `#${path}${query.size ? `?${query}` : ''}`);
}

export function sortRows<T>(rows: T[], columns: Column<T>[], sort: Sort, tiebreak: (a: T, b: T) => number): T[] {
  const value = columns.find((c) => c.key === sort.key)!.value;
  return [...rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return Number(x === null) - Number(y === null) || tiebreak(a, b);
    const order = typeof x === 'string' ? x.localeCompare(String(y), 'da') : x - (y as number);
    return (sort.descending ? -order : order) || tiebreak(a, b);
  });
}

/** Tabel med sorterbare kolonner, hvor hele rækken er klikbar. Første celle er det rigtige link. */
export function table<T>(options: {
  name: string;
  /** "list" bliver til to linjer pr. række på mobil; "wide" forbliver en tabel, der kan rulles. */
  base?: 'list' | 'wide';

  columns: Column<T>[];
  rows: T[];
  sort: Sort;
  href: (row: T) => string;
  onSort: (sort: Sort) => void;
}): HTMLElement {
  const { columns, sort } = options;
  return h('table', { class: `${options.base ?? 'list'} ${options.name}` },
    h('thead', {}, h('tr', {}, columns.map((column) => {
      const active = column.key === sort.key;
      return h('th', {
        scope: 'col', class: `c-${column.key}`,
        'aria-sort': active ? (sort.descending ? 'descending' : 'ascending') : undefined,
      }, h('button', {
        type: 'button',
        onclick: () => options.onSort({ key: column.key, descending: active ? !sort.descending : true }),
      }, column.label));
    }))),
    h('tbody', {}, options.rows.map((row) => h('tr', {
      onclick: (event: Event) => {
        if (!(event.target as HTMLElement).closest('a') && !window.getSelection()?.toString()) location.hash = options.href(row);
      },
    }, columns.map((column, i) => h('td', { class: `c-${column.key}`, 'data-label': column.label },
      i === 0 ? h('a', { href: options.href(row) }, column.cell(row)) : column.cell(row)))))));
}
