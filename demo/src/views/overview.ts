/** Overblik: hvor meget tjente jeg, hvor stor er profitmarginen, og går det op eller ned. */
import { formatKr, type PeriodReport, type Range } from '@reel/engine';
import { FULL_RANGE } from '../../data/periods.ts';
import { dailyChart, sparkline, waterfallChart, type ChartMode } from '../charts.ts';
import { h, type Child } from '../dom.ts';
import { change, dailySeries, incompleteOrders, kpis, lossOrders, periodWaterfall, previousRange } from '../model.ts';
import { link } from '../state.ts';
import {
  changeBadge, day, empty, icon, invalidPeriod, keepInAddress, marginValue, marked, money, plural, rangeText, result,
  simTag, type Context,
} from '../ui.ts';

export function overview(context: Context): Child {
  const { period, query } = context;
  return [
    h('div', { class: 'heading' },
      h('div', {}, h('h1', {}, 'Overblik'), period.range && h('p', { class: 'muted' }, rangeText(period.range))),
      period.key !== 'facit' && h('a', { class: 'button primary', href: link('/', new URLSearchParams({ periode: 'facit' })) }, 'Vis regneeksempel')),
    period.range ? figures(context, period.range) : invalidPeriod(),
    period.key === 'facit' && h('p', { class: 'muted' }, 'Regneeksemplet er tre ordrer. ',
      h('a', { href: link('/ordre/1042', query) }, 'Prøv en anden fragtomkostning på #1042'), '.'),
  ];
}

function figures(context: Context, range: Range): Child {
  const { query } = context;
  const report = context.report(range);
  if (report.orders.length === 0 && report.adsTotal === 0 && report.fixed === 0) {
    return empty('Ingen ordrer i perioden', 'Vælg en periode mellem 24. sep. og 22. nov. 2026.');
  }
  const days = dailySeries(context.report, range);
  const mode: ChartMode = query.get('graf') === 'margin' ? 'margin' : 'kr';
  return [
    cards(context, report, days),
    dailyChart({
      days, mode, simulated: report.simulated,
      onMode: (next) => keepInAddress('/', query, { graf: next === 'margin' ? next : '' }),
    }),
    h('section', { class: 'card' },
      h('h2', {}, 'Fra salg til fortjeneste', report.simulated && [' ', simTag()]),
      waterfallChart(periodWaterfall(report), { label: 'Fra salg uden moms til reel fortjeneste' }),
      vatNote(report)),
    attention(report, query),
    fullStatement(report),
  ];
}

/** Fire nøgletal med ændring mod forrige periode og udviklingen dag for dag. */
function cards(context: Context, report: PeriodReport, days: ReturnType<typeof dailySeries>): Child {
  const now = kpis(report);
  const previous = previousRange(report, FULL_RANGE.from);
  const before = previous && kpis(context.report(previous));
  const sim = report.simulated;
  const missing = report.coverage.missing;

  const card = (name: string, label: string, value: Child, badge: Child, trend: Child, note?: Child, primary = false) =>
    h('div', { class: primary ? 'card kpi primary' : 'card kpi' },
      h('dt', {}, label),
      h('dd', { class: 'value', 'data-test': name }, value),
      h('dd', { class: 'change' }, badge),
      h('dd', { class: 'trend' }, trend),
      note && h('dd', { class: 'note' }, note));

  return h('section', { 'aria-label': 'Nøgletal' },
    h('dl', { class: 'cards', 'data-answer': true },
      card('after-fixed', 'Reel fortjeneste', marked(result(now.profit), sim),
        changeBadge(before ? change(now.profit, before.profit) : null, { goodWhenUp: true }),
        sparkline(days.map((d) => d.profit)),
        report.incomplete && (missing > 0 ? `Ufuldstændigt: ${plural(missing, 'linje', 'linjer')} uden kostpris` : 'Ufuldstændigt: der mangler data'),
        true),
      card('margin', 'Profitmargin', marked(marginValue(now.margin), sim),
        changeBadge(before && now.margin !== null && before.margin !== null ? now.margin - before.margin : null,
          { goodWhenUp: true, points: true }),
        sparkline(days.map((d) => d.margin)), 'Af salg uden moms'),
      card('sales', 'Salg uden moms', money(now.sales),
        changeBadge(before ? change(now.sales, before.sales) : null, { goodWhenUp: true }),
        sparkline(days.map((d) => d.sales)), 'Efter rabat og refusion'),
      card('expenses', 'Udgifter i alt', marked(money(now.expenses), sim),
        changeBadge(before ? change(now.expenses, before.expenses) : null, { goodWhenUp: false }),
        sparkline(days.map((d) => d.expenses)), 'Med annoncer og faste udgifter')),
    h('p', { class: 'muted' }, previous
      ? `Ændringen er mod forrige periode, ${rangeText(previous)}. Margin vises i procentpoint (pp).`
      : 'Historikken rækker ikke til en forrige periode.'),
    report.orders.length === 0 && h('p', { class: 'muted' }, 'Ingen ordrer i perioden. Udgifterne tæller stadig.'));
}

/** Momsen står kun her, ikke i vandfaldet. */
function vatNote(report: PeriodReport): HTMLElement {
  const { paidGross, refundGross, vat } = report.totals;
  const paid = h('span', { 'data-test': 'paid' }, formatKr(paidGross));
  const note = (...children: Child[]) => h('p', { class: 'muted footnote' }, children);
  if (refundGross === 0) return note('Kunderne betalte ', paid, ` inkl. moms, heraf ${formatKr(vat)} moms.`);
  if (paidGross < refundGross) {
    return note('Kunderne betalte ', paid, ` inkl. moms, og der er refunderet ${formatKr(refundGross)}. Periodens moms er ${formatKr(vat)}.`);
  }
  return note('Kunderne betalte ', paid, ` inkl. moms. Heraf er ${formatKr(refundGross)} refunderet. `
    + `Af de resterende ${formatKr(paidGross - refundGross)} er ${formatKr(vat)} moms.`);
}

function attention(report: PeriodReport, query: URLSearchParams): Child {
  const to = (filter: string, extra: Record<string, string> = {}) => {
    const target = new URLSearchParams({ ...Object.fromEntries(query), vis: filter, ...extra });
    target.delete('graf');
    return `#/ordrer?${target}`;
  };
  const losses = lossOrders(report).length;
  const incomplete = incompleteOrders(report);
  const items: [Parameters<typeof icon>[0], Child, string][] = [];
  if (losses > 0) {
    items.push(['loss', plural(losses, 'ordre gav tab', 'ordrer gav tab'), to('tab', { sortering: 'fortjeneste', retning: 'op' })]);
  }
  if (incomplete.length > 0) {
    // Motoren holder kun det salg ude, hvor en omkostning mangler. Ordrens øvrige salg og alle kendte udgifter tæller.
    const onlyCost = report.ordersMissingOther === 0;
    const heldOut = report.totals.heldOut;
    const single = `${link(`/ordre/${incomplete[0]!.result.order.number}`, query)}${query.has('periode') ? '&' : '?'}tilfoej=kostpris`;
    items.push([
      'cost',
      heldOut === 0
        ? plural(incomplete.length, 'ordre mangler data', 'ordrer mangler data')
        : [`${plural(incomplete.length, 'ordre har', 'ordrer har')} salg, der ikke er regnet med, fordi ${onlyCost ? 'kostprisen' : 'data'} mangler (${formatKr(heldOut)} uden moms)`,
          onlyCost && [' · ', h('span', { class: 'action' }, 'Tilføj kostpris')]],
      onlyCost && incomplete.length === 1 ? single : to('mangler'),
    ]);
  }
  // En tilføjet kostpris er en simulering og skal blive ved med at være synlig.
  const simulated = report.orders.filter((o) => o.hasSale && o.result.order.lines.some((l) => l.unitCost.source === 'Simuleret'));
  if (simulated.length > 0) {
    const lines = simulated.flatMap((o) => o.result.order.lines).filter((l) => l.unitCost.source === 'Simuleret').length;
    items.push(['cost', [`Kostprisen på ${plural(lines, 'linje', 'linjer')} er tilføjet af dig `, simTag()],
      link(`/ordre/${simulated[0]!.result.order.number}`, query)]);
  }
  if (report.adsUnallocated > 0) {
    items.push(['ads', `${formatKr(report.adsUnallocated)} i annoncer på dage uden salg`, to('uden-salg')]);
  }
  if (items.length === 0) return null;
  return h('section', {},
    h('h2', {}, 'Kræver din opmærksomhed'),
    h('ul', { class: 'attention card' }, items.map(([name, text, href]) =>
      h('li', {}, h('a', { href }, icon(name), h('span', {}, text), icon('next'))))));
}

/** Fagudtrykkene står kun her. Lukket, indtil man beder om det. */
function fullStatement(report: PeriodReport): Child {
  const t = report.totals;
  const sim = report.simulated;
  const row = (label: string, value: Child, kind = '', name?: string) =>
    h('tr', { class: kind }, h('th', { scope: 'row' }, label), h('td', { 'data-test': name }, value));
  const cost = (label: string, ore: number, simulated = false) => row(label, marked(money(0 - ore), simulated));
  const { coverage } = report;

  return h('details', { class: 'more' },
    h('summary', {}, 'Se hele regnestykket'),
    h('table', { class: 'statement' }, h('tbody', {},
      row('Kunden betalte (inkl. moms)', money(t.paidGross)),
      t.refundGross > 0 && cost('Refunderet, bogført på refusionsdatoen', t.refundGross),
      cost('Moms (25 %)', t.vat),
      row('Nettoomsætning (salg uden moms)', money(t.net), 'sum'),
      t.heldOut > 0 && cost('Salg med manglende omkostning, ikke regnet med', t.heldOut, sim),
      cost(t.refundGross > 0 ? 'Kostpris (minus returvarer)' : 'Kostpris', t.cogs, sim),
      cost('Butikkens fragtomkostning', t.shipping, sim),
      cost('Betalingsgebyrer', t.paymentFee),
      cost('Emballage', t.packaging),
      cost('Pluk/pak', t.pickPack),
      row('Bidrag før annoncer', marked(result(t.before), sim), 'sum'),
      cost('Annoncer fordelt på ordrer', report.adsAllocated),
      cost('Annoncer på dage uden salg', report.adsUnallocated),
      row('Tilbage efter annoncer', marked(result(report.result), sim), 'sum', 'result'),
      cost('Faste udgifter', report.fixed),
      row('Efter faste udgifter (reel fortjeneste)', marked(result(report.afterFixed), sim), 'sum total'),
      row('Profitmargin (reel fortjeneste / salg uden moms)', marked(marginValue(kpis(report).margin), sim)))),
    report.unallocatedDays.length > 0 && h('p', { class: 'muted' }, 'Dage med annoncer og uden salg: ',
      report.unallocatedDays.map((d) => `${day(d.date)} ${formatKr(d.ore)}`).join(', ')),
    // Datadækning vises kun, hvis noget mangler.
    coverage.missing > 0 && h('p', { class: 'muted' },
      `Datadækning: ${coverage.percent} %, ${coverage.lines - coverage.missing} af ${coverage.lines} ordrelinjer har kostpris.`));
}
