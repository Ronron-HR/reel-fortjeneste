/** 05-10: Profit Bridge, ROAS mod POAS, produktrang, resultatopgørelse, tillid og pris. */
import { formatKr, formatTenths, marginTenths, type PeriodReport } from '@reel/engine';
import {
  channelRows, monthVolumes, perKroneText, productAmount, profitBridge, rangeText,
  signedKr, type AmountKey, type BridgeKey, type BridgeStep,
} from '@reel/screens';
import { bridgeChart, h, integrationLogo, s, tweenText } from '@reel/screens/dom';
import { shipmentOf } from '../../data/carriers.ts';
import { feesByMethod } from '../model.ts';
import { before, periodRange, shortRange, type Found, type Model } from './model.ts';
import { $, arrow, demo, onVisible, openAmounts, toneClass } from './ui.ts';

const current = (model: Model) => model.find(periodRange('30', model.file.today))!;
const earlier = (model: Model) => model.find(before(periodRange('30', model.file.today)))!;

/* 05: Profit Bridge */

const AMOUNT: Record<BridgeKey, (r: PeriodReport) => number> = {
  sales: (r) => r.totals.net, cogs: (r) => r.totals.cogs, shipping: (r) => r.totals.shipping,
  fees: (r) => r.totals.paymentFee + r.totals.packaging + r.totals.pickPack, ads: (r) => r.adsTotal, fixed: (r) => r.fixed,
  heldOut: (r) => r.totals.heldOut,
};
const WHAT: Record<BridgeKey, string> = {
  sales: 'Omsætning (ekskl. moms)', cogs: 'Varekøb', shipping: 'Fragt', fees: 'Gebyrer, emballage og pluk/pak', ads: 'Annoncer',
  fixed: 'Faste udgifter', heldOut: 'Salg uden kendt kostpris',
};

export function bridge(model: Model): void {
  const [now, then] = [current(model), earlier(model)];
  const steps = profitBridge(now.report, then.report);
  const total = now.report.afterFixed - then.report.afterFixed;
  const detail = h('div', { class: 'bridge-detail', 'aria-live': 'polite' });
  // Begynder på den årsag, der trak mest i samme retning som den samlede ændring.
  const largest = [...steps].filter((step) => Math.sign(step.effect) === Math.sign(total))
    .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))[0] ?? steps[0]!;

  const select = (step: BridgeStep) => {
    const [was, is] = [AMOUNT[step.key](then.report), AMOUNT[step.key](now.report)];
    const share = was === 0 ? null : marginTenths(is - was, Math.abs(was));
    detail.replaceChildren(
      h('p', { class: 'label' }, 'Valgt årsag'),
      h('h3', {}, step.label),
      h('p', { class: `bridge-effect ${toneClass(step.effect)}` }, signedKr(step.effect)),
      h('dl', {},
        h('div', {}, h('dt', {}, `${WHAT[step.key]}, ${shortRange(then.report)}`), h('dd', {}, formatKr(was))),
        h('div', {}, h('dt', {}, `${WHAT[step.key]}, ${shortRange(now.report)}`), h('dd', {}, formatKr(is))),
        h('div', {}, h('dt', {}, 'Ændring i posten'), h('dd', {}, `${signedKr(is - was)}${share === null ? '' : ` (${share > 0 ? '+' : ''}${formatTenths(share)})`}`))),
      h('button', {
        type: 'button', class: 'button',
        onclick: () => openAmounts(step.label, step.key as AmountKey, [now, then],
          [{ label: 'Virkning på fortjenesten', value: signedKr(step.effect), total: true }]),
      }, 'Se posterne ned til ordrerne'));
  };

  const chart = bridgeChart({
    start: { label: shortRange(then.report), ore: then.report.afterFixed },
    end: { label: shortRange(now.report), ore: now.report.afterFixed },
    steps, selected: largest.key, action: 'Vis årsagen', onSelect: (key) => select(steps.find((x) => x.key === key)!),
  });
  // Beløbene slutter med "kr.", så ingen af dem står lige før et punktum.
  const sold = now.report.totals.net - then.report.totals.net;
  $('#bro-title').textContent = sold === 0 ? 'Du solgte for det samme. Hvor blev fortjenesten af?'
    : `Du solgte for ${formatKr(Math.abs(sold))} ${sold > 0 ? 'mere. Men hvor blev pengene af?' : 'mindre. Hvor meget kostede det?'}`;
  // Beløbene slutter med "kr.", så ingen af dem står lige før et punktum.
  $('#bro-lead').textContent = `Profit Bridge går fra fortjenesten i ${shortRange(then.report)} til ${shortRange(now.report)} `
    + `(${signedKr(total)}). Hver søjle er en årsag; vælg en for at se, hvad der skete.`;
  $('#bro-body').replaceChildren(chart, detail);
  chart.classList.add('building');
  onVisible(chart, () => chart.classList.remove('building'));
  select(largest);
}

/* 06: ROAS mod POAS */

export function channels(model: Model): void {
  const found = model.find(periodRange('nov', model.file.today))!;
  const { rows } = channelRows(found.report, found.data.adSpend, model.file.attribution);
  const thirty = channelRows(current(model).report, current(model).data.adSpend, model.file.attribution).rows;
  const top = Math.ceil(Math.max(...rows.map((r) => (r.roas ?? 0) / 100), 1));
  const at = (hundredths: number | null) => `${(Math.max(0, hundredths ?? 0) / top).toFixed(2)}%`;
  const detail = h('div', { class: 'ratio-detail', 'aria-live': 'polite' });
  const buttons = rows.map((row) => {
    const low = (row.perKrone ?? 0) < 100;
    return h('button', { type: 'button' }, h('span', { class: 'ratio-name' }, integrationLogo(row.label)),
      h('span', { class: `bell${low ? ' below' : ''}`, style: `--p:${at(row.perKrone)};--r:${at(row.roas)};--one:${at(100)}` },
        h('span', { class: 'bell-limit', 'aria-hidden': 'true' }), h('span', { class: 'bell-line', 'aria-hidden': 'true' }),
        h('span', { class: 'bell-mark poas', 'aria-hidden': 'true' }), h('span', { class: 'bell-mark roas', 'aria-hidden': 'true' }),
        h('span', { class: 'bell-text poas' }, `POAS ${perKroneText(row.perKrone)}`), ' ',
        h('span', { class: 'bell-text roas' }, `ROAS ${perKroneText(row.roas)}`)));
  });
  const select = (i: number) => {
    const row = rows[i]!;
    const longer = thirty.find((r) => r.key === row.key)!;
    buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
    const figure = (name: string, value: string, tone = '') => h('div', {}, h('dt', {}, name), h('dd', { class: tone || undefined }, value));
    detail.replaceChildren(
      h('dl', {}, figure(`${row.label} · annonceudgift`, formatKr(row.spend)), figure('Tilskrevet omsætning ekskl. moms', formatKr(row.sales)),
        figure('Dækningsbidrag efter annoncer', formatKr(row.profit), toneClass(row.profit))),
      h('p', { class: 'ratio-sentence' },
        `Hver annoncekrone gav ${perKroneText(row.roas)} kr. i omsætning ekskl. moms, men ${perKroneText(row.perKrone)} kr. i dækningsbidrag. `
        + (row.profit < 0 ? 'Annoncerne kostede mere end bidraget.' : 'Annoncerne er betalt hjem.')),
      h('p', { class: 'note' }, `Perioden betyder noget: i de seneste 30 dage (${shortRange(current(model).report)}) er ${row.label} `
        + `efter annoncer ${signedKr(longer.profit)}`));
  };
  buttons.forEach((b, i) => {
    for (const event of ['click', 'focus', 'mouseenter']) b.addEventListener(event, () => select(i));
  });
  $('#kanaler-body').replaceChildren(
    h('div', { class: 'ratio-list' },
      h('div', { class: 'ratio-axis', 'aria-hidden': 'true' }, h('span', {}), h('span', {}, Array.from({ length: top + 1 }, (_, i) => h('span', {}, String(i))))),
      buttons,
      h('div', { class: 'ratio-none' }, h('span', { class: 'ratio-name' }, integrationLogo('TikTok')), h('span', {}, 'Ingen data. Integration planlagt.')),
      h('p', { class: 'note' }, 'Fyldt kvadrat: POAS (dækningsbidrag pr. annoncekrone). Omrids: ROAS (salg pr. annoncekrone). Stregen står ved 1,00. '
        + 'Koblingen mellem ordre og annoncekanal er opdigtet; faste udgifter er ikke med.')),
    detail);
  // Kanalen med laveste dækningsbidrag pr. krone er mest værd at undersøge.
  select(rows.reduce((low, r, i) => ((r.perKrone ?? Infinity) < (rows[low]!.perKrone ?? Infinity) ? i : low), 0));
}

/* 07: Produktrang */

const ROW = 64;

export function products(model: Model): void {
  const { report } = current(model);
  const bySales = [...report.products].sort((a, b) => b.net - a.net || a.title.localeCompare(b.title, 'da'));
  const byProfit = report.products;
  const items = report.products.map((p) => ({
    p, sales: bySales.findIndex((x) => x.productId === p.productId), profit: byProfit.findIndex((x) => x.productId === p.productId),
  }));
  const height = items.length * ROW;
  const lines = items.map(({ sales, profit }) => {
    const [from, to] = [sales * ROW + ROW / 2, profit * ROW + ROW / 2];
    return s('path', { d: `M 0 ${from} C 55 ${from}, 45 ${to}, 100 ${to}`, fill: 'none', 'vector-effect': 'non-scaling-stroke' });
  });
  // Fremhævet fra start: varen, der falder længst fra salg til fortjeneste.
  const fallen = items.reduce((worst, x, i) => (x.profit - x.sales > items[worst]!.profit - items[worst]!.sales ? i : worst), 0);
  const note = h('p', { class: 'rank-note', 'aria-live': 'polite' });
  const cells: HTMLElement[][] = items.map(() => []);

  const general = () => {
    const [top, best] = [bySales[0]!, byProfit[0]!];
    const loss = byProfit.filter((p) => p.after < 0);
    const first = top.productId === best.productId
      ? `${top.title} sælger mest og tjener mest.`
      : `${top.title} sælger mest (${formatKr(top.net)}), men ${best.title} tjener mest (${formatKr(best.after)} mod ${formatKr(top.after)}).`;
    // Beløbet slutter med "kr.", som også afslutter sætningen.
    return [first, ...loss.map((p) => `${p.title} giver tab: ${formatKr(p.after)}`)].join(' ');
  };
  const focus = (index: number | null) => {
    items.forEach((_, i) => {
      lines[i]!.classList.toggle('current', i === (index ?? fallen));
      lines[i]!.classList.toggle('dim', i !== (index ?? fallen));
      for (const cell of cells[i]!) cell.classList.toggle('current', i === index);
    });
    if (index === null) { note.textContent = general(); return; }
    const { p, sales, profit } = items[index]!;
    note.textContent = `${p.title}: nr. ${sales + 1} i salg og nr. ${profit + 1} i fortjeneste. ${p.units} solgt`
      + `${p.returnedUnits ? `, ${p.returnedUnits} retur` : ''}.${p.incomplete ? ' Ufuldstændig: en linje mangler kostpris.' : ''}`;
  };
  const column = (side: 'sales' | 'profit', title: string) => {
    const sorted = [...items].sort((a, b) => a[side] - b[side]);
    return h('div', { class: `rank-column ${side}` }, h('p', { class: 'label' }, title), h('ol', {}, sorted.map((item) => {
      const index = items.indexOf(item);
      const value = side === 'sales' ? item.p.net : item.p.after;
      const button = h('button', {
        type: 'button', onclick: () => focus(index), onfocus: () => focus(index), onmouseenter: () => focus(index), onblur: () => focus(null),
      }, h('span', { class: 'rank-number' }, String(item[side] + 1)), ' ', h('span', { class: 'rank-name' }, item.p.title), ' ',
      h('span', { class: `rank-value ${side === 'profit' && value < 0 ? 'loss' : ''}` }, formatKr(value)),
      h('span', { class: 'hidden-text' }, side === 'sales' ? ' i omsætning ekskl. moms' : ' i fortjeneste'));
      cells[index]!.push(button);
      return h('li', {}, button);
    })));
  };
  const chart = h('div', { class: 'rank', onmouseleave: () => focus(null) },
    column('sales', 'Omsætning (ekskl. moms)'),
    h('div', { class: 'rank-lines' }, s('svg', { viewBox: `0 0 100 ${height}`, preserveAspectRatio: 'none', height, 'aria-hidden': 'true' }, lines)),
    column('profit', 'Fortjeneste efter annoncer'));
  $('#produkter-body').replaceChildren(chart, note,
    h('p', { class: 'note' }, `${rangeText(report)}. Efter returer, vare, fragt, gebyr, pakning og fordelte annoncer; før faste udgifter og annoncer på dage uden salg. `,
      h('a', { class: 'text-link', href: demo('#/produkter') }, 'Åbn produkterne i demoen', arrow('→'))));
  focus(null);
}

/* 08: Resultatopgørelse */

interface Line {
  label: string;
  of: (found: Found) => number;
  /** Underlinjer: navn og beløb pr. periode. */
  parts: (found: Found) => [string, number][];
  note?: string;
}

const sumBy = <T>(rows: readonly T[], name: (row: T) => string, value: (row: T) => number): [string, number][] => {
  const found = new Map<string, number>();
  for (const row of rows) found.set(name(row), (found.get(name(row)) ?? 0) + value(row));
  return [...found];
};
const inRange = (found: Found) => (row: { date: string }) => row.date >= found.report.from && row.date <= found.report.to;

const LINES: Line[] = [
  { label: 'Omsætning (ekskl. moms)', of: (f) => f.report.totals.net,
    parts: ({ report: { totals: t } }) => [['Kunderne betalte, inkl. moms', t.paidGross], ['Betalt tilbage', -t.refundGross], ['Moms 25 %', -t.vat]] },
  { label: 'Varekøb', of: (f) => -f.report.totals.cogs,
    parts: ({ report }) => report.products.map((p): [string, number] =>
      [p.title, -p.orders.reduce((a, o) => a + productAmount(p.productId, o.order, 'cogs', report), 0)]) },
  { label: 'Fragt', of: (f) => -f.report.totals.shipping, note: 'Opdigtede fragtpriser. Ingen fragtintegration findes.',
    parts: ({ report }) => sumBy(report.orders, (o) => shipmentOf(o.result.order)?.carrier ?? 'Uden fragtfirma', (o) => -o.totals.shipping) },
  { label: 'Betalingsgebyrer', of: (f) => -f.report.totals.paymentFee, note: 'Gebyrerne er delvist skøn efter opdigtede satser.',
    parts: ({ report }) => feesByMethod(report).map((m): [string, number] => [m.method, -m.fee]) },
  { label: 'Emballage og pluk/pak', of: (f) => -(f.report.totals.packaging + f.report.totals.pickPack),
    parts: ({ report: { totals: t } }) => [['Emballage', -t.packaging], ['Pluk/pak', -t.pickPack]] },
  { label: 'Annoncer', of: (f) => -f.report.adsTotal,
    parts: (f) => sumBy(f.data.adSpend.filter(inRange(f)), (a) => a.channel, (a) => -a.ore) },
  { label: 'Faste udgifter', of: (f) => -f.report.fixed,
    parts: (f) => sumBy(f.data.fixedCosts.filter(inRange(f)), (c) => c.label, (c) => -c.ore) },
  { label: 'Ikke regnet med', of: (f) => 0 - f.report.totals.heldOut, note: 'Salg, hvor en kostpris mangler. Det tæller ikke som fortjeneste.',
    parts: ({ report }) => report.orders.filter((o) => o.totals.heldOut !== 0)
      .map((o): [string, number] => [`Ordre #${o.result.order.number}`, -o.totals.heldOut]) },
];

export function statement(model: Model): void {
  const [now, then] = [current(model), earlier(model)];
  const money = (ore: number) => formatKr(ore || 0);
  const cells = (name: string, a: number, b: number) => [
    h('span', { class: 'st-name' }, name),
    h('span', { class: 'st-num a' }, h('span', { class: 'hidden-text' }, 'i perioden '), money(a)),
    h('span', { class: 'st-num b' }, h('span', { class: 'hidden-text' }, ', perioden før '), money(b)),
    h('span', { class: `st-num change ${toneClass(a - b)}` }, h('span', { class: 'hidden-text' }, ', ændring '), signedKr(a - b || 0)),
  ];
  const rows = LINES.map((line, i) => {
    const [a, b] = [line.of(now), line.of(then)];
    const [partsA, partsB] = [new Map(line.parts(now)), new Map(line.parts(then))];
    const names = [...new Set([...partsA.keys(), ...partsB.keys()])];
    const inner = h('div', {}, h('ul', {}, names.map((name) => h('li', { class: 'st-row' }, cells(name, partsA.get(name) ?? 0, partsB.get(name) ?? 0)))),
      line.note ? h('p', { class: 'note' }, line.note) : null);
    const region = h('div', { class: 'st-parts', id: `st-${i}` }, inner);
    region.inert = true;
    const button = h('button', {
      type: 'button', class: 'st-row', 'aria-expanded': 'false', 'aria-controls': `st-${i}`,
      onclick: () => {
        const open = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(open));
        region.classList.toggle('open', open);
        region.inert = !open;
      },
    }, cells(line.label, a, b));
    return h('li', {}, button, region);
  });
  const margin = (f: Found) => marginTenths(f.report.afterFixed, f.report.totals.net);
  const [ma, mb] = [margin(now), margin(then)];
  $('#resultat-body').replaceChildren(h('div', { class: 'statement-front' },
    h('div', { class: 'st-row st-head', 'aria-hidden': 'true' }, h('span', {}, 'Post'), h('span', { class: 'st-num a' }, shortRange(now.report)),
      h('span', { class: 'st-num b' }, shortRange(then.report)), h('span', { class: 'st-num change' }, 'Ændring')),
    h('ul', {}, rows),
    h('div', { class: 'st-row st-total' }, cells('Resultat før skat', now.report.afterFixed, then.report.afterFixed)),
    h('div', { class: 'st-row st-margin' }, h('span', { class: 'st-name' }, 'Fortjenstmargin'), h('span', { class: 'st-num a' }, formatTenths(ma)),
      h('span', { class: 'st-num b' }, formatTenths(mb)),
      h('span', { class: `st-num change ${toneClass((ma ?? 0) - (mb ?? 0))}` },
        ma === null || mb === null ? '–' : `${ma > mb ? '+' : ''}${formatTenths(ma - mb).replace(' %', ' pp')}`))),
    h('p', { class: 'note' }, 'Åbn en linje for underposterne. September er kun delvist dækket af demodata, så der sammenlignes to hele perioder på 30 dage i stedet for oktober mod september.'));
}

/* 09: Tillid */

export function trust(model: Model): void {
  const { report } = current(model);
  const { actual, estimated, missing } = report.dataQuality;
  const state = (kind: string, name: string, count: number, text: string) =>
    h('li', {}, h('span', { class: `state-square ${kind}`, 'aria-hidden': 'true' }),
      h('p', {}, h('strong', {}, `${name}: ${count}. `), text));
  $('#tillid-body').replaceChildren(
    h('ul', { class: 'states' },
      state('actual', 'Bekræftet', actual, 'Beløbet findes i data.'),
      state('estimate', 'Skøn', estimated, 'Regnet efter en regel og mærket hver gang.'),
      state('missing', 'Mangler', missing, 'Vises som mangler, aldrig som 0.')),
    h('p', { class: 'note' }, `Omkostningsbeløb i periodens salg, ${rangeText(report)}. Demoen henter ingen data fra Shopify, Meta eller Google; `
      + 'fragtpriser, gebyrsatser og annoncekobling er opdigtede.'));
}

/* 10: Pris som princip, uden beløb */

export function price(model: Model): void {
  const months = monthVolumes(model.file.lastYear.orders, model.file.pricing.exampleStart, model.file.pricing.exampleMonths);
  const output = h('output', { class: 'price-figure', for: months.map((_, i) => `maaned-${i}`).join(' ') });
  const sentence = h('p', { 'aria-live': 'polite' });
  const inputs = months.map((month, i) => h('input', {
    id: `maaned-${i}`, type: 'text', inputmode: 'numeric', autocomplete: 'off', value: String(month.orders.length),
    'aria-describedby': 'price-help', oninput: () => count(),
  }));
  function count(): void {
    const values = inputs.map((input) => {
      const valid = /^\s*\d{1,6}\s*$/.test(input.value);
      input.setAttribute('aria-invalid', String(!valid));
      return valid ? Number(input.value) : null;
    });
    if (values.some((v) => v === null)) {
      tweenText(output, null, () => '–');
      sentence.textContent = 'Skriv et helt antal ordrer, fx 120, i alle felter.';
      return;
    }
    const numbers = values as number[];
    // Samme afrunding som pris-skærmens model (averageOrders): nærmeste hele ordre.
    const average = Math.round(numbers.reduce((a, n) => a + n, 0) / numbers.length);
    const most = Math.max(...numbers);
    tweenText(output, average, (v) => String(v ?? '–'));
    sentence.textContent = most > average
      ? `Den travleste måned har ${most} ordrer. Grundlaget er ${most - average} færre end den måned alene.`
      : 'Månederne er ens, så grundlaget er det samme som en enkelt måned.';
  }
  const field = (i: number) => {
    const input = inputs[i]!;
    input.setAttribute('aria-label', `Måned ${i + 1}, ${rangeText(months[i]!)}`);
    return input;
  };
  $('#pris-body').replaceChildren(
    h('p', { class: 'price-line' }, 'Med ', field(0), ', ', field(1), ' og ', field(2),
      ' ordrer i tre måneder regnes prisen af ', output, ' ordrer om måneden.'),
    sentence,
    h('p', { class: 'note', id: 'price-help' }, `Forudfyldt med demobutikkens ordrer, ${rangeText({ from: months[0]!.from, to: months.at(-1)!.to })}. Antallet af måneder er et eksempel.`),
    h('p', { class: 'price-open' }, 'Prisen er ikke besluttet: ingen beløb, trin, antal måneder, binding eller prøveperiode. ',
      h('a', { class: 'text-link', href: demo('#/priser') }, 'Se regneeksemplet i demoen', arrow('→'))));
  count();
}
