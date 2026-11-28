/** Overblik: hvor meget tjente jeg, hvor stor er profitmarginen, og går det op eller ned. */
import { adEfficiency, feeComparison, formatKr, formatTenths, isEstimate, type PeriodReport, type Range } from '@reel/engine';
import { methodOf } from '../../data/payments.ts';
import { FULL_RANGE } from '../../data/periods.ts';
import { breakEvenOrder, monthForecast, monthToDate, warnings } from '../analysis.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { dailyChart, sparkline, waterfallChart, type ChartMode } from '../charts.ts';
import {
  explainAds, explained, explainFees, explainForecast, explainKpi, explainLink, explainMinimum, explainQuality, type KpiKey,
} from '../explain.ts';
import { h, type Child } from '../dom.ts';
import {
  change, feesByMethod, graphSeries, incompleteOrders, kpis, lossOrders, periodWaterfall, previousRange, type Day,
} from '../model.ts';
import { goal, link, mode as viewMode, readRules, warningRules } from '../state.ts';
import { advancedDetails, advancedMetrics } from './advanced.ts';
import { checklistCard } from './checklist.ts';
import {
  bigMoney, changeBadge, day, empty, icon, invalidPeriod, keepInAddress, localNote, marginValue, marked, money, plural, rangeText,
  result, simTag, tag, type Context,
} from '../ui.ts';

export function overview(context: Context, startTour: () => void): Child {
  const { period, query } = context;
  return [
    h('div', { class: 'heading' },
      h('h1', {}, 'Overblik'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'button', onclick: startTour }, 'Vis rundtur'),
        period.key !== 'facit' && h('a', { class: 'button', href: link('/', new URLSearchParams({ periode: 'facit' })) }, 'Vis regneeksempel')),
      period.range && h('p', { class: 'muted' }, rangeText(period.range), period.key !== 'facit' && [
        h('span', { class: 'separator' }, ' · '), h('span', { class: 'compare' }, previousText(period.range))])),
    period.range ? figures(context, period.range) : invalidPeriod(),
    period.key === 'facit' && h('p', { class: 'muted' }, 'Regneeksemplet er tre ordrer. ',
      h('a', { href: link('/ordre/1042', query) }, 'Prøv en anden fragtomkostning på #1042'), '.'),
  ];
}

/** Hvad ændringerne i nøgletallene sammenlignes med. */
function previousText(range: Range): string {
  const previous = previousRange(range, FULL_RANGE.from);
  return previous ? `ændring mod ${rangeText(previous)}` : 'historikken rækker ikke til en forrige periode';
}

function figures(context: Context, range: Range): Child {
  const { query } = context;
  const report = context.report(range);
  if (report.orders.length === 0 && report.adsTotal === 0 && report.fixed === 0) {
    return empty('Ingen ordrer i perioden', 'Vælg en periode mellem 24. sep. og 22. nov. 2026.');
  }
  const days = graphSeries(context.report, range);
  const mode: ChartMode = query.get('graf') === 'margin' ? 'margin' : 'kr';
  return [
    cards(context, report, days),
    viewMode.read() === 'avanceret' && advancedMetrics(report),
    h('div', { class: 'start-row' }, checklistCard(() => document.querySelector<HTMLElement>('main h1')?.focus()), goalCard(context)),
    attention(report, query),
    dailyChart({
      days, mode, simulated: report.simulated,
      onMode: (next) => keepInAddress('/', query, { graf: next === 'margin' ? next : '' }),
    }),
    h('section', { class: 'card', 'data-tour': 'fald' },
      h('h2', {}, 'Fra salg til fortjeneste', report.simulated && [' ', simTag()]),
      waterfallChart(periodWaterfall(report), { label: 'Fra salg uden moms til reel fortjeneste' }),
      vatNote(report)),
    h('div', { class: 'insight-block' },
      h('p', { class: 'swipe-hint muted', 'aria-hidden': 'true' }, 'Indsigter · skub til siden'),
      h('div', { class: 'insights carousel', role: 'region', 'aria-label': 'Indsigter', tabindex: '0' },
        minimumCard(report), adsCard(report), feeCard(report), dataCard(report))),
    viewMode.read() === 'avanceret' && advancedDetails(context, report),
    fullStatement(report, query.get('regnestykke') === '1'),
  ];
}

/** Fire nøgletal med ændring mod forrige periode og udviklingen dag for dag. */
function cards(context: Context, report: PeriodReport, days: Day[]): Child {
  const now = kpis(report);
  // Regneeksemplet sammenlignes ikke med noget; det skal kunne efterregnes for sig.
  const compare = context.period.key !== 'facit';
  const previous = compare ? previousRange(report, FULL_RANGE.from) : null;
  const before = previous && kpis(context.report(previous));
  const sim = report.simulated;
  const missing = report.coverage.missing;

  const keys: Record<string, KpiKey> = { 'after-fixed': 'profit', margin: 'margin', sales: 'sales', expenses: 'expenses' };
  const card = (name: string, label: string, value: Child, badge: Child, trend: Child, note?: Child, primary = false, extra?: Child) =>
    h('div', { class: primary ? 'card kpi primary' : 'card kpi' },
      h('dt', {}, label),
      h('dd', { class: 'value', 'data-test': name }, explained(value, label, () => explainKpi(keys[name]!, report))),
      compare && h('dd', { class: 'change' }, badge),
      h('dd', { class: 'trend' }, trend),
      note && h('dd', { class: 'note' }, note),
      extra);

  return h('section', { 'aria-label': 'Nøgletal' },
    h('dl', { class: 'cards', 'data-answer': true },
      card('after-fixed', 'Reel fortjeneste', marked(bigMoney(now.profit, false), sim),
        changeBadge(before ? change(now.profit, before.profit) : null, { goodWhenUp: true }),
        sparkline(days.map((d) => d.profit), 'profit'),
        report.incomplete && (missing > 0 && report.ordersMissingOther === 0
          ? `Ufuldstændigt: ${plural(missing, 'linje', 'linjer')} uden kostpris`
          : `Ufuldstændigt: data mangler på ${plural(incompleteOrders(report).length, 'ordre', 'ordrer')}`),
        true,
        report.estimatedCosts > 0 && h('dd', { class: 'note', 'data-test': 'estimated' },
          `Skøn i udgifterne: ${formatKr(report.estimatedCosts)}`)),
      card('margin', 'Profitmargin', marked(marginValue(now.margin), sim),
        changeBadge(before && now.margin !== null && before.margin !== null ? now.margin - before.margin : null,
          { goodWhenUp: true, points: true }),
        sparkline(days.map((d) => d.margin).filter((m) => m !== null), 'profit', { floor: -500 }),
        marked(`${formatTenths(report.margin)} før faste udgifter`, sim)),
      card('sales', 'Salg uden moms', bigMoney(now.sales),
        changeBadge(before ? change(now.sales, before.sales) : null, { goodWhenUp: true }),
        sparkline(days.map((d) => d.sales), 'sales'), 'Efter rabat og refusion'),
      card('expenses', 'Udgifter i alt', marked(bigMoney(now.expenses), sim),
        changeBadge(before ? change(now.expenses, before.expenses) : null, { goodWhenUp: false }),
        sparkline(days.map((d) => d.expenses), 'cost'), 'Med annoncer og faste udgifter')),
    report.orders.length === 0 && h('p', { class: 'muted' }, 'Ingen ordrer i perioden. Udgifterne tæller stadig.'));
}

/** Momsen står kun her, ikke i vandfaldet. Refusioner nævnes kun, når der er nogen. */
function vatNote(report: PeriodReport): HTMLElement {
  const { paidGross, vat } = report.totals;
  // Refusioner af periodens egne salg er "heraf"; refusioner af ældre salg er ikke en del af betalingen.
  let ofThese = 0;
  let ofEarlier = 0;
  for (const order of report.orders) {
    if (order.hasSale) ofThese += order.totals.refundGross;
    else ofEarlier += order.totals.refundGross;
  }
  const refunds = [
    ofThese > 0 && `Heraf er ${formatKr(ofThese)} senere refunderet.`,
    ofEarlier > 0 && `Der er ${ofThese > 0 ? 'desuden ' : ''}refunderet ${formatKr(ofEarlier)} for salg fra før perioden.`,
  ].filter(Boolean).join(' ');
  const tax = ofEarlier > 0 ? 'Momsen efter refusion er' : ofThese > 0 ? 'Momsen af resten er' : 'Momsen heraf er';
  return h('p', { class: 'muted footnote' },
    'Kunderne betalte ', h('span', { 'data-test': 'paid' }, formatKr(paidGross)), ' ',
    refunds && `${refunds} `, `${tax} ${formatKr(vat)}`);
}

/** Månedens mål og prognose. "Nu" er demoens seneste datadag, uanset den valgte periode. */
function goalCard(context: Context): HTMLElement {
  const report = context.report(monthToDate(DATA_RANGE.to));
  const found = monthForecast(report);
  const target = goal.read();
  const share = target > 0 ? Math.max(0, Math.min(100, Math.floor((found.profit * 100) / target))) : 0;
  const gap = found.forecast - target;
  return h('section', { class: 'card goal', 'data-test': 'goal', 'data-tour': 'maal' },
    h('h2', {}, `Mål for ${found.month}`, report.simulated && [' ', simTag()]),
    target > 0 ? [
      h('p', { class: 'goal-line' },
        explained(h('span', {}, h('strong', {}, formatKr(found.profit)), ` af ${formatKr(target)}`), `mål for ${found.month}`,
          () => explainForecast(found, target))),
      h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Fremdrift mod målet', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(share) },
        h('span', { style: `width: ${share}%` })),
    ] : h('p', {}, 'Du har ikke sat et mål endnu. ', h('a', { href: '#/indstillinger?sektion=maal' }, 'Sæt et månedsmål')),
    h('p', { 'data-test': 'forecast' }, tag('Skøn'), ` Med samme tempo ender ${found.month} på ca. ${formatKr(found.forecast)}`,
      target > 0 ? `, ${formatKr(Math.abs(gap))} ${gap < 0 ? 'under' : 'over'} målet.` : ''),
    h('p', { class: 'muted' }, `Data til og med ${day(report.to)} `,
      explainLink(`prognose for ${found.month}`, () => explainForecast(found, target))),
    localNote());
}

/** Den mindste gennemsnitlige ordre, der dækker vare, ordreomkostninger og annoncer. Skjult uden nok data. */
export function minimumCard(report: PeriodReport): Child {
  const found = breakEvenOrder(report);
  if (!found) return null;
  return h('section', { class: 'card insight', 'data-test': 'minimum-order' },
    h('h2', {}, 'Mindste ordre med overskud', report.simulated && [' ', simTag()]),
    h('p', { class: 'headline' }, `En ordre skal typisk være på mindst ${formatKr(found.minimum)} uden moms (${formatKr(found.gross)} med moms) for at give overskud.`),
    h('p', { class: 'muted' }, tag('Skøn'), ` Gennemsnit af ${plural(found.orders, 'ordre', 'ordrer')}. Faste udgifter er ikke med.`),
    explainLink('mindste ordre med overskud', () => explainMinimum(found)));
}

/** Annoncekortet: MER (salg uden moms pr. annoncekrone) mod den grænse, hvor annoncerne koster mere end bidraget. */
function adsCard(report: PeriodReport): Child {
  const ads = adEfficiency(report);
  const verdict = {
    over: 'I perioden ligger du over grænsen.',
    under: 'I perioden ligger du under grænsen.',
    even: 'I perioden ligger du præcis på grænsen.',
    unknown: null,
  }[ads.verdict];
  return h('section', { class: 'card insight', 'data-test': 'ads-efficiency' },
    h('h2', {}, 'Annoncer', report.simulated && [' ', simTag()]),
    h('p', { class: 'headline' }, ads.text),
    verdict && h('p', { class: `verdict ${ads.verdict}` }, verdict),
    h('p', { class: 'muted' }, 'Alt salg tæller med. Før faste udgifter.',
      ads.breakEven !== null && report.totals.heldOut > 0 &&
        ` Grænsen er sat højt, fordi ${formatKr(report.totals.heldOut)} salg mangler omkostninger.`),
    explainLink('annoncer', () => explainAds(report)));
}

/** Én sætning om forskellen i gebyr. Vises kun, når perioden har skønnede gebyrer. */
function feeCard(report: PeriodReport): Child {
  const sales = report.orders.filter((o) => o.hasSale);
  if (!sales.some((o) => isEstimate(o.result.order.costs.paymentFee))) return null;
  const found = feeComparison(sales
    .filter((o) => o.result.order.costs.paymentFee.ore !== null)
    .map((o) => ({ method: methodOf(o.result.order), fee: o.totals.paymentFee })));
  return h('section', { class: 'card insight', 'data-test': 'fee-insight' },
    h('h2', {}, 'Betalingsgebyrer'),
    h('p', { class: 'headline' }, found.text),
    found.difference !== null && h('p', { class: 'muted' },
      `Gennemsnit af ${found.count} MobilePay- og ${found.referenceCount} kortordrer.`),
    h('p', { class: 'muted' }, tag(readRules() ? 'Dine satser' : 'Opdigtede satser', 'tag-demo'), ' Gebyrerne er skøn.'),
    explainLink('gebyrer', () => explainFees(feesByMethod(report))),
    h('a', { class: 'more-link', href: '#/indstillinger' }, 'Se satserne'));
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
    items.push(['loss', plural(losses, 'ordre gav tab', 'ordrer gav tab'), link('/tab', query)]);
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
  // Brugerens egne advarsler står øverst, med datoen for den seneste hændelse i data.
  const alerts = warnings(report, warningRules.read()).map((w): [Parameters<typeof icon>[0], Child, string] =>
    ['bell', [h('strong', {}, 'Advarsel: '), w.text, h('small', {}, `Dato: ${day(w.date)}`)], link(w.path, query)]);
  const all = [...alerts, ...items];
  if (all.length === 0) return null;
  return h('section', {},
    h('h2', {}, 'Kræver din opmærksomhed'),
    h('ul', { class: 'attention card' }, all.map(([name, text, href]) =>
      h('li', {}, h('a', { href }, icon(name), h('span', {}, text), icon('next'))))));
}

/** Fagudtrykkene står kun her. Lukket, indtil man beder om det. */
function fullStatement(report: PeriodReport, open: boolean): Child {
  const t = report.totals;
  const sim = report.simulated;
  const row = (label: Child, value: Child, kind = '', name?: string) =>
    h('tr', { class: kind }, h('th', { scope: 'row' }, label), h('td', { 'data-test': name }, value));
  const cost = (label: string, ore: number, simulated = false) => row(label, marked(money(0 - ore), simulated));
  const estimated = (key: 'shipping' | 'paymentFee' | 'packaging' | 'pickPack', label: string) =>
    report.orders.some((o) => o.hasSale && isEstimate(o.result.order.costs[key])) ? `${label} (heraf skøn)` : label;
  const returnFreight = report.orders.some((o) => o.result.events.some((e) =>
    e.refund?.returnShipping && e.date >= report.from && e.date <= report.to));

  return h('details', { class: 'more', open },
    h('summary', {}, 'Se hele regnestykket'),
    h('table', { class: 'statement' }, h('tbody', {},
      row('Kunden betalte (inkl. moms)', money(t.paidGross)),
      t.refundGross > 0 && cost('Refunderet, bogført på refusionsdatoen', t.refundGross),
      cost('Moms (25 %)', t.vat),
      row('Nettoomsætning (salg uden moms)', money(t.net), 'sum'),
      t.heldOut > 0 && cost('Salg med manglende omkostning, ikke regnet med', t.heldOut, sim),
      cost(t.refundGross > 0 ? 'Kostpris (minus returvarer)' : 'Kostpris', t.cogs, sim),
      cost(estimated('shipping', returnFreight ? 'Butikkens fragtomkostning inkl. returfragt' : 'Butikkens fragtomkostning'), t.shipping, sim),
      cost(estimated('paymentFee', 'Betalingsgebyrer'), t.paymentFee),
      feesByMethod(report).map((m) => row(`Heraf ${m.method}, ${plural(m.orders, 'ordre', 'ordrer')}`, money(0 - m.fee), 'method')),
      cost(estimated('packaging', 'Emballage'), t.packaging),
      cost(estimated('pickPack', 'Pluk/pak'), t.pickPack),
      row(['Bidrag før annoncer', h('small', {}, 'Tilbage efter vare, fragt, gebyr og pakning')], marked(result(t.before), sim), 'sum'),
      cost('Annoncer fordelt på ordrer', report.adsAllocated),
      cost('Annoncer på dage uden salg', report.adsUnallocated),
      row('Tilbage efter annoncer', marked(result(report.result), sim), 'sum', 'result'),
      cost('Faste udgifter', report.fixed),
      row('Efter faste udgifter (reel fortjeneste)', marked(result(report.afterFixed), sim), 'sum total'),
      row('Profitmargin (reel fortjeneste / salg uden moms)', marked(marginValue(kpis(report).margin), sim)))),
    report.unallocatedDays.length > 0 && h('p', { class: 'muted' }, 'Dage med annoncer og uden salg: ',
      report.unallocatedDays.map((d) => `${day(d.date)} ${formatKr(d.ore)}`).join(', ')));
}

/** Datagrundlaget delt i faktiske beløb, skøn og mangler. */
function dataCard(report: PeriodReport): Child {
  const { actual, estimated, missing } = report.dataQuality;
  const total = actual + estimated + missing;
  if (total === 0) return null;
  const parts = [['Faktisk', actual, 'actual'], ['Skøn', estimated, 'estimate'], ['Mangler', missing, 'missing']] as const;
  const { coverage } = report;
  return h('section', { class: 'card insight', 'data-test': 'data-quality' },
    h('h2', {}, 'Datagrundlag'),
    h('p', { class: 'headline' }, missing > 0
      ? `${plural(missing, 'beløb mangler', 'beløb mangler')} af ${total}`
      : estimated > 0 ? `${estimated} af ${total} beløb er skøn` : `Alle ${total} beløb er faktiske`),
    h('div', { class: 'quality-bar', 'aria-hidden': 'true' },
      parts.map(([, count, kind]) => count > 0 && h('span', { class: kind, style: `flex-grow: ${count}` }))),
    h('ul', { class: 'legend' }, parts.map(([label, count, kind]) =>
      h('li', {}, h('span', { class: `dot ${kind}`, 'aria-hidden': 'true' }), `${label} ${count}`))),
    h('p', { class: 'muted' },
      'Omkostningsbeløb i periodens salg. ',
      coverage.missing > 0 && `${coverage.lines - coverage.missing} af ${coverage.lines} ordrelinjer har kostpris.`),
    explainLink('datagrundlag', () => explainQuality(report)),
    h('a', { class: 'more-link', href: '#/indstillinger' }, 'Se omkostningsreglerne'));
}
