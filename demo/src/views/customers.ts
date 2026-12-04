/** Koncept "Kunder": nye mod tilbagevendende, genkøb, kundeværdi pr. startmåned og fortjeneste pr. kunde. */
import { formatKr, formatTenths, type PeriodReport } from '@reel/engine';
import { assignCustomers } from '../../data/concept.ts';
import { DATA_RANGE, FULL_RANGE } from '../../data/periods.ts';
import { stackedBars } from '../charts.ts';
import { cohorts, customerStats, weeklyBuyers } from '../concept.ts';
import { h, type Child } from '../dom.ts';
import { link } from '../state.ts';
import {
  answer, conceptBanner, dataTable, day, empty, invalidPeriod, money, plural, rangeText, result, type Context,
} from '../ui.ts';

const month = new Intl.DateTimeFormat('da-DK', { month: 'long', timeZone: 'UTC' });
const monthName = (key: string) => month.format(new Date(`${key}-01T00:00:00Z`));
const pair = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));

export function customers(context: Context): Child {
  const title = h('h1', {}, 'Kunder');
  const banner = conceptBanner(`Kundenumrene er opdigtede og sat på demobutikkens ordrer. Beløbene er de samme som i resten af demoen.`);
  if (!context.period.range) return [title, banner, invalidPeriod()];
  const report = context.report(context.period.range);
  const ids = assignCustomers(context.data.orders);
  const stats = customerStats(report, context.data.orders, ids);
  if (stats.customers === 0) return [title, banner, empty('Ingen kunder i perioden', 'Vælg en anden periode i toppen.')];
  const stat = (label: string, value: Child, note: string, name?: string) => h('div', { class: 'card stat' },
    h('dt', {}, label), h('dd', { 'data-test': name }, value), h('dd', { class: 'note' }, note));
  const group = (name: string, found: typeof stats.new, note: string) => h('section', { class: 'card channel-card', 'data-group': name },
    h('h2', {}, name),
    h('p', { class: 'muted' }, 'Fortjeneste efter annoncer'),
    h('p', { class: 'figure' }, result(found.profit)),
    h('dl', {},
      pair('Kunder', String(found.customers)),
      pair('Ordrer', String(found.orders)),
      pair('Omsætning (ekskl. moms)', money(found.sales)),
      pair('Fortjeneste pr. kunde', found.customers ? money(Math.round(found.profit / found.customers)) : '–')),
    h('p', { class: 'muted' }, note));

  return [
    title, banner,
    h('div', { 'data-tour': 'kunder' }, answer(
      `${plural(stats.customers, 'kunde', 'kunder')} købte, og ${formatTenths(stats.repeatRate)} af dem har købt mere end én gang`,
      `${rangeText(report)}. "Ny" betyder første køb i demoens historik, som begynder ${day(FULL_RANGE.from)}`)),
    h('dl', { class: 'metrics' },
      stat('Genkøbsrate', formatTenths(stats.repeatRate), `${stats.repeaters} af ${stats.customers} kunder har mindst to køb`, 'repeat-rate'),
      stat('Nye kunder', String(stats.new.customers), 'Første køb i perioden', 'new-customers'),
      stat('Tilbagevendende', String(stats.returning.customers), 'Har købt før perioden', 'returning-customers'),
      stat('Fortjeneste pr. kunde', money(stats.perCustomer ?? 0), 'Efter annoncer, før faste udgifter', 'per-customer')),
    h('div', { class: 'two' },
      group('Nye kunder', stats.new, 'Alle deres ordrer i perioden, også genkøb inden for perioden.'),
      group('Tilbagevendende kunder', stats.returning, 'Kunder, hvis første køb ligger før perioden.')),
    reconciliation(report, stats),
    weekly(context, report, ids),
    cohortTable(context, ids),
    best(context, stats),
  ];
}

/** Viser, hvordan kundernes fortjeneste hænger sammen med periodens resultat. */
function reconciliation(report: PeriodReport, stats: ReturnType<typeof customerStats>): Child {
  const rows: [string, number][] = [
    ['Nye kunder', stats.new.profit], ['Tilbagevendende kunder', stats.returning.profit],
    ['Refusioner af køb fra før perioden', stats.earlierRefunds], ['Annoncer på dage uden salg', 0 - report.adsUnallocated],
  ];
  return h('section', { class: 'card block' },
    h('h2', {}, 'Sådan stemmer det med overblikket'),
    h('dl', { class: 'pairs' },
      rows.filter(([, ore], i) => i < 2 || ore !== 0).map(([label, ore]) => pair(label, money(ore))),
      h('div', { class: 'sum' }, h('dt', {}, 'Tilbage efter annoncer'), h('dd', { 'data-test': 'customers-total' }, money(report.result)))),
    report.totals.heldOut > 0 && h('p', { class: 'muted' },
      `Salg for ${formatKr(report.totals.heldOut)} mangler omkostninger og er ikke regnet med.`));
}

function weekly(context: Context, report: PeriodReport, ids: ReadonlyMap<string, number>): Child {
  const weeks = weeklyBuyers(report, context.data.orders, ids);
  const label = (w: (typeof weeks)[number]) => (w.from === w.to ? day(w.to) : `${day(w.from)} – ${day(w.to)}`);
  return h('section', { class: 'card block', 'data-test': 'weekly-buyers' },
    h('h2', {}, 'Første køb og genkøb pr. uge'),
    stackedBars(weeks.map((w) => ({ label: label(w), first: w.first, again: w.again })), `Ordrer pr. uge delt i første køb og genkøb, ${rangeText(report)}`),
    h('ul', { class: 'legend' },
      h('li', {}, h('span', { class: 'key first', 'aria-hidden': 'true' }), 'Første køb'),
      h('li', {}, h('span', { class: 'key again', 'aria-hidden': 'true' }), 'Genkøb')),
    h('details', { class: 'more' }, h('summary', {}, 'Se tallene uge for uge'),
      dataTable('week-table', ['Uge', 'Første køb', 'Genkøb'],
        weeks.map((w) => ({ head: label(w), cells: [String(w.first), String(w.again)] })))));
}

function cohortTable(context: Context, ids: ReadonlyMap<string, number>): Child {
  const found = cohorts(context.computed, ids, DATA_RANGE.to);
  const columns = Math.max(...found.map((c) => c.values.length));
  const largest = Math.max(1, ...found.flatMap((c) => c.values));
  const cell = (value: number | undefined) => value === undefined ? h('span', { class: 'muted' }, 'Ikke nået')
    : h('span', { class: 'heat', style: `--heat: ${Math.max(0, Math.round((value * 100) / largest))}%` }, formatKr(value));
  const first = (key: string) => key === FULL_RANGE.from.slice(0, 7) ? `${monthName(key)} (fra ${Number(FULL_RANGE.from.slice(8))}.)`
    : key === DATA_RANGE.to.slice(0, 7) ? `${monthName(key)} (til ${Number(DATA_RANGE.to.slice(8))}.)` : monthName(key);
  return h('section', { class: 'card block', 'data-test': 'cohorts' },
    h('h2', {}, 'Kundeværdi over tid, pr. startmåned'),
    h('p', { class: 'muted' }, 'Samlet fortjeneste efter annoncer pr. kunde, lagt sammen måned for måned. Måned 1 er den måned, kunden købte første gang. Gælder altid hele historikken.'),
    dataTable('cohort-table', ['Første køb', 'Kunder', 'Købt igen', ...Array.from({ length: columns }, (_, i) => `Måned ${i + 1}`)],
      found.map((c) => ({
        head: first(c.month),
        cells: [String(c.customers), formatTenths(c.again), ...Array.from({ length: columns }, (_, i) => cell(c.values[i]))],
      }))),
    h('p', { class: 'muted' }, 'Demoen har kun to måneders historik, så de nyeste grupper har haft kortere tid til at købe igen.'));
}

function best(context: Context, stats: ReturnType<typeof customerStats>): Child {
  const top = stats.top.slice(0, 5);
  return h('section', { class: 'card block', 'data-test': 'top-customers' },
    h('h2', {}, 'Mest fortjeneste pr. kunde'),
    dataTable('top-table', ['Kunde', 'Køb i perioden', 'Seneste ordre', 'Fortjeneste'],
      top.map((c) => {
        const last = c.orders.at(-1)!.result.order.number;
        return {
          head: `Kunde ${c.id}`,
          cells: [String(c.orders.length), h('a', { href: link(`/ordre/${last}`, context.query) }, `#${last}`), result(c.profit, c.incomplete)],
        };
      })),
    h('p', { class: 'muted' }, 'Efter annoncer, før faste udgifter. Ingen navne eller adresser.'));
}
