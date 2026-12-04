/** Ordredetaljen: svaret først, så en afregning i tre grupper ned til "Fortjeneste på ordren". */
import { feeOrigin, formatKr, isEstimate, marginTenths, parseKr, sumTotals, type Known, type Order, type OrderResult, type Ore } from '@reel/engine';
import { explainAdShare, explainCost, explainFee, explainVat, orderAdvice, type AdviceFacts, type Breakdown } from '@reel/screens';
import { figureButton, showBreakdown } from '@reel/screens/dom';
import { shipmentOf } from '../../data/carriers.ts';
import { methodOf } from '../../data/payments.ts';
import { breakEvenOrder, otherReasons, returnsByProduct, typicalCostShare, whyLoss } from '../analysis.ts';
import { assignCustomers } from '../../data/concept.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { basisText, percentText } from '../costs/fees.ts';
import { source } from '../source.ts';
import { waterfallChart } from '../charts.ts';
import { explainLink, explainOrder } from '../explain.ts';
import { h, type Child } from '../dom.ts';
import { orderWaterfall } from '../model.ts';
import { isSimulated } from '../scenario.ts';
import { sourceKind } from '../advanced.ts';
import { sourceTag } from './tools.ts';
import { link, readScenario, setScenario } from '../state.ts';
import {
  day, dayYear, empty, marginValue, marked, MISSING_LABEL, missingTags, money, orderLink, result, simTag, tag, tone, type Context,
} from '../ui.ts';

/** Ordren er allerede udfyldt af reglen; for at finde reglen igen spørges der, som om gebyret manglede. */
const ruleBehind = (order: Order) => feeOrigin({ ...order, costs: { ...order.costs, paymentFee: { ore: null, source: order.costs.paymentFee.source } } },
  methodOf(order), source().settings().get('feeRules'));

/** Hvilken regel der gav et skønnet gebyr, så man kan se, hvorfor tallet er, som det er. */
function feeWhy(order: Order): string {
  const origin = ruleBehind(order);
  if (origin.kind !== 'rule') return `${methodOf(order)}, efter gebyrreglen under Omkostninger`;
  const r = origin.rule;
  return `${methodOf(order)}: ${percentText(r.basisPoints)}${r.fixedOre ? ` + ${formatKr(r.fixedOre)}` : ''} (${basisText(r)}), regel fra ${dayYear(r.validFrom)}, grundlag ${r.basisConfirmed ? 'bekræftet' : 'ubekræftet (skøn)'}`;
}

/** Satsen bag et skønnet gebyr (til regnestykket). undefined, når gebyret er faktisk eller ikke kan skønnes. */
function feeRuleFor(order: Order): { basisPoints: number; fixedOre: number } | undefined {
  const origin = ruleBehind(order);
  return origin.kind === 'rule' ? { basisPoints: origin.rule.basisPoints, fixedOre: origin.rule.fixedOre } : undefined;
}

/** `current` genberegner data, så en simulering slår igennem uden at tegne indtastningsfeltet om. */
export function orderDetail(number: string, context: Context, current: () => Context, refreshBanner: () => void): Child {
  const found = context.computed.orders.find((o) => String(o.order.number) === number);
  if (!found) {
    return [h('h1', {}, 'Ordren findes ikke'), empty(`Ordre ${number} er ikke i butikken`, 'Der er ingen ordre med det nummer i demobutikken.',
      h('a', { class: 'button primary', href: link('/ordrer', context.query) }, 'Se alle ordrer'))];
  }
  const { order } = found;
  const original = context.source.orders.find((o) => o.id === order.id)!;
  const shipment = shipmentOf(original);
  const summary = h('div', { class: 'summary', 'data-tour': 'svar' });
  const suggestion = h('p', { class: 'suggestion', 'data-test': 'suggestion' });
  const before = h('tbody', {});
  const returns = h('tbody', {});
  const after = h('tbody', {});
  const details = h('div', {});
  const side = h('div', { class: 'side' });
  const changed = () => { draw(); refreshBanner(); };
  // Kilden ved hvert tal vises på bestilling; valget ligger i adressen.
  const sources = context.query.get('kilder') === '1';
  const sourceSwitch = h('label', { class: 'switch source-switch' }, h('input', {
    type: 'checkbox', checked: sources,
    onchange: () => {
      const next = new URLSearchParams(context.query);
      if (sources) next.delete('kilder');
      else next.set('kilder', '1');
      location.hash = `#/ordre/${order.number}${next.size ? `?${next}` : ''}`;
    },
  }), h('span', {}, 'Vis kilde ved hvert tal'));

  const shipping = editableRow({
    id: 'shipping', title: 'Butikkens fragtomkostning', action: 'Prøv en anden fragtomkostning',
    detail: shipment ? `${shipment.carrier}, pakke ${shipment.parcel} (demodata)` : undefined,
    label: 'Prøv en anden fragtomkostning', hint: 'Beløb ekskl. moms, fx 59', quantity: 1,
    original: original.costs.shipping.ore,
    read: () => readScenario('fragt')[order.id],
    write: (ore) => setScenario('fragt', order.id, ore),
    changed,
  });
  // En kostpris, der mangler i data, kan prøves af her. Kendte kostpriser vises bare.
  const costs = original.lines.map((line) => {
    const title = `Kostpris, ${line.title}`;
    if (line.unitCost.ore !== null) {
      const amount = figureButton(minus(line.unitCost.ore * line.quantity), title.toLowerCase(),
        () => showBreakdown(explainCost(found, line.id), orderLink(context)));
      return { lineId: line.id, editor: null, element: h('tbody', {}, row(title,
        [amount, sources && sourceTag(sourceKind([line.unitCost]))], 'part')) };
    }
    const editor = editableRow({
      id: `cost-${line.id}`, title, action: 'Tilføj kostpris', label: `Tilføj kostpris, ${line.title}`,
      hint: 'Kostpris pr. stk. uden moms', quantity: line.quantity, original: null,
      read: () => readScenario('kostpris')[line.id],
      write: (ore) => setScenario('kostpris', line.id, ore),
      changed,
    });
    return { lineId: line.id, editor, element: editor.element };
  });

  const typical = typicalCostShare(context.computed.orders);
  const month = context.report(DATA_RANGE);
  const facts: AdviceFacts = { minimum: breakEvenOrder(month)?.minimum ?? null, returns: returnsByProduct(month) };
  /** Gør et beløb til en knap med regnestykket bag. */
  const explainFigure: Figure = (value, label, build) => figureButton(value, label, () => showBreakdown(build(), orderLink(context)));
  function draw() {
    const computed = current().computed;
    const next = computed.orders.find((o) => o.order.id === order.id)!;
    const sameDay = computed.orders.filter((o) => o.order.date === next.order.date);
    const spend = current().data.adSpend.filter((a) => a.date === next.order.date).reduce((a, x) => a + x.ore, 0);
    const rows = statementRows(next, sources, {
      vat: (value) => explainFigure(value, 'moms', () => explainVat(next)),
      ads: (value) => explainFigure(value, 'annoncer', () => explainAdShare(next, sameDay, spend)),
      fee: (value) => explainFigure(value, 'betalingsgebyr', () => explainFee(next, methodOf(next.order),
        feeRuleFor(next.order))),
    });
    const advice = orderAdvice(next, facts);
    suggestion.hidden = !advice;
    suggestion.replaceChildren(h('strong', {}, 'Forslag: '), advice ?? '');
    summary.replaceChildren(verdict(next, typical),
      waterfallChart(orderWaterfall(next), { label: 'Fra kundens betaling til fortjeneste', mini: true }));
    before.replaceChildren(...rows.before);
    for (const cost of costs) cost.editor?.update(next.order.lines.find((l) => l.id === cost.lineId)!.unitCost.ore);
    returns.replaceChildren(...rows.returns);
    shipping.update(next.order.costs.shipping.ore);
    after.replaceChildren(...rows.after);
    const open = details.querySelector('details')?.open ?? false;
    details.replaceChildren(...[allocation(next, open)].filter((n): n is HTMLElement => !!n));
    side.replaceChildren(...[sourcesCard(next), timeline(next), about(next, shipment, context)].filter((n): n is HTMLElement => !!n));
  }
  draw();

  // Fra "Tilføj kostpris" på overblikket: åbn feltet, så snart siden er tegnet.
  const missingCost = costs.find((c) => c.editor)?.editor;
  if (context.query.get('tilfoej') === 'kostpris' && missingCost) requestAnimationFrame(() => missingCost.open());

  const refunded = sumTotals(found.events.map((e) => e.totals));
  const state = found.missing.length > 0 ? 'Mangler data'
    : refunded.refundGross === 0 ? null : refunded.refundGross >= refunded.paidGross ? 'Refunderet' : 'Delvist refunderet';
  return [
    h('p', { class: 'crumb' }, h('a', { href: link('/ordrer', context.query) }, 'Tilbage til ordrer')),
    h('div', { class: 'order-title' }, h('h1', {}, `Ordre #${order.number} · ${day(order.date)}`), state && tag(state, 'tag-missing')),
    summary,
    suggestion,
    h('div', { class: 'columns' },
      h('div', {},
        h('section', { class: 'card settlement' },
          h('div', { class: 'card-head' }, h('h2', {}, 'Regnestykket'), sourceSwitch),
          h('table', { class: 'statement', 'aria-label': 'Afregning' },
            before, costs.map((c) => c.element), returns, shipping.element, after)),
        details),
      side),
  ];
}

type Figure = (value: Node, label: string, build: () => Breakdown) => HTMLElement;

/** Svaret øverst. Er noget ukendt, påstås der hverken gevinst eller tab. */
function verdict(found: OrderResult, typical: number): HTMLElement {
  const { order, events, missing } = found;
  const totals = sumTotals(events.map((e) => e.totals));
  const paid = `${formatKr(totals.paidGross)} kunden betalte`;
  const refunded = totals.refundGross > 0 ? ` (${formatKr(totals.refundGross)} refunderet)` : '';

  const headline = missing.length > 0 ? MISSING_LABEL[missing[0]!]
    : `Du ${totals.after < 0 ? 'tabte' : 'tjente'} ${formatKr(Math.abs(totals.after))}`;
  const detail = missing.length > 0
    ? ['Uden salget, der mangler data, står ordren i ', result(totals.after, true), `. Beløbet er ud af ${paid}${refunded}`]
    : [`af ${paid}${refunded} · margin `, marginValue(marginTenths(totals.after, totals.net))];

  const why = whyLoss(found);
  const also = otherReasons(found, typical);
  return h('div', { class: 'answer', 'data-test': 'order-result' },
    h('p', { class: `headline${tone(totals.after, missing.length > 0)}`, 'data-answer': true },
      marked(headline, isSimulated(order) && missing.length === 0)),
    why && h('p', { class: 'why', 'data-tour': 'hvorfor' }, h('strong', {}, 'Hvorfor tab? '), why),
    also.length > 0 && h('div', { class: 'why-more', 'data-test': 'also' },
      h('p', {}, h('strong', {}, 'Det spiller også ind')),
      h('ul', {}, also.map((reason) => h('li', {}, reason.text)))),
    h('p', { class: 'muted' }, detail),
    explainLink(`ordre ${order.number}`, () => explainOrder(found)));
}

function row(label: Child, value: Child, kind = ''): HTMLElement {
  return h('tr', { class: kind }, h('th', { scope: 'row' }, label), h('td', {}, value));
}
const group = (label: string) => h('tr', { class: 'group' }, h('th', { scope: 'rowgroup', colspan: '2' }, label));
function minus(ore: Ore): HTMLElement {
  return money(0 - ore);
}
const missingTag = () => tag('Mangler', 'tag-missing');

/** De rækker, der tegnes om. Kostpriser og fragt har deres egne afsnit, så indtastningen bevares. */
function statementRows(found: OrderResult, advanced: boolean, explain: Record<'vat' | 'ads' | 'fee', (value: Node) => HTMLElement>) {
  const { order, events } = found;
  const totals = sumTotals(events.map((e) => e.totals));
  const sim = isSimulated(order);
  const returned = events.slice(1).reduce((a, e) => a - e.totals.cogs, 0);
  const charge = order.shippingCharge;
  const excluded = events[0]!.lines.filter((l) => l.heldOut > 0).map((l) => l.title).join(' og ');
  const cost = (label: Child, ore: Ore | null) => row(label, ore === null ? missingTag() : minus(ore), 'part');
  const known = (label: Child, value: Known, show: (value: Node) => Node = (node) => node) => row(label,
    [value.ore === null ? missingTag() : isEstimate(value) ? [tag('Skøn'), ' ', show(minus(value.ore))] : show(minus(value.ore)),
      advanced && sourceTag(sourceKind([value]))], 'part');
  const returnFreight = events.reduce((a, e) => a + (e.refund?.returnShipping?.ore ?? 0), 0);

  const before = [
    group('Kunden betalte'),
    ...order.lines.flatMap((line) => [
      row(`${line.quantity > 1 ? `${line.quantity} × ` : ''}${line.title}`, money(line.listGross), 'part'),
      ...(line.discountGross > 0 ? [row(`Rabat, ${line.title}`, minus(line.discountGross), 'part')] : []),
    ]),
    row('Fragt betalt af kunden',
      charge.status === 'charged' ? money(charge.gross)
        : charge.status === 'free' ? h('span', {}, money(0), h('small', {}, 'Bekræftet gratis')) : missingTag(),
      'part'),
    ...(totals.refundGross > 0 ? [row('Refunderet til kunden', minus(totals.refundGross), 'part')] : []),
    row(totals.refundGross > 0 ? 'Kunden betalte efter refusion' : 'Kunden betalte', money(totals.paidGross - totals.refundGross), 'sum'),
    group('Moms'),
    row('Moms (25 %)', explain.vat(minus(totals.vat)), 'part'),
    // Uden linjen går regnestykket ikke op for øjet, når et salg holdes ude.
    ...(totals.heldOut > 0 ? [row(`Ikke regnet med, ${excluded}`, minus(totals.heldOut), 'part')] : []),
    totals.heldOut > 0
      ? row(['Salg uden moms, der regnes med',
        h('small', {}, `${formatKr(totals.heldOut)} fra ${excluded} er ikke med, fordi data mangler`)],
      money(totals.net - totals.heldOut), 'sum')
      : row('Salg uden moms', money(totals.net), 'sum'),
    group('Udgifter'),
  ];
  const returns = returned > 0 ? [row('Kostpris retur (varen er på lager igen)', money(returned), 'part')] : [];
  const after = [
    ...(returnFreight > 0 ? [cost(['Returfragt', h('small', {}, 'Fragt for returvaren (demodata)')], returnFreight)] : []),
    known(['Betalingsgebyr', h('small', {}, isEstimate(order.costs.paymentFee)
      ? feeWhy(order) : `${methodOf(order)} (demodata)`)], order.costs.paymentFee, explain.fee),
    known('Emballage', order.costs.packaging),
    known('Pluk og pak', order.costs.pickPack),
    row('Annoncer', explain.ads(minus(totals.ads)), 'part'),
    row('Udgifter i alt', marked(minus(totals.variable + totals.ads), sim), 'sum'),
    row(found.missing.length > 0 ? 'Fortjeneste på ordren (ufuldstændig)' : 'Fortjeneste på ordren',
      marked(result(totals.after, found.missing.length > 0), sim), 'sum total'),
  ];
  return { before, returns, after };
}

/** Linjen er selv indtastningsfeltet: klik på beløbet, skriv et nyt, og se svaret ændre sig. */
function editableRow(options: {
  id: string;
  title: string;
  /** Teksten på linket, der åbner feltet. */
  action: string;
  label: string;
  hint: string;
  /** Beløbet i data pr. stk. null = mangler. */
  original: Ore | null;
  quantity: number;
  /** En kort forklaring under titlen, fx fragtfirma. */
  detail?: string;
  read: () => Ore | undefined;
  write: (ore: Ore | null) => void;
  changed: () => void;
}) {
  const { original, hint, quantity } = options;
  const note = h('small', { id: `${options.id}-hint`, 'aria-live': 'polite' }, hint);
  const input = h('input', {
    id: options.id, inputmode: 'decimal', autocomplete: 'off', 'aria-describedby': `${options.id}-hint`,
    'aria-label': options.label,
    oninput: () => {
      const ore = parseKr(input.value);
      const invalid = input.value.trim() !== '' && ore === null;
      input.setAttribute('aria-invalid', String(invalid));
      note.textContent = invalid ? 'Skriv et beløb på 0 kr. eller mere, fx 59 eller 59,50.' : hint;
      if (invalid) return;
      options.write(ore === original ? null : ore);
      options.changed();
    },
    onkeydown: (event: Event) => {
      const { key } = event as KeyboardEvent;
      if (key === 'Enter' || key === 'Escape') { event.preventDefault(); close(); amount.focus(); }
    },
    onblur: () => { if (input.getAttribute('aria-invalid') !== 'true') close(); },
  });
  const editor = h('span', { class: 'editor', hidden: true }, input, ' kr.', note);
  const amount = h('button', { type: 'button', class: 'edit', onclick: () => open() });
  const prompt = h('button', { type: 'button', class: 'link', onclick: () => open() }, options.action);
  const change = h('div', { class: 'change' });
  const element = h('tbody', {}, h('tr', { class: 'part editable', 'data-tour': options.id },
    h('th', { scope: 'row' }, options.title, options.detail && h('small', {}, options.detail), prompt, change),
    h('td', {}, amount, editor)));

  function open() {
    const value = options.read() ?? original;
    input.value = value === null ? '' : formatKr(value).replace(' kr.', '');
    input.setAttribute('aria-invalid', 'false');
    note.textContent = hint;
    amount.hidden = prompt.hidden = true;
    editor.hidden = false;
    input.focus();
    input.select();
  }
  function close() {
    editor.hidden = true;
    amount.hidden = false;
    prompt.hidden = options.read() !== undefined;
  }
  function update(now: Ore | null) {
    const simulated = options.read() !== undefined;
    element.classList.toggle('simulated', simulated);
    amount.replaceChildren(now === null ? missingTag() : minus(now * quantity));
    amount.setAttribute('aria-label', `${options.label}. Nu ${now === null ? 'mangler beløbet' : formatKr(now * quantity)}`);
    prompt.hidden = simulated || !editor.hidden;
    change.replaceChildren(...(simulated && now !== null ? [
      h('span', { class: 'amount' }, original === null ? 'Mangler' : formatKr(original).replace(' kr.', ''),
        h('span', { class: 'arrow', 'aria-hidden': 'true' }), h('span', { class: 'hidden-text' }, ' til '),
        formatKr(now), quantity > 1 ? ' pr. stk.' : ''),
      simTag(),
      h('button', {
        type: 'button', class: 'link',
        // mousedown: feltet må ikke nå at lukke og flytte knappen, før klikket registreres.
        onmousedown: (event: Event) => event.preventDefault(),
        onclick: () => {
          options.write(null);
          input.setAttribute('aria-invalid', 'false');
          editor.hidden = true;
          amount.hidden = false;
          options.changed();
        },
      }, 'Nulstil'),
    ] : []));
  }
  return { element, update, open };
}

/** Linjefordelingen ligger et klik væk. */
function allocation(found: OrderResult, open: boolean): HTMLElement | null {
  if (found.order.lines.length < 2) return null;
  const lines = found.events[0]!.lines;
  const sim = isSimulated(found.order);
  const columns = [
    ['Fragt fra kunden', 'shippingIncome'], ['Fælles udgifter', 'pool'], ['Annoncer', 'ads'], ['Salg uden moms', 'net'],
    ['Før annoncer', 'before'], ['Fortjeneste', 'after'],
  ] as const;
  type Key = (typeof columns)[number][1];
  const affected = new Set<Key>(['pool', 'before', 'after']);
  const cells = (values: Record<Key, number>) => columns.map(([label, key]) => {
    const value = key === 'before' || key === 'after' ? result(values[key]) : money(values[key]);
    return h('td', { 'data-label': label }, marked(value, sim && affected.has(key)));
  });
  const total = Object.fromEntries(columns.map(([, key]) => [key, lines.reduce((a, l) => a + l[key], 0)])) as Record<Key, number>;

  return h('details', { class: 'more', open },
    h('summary', {}, 'Se fordelingen på varer'),
    h('p', { class: 'muted' },
      'Fragt fra kunden, fælles udgifter og annoncer fordeles hver for sig efter varens salg uden moms, og overskydende øre går til den største brøkdel.',
      found.events.length > 1 ? ' Tabellen viser salget før refusion.' : ''),
    h('table', { class: 'allocation' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Vare'), columns.map(([label]) => h('th', { scope: 'col' }, label)))),
      h('tbody', {}, lines.map((line) => h('tr', {}, h('th', { scope: 'row' }, line.title), cells(line)))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Sum'), cells(total)))));
}

/** Kun for en ordre med manglende data: hvor hvert beløb kommer fra, og hvad der mangler. */
function sourcesCard(found: OrderResult): HTMLElement | null {
  if (found.missing.length === 0) return null;
  const { order } = found;
  const of = (value: Known) => (value.ore === null ? missingTag() : sourceKind([value]));
  const item = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
  return h('section', { class: 'card', 'data-test': 'order-sources' },
    h('h2', {}, 'Datagrundlag'),
    h('dl', { class: 'facts' },
      item('Kundens betaling', order.source),
      item('Kostpris', order.lines.some((l) => l.unitCost.ore === null) ? missingTag() : sourceKind(order.lines.map((l) => l.unitCost))),
      item('Fragt', of(order.costs.shipping)),
      item('Betalingsgebyr', of(order.costs.paymentFee)),
      item('Margin', '–')));
}

function timeline(found: OrderResult): HTMLElement | null {
  if (found.events.length < 2) return null;
  const sim = isSimulated(found.order);
  const title = new Map(found.order.lines.map((l) => [l.id, l.title]));
  return h('section', { class: 'card' },
    h('h2', {}, 'Forløb'),
    h('ol', { class: 'timeline' }, found.events.map((event) => h('li', {},
      h('div', {}, h('strong', {}, dayYear(event.date)), ' ', event.kind === 'sale' ? 'Salg' : 'Refusion'),
      event.refund && h('ul', {}, event.refund.items.map((item) => h('li', {},
        `${item.lineId ? title.get(item.lineId) : 'Hele ordren'}: ${formatKr(item.amountGross)} inkl. moms. ${item.note}.`,
        item.restockedQuantity > 0 ? ' Kostpris tilbageført.' : ' Kostpris ikke tilbageført.'))),
      event.refund?.returnShipping && h('p', {}, `Returfragt: ${formatKr(event.refund.returnShipping.ore)}`),
      h('p', {}, event.kind === 'sale' ? 'Fortjeneste ved salget: ' : 'Ændring i fortjeneste: ',
        marked(result(event.totals.after), sim && event.kind === 'sale'))))),
    h('p', { class: 'muted' }, 'Hver post tæller i den periode, hvor den er dateret.'));
}

function about(found: OrderResult, shipment: ReturnType<typeof shipmentOf>, context: Context): HTMLElement {
  const { order, missing } = found;
  const campaign = context.file.attribution.campaigns.find((c) => c.id === context.file.attribution.orders[order.id]);
  // Opdigtede kundenumre: hvilket køb i rækken er det?
  const ids = assignCustomers(context.raw.orders);
  const customer = ids.get(order.id)!;
  const earlier = context.raw.orders.filter((o) => ids.get(o.id) === customer && (o.date < order.date || (o.date === order.date && o.number <= order.number))).length;
  const units = order.lines.reduce((a, l) => a + l.quantity, 0);
  const item = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
  return h('section', { class: 'card' },
    h('h2', {}, 'Om ordren'),
    h('dl', { class: 'facts' },
      item('Dato', dayYear(order.date)),
      item('Varer', `${units} stk.`),
      item('Kunde', [`Nr. ${customer} · ${earlier}. køb `, tag('Eksempel')]),
      item('Annoncekanal', [campaign ? `${campaign.channel} ` : 'Ingen ', tag('Eksempel')]),
      item('Fragt til kunden', order.shippingCharge.status === 'free' ? 'Gratis' : order.shippingCharge.status === 'charged' ? 'Betalt af kunden' : 'Mangler'),
      item('Betalingsmetode', [`${methodOf(order)} `, tag('Demodata')]),
      shipment && item('Fragtfirma', [`${shipment.carrier}, pakke ${shipment.parcel} `, tag('Demodata')]),
      missing.length > 0 && item('Mangler', missingTags(missing))));
}
