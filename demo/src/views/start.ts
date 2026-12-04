/**
 * Forsiden i Studio-designet: løftet, periodens salg delt i tråde, kampagnen mod sidste år, hvor
 * forskellen blev af, og én ordre vævet. Alle tal regnes af motoren; intet loves, som ikke findes.
 */
import { formatKr, formatTenths, isEstimate, sumTotals, type Known } from '@reel/engine';
import {
  campaignFlow, CAMPAIGN_NAMES, gapSentence, rangeText as dates, signedKr, sourceOf, amountParts, profitAnswer,
  type AmountKey, type BridgeKey,
} from '@reel/screens';
import { showBreakdown } from '@reel/screens/dom';
import { pilot } from '../pilot/state.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { explained, explainKpi } from '../explain.ts';
import { change, graphSeries, kpis } from '../model.ts';
import { bridgeFigure, flowFigure, motionButton, weaveFigure, yearChart, type ThreadColour } from '../studio/threads.ts';
import { bigMoney, day, orderLink, rangeText, type Context } from '../ui.ts';
import { campaignOf, examined } from './campaign.ts';
import { both, currentOrder, STEP_AMOUNT } from './comparisonPage.ts';

/** Ordren, forsiden væver: den samme som i regneeksemplet. */
const ORDER = 1042;

export function start(context: Context, startTour: () => void): Child {
  return h('div', { class: 'start s-front' },
    hero(context),
    campaignSections(context),
    orderSection(context),
    h('section', { class: 's-next' },
      h('div', {}, h('p', { class: 's-kicker' }, 'Fjordlin · Demobutik'), h('h2', {}, 'Følg tråden ind i regnskabet.')),
      h('div', {},
        h('p', {}, 'Se, hvad butikken tjente. Skift periode, undersøg en vare, og hent din egen kopi af rapporten.'),
        h('p', { class: 's-actions' },
          h('a', { class: 'button primary large', href: '#/' }, 'Se demoen'),
          h('a', { class: 'button large', href: '#/start' }, 'Kom i gang'),
          h('button', { type: 'button', class: 'button large', onclick: startTour }, 'Vis rundtur')))),
    h('div', { class: 's-foot' },
      h('p', {}, h('strong', {}, 'OviaMetric'), ' · Udviklet af OviaSpecs · OviaMetric er et arbejdsnavn.'),
      h('p', {}, 'Tallene stammer fra en opdigtet butik. De nævnte datakilder illustrerer produktet, og ikke alle forbindelser er bygget. Navne tilhører deres ejere og er ikke udtryk for et samarbejde.'),
      h('p', { class: 'coming' }, 'På vej: MobilePay, Klarna, Shipmondo, e-conomic og drift i EU ',
        h('a', { href: '#/forbindelser' }, 'Se forbindelser →')),
      h('p', {}, 'Shopify-appen har overblik, ordrer og produkter, men er ikke prøvet i en rigtig butik. ',
        h('a', { href: '#/vision' }, 'Se visionen: i dag, næste 3 måneder og senere →')),
      h('p', {}, 'Demoen kræver intet login og sender ingen data nogen steder.')));
}

/** Løftet, svaret for de seneste 30 dage og de samme penge som tråde. */
function hero(context: Context): HTMLElement {
  const report = context.report(DATA_RANGE);
  const t = report.totals;
  const { profit, excluded, expenses } = kpis(report);
  const part = (label: string, ore: number) => ore !== 0 && h('li', {}, h('span', {}, label), h('span', { class: 'amount' }, formatKr(ore)));
  const sheet = (title: string, key: AmountKey, ore: number) => () => showBreakdown({
    title, meaning: `Posterne bag tallet, ${rangeText(DATA_RANGE)}.`,
    rows: [{ label: title, value: formatKr(ore), total: true }],
    parts: [amountParts(key, sourceOf(report, context.data))],
  }, orderLink(context));
  const post = (key: ThreadColour & AmountKey, label: string, ore: number, note: string) =>
    ({ key, label, ore, note, open: sheet(label, key, ore) });
  const { figure, unit } = flowFigure({
    total: t.net,
    posts: [
      post('cogs', 'Varekøb', t.cogs, 'kostpriser'),
      post('shipping', 'Fragt', t.shipping, 'butikkens fragt'),
      post('fees', 'Gebyr og pak', t.paymentFee + t.packaging + t.pickPack, 'betaling, pakning'),
      post('ads', 'Annoncer', report.adsTotal, 'Meta og Google'),
      post('fixed', 'Faste', report.fixed, 'abonnementer'),
      post('heldOut', 'Ikke med', excluded, 'kostpris mangler'),
    ],
    profit: { ore: profit, label: `Fortjeneste ${rangeText(DATA_RANGE)}`, open: () => showBreakdown(explainKpi('profit', report), orderLink(context)) },
    label: `Omsætning (ekskl. moms) ${formatKr(t.net)} delt i varekøb ${formatKr(t.cogs)}, fragt ${formatKr(t.shipping)}, gebyrer og pakning ${formatKr(t.paymentFee + t.packaging + t.pickPack)}, annoncer ${formatKr(report.adsTotal)}, faste udgifter ${formatKr(report.fixed)}, ikke regnet med ${formatKr(excluded)} og fortjeneste ${formatKr(profit)}.`,
  });
  return h('section', { class: 's-hero', 'aria-labelledby': 's-title' },
    h('div', { class: 's-hero-head' },
      h('h1', { id: 's-title' }, 'Se, hvad din webshop tjener, og hvorfor det ændrer sig.'),
      h('div', { class: 's-lead' },
        h('p', {}, 'Til danske Shopify-ejere. Sammenlign med sidste måned og sidste år, se hvilke tal der er sikre, og hvad du bør undersøge.'),
        h('p', { class: 'muted' }, 'Start med din seneste kampagne: gav den mere fortjeneste end sidste år, og hvor blev forskellen af?'),
        h('p', { class: 's-actions' },
          h('a', { class: 'button primary', href: '#/start', 'data-test': 'kom-i-gang-forside' }, pilot().onboarding === 'i-gang' ? 'Fortsæt opsætningen' : 'Kom i gang'),
          h('a', { class: 'button', href: '#/kampagne' }, 'Undersøg en kampagne')))),
    h('div', { class: 's-answer-row' },
      h('p', { class: 'compare-line', 'data-answer': true },
        h('span', { class: 'side-before' }, 'Kunderne betalte: ',
          explained(bigMoney(t.paidGross), 'Kunderne betalte', () => explainKpi('sales', report))), ' ',
        h('span', { class: 'side-after' }, 'Reelt tilbage: ',
          explained(bigMoney(profit, false), 'Reelt tilbage', () => explainKpi('profit', report)))),
      h('p', { class: 'muted' }, `Demobutikken Fjordlin, ${rangeText(DATA_RANGE)}. Fiktive data. `,
        t.refundGross > 0 ? `Betalingen er inkl. moms og før ${formatKr(t.refundGross)} i refusion.` : 'Betalingen er inkl. moms.'),
      h('details', { class: 'where' },
        h('summary', {}, 'Hvor blev resten af?'),
        h('ul', {},
          part('Refunderet til kunder', t.refundGross),
          part('Moms', t.vat),
          part('Udgifter i alt, inkl. annoncer og faste udgifter', expenses),
          part('Salg uden kostpris, ikke regnet med', excluded)),
        report.estimatedCosts > 0 && h('p', { class: 'muted' },
          `Heraf er ${formatKr(report.estimatedCosts)} af udgifterne skøn efter demoens opdigtede satser.`))),
    figure,
    h('div', { class: 's-figure-note' },
      h('p', {}, `Hver hel tråd er ${formatKr(unit)} Tryk på en post for at se ordrerne bag.`),
      motionButton()));
}

/** Kampagnen mod sidste år og trådene bag forskellen. Udelades, hvis ingen periode kan undersøges. */
function campaignSections(context: Context): Child {
  const optakt = campaignOf(context, 'optakt');
  const found = optakt.ready ? optakt : campaignOf(context, 'sidste-aar');
  const seen = examined(context, found);
  if (!seen) return null;
  const { a, b, result } = seen;
  const [now, before] = [a.found!.report, b.found!.report];
  const series = (side: typeof a) => {
    let sum = 0;
    const days = graphSeries((r) => context.covered(r)!.report, side.range);
    return {
      year: side.range.to.slice(0, 4), days: days.map((d) => day(d.date)),
      values: days.map((d) => (sum += d.profit)),
    };
  };
  const measure = (label: string, kind: string, x: number, y: number) => {
    const share = change(x, y);
    return h('div', { class: kind }, h('dt', {}, label), h('dd', {}, signedKr(x - y)),
      h('dd', { class: 's-pct' }, share === null ? 'intet at sammenligne med' : `${share > 0 ? '+' : ''}${formatTenths(share)}`));
  };
  const sentence = gapSentence(result);
  const open = (key: BridgeKey) => showBreakdown(
    both(label(key), key, a, b, STEP_AMOUNT[key], ['I år', 'Sidste år']), currentOrder(context));
  const label = (key: BridgeKey) => (key === 'sales' ? (result.sales.change > 0 ? 'Mersalg' : 'Mindre salg')
    : result.costs.find((s) => s.key === key)!.label);
  const flow = campaignFlow(result);
  const moved = result.contribution.change;
  return [
    h('section', { class: 's-years', 'data-test': 'front-campaign', 'aria-labelledby': 's-years-title' },
      h('div', { class: 's-years-head' },
        h('h2', { id: 's-years-title' }, result.sales.change > 0 ? 'Mere salg end sidste år. Tjente du også mere?' : 'Salget mod sidste år. Hvad tjente du?'),
        h('p', {}, `${profitAnswer(result)} ${sentence.happened}`)),
      h('dl', { class: 's-readout' },
        h('div', { class: 's-period' }, h('dt', {}, CAMPAIGN_NAMES[found.key]), h('dd', {}, `${dates(a.range)} mod ${dates(b.range)}`)),
        measure('Omsætning (ekskl. moms)', '', result.sales.now, result.sales.before),
        // Annoncer er en udgift; fortjenestens farve følger fortegnet.
        measure('Annoncer', 'cost', now.adsTotal, before.adsTotal),
        measure('Fortjeneste', result.profit.change < 0 ? 'loss' : 'gain', result.profit.now, result.profit.before)),
      yearChart({ now: series(a), before: series(b) }),
      h('p', { class: 's-pad s-actions' }, h('a', { class: 'button primary', href: '#/kampagne' }, 'Vælg selv en periode'))),
    flow && h('section', { class: 's-why s-dark', 'aria-labelledby': 's-why-title' },
      h('div', { class: 's-why-text' },
        h('h2', { id: 's-why-title' }, moved === 0 ? 'Hvor blev mersalget af?'
          : `Hvorfor blev dækningsbidraget ${formatKr(Math.abs(moved)).replace(' ', '\u00a0')} ${moved > 0 ? 'større' : 'mindre'}?`),
        h('p', {}, `${sentence.happened} Trådene viser, hvilke poster forskellen gik til.`),
        h('p', { class: 's-small' }, `Faste udgifter er ikke med i dækningsbidraget: ${formatKr(result.fixed.now)} i år og ${formatKr(result.fixed.before)} sidste år.`),
        h('p', {}, h('a', { class: 'button', href: '#/kampagne?trin=3&k=' + found.key + '&vis=forskel' }, 'Se posterne ned til ordrerne'))),
      bridgeFigure({
        flow,
        label: `Fra ${formatKr(result.contribution.before)} i dækningsbidrag sidste år til ${formatKr(result.contribution.now)} i år: ${
          [...flow.joins.map((j) => `${label(j.key)} ${signedKr(j.ore)}`), ...flow.leaves.map((l) => `${label(l.key)} ${signedKr(-l.ore)}`)].join(', ')}.`,
        start: { label: 'Sidste år', value: formatKr(result.contribution.before), detail: dates(b.range) },
        end: { label: 'I år', value: formatKr(result.contribution.now), detail: dates(a.range) },
        text: (key, ore, joins) => ({
          label: label(key), value: signedKr(joins ? ore : -ore),
          detail: `${formatKr(STEP_AMOUNT[key](now))} mod ${formatKr(STEP_AMOUNT[key](before))}`,
        }),
        open,
      })),
  ];
}

/** Én ordre, linje for linje: hvad der kommer fra data, hvad der er skøn, og hvad der er fordelt. */
function orderSection(context: Context): Child {
  const found = context.computed.orders.find((o) => o.order.number === ORDER);
  if (!found || found.missing.length) return null;
  const t = sumTotals(found.events.map((e) => e.totals));
  const { order } = found;
  if (t.after <= 0) return null;
  const mark = (...values: Known[]) => (values.some(isEstimate) ? 'skøn' : 'demodata');
  const rows = [
    { key: 'cogs' as const, label: 'Varekøb', ore: t.cogs, source: 'Kostpris pr. vare', mark: mark(...order.lines.map((l) => l.unitCost)) },
    { key: 'ads' as const, label: 'Annoncer', ore: t.ads, source: 'Dagens annoncer efter salg', mark: 'fordelt' },
    { key: 'shipping' as const, label: 'Fragt', ore: t.shipping, source: 'Butikkens fragt', mark: mark(order.costs.shipping) },
    { key: 'fees' as const, label: 'Betalingsgebyr', ore: t.paymentFee, source: 'Betalingsmetoden', mark: mark(order.costs.paymentFee) },
    { key: 'fixed' as const, label: 'Emballage, pluk/pak', ore: t.packaging + t.pickPack, source: 'Pr. ordre', mark: mark(order.costs.packaging, order.costs.pickPack) },
    { key: 'profit' as const, label: 'Tilbage på ordren', ore: t.after, source: `Salg minus ${formatKr(t.net - t.after)}`, mark: 'beregnet' },
  ];
  const names = order.lines.map((l) => (l.quantity > 1 ? `${l.quantity} × ${l.title}` : l.title));
  return h('section', { class: 's-order', 'aria-labelledby': 's-order-title' },
    h('div', { class: 's-order-head' },
      h('h2', { id: 's-order-title' }, 'Hver ordre bliver til en linje, du kan læse.'),
      h('p', {}, `Her er ordre #${ORDER}. Du kan se, hvilke tal der kommer fra data, hvilke der er skøn, og hvilke der er fordelt.`)),
    weaveFigure({
      total: { key: 'sales', label: 'Omsætning (ekskl. moms)', ore: t.net, source: `Ordre #${ORDER}, ${day(order.date)}`, mark: 'demodata' },
      rows, name: names[0]!, extra: names.slice(1).join(', '),
      label: `Ordre ${ORDER}: salg ${formatKr(t.net)}, ${rows.map((r) => `${r.label.toLowerCase()} ${formatKr(r.ore)}`).join(', ')}.`,
    }),
    h('p', { class: 's-after' }, 'Det, der er tilbage på ordren, skal dække de faste udgifter og give fortjeneste. ',
      h('a', { href: orderLink(context)(ORDER) }, `Åbn ordre #${ORDER}`)));
}
