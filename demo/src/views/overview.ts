import { formatKr, formatTenths, lowestOrders, type PeriodReport } from '@reel/engine';
import { FACIT_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { link } from '../state.ts';
import { day, empty, incompleteNotice, marked, money, periodPicker, plural, result, type Context } from '../ui.ts';

export function overview(context: Context): Child {
  const { period, query } = context;
  const example = new URLSearchParams({ periode: 'facit' });
  return [
    h('div', { class: 'heading' },
      h('h1', {}, 'Overblik'),
      period.key !== 'facit' && h('a', { class: 'button primary', href: link('/', example) }, 'Vis regneeksempel')),
    periodPicker('/', context),
    period.range && figures(context.report(period.range), query),
    period.key === 'facit' && h('p', { class: 'muted' },
      `Regneeksemplet er ugen ${day(FACIT_RANGE.from)} til ${day(FACIT_RANGE.to)} med tre ordrer. `,
      h('a', { href: link('/ordre/1042', query) }, 'Prøv en anden fragtomkostning på #1042'), '.'),
  ];
}

function figures(report: PeriodReport, query: URLSearchParams): Child {
  if (report.orders.length === 0 && report.adsTotal === 0 && report.fixed === 0) {
    return empty('Ingen ordrer i perioden', 'Vælg en periode mellem 24. okt. og 22. nov. 2026.');
  }
  const sim = report.simulated;
  const { coverage } = report;
  const kpi = (label: string, value: Child, note: Child) =>
    h('div', { class: 'kpi' }, h('dt', {}, label), h('dd', {}, value), h('dd', { class: 'muted' }, note));

  return [
    incompleteNotice(report),
    report.orders.length === 0 && h('p', { class: 'notice' }, 'Ingen ordrer i perioden. Udgifterne tæller stadig.'),
    h('section', { class: 'hero', 'aria-label': 'Resultat' },
      h('h2', {}, 'Tilbage efter annoncer'),
      h('p', { class: 'figure', 'data-test': 'result' }, marked(result(report.result), sim)),
      h('p', { class: 'muted' }, `Før faste udgifter · margin ${formatTenths(report.margin)}`),
      h('p', { class: 'after-fixed' }, h('span', {}, 'Efter faste udgifter'),
        h('span', { 'data-test': 'after-fixed' }, marked(result(report.afterFixed), sim)))),
    h('dl', { class: 'kpis' },
      kpi('Nettoomsætning', money(report.totals.net), 'Ekskl. moms'),
      kpi('Bidrag før annoncer', marked(result(report.totals.before), sim), 'Efter variable omkostninger'),
      kpi('Annoncer', money(report.adsTotal),
        `Fordelt ${formatKr(report.adsAllocated)} · ufordelt ${formatKr(report.adsUnallocated)}`),
      kpi('Datadækning', coverage.percent === null ? '–' : `${coverage.percent} %`,
        coverage.lines === 0 ? 'Ingen ordrelinjer'
          : `${coverage.lines - coverage.missing} af ${coverage.lines} linjer · ${coverage.missing} uden kostpris`)),
    breakdown(report),
    losers(report, query),
  ];
}

function breakdown(report: PeriodReport): Child {
  const t = report.totals;
  const sim = report.simulated;
  const row = (label: string, value: Child, source: string, kind = '') =>
    h('tr', { class: kind }, h('th', { scope: 'row' }, label, h('small', {}, source)), h('td', {}, value));
  const cost = (label: string, ore: number, source = 'Demodata', simulated = false) =>
    row(label, marked(money(0 - ore), simulated), simulated ? 'Demodata og simuleret' : source);

  return h('section', {},
    h('h2', {}, 'Her går pengene hen'),
    h('table', { class: 'statement' }, h('tbody', {},
      row('Kunden betalte', money(t.paidGross), 'Demodata · inkl. moms'),
      t.refundGross > 0 && row('Refunderet til kunder', money(0 - t.refundGross), 'Demodata · bogført på refusionsdatoen'),
      row('Moms', money(0 - t.vat), 'Beregnet · 25 %'),
      row('Nettoomsætning', money(t.net), 'Beregnet', 'sum'),
      t.heldOut > 0 && cost('Salg med manglende omkostning, ikke regnet med', t.heldOut, 'Beregnet'),
      cost(t.refundGross > 0 ? 'Kostpris (minus returvarer)' : 'Kostpris', t.cogs),
      cost('Butikkens fragtomkostning', t.shipping, 'Demodata', sim),
      cost('Betalingsgebyrer', t.paymentFee),
      cost('Emballage', t.packaging),
      cost('Pluk/pak', t.pickPack),
      row('Bidrag før annoncer', marked(result(t.before), sim), 'Beregnet', 'sum'),
      cost('Annoncer fordelt på ordrer', report.adsAllocated),
      cost('Annoncer uden salg (ufordelt)', report.adsUnallocated),
      row('Tilbage efter annoncer', marked(result(report.result), sim), 'Beregnet', 'sum'),
      cost('Faste udgifter', report.fixed),
      row('Efter faste udgifter', marked(result(report.afterFixed), sim), 'Beregnet', 'sum total'))),
    report.unallocatedDays.length > 0 && h('p', { class: 'muted' }, 'Annoncer på dage uden salg: ',
      report.unallocatedDays.map((d) => `${day(d.date)} ${formatKr(d.ore)}`).join(', ')));
}

function losers(report: PeriodReport, query: URLSearchParams): Child {
  const rows = lowestOrders(report);
  const skipped = report.orders.filter((o) => o.incomplete);
  if (report.orders.length === 0) return null;
  return h('section', {},
    h('h2', {}, 'Ordrer der trak ned'),
    h('p', { class: 'muted' }, 'De fem ordrer med lavest bidrag efter annoncer i perioden.'),
    h('ol', { class: 'ranked' }, rows.map(({ result: { order }, totals, hasSale, simulated }) =>
      h('li', {}, h('a', { href: link(`/ordre/${order.number}`, query) },
        h('span', {}, h('strong', {}, `#${order.number}`), ' ',
          h('span', { class: 'muted' },
            `${day(order.date)} · ${order.lines.map((l) => l.title).join(', ')}${hasSale ? '' : ' · refusion i perioden'}`)),
        marked(result(totals.after), simulated))))),
    skipped.length > 0 && h('p', { class: 'muted' },
      `${plural(skipped.length, 'ordre er', 'ordrer er')} ikke rangeret, fordi der mangler data: `,
      skipped.flatMap((o, i) => [i > 0 && ', ', h('a', { href: link(`/ordre/${o.result.order.number}`, query) }, `#${o.result.order.number}`)]),
      '.'),
    h('p', {}, h('a', { href: link('/ordrer', query) }, 'Se alle ordrer')));
}
