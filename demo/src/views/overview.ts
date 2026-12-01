/** Overblik: hvor meget tjente jeg, hvor stor er profitmarginen, og går det op eller ned. */
import { adEfficiency, feeComparison, formatKr, isEstimate, type PeriodReport, type Range } from '@reel/engine';
import {
  amountParts, changeSentence, channelBreakdown, channelRows, dataHealth, LEVEL_NAMES, LEVELS, perKroneText, profitBridge,
  signedKr, SIMPLE_MAX, sourceOf, yearBefore, type AmountKey, type Breakdown, type BridgeKey, type ChannelFigure, type ChannelRow,
  type Level,
} from '@reel/screens';
import { bridgeChart, figureButton, healthBox, segmented, showBreakdown } from '@reel/screens/dom';
import { methodOf } from '../../data/payments.ts';
import { breakEvenOrder, monthForecast, monthToDate, warnings } from '../analysis.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { dailyChart, waterfallChart, type ChartMode } from '../charts.ts';
import { nextTask } from '../task.ts';
import { explainAds, explained, explainFees, explainForecast, explainLink, explainMinimum, explainQuality } from '../explain.ts';
import { h, type Child } from '../dom.ts';
import { compared, compareMode } from '../compared.ts';
import { feesByMethod, graphSeries, incompleteOrders, kpis, lossOrders, periodWaterfall } from '../model.ts';
import { goal, levelChoice, link, readRules, warningRules } from '../state.ts';
import { comparison, overviewExport, sourcedStatement } from './details.ts';
import { keyFigures } from './kpis.ts';
import { checklistCard } from './checklist.ts';
import {
  dataTable, day, dayYear, empty, folded, invalidPeriod, keepInAddress, localNote, marginValue, marked, money, orderLink, plural, rangeText,
  result, simTag, tag, tone, type Context,
} from '../ui.ts';

export function overview(context: Context, startTour: () => void, redraw: () => void): Child {
  const { period, query } = context;
  const level = levelChoice.read();
  const shown = period.range ? figures(context, period.range, level) : null;
  return [
    h('div', { class: 'heading' },
      h('h1', {}, 'Overblik'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'button', onclick: startTour }, 'Vis rundtur'),
        shown?.customise,
        period.key !== 'facit' && h('a', { class: 'button', href: link('/noegletal', new URLSearchParams({ periode: 'facit' })) }, 'Vis regneeksempel')),
      period.range && h('p', { class: 'muted' }, rangeText(period.range), period.key !== 'facit' && [
        h('span', { class: 'separator' }, ' · '), h('span', { class: 'compare' }, previousText(context, period.range))])),
    period.range && viewRow(context, redraw),
    period.range && period.key !== 'facit' && compareBar(context, period.range, redraw),
    shown ? shown.content : invalidPeriod(),
    period.key === 'facit' && h('p', { class: 'muted' }, 'Regneeksemplet er tre ordrer. ',
      h('a', { href: link('/ordre/1042', query) }, 'Prøv en anden fragtomkostning på #1042'), '.'),
  ];
}

/** Hvad ændringerne i nøgletallene sammenlignes med. */
function previousText(context: Context, range: Range): string {
  if (range.to > DATA_RANGE.to) return `data går til og med ${day(DATA_RANGE.to)}, så der sammenlignes ikke`;
  const found = compared(context, range);
  if (found) return `ændring mod ${rangeText(found.range)}`;
  return compareMode(context) === 'aar' ? 'året før mangler data for hele perioden' : 'historikken rækker ikke til en forrige periode';
}

/** Periode B vist ved siden af A, og valget mellem perioden før og de samme datoer året før. */
function compareBar(context: Context, range: Range, redraw: () => void): HTMLElement {
  const mode = compareMode(context);
  const other = compared(context, range);
  const box = (kind: 'a' | 'b', name: string, text: string) => h('p', { class: `compare-box ${kind}` },
    h('span', {}, name), h('strong', {}, text));
  return h('div', { class: 'compare-bar om-only', 'data-test': 'compare-bar' },
    box('a', 'Periode A', `${day(range.from)} – ${day(range.to)}`),
    h('div', { class: 'compare-modes' }, h('span', { class: 'compare-label' }, 'Sammenlign med'),
      segmented('Sammenlign med', [['forrige', 'Perioden før'], ['aar', 'Samme dage sidste år']] as const, mode, (key) => {
        keepInAddress('/noegletal', context.query, { mod: key === 'aar' ? key : '' });
        redraw();
        document.querySelector<HTMLButtonElement>(`.compare-bar [data-value="${key}"]`)?.focus();
      })),
    box('b', 'Periode B', other ? `${dayYear(other.range.from)} – ${dayYear(other.range.to)}` : 'Ingen data'));
}

/** Niveauet og indgangene til de to søsterskærme. */
function viewRow(context: Context, redraw: () => void): HTMLElement {
  return h('div', { class: 'view-row' },
    segmented('Visning', LEVELS.map((key) => [key, LEVEL_NAMES[key]] as const), levelChoice.read(), (key) => {
      levelChoice.write(key);
      redraw();
      document.querySelector<HTMLButtonElement>(`.view-row [data-value="${key}"]`)?.focus();
    }),
    h('nav', { class: 'view-links', 'aria-label': 'Sammenlign og annoncer' },
      h('a', { href: link('/sammenligning', context.query) }, 'Sammenlign', h('span', { class: 'wide-text' }, ' med sidste år')),
      h('a', { href: link('/kanaler', context.query) }, 'Annoncer', h('span', { class: 'wide-text' }, ' og sporing'))));
}

function figures(context: Context, range: Range, level: Level): { content: Child; customise?: HTMLElement } {
  const { query } = context;
  const report = context.report(range);
  if (report.orders.length === 0 && report.adsTotal === 0 && report.fixed === 0) {
    return {
      content: empty('Ingen ordrer i perioden', `Vælg en periode mellem ${rangeText(context.file.covered.current).replace(' til ', ' og ')}.`,
        h('p', { class: 'state-actions' }, h('a', { class: 'button primary', href: '#/noegletal?periode=30' }, 'Vis de seneste 30 dage'),
          h('a', { class: 'button', href: '#/sammenligning' }, 'Sammenlign perioder'))),
    };
  }
  const days = graphSeries(context.report, range);
  const mode: ChartMode = query.get('graf') === 'margin' ? 'margin' : 'kr';
  const other = context.period.key === 'facit' ? null : compared(context, report);
  const numbers = keyFigures(context, report, days, level === 'enkel' ? SIMPLE_MAX : undefined, other?.report ?? null);
  const orderHref = orderLink(context);
  const health = healthBox(dataHealth(report, context.raw.orders, context.file.checks), {
    orderHref,
    // På en lille skærm foldes boksen, så nøgletallene stadig ses uden at rulle.
    fold: window.matchMedia('(max-width: 640px)').matches,
    note: 'Udtrækket fra butikken, de sendte køb og samtykket er eksempeldata, indtil integrationerne findes.',
  });
  if (level === 'enkel') {
    return { customise: numbers.button, content: [health, numbers.element, explanationCard(context, report), attention(report, query)] };
  }
  const content = [
    health,
    numbers.element,
    h('div', { class: 'board' },
      attention(report, query),
      dailyChart({
        days, mode, simulated: report.simulated, compare: lastYearSeries(context, range),
        onDay: (date) => showBreakdown(profitBreakdown(context, { from: date, to: date }), orderHref),
        onMode: (next) => keepInAddress('/noegletal', query, { graf: next === 'margin' ? next : '' }),
      })),
    bridgeCard(context, report),
    channelCard(context, report),
    h('div', { class: 'start-row' }, checklistCard(() => document.querySelector<HTMLElement>('main h1')?.focus()), goalCard(context)),
    h('div', { class: 'insight-block' },
      h('p', { class: 'swipe-hint muted', 'aria-hidden': 'true' }, 'Indsigter · skub til siden'),
      h('div', { class: 'insights carousel', role: 'region', 'aria-label': 'Indsigter', tabindex: '0' },
        minimumCard(report), adsCard(report, query), feeCard(report), dataCard(report))),
    h('section', { class: 'card fall-card', 'data-tour': 'fald' },
      h('h2', {}, 'Fra salg til fortjeneste', report.simulated && [' ', simTag()]),
      waterfallChart(periodWaterfall(report), { label: 'Fra salg uden moms til reel fortjeneste' }),
      stepFigures(context, report),
      vatNote(report)),
    h('section', { class: 'statements', 'aria-label': 'Regnestykke, kilder, sammenligning og eksport' },
      overviewExport(report),
      fullStatement(report, query.get('regnestykke') === '1'),
      sourcedStatement(report, query.get('kilder') === '1'),
      comparison(context, report)),
  ];
  return { content, customise: numbers.button };
}

/** Profit Bridge mod perioden før. Udelades, når der ikke er en forrige periode at regne fra. */
function bridgeCard(context: Context, report: PeriodReport): Child {
  const other = context.period.key === 'facit' ? null : compared(context, report);
  if (!other) return null;
  const { range, report: before } = other;
  const steps = profitBridge(report, before);
  const open = (key: BridgeKey) => {
    const step = steps.find((s) => s.key === key)!;
    const now = amountParts(key, sourceOf(report, context.data));
    const then = amountParts(key, sourceOf(before, other.data));
    showBreakdown({
      title: step.label, meaning: 'Beløbet i de to perioder og forskellens virkning på fortjenesten.',
      rows: [{ label: rangeText(range), value: then.total.value }, { label: rangeText(report), value: now.total.value },
        { label: 'Virkning på fortjenesten', value: signedKr(step.effect), total: true }],
      parts: [{ ...now, title: `${now.title}, ${rangeText(report)}` }, { ...then, title: `${then.title}, ${rangeText(range)}` }],
    }, orderLink(context));
  };
  const end = (label: Range, own: PeriodReport) => ({ label: `${day(label.from)} – ${day(label.to)}`, ore: kpis(own).profit });
  const body = h('div', { class: 'bridge-holder' });
  // Broen ligger under første skærm og bygges, når nøgletallene er vist.
  void nextTask().then(() => body.replaceChildren(
    bridgeChart({ start: end(range, before), end: end(report, report), steps, action: 'Se posterne bag', onSelect: open })));
  return h('section', { class: 'card bridge-card', 'data-test': 'profit-bridge' },
    h('div', {},
      h('h2', {}, 'Hvorfor ændrede fortjenesten sig?', report.simulated && [' ', simTag()]),
      h('p', { class: 'label' }, `Profit Bridge · ${rangeText(range)} → ${rangeText(report)}`)),
    body,
    h('p', { class: 'muted' }, 'Tryk på en årsag for posterne ned til ordrerne. Trinene summerer til forskellen, til øre.'));
}

/** Samme dage året før til den stiplede linje. Udelades, når året før ikke dækker hele perioden. */
function lastYearSeries(context: Context, range: Range): { label: string; values: () => number[] } | undefined {
  const before = { from: yearBefore(range.from), to: yearBefore(range.to) };
  const { current, lastYear } = context.file.covered;
  if (![current, lastYear].some((c) => before.from >= c.from && before.to <= c.to)) return undefined;
  // Regnes først, når grafen tegnes, så nøgletallene ikke venter på det.
  let values: number[] | null = null;
  return {
    label: `Samme dage ${before.to.slice(0, 4)}`,
    values: () => (values ??= graphSeries((r) => context.covered(r)!.report, before).map((d) => d.profit)),
  };
}

/** Regnestykket bag fortjenesten i en periode, ned til ordrerne. */
function profitBreakdown(context: Context, range: Range): Breakdown {
  const report = context.report(range);
  const k = kpis(report);
  const line = (label: string, ore: number, total = false) => ({ label, ore, value: formatKr(ore), total });
  return {
    title: `Fortjeneste ${rangeText(range)}`,
    meaning: 'Salg uden moms minus alle udgifter og minus salg uden kendt omkostning.',
    rows: [line('Salg uden moms', k.sales), line('Udgifter i alt', 0 - k.expenses),
      ...(k.excluded ? [line('Salg, der ikke er regnet med', 0 - k.excluded)] : []), line('Reel fortjeneste', k.profit, true)],
    parts: [amountParts('profit', sourceOf(report, context.data))],
    link: { href: link('/ordrer', context.query), text: 'Se ordrerne' },
  };
}

/** Vandfaldets tal som knapper: hver søjle kan efterregnes ned til ordrerne. */
function stepFigures(context: Context, report: PeriodReport): HTMLElement {
  const keys: Record<string, AmountKey> = {
    start: 'sales', goods: 'cogs', shipping: 'shipping', fees: 'fees', ads: 'ads', fixed: 'fixed', excluded: 'heldOut', profit: 'profit',
  };
  return folded('step-figures', 'Regn en søjle efter', false, () =>
    h('ul', {}, periodWaterfall(report).map((step) => h('li', {}, h('span', {}, step.label),
      figureButton(formatKr(step.amount), step.label.toLowerCase(), () => showBreakdown({
        title: step.label, meaning: `Posterne bag tallet, ${rangeText(report)}.`,
        rows: [{ label: step.label, value: formatKr(step.amount), total: true }],
        parts: [amountParts(keys[step.key]!, sourceOf(report, context.data))],
      }, orderLink(context)))))));
}

const FIGURE_NAMES: Record<ChannelFigure, string> = {
  spend: 'annoncer', sales: 'salg uden moms', profit: 'fortjeneste efter annoncer', perKrone: 'fortjeneste pr. annoncekrone', roas: 'salg pr. annoncekrone',
};

/** Kanalerne i kort form. Koblingen mellem ordre og kanal er opdigtet. */
function channelCard(context: Context, report: PeriodReport): Child {
  const { rows, none } = channelRows(report, context.data.adSpend, context.file.attribution);
  const figure = (row: ChannelRow, key: ChannelFigure, shown: string) => figureButton(shown, `${FIGURE_NAMES[key]}, ${row.label}`,
    () => showBreakdown(channelBreakdown(row, key), orderLink(context)));
  return h('section', { class: 'card channels-card', 'data-test': 'overview-channels' },
    h('h2', {}, 'Kanaler', report.simulated && [' ', simTag()]),
    h('p', { class: 'muted' }, `${rangeText(report)}. En kortere periode kan vise et andet billede.`),
    dataTable('channel-short', ['Kanal', 'Annoncer', 'Salg uden moms', 'Fortjeneste efter annoncer', 'Pr. annoncekrone'],
      [...rows, none].map((row) => ({
        head: row.label,
        cells: [figure(row, 'spend', formatKr(row.spend)), figure(row, 'sales', formatKr(row.sales)),
          h('span', { class: tone(row.profit).trim() }, figure(row, 'profit', formatKr(row.profit))),
          row.perKrone === null ? '–' : figure(row, 'perKrone', perKroneText(row.perKrone))],
      }))),
    h('p', { class: 'muted' }, tag('Eksempel', 'tag-demo'), ' Koblingen mellem ordre og kanal er opdigtet. Faste udgifter er ikke med.'),
    h('p', {}, h('a', { class: 'more-link', href: link('/kanaler', context.query) }, 'Se alle kanaler og sporing')));
}

/** Det enkle niveaus ene forklaring: hvad flyttede fortjenesten siden perioden før? */
function explanationCard(context: Context, report: PeriodReport): HTMLElement {
  const found = compared(context, report);
  const [previous, before] = [found?.range ?? null, found?.report ?? null];
  return h('section', { class: 'card explanation', 'data-test': 'simple-explanation' },
    h('h2', {}, 'Hvad skete der?'),
    before
      ? [h('p', { class: 'lead-text' }, changeSentence(report, before, `perioden ${rangeText(previous!)}`)),
        h('ul', { class: 'bridge' }, profitBridge(report, before).map((step) => h('li', {}, h('span', {}, step.label),
          h('span', { class: `amount ${step.effect > 0 ? 'gain' : 'loss'}` }, signedKr(step.effect))))),
        h('p', {}, h('button', {
          type: 'button', class: 'link',
          onclick: () => showBreakdown(profitBreakdown(context, report), orderLink(context)),
        }, 'Se regnestykket ned til ordrerne'))]
      : h('p', {}, 'Data dækker ikke både perioden og en forrige periode, så der er intet at sammenligne med.'));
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
function adsCard(report: PeriodReport, query: URLSearchParams): Child {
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
    explainLink('annoncer', () => explainAds(report)),
    h('a', { class: 'more-link', href: link('/annoncer', query) }, 'Se annoncerne pr. kanal'));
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
  const items: [Mark, Child, string][] = [];
  if (losses > 0) {
    const lost = lossOrders(report).reduce((a, o) => a + o.totals.after, 0);
    items.push(['loss', [plural(losses, 'ordre gav tab', 'ordrer gav tab'), h('small', {}, `Tilsammen ${formatKr(lost)} Se hvorfor.`)], link('/tab', query)]);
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
  const alerts = warnings(report, warningRules.read()).map((w): [Mark, Child, string] =>
    ['bell', [h('strong', {}, 'Advarsel: '), w.text, h('small', {}, `Dato: ${day(w.date)}`)], link(w.path, query)]);
  const all = [...alerts, ...items];
  if (all.length === 0) return null;
  return h('section', { class: 'card attention-card' },
    h('h2', {}, 'Kræver din opmærksomhed'),
    h('ul', { class: 'attention' }, all.map(([mark, text, href]) =>
      h('li', {}, h('a', { href }, h('span', { class: `attention-mark ${mark}`, 'aria-hidden': 'true' }), h('span', {}, text))))));
}

type Mark = 'loss' | 'cost' | 'ads' | 'bell';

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

  // Bygges altid: periodens resultat læses herfra, også når afsnittet er lukket.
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
