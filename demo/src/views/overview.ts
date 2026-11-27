/** Overblik: "Kunderne betalte X. Jeg har reelt Y tilbage. Her er hvor resten blev af." */
import { formatKr, formatTenths, type PeriodReport } from '@reel/engine';
import { h, type Child } from '../dom.ts';
import { incompleteOrders, lossOrders, moneyFlow, perHundred } from '../model.ts';
import { link } from '../state.ts';
import { day, empty, invalidPeriod, marked, money, plural, rangeText, result, type Context } from '../ui.ts';

export function overview(context: Context): Child {
  const { period, query } = context;
  return [
    h('div', { class: 'heading' },
      h('div', {}, h('h1', {}, 'Overblik'), period.range && h('p', { class: 'muted' }, rangeText(period.range))),
      period.key !== 'facit' && h('a', { class: 'button primary', href: link('/', new URLSearchParams({ periode: 'facit' })) }, 'Vis regneeksempel')),
    period.range ? figures(context.report(period.range), query) : invalidPeriod(),
    period.key === 'facit' && h('p', { class: 'muted' }, 'Regneeksemplet er tre ordrer. ',
      h('a', { href: link('/ordre/1042', query) }, 'Prøv en anden fragtomkostning på #1042'), '.'),
  ];
}

function figures(report: PeriodReport, query: URLSearchParams): Child {
  if (report.orders.length === 0 && report.adsTotal === 0 && report.fixed === 0) {
    return empty('Ingen ordrer i perioden', 'Vælg en periode mellem 24. okt. og 22. nov. 2026.');
  }
  const sim = report.simulated;
  const missing = report.coverage.missing;
  return [
    h('section', { class: 'hero', 'aria-label': 'Resultat' },
      h('div', {},
        h('h2', {}, 'Reel fortjeneste'),
        h('p', { class: 'figure', 'data-test': 'after-fixed', 'data-answer': true }, marked(result(report.afterFixed), sim)),
        h('p', { class: 'lead' }, perHundred(report.afterFixed, report.totals.paidGross)),
        report.orders.length === 0 && h('p', { class: 'muted' }, 'Ingen ordrer i perioden. Udgifterne tæller stadig.'),
        report.incomplete && h('p', { class: 'muted' },
          missing > 0 ? `Ufuldstændigt: ${plural(missing, 'linje', 'linjer')} uden kostpris` : 'Ufuldstændigt: der mangler data')),
      h('dl', {},
        h('div', {}, h('dt', {}, 'Kunderne betalte'), h('dd', { 'data-test': 'paid' }, money(report.totals.paidGross)),
          h('dd', { class: 'muted' }, 'Det tal Shopify viser som salg'),
          report.totals.refundGross > 0 && h('dd', { class: 'muted' }, `Heraf refunderet ${formatKr(report.totals.refundGross)}`)),
        h('div', {}, h('dt', {}, 'Før faste udgifter'), h('dd', { 'data-test': 'result' }, marked(result(report.result), sim))))),
    flowChart(report),
    attention(report, query),
    fullStatement(report),
  ];
}

/** Sidens eneste diagram: én stablet bjælke med forklaring. */
function flowChart(report: PeriodReport): Child {
  const flow = moneyFlow(report);
  const { shares, segments, mode } = flow;
  const row = (label: Child, ore: Child, share: string, kind = '') =>
    h('tr', { class: kind }, h('th', { scope: 'row' }, label), h('td', {}, ore), h('td', { class: 'share' }, share));
  const swatch = (key: string) => h('span', { class: `swatch s-${key}`, 'aria-hidden': 'true' });
  const sim = report.simulated;
  const affected = (key: string) => sim && (key === 'shipping' || key === 'profit');

  const bar = shares && h('div', { class: 'flow', 'aria-hidden': 'true' }, segments.map((segment, i) => {
    const part = h('span', { class: `s-${segment.key}`, title: `${segment.label}: ${formatKr(segment.ore)}` });
    part.style.flexGrow = String(shares[i]);
    return part;
  }));

  return h('section', {},
    h('h2', {}, 'Hvor pengene gik hen'),
    mode === 'underskud' && h('p', {},
      `Udgifterne var ${formatKr(-flow.profit)} større end det, kunderne betalte. Bjælken viser udgifterne.`),
    mode === 'tilbagefoersel' && h('p', {},
      'Perioden har flere tilbageførsler end salg, så der tegnes ingen bjælke. Linjerne summerer stadig.'),
    bar,
    h('table', { class: 'legend' },
      h('tbody', {}, segments.map((segment, i) => row(
        [swatch(segment.key), segment.label], marked(money(segment.ore), affected(segment.key)),
        shares ? formatTenths(shares[i]!) : ''))),
      h('tfoot', {},
        mode === 'underskud' ? [
          row('Udgifter i alt', money(flow.total), '', 'sum'),
          row('Underskud', marked(result(flow.profit), sim), ''),
          row('Kunderne betalte', money(flow.paid), '', 'sum'),
        ] : row('Kunderne betalte', money(flow.total), shares ? '100,0 %' : '', 'sum'))));
}

function attention(report: PeriodReport, query: URLSearchParams): Child {
  const to = (filter: string, extra: Record<string, string> = {}) => {
    const target = new URLSearchParams({ ...Object.fromEntries(query), vis: filter, ...extra });
    return `#/ordrer?${target}`;
  };
  const losses = lossOrders(report).length;
  const incomplete = incompleteOrders(report);
  const items: [Child, string][] = [];
  if (losses > 0) items.push([plural(losses, 'ordre gav tab', 'ordrer gav tab'), to('tab', { sortering: 'fortjeneste', retning: 'op' })]);
  if (incomplete.length > 0) {
    // Motoren holder kun det salg ude, hvor en omkostning mangler. Ordrens øvrige salg og alle kendte udgifter tæller.
    const onlyCost = report.ordersMissingOther === 0;
    const heldOut = report.totals.heldOut;
    const single = `${link(`/ordre/${incomplete[0]!.result.order.number}`, query)}${query.has('periode') ? '&' : '?'}tilfoej=kostpris`;
    items.push([
      heldOut === 0
        ? plural(incomplete.length, 'ordre mangler data', 'ordrer mangler data')
        : [`${plural(incomplete.length, 'ordre har', 'ordrer har')} salg, der ikke er regnet med, fordi ${onlyCost ? 'kostprisen' : 'data'} mangler (${formatKr(heldOut)} uden moms)`,
          onlyCost && [' · ', h('span', { class: 'action' }, 'Tilføj kostpris')]],
      onlyCost && incomplete.length === 1 ? single : to('mangler'),
    ]);
  }
  if (report.adsUnallocated > 0) {
    items.push([`${formatKr(report.adsUnallocated)} i annoncer på dage uden salg`, to('uden-salg')]);
  }
  if (items.length === 0) return null;
  return h('section', {},
    h('h2', {}, 'Kræver din opmærksomhed'),
    h('ul', { class: 'attention' }, items.map(([text, href]) => h('li', {}, h('a', { href }, text)))));
}

/** Fagudtrykkene står kun her. Lukket, indtil man beder om det. */
function fullStatement(report: PeriodReport): Child {
  const t = report.totals;
  const sim = report.simulated;
  const row = (label: string, value: Child, kind = '') =>
    h('tr', { class: kind }, h('th', { scope: 'row' }, label), h('td', {}, value));
  const cost = (label: string, ore: number, simulated = false) => row(label, marked(money(0 - ore), simulated));
  const { coverage } = report;

  return h('details', { class: 'more' },
    h('summary', {}, 'Se hele regnestykket'),
    h('table', { class: 'statement' }, h('tbody', {},
      row('Kunden betalte (inkl. moms)', money(t.paidGross)),
      t.refundGross > 0 && cost('Refunderet, bogført på refusionsdatoen', t.refundGross),
      cost('Moms (25 %)', t.vat),
      row('Nettoomsætning', money(t.net), 'sum'),
      t.heldOut > 0 && cost('Salg med manglende omkostning, ikke regnet med', t.heldOut),
      cost(t.refundGross > 0 ? 'Kostpris (minus returvarer)' : 'Kostpris', t.cogs),
      cost('Butikkens fragtomkostning', t.shipping, sim),
      cost('Betalingsgebyrer', t.paymentFee),
      cost('Emballage', t.packaging),
      cost('Pluk/pak', t.pickPack),
      row('Bidrag før annoncer', marked(result(t.before), sim), 'sum'),
      cost('Annoncer fordelt på ordrer', report.adsAllocated),
      cost('Annoncer på dage uden salg', report.adsUnallocated),
      row('Tilbage efter annoncer', marked(result(report.result), sim), 'sum'),
      row('Margin (af nettoomsætning)', marked(formatTenths(report.margin), sim)),
      cost('Faste udgifter', report.fixed),
      row('Efter faste udgifter', marked(result(report.afterFixed), sim), 'sum total'))),
    report.unallocatedDays.length > 0 && h('p', { class: 'muted' }, 'Dage med annoncer og uden salg: ',
      report.unallocatedDays.map((d) => `${day(d.date)} ${formatKr(d.ore)}`).join(', ')),
    // Datadækning vises kun, hvis noget mangler.
    coverage.missing > 0 && h('p', { class: 'muted' },
      `Datadækning: ${coverage.percent} %, ${coverage.lines - coverage.missing} af ${coverage.lines} ordrelinjer har kostpris.`));
}
