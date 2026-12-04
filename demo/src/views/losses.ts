/** "Tab-analyse": hvorfor ordrer gav tab, samlet pr. årsag, med et konkret forslag til hver. */
import { formatKr, type PeriodOrder, type PeriodReport } from '@reel/engine';
import { countParts } from '@reel/screens';
import { showBreakdown, tile } from '@reel/screens/dom';
import { CAUSE_LABEL, lossGroups, otherReasons, suggestion, typicalCostShare, type LossGroup } from '../analysis.ts';
import { h, type Child } from '../dom.ts';
import { explained, explainLosses, explainOrder, showExplanation } from '../explain.ts';
import { lossOrders } from '../model.ts';
import { link } from '../state.ts';
import { answer, day, empty, invalidPeriod, money, orderLink, plural, rangeText, result, tag, type Context } from '../ui.ts';
import { minimumCard } from './overview.ts';

export function losses(context: Context): Child {
  const { period, query } = context;
  const title = h('h1', {}, 'Tab-analyse');
  if (!period.range) return [title, invalidPeriod()];
  const report = context.report(period.range);
  if (report.orders.length === 0) {
    return [title, empty('Ingen ordrer i perioden', 'Vælg en anden periode i toppen.')];
  }
  const found = lossGroups(report);
  return [
    title,
    found.count === 0
      ? answer('Ingen ordrer gav tab i perioden', rangeText(report))
      : answer([`${plural(found.count, 'ordre gav tab', 'ordrer gav tab')} på `,
        explained(h('span', { class: 'loss amount', 'data-test': 'loss-total' }, formatKr(found.total)),
          'samlet tab', () => explainLosses(report))],
      `${rangeText(report)}. Hver ordre står ét sted: ved den post, der trak mest ned.`),
    found.count > 0 && stats(context, report, found.count, found.total),
    h('div', { class: 'groups' },
      found.groups.map((group, i) => card(group, report, query, i === 0)),
      found.unknown.length > 0 && unknownCard(found.unknown, report, query)),
    contributing(context, report),
    h('div', { class: 'insights' }, minimumCard(report)),
    found.count > 0 && h('p', {}, h('a', { href: `#/ordrer?${new URLSearchParams({ ...Object.fromEntries(query), vis: 'tab', sortering: 'fortjeneste', retning: 'op' })}` },
      'Se alle tabsordrer i listen')),
  ];
}

/** Antal, samlet tab og det største tab. Hvert tal kan åbnes ned til ordren. */
function stats(context: Context, report: PeriodReport, count: number, total: number): HTMLElement {
  const orders = lossOrders(report);
  const worst = [...orders].sort((a, b) => a.totals.after - b.totals.after)[0]!;
  const open = () => showExplanation(explainLosses(report));
  return h('dl', { class: 'tiles three', 'data-test': 'loss-stats' },
    tile({ label: 'Ordrer med tab', value: String(count), name: 'loss-count', change: note(`af ${report.orders.filter((o) => o.hasSale).length} ordrer`),
      open: () => showBreakdown({ title: 'Ordrer med tab', meaning: 'Ordrer, hvor udgifterne var større end salget.', rows: [],
        parts: [countParts('Ordrer med tab', orders)] }, orderLink(context)) }),
    tile({ label: 'Samlet tab', value: formatKr(0 - total), name: 'loss-sum', tone: 'loss', change: note('før faste udgifter'), open }),
    tile({ label: 'Største tab', value: formatKr(worst.totals.after), name: 'loss-worst', tone: 'loss',
      change: h('p', {}, h('a', { class: 'more-link', href: link(`/ordre/${worst.result.order.number}`, context.query) }, `Åbn ordre #${worst.result.order.number}`)),
      open: () => showExplanation(explainOrder(worst.result)) }));
}

const note = (text: string) => h('p', { class: 'muted' }, text);

/** Rabat og høj kostpris på tabsordrerne. En ordre kan stå begge steder; grupperne ovenfor ændres ikke. */
function contributing(context: Context, report: PeriodReport): Child {
  const typical = typicalCostShare(context.computed.orders);
  const found = lossOrders(report).map((order) => ({ order, causes: otherReasons(order.result, typical).map((r) => r.cause) }));
  const kinds = ([['rabat', 'Rabat', 'Rabatten var mindst halvt så stor som tabet.'],
    ['kostpris', 'Høj kostpris', 'Varekøbet fyldte klart mere af prisen end normalt.']] as const)
    .map(([cause, label, text]) => ({ cause, label, text, orders: found.filter((f) => f.causes.includes(cause)).map((f) => f.order) }))
    .filter((k) => k.orders.length > 0);
  if (kinds.length === 0) return null;
  return h('section', { class: 'also', 'data-test': 'contributing' },
    h('h2', {}, 'Spiller også ind'),
    h('div', { class: 'groups' }, kinds.map((k) => h('div', { class: 'card group-card', 'data-also': k.cause },
      h('div', { class: 'group-head' }, h('h3', {}, k.label), h('p', { class: 'muted' }, plural(k.orders.length, 'ordre', 'ordrer'))),
      h('p', { class: 'advice' }, k.text, ' Åbn ordren for tallene.'),
      orderList(k.orders, context.query, true)))));
}

function orderList(orders: PeriodOrder[], query: URLSearchParams, loss: boolean): HTMLElement {
  return h('details', { class: 'orders-in-group' },
    h('summary', {}, orders.length === 1 ? 'Se ordren' : `Se de ${orders.length} ordrer`),
    h('ul', {}, orders.map((o) => h('li', {},
      h('a', { href: link(`/ordre/${o.result.order.number}`, query) },
        h('span', {}, `#${o.result.order.number} · ${day(o.result.order.date)} · ${o.result.order.lines.map((l) => l.title).join(', ')}`),
        loss ? result(o.totals.after) : money(o.totals.heldOut))))));
}

function card(group: LossGroup, report: PeriodReport, query: URLSearchParams, first: boolean): HTMLElement {
  return h('section', { class: 'card group-card', 'data-group': group.cause, 'data-tour': first ? 'tab' : undefined },
    h('div', { class: 'group-head' },
      h('h2', {}, CAUSE_LABEL[group.cause]),
      h('p', { class: 'group-loss' }, h('span', { class: 'group-loss-label' }, 'Tabt '),
        explained(h('span', { class: 'amount loss', 'data-test': 'group-loss' }, formatKr(group.loss)),
          `tab fra ${CAUSE_LABEL[group.cause]}`, () => explainLosses(report, group)))),
    h('p', { class: 'muted' }, h('span', { 'data-test': 'group-count' }, plural(group.orders.length, 'ordre', 'ordrer')), ` · ${group.share} % af tabet`),
    h('div', { class: 'share-bar', 'aria-hidden': 'true' }, h('span', { style: `width: ${group.share}%` })),
    h('p', { class: 'advice' }, tag('Forslag', 'tag-advice'), ' ', suggestion(group, report),
      group.cause === 'refusion' && [' ', h('a', { href: link('/produkter', query) }, 'Se produkterne')]),
    orderList(group.orders, query, true));
}

function unknownCard(orders: PeriodOrder[], report: PeriodReport, query: URLSearchParams): HTMLElement {
  const onlyCost = report.ordersMissingOther === 0;
  const first = `${link(`/ordre/${orders[0]!.result.order.number}`, query)}${query.has('periode') ? '&' : '?'}tilfoej=kostpris`;
  return h('section', { class: 'card group-card unknown', 'data-group': 'mangler' },
    h('div', { class: 'group-head' }, h('h2', {}, 'Manglende data'), tag('Ikke talt med i tabet', 'tag-missing')),
    h('p', { class: 'muted' }, `${plural(orders.length, 'ordre kan', 'ordrer kan')} ikke vurderes. `,
      `${formatKr(report.totals.heldOut)} omsætning ekskl. moms er ikke regnet med.`),
    h('p', { class: 'advice' }, tag('Forslag', 'tag-advice'), ' ',
      onlyCost ? 'Tilføj den manglende kostpris, så ordren kan vurderes. ' : 'Udfyld de manglende beløb under Omkostninger eller på ordren. ',
      h('a', { href: onlyCost ? first : '#/indstillinger' }, onlyCost ? 'Tilføj kostpris' : 'Se omkostningsreglerne')),
    orderList(orders, query, false));
}
