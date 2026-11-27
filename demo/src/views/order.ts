/** Ordredetaljen er en afregning fra "Kunden betalte" ned til "Tilbage efter annoncer". */
import {
  formatKr, formatTenths, marginTenths, parseKr, sumTotals, type CostKey, type OrderResult, type Source,
} from '@reel/engine';
import { h, type Child } from '../dom.ts';
import { link, readScenario, setScenario } from '../state.ts';
import { dayYear, empty, marked, missingTags, money, result, type Context } from '../ui.ts';

const COST_LABEL: Record<CostKey, string> = {
  shipping: 'Butikkens fragtomkostning', paymentFee: 'Betalingsgebyr', packaging: 'Emballage', pickPack: 'Pluk/pak',
};

/** `current` genberegner data, så scenariet slår igennem uden at tegne indtastningsfeltet om. */
export function orderDetail(number: string, context: Context, current: () => Context, refreshBanner: () => void): Child {
  const found = context.computed.orders.find((o) => String(o.order.number) === number);
  if (!found) {
    return empty('Ordren findes ikke', `Der er ingen ordre med nummer ${number} i demobutikken.`,
      h('a', { class: 'button primary', href: link('/ordrer', context.query) }, 'Se alle ordrer'));
  }
  const { order } = found;
  const body = h('div', {});
  const draw = () => {
    const next = current().computed.orders.find((o) => o.order.id === order.id)!;
    body.replaceChildren(...[statement(next), allocation(next), timeline(next)].filter((n): n is HTMLElement => !!n));
  };
  draw();

  return [
    h('p', {}, h('a', { href: link('/ordrer', context.query) }, 'Tilbage til ordrer')),
    h('div', { class: 'heading' }, h('h1', {}, `Ordre #${order.number}`), h('p', { class: 'muted' }, dayYear(order.date))),
    found.missing.length > 0 && h('p', { class: 'notice' },
      h('strong', {}, 'Ufuldstændigt. '), missingTags(found.missing),
      ' Omsætningen fra salg med manglende omkostninger er ikke regnet med som fortjeneste.'),
    scenarioForm(order.id, () => { draw(); refreshBanner(); }),
    body,
  ];
}

function scenarioForm(orderId: string, changed: () => void): Child {
  const stored = readScenario()[orderId];
  const hint = h('p', { class: 'muted', id: 'scenario-hint', 'aria-live': 'polite' },
    'Skriv et beløb ekskl. moms, fx 59. Kun din egen browser husker det.');
  const input = h('input', {
    id: 'shipping', inputmode: 'decimal', autocomplete: 'off', 'aria-describedby': 'scenario-hint',
    value: stored === undefined ? '' : formatKr(stored).replace(' kr.', ''),
    oninput: () => {
      const ore = parseKr(input.value);
      const invalid = input.value.trim() !== '' && ore === null;
      input.setAttribute('aria-invalid', String(invalid));
      hint.textContent = invalid
        ? 'Skriv et beløb på 0 kr. eller mere, fx 59 eller 59,50.'
        : 'Skriv et beløb ekskl. moms, fx 59. Kun din egen browser husker det.';
      if (invalid) return;
      setScenario(orderId, ore);
      reset.disabled = ore === null;
      changed();
    },
  });
  const reset = h('button', {
    type: 'button', class: 'button', disabled: stored === undefined,
    onclick: () => {
      input.value = '';
      input.setAttribute('aria-invalid', 'false');
      setScenario(orderId, null);
      reset.disabled = true;
      changed();
    },
  }, 'Nulstil');
  return h('form', { class: 'scenario', onsubmit: (event: Event) => event.preventDefault() },
    h('label', { for: 'shipping' }, 'Prøv en anden fragtomkostning'),
    h('div', {}, input, h('span', {}, 'kr.'), reset),
    hint);
}

function statement(found: OrderResult): HTMLElement {
  const { order, events } = found;
  const totals = sumTotals(events.map((e) => e.totals));
  const sale = events[0]!.totals;
  const refunds = events.slice(1);
  const sim = order.costs.shipping.source === 'Simuleret';
  const returned = refunds.reduce((a, e) => a - e.totals.cogs, 0);
  const refundNet = refunds.reduce((a, e) => a - e.totals.net, 0);

  const row = (label: string, value: Child, source: Source | 'Beregnet' | string, kind = '') =>
    h('tr', { class: kind }, h('th', { scope: 'row' }, label, h('small', {}, `Kilde: ${source}`)), h('td', {}, value));
  const missing = () => h('span', { class: 'tag tag-missing' }, 'Mangler');
  const minus = (ore: number) => money(0 - ore);

  const goods = order.lines.flatMap((line) => [
    row(`${line.quantity > 1 ? `${line.quantity} × ` : ''}${line.title}${line.discountGross ? ', listepris' : ''}`,
      money(line.listGross), order.source, 'part'),
    line.discountGross > 0 && row(`Rabat, ${line.title}`, minus(line.discountGross), order.source, 'part'),
  ]);
  const charge = order.shippingCharge;

  return h('section', {},
    h('h2', {}, 'Afregning'),
    h('table', { class: 'statement' }, h('tbody', {},
      goods,
      row('Kundebetalt fragt',
        charge.status === 'charged' ? money(charge.gross)
          : charge.status === 'free' ? h('span', {}, money(0), h('small', {}, 'Bekræftet gratis')) : missing(),
        order.source, 'part'),
      row('Kunden betalte', money(sale.paidGross), 'Beregnet · inkl. moms efter rabat', 'sum'),
      row('Moms', minus(sale.vat), 'Beregnet · 25 %'),
      refunds.length > 0 && row('Refunderet ekskl. moms', minus(refundNet), `${order.source} · se tidslinjen`),
      row('Nettoomsætning', money(totals.net), 'Beregnet', 'sum'),
      totals.heldOut > 0 && row('Salg med manglende omkostning, ikke regnet med', minus(totals.heldOut), 'Beregnet'),
      order.lines.map((line) => row(`Kostpris, ${line.title}`,
        line.unitCost.ore === null ? missing() : minus(line.unitCost.ore * line.quantity), line.unitCost.source)),
      returned > 0 && row('Kostpris tilbageført (retur på lager)', money(returned), 'Beregnet'),
      (Object.keys(COST_LABEL) as CostKey[]).map((key) => {
        const cost = order.costs[key];
        const simulated = cost.source === 'Simuleret';
        return row(COST_LABEL[key], cost.ore === null ? missing() : marked(minus(cost.ore), simulated),
          cost.source, simulated ? 'simulated' : '');
      }),
      row('Bidrag før annoncer', marked(result(totals.before), sim), 'Beregnet', 'sum'),
      row('Annonceudgift, fordelt', minus(totals.ads), 'Demodata · dagens udgift fordelt efter nettoomsætning'),
      h('tr', { class: 'sum total' },
        h('th', { scope: 'row' }, 'Tilbage efter annoncer', h('small', {}, 'Kilde: Beregnet')),
        h('td', { 'data-test': 'order-result' }, marked(result(totals.after), sim),
          h('small', {}, marked(`Margin ${formatTenths(marginTenths(totals.after, totals.net))}`, sim)),
          found.missing.length > 0 && h('small', {}, 'Ufuldstændigt tal'))))));
}

function allocation(found: OrderResult): HTMLElement | null {
  if (found.order.lines.length < 2) return null;
  const lines = found.events[0]!.lines;
  const sim = found.order.costs.shipping.source === 'Simuleret';
  const columns = [
    ['Fragtindtægt', 'shippingIncome'], ['Omk.-pulje', 'pool'], ['Annoncer', 'ads'], ['Netto', 'net'],
    ['Bidrag før', 'before'], ['Efter annoncer', 'after'],
  ] as const;
  const affected = new Set(['pool', 'before', 'after']);
  const cells = (values: Record<(typeof columns)[number][1], number>) => columns.map(([label, key]) => {
    const value = key === 'before' || key === 'after' ? result(values[key]) : money(values[key]);
    return h('td', { 'data-label': label }, marked(value, sim && affected.has(key)));
  });
  const total = Object.fromEntries(columns.map(([, key]) => [key, lines.reduce((a, l) => a + l[key], 0)])) as
    Record<(typeof columns)[number][1], number>;

  return h('section', {},
    h('h2', {}, 'Fordeling på varer'),
    h('p', { class: 'muted' },
      'Fragtindtægt, omkostningspulje og annoncer fordeles hver for sig efter varens salg ekskl. moms, og overskydende øre går til den største brøkdel.',
      found.events.length > 1 ? ' Tabellen viser salget før refusion.' : ''),
    h('table', { class: 'list allocation' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Vare'), columns.map(([label]) => h('th', { scope: 'col' }, label)))),
      h('tbody', {}, lines.map((line) => h('tr', {}, h('th', { scope: 'row' }, line.title), cells(line)))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Sum'), cells(total)))));
}

function timeline(found: OrderResult): HTMLElement | null {
  if (found.events.length < 2) return null;
  const sim = found.order.costs.shipping.source === 'Simuleret';
  const title = new Map(found.order.lines.map((l) => [l.id, l.title]));
  return h('section', {},
    h('h2', {}, 'Forløb'),
    h('ol', { class: 'timeline' }, found.events.map((event) => h('li', {},
      h('div', {}, h('strong', {}, dayYear(event.date)), ' ', event.kind === 'sale' ? 'Salg' : 'Refusion'),
      event.refund && h('ul', {}, event.refund.items.map((item) => h('li', {},
        `${item.lineId ? title.get(item.lineId) : 'Hele ordren'}: ${formatKr(item.amountGross)} inkl. moms. ${item.note}.`,
        item.restockedQuantity > 0 ? ' Kostpris tilbageført.' : ' Kostpris ikke tilbageført.'))),
      h('p', {}, event.kind === 'sale' ? 'Bidrag efter annoncer: ' : 'Ændring i bidrag: ',
        marked(result(event.totals.after), sim && event.kind === 'sale'))))),
    h('p', {}, 'Hver post tæller i den periode, hvor den er dateret.'));
}
