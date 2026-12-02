/**
 * Likviditet (koncept): hvad der står på kontoen, hvad der er på vej ind, og hvad der skal ud. Fortjeneste er
 * ikke penge på kontoen. Alt her er opdigtet, starter fra en banksaldo og regner aldrig kontanter ud af salg
 * eller fortjeneste. Frem i tiden er alt en forventning.
 */
import { tileGrid } from '../app/cards.ts';
import { formatKr, parseKr, type Order } from '@reel/engine';
import { cashPlan, type CashFlow } from '@reel/screens';
import { segmented as segmentedDom } from '@reel/screens/dom';
import { CASH } from '../../data/pilot.ts';
import { methodOf } from '../../data/payments.ts';
import { h, type Child } from '../dom.ts';
import { wholeKr } from '../app/metrics.ts';
import { day, dayYear, tag, type Context } from '../ui.ts';
import { lineChart } from '../app/charts.ts';
import { pilot, update } from './state.ts';


const KIND: Record<CashFlow['kind'], string> = { payout: 'Udbetaling', ads: 'Annoncer', fulfilment: 'Fragt og pakning', purchase: 'Varekøb', fixed: 'Faste udgifter', vat: 'Moms', other: 'Andet' };

export const planFor = (context: Context, weeks = 15) => {
  const own = pilot().cash;
  return cashPlan(context.world().data, CASH, context.file.today, (o: Order) => methodOf(o), { own: own.own, salesPercent: own.salesPercent, extra: own.extra, weeks });
};

export function cashPage(context: Context, redraw: () => void): Child {
  const own = pilot().cash;
  const plan = planFor(context);
  const pendingSum = plan.pending.reduce((a, f) => a + f.ore, 0);
  const soon = plan.upcoming.filter((f) => f.date <= plan.weeks[1]!.to && f.kind !== 'payout');
  const sumSoon = soon.reduce((a, f) => a + f.ore, 0);
  const certain = (f: CashFlow) => tag(f.certainty === 'betalt' ? 'Betalt' : f.certainty === 'aftalt' ? 'Aftalt' : f.certainty === 'forventet' ? 'Forventet' : 'Skøn', f.certainty === 'aftalt' ? 'tag-active' : f.certainty === 'betalt' ? '' : 'tag-demo');
  const flowRow = (f: CashFlow) => h('tr', {}, h('th', { scope: 'row' }, dayYear(f.date)),
    h('td', { 'data-label': 'Hvad', title: KIND[f.kind] }, f.label), h('td', { 'data-label': 'Sikkerhed' }, certain(f)),
    h('td', { 'data-label': 'Beløb', class: f.ore < 0 ? 'loss' : 'gain' }, formatKr(f.ore)));
  const balanceInput = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: formatKr(plan.computed).replace(' kr.', '').replace('−', ''), 'aria-label': 'Din banksaldo i dag', value: own.own === null ? '' : formatKr(own.own).replace(/ kr\.|\./g, '') });
  const problem = h('small', { class: 'pc-problem', role: 'alert', hidden: true });
  const saveBalance = () => {
    const v = (balanceInput as HTMLInputElement).value.trim();
    if (v === '') { update((p) => { p.cash.own = null; }); redraw(); return; }
    const ore = parseKr(v);
    if (ore === null) { problem.textContent = 'Skriv et beløb som 62.500.'; problem.hidden = false; return; }
    update((p) => { p.cash.own = ore; });
    redraw();
  };
  const date = h('input', { type: 'date', name: 'dato', required: true, value: '2026-12-10', 'aria-label': 'Dato' });
  const label = h('input', { type: 'text', name: 'tekst', required: true, placeholder: 'Fx ny hjemmeside', 'aria-label': 'Hvad' });
  const amount = h('input', { type: 'text', name: 'beloeb', required: true, inputmode: 'decimal', placeholder: '5.000', 'aria-label': 'Beløb i kroner' });
  const addProblem = h('small', { class: 'pc-problem', role: 'alert', hidden: true });
  const vat = plan.nextVat;
  return h('div', { class: 'pd' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Likviditet'),
      h('p', { class: 'muted' }, tag('Koncept', 'tag-concept'), ' Opdigtede tal. Penge på kontoen er ikke det samme som fortjeneste.')),
    tileGrid('Penge og betalinger', [
      { name: 'Saldo i dag', value: wholeKr(plan.balance), note: own.own === null ? 'ifølge demoens bevægelser' : 'ifølge dig', test: 'tile-balance' },
      { name: 'På vej ind', value: wholeKr(pendingSum), note: `${plan.pending.length} udbetalinger, ikke udbetalt endnu`, test: 'tile-pending' },
      { name: 'Skal ud, næste to uger', value: wholeKr(-sumSoon), note: `${soon.length} betalinger`, tone: 'loss', test: 'tile-out' },
      { name: 'Laveste forventede saldo', value: wholeKr(plan.lowest.ore), note: `den ${dayYear(plan.lowest.date)}`, test: 'tile-lowest' },
    ]),
    h('section', { class: 'pd-q', 'data-test': 'cash-now' },
      h('h2', {}, 'Din saldo'),
      h('p', { class: 'pd-verdict sm', 'data-answer': true }, `${wholeKr(plan.balance)} ${own.own === null ? 'ifølge demoens bevægelser' : 'ifølge dig'}`),
      h('p', { class: 'muted' }, own.own === null
        ? `Regnet fra en startsaldo ${dayYear(CASH.opening.date)} (opdigtet) og hver udbetaling og betaling siden. Salg og fortjeneste er ikke brugt som saldo.`
        : plan.unexplained === 0 ? 'Din saldo stemmer med demoens bevægelser.'
          : `Din saldo er ${formatKr(Math.abs(plan.unexplained!))} ${plan.unexplained! > 0 ? 'højere' : 'lavere'} end det, demoens ordrer og udgifter forklarer. Forskellen er ikke forklaret; tjek en betaling, der mangler.`),
      h('form', { class: 'pc-inline', onsubmit: (event: Event) => { event.preventDefault(); saveBalance(); } },
        h('label', {}, 'Skriv din banksaldo i dag ', balanceInput, ' kr.'), h('button', { type: 'submit', class: 'button' }, 'Brug min saldo'),
        own.own !== null ? h('button', { type: 'button', class: 'link', onclick: () => { update((p) => { p.cash.own = null; }); redraw(); } }, 'Brug demoens saldo') : null, problem)),
    h('section', { class: 'pd-q', 'data-test': 'cash-forecast' },
      h('h2', {}, 'De næste 15 uger'),
      h('p', { class: 'pd-verdict' }, `Laveste forventede saldo: ${wholeKr(plan.lowest.ore)} den ${dayYear(plan.lowest.date)}.`),
      h('p', { class: 'muted' }, 'En forventning, ikke en garanti. Den bygger på kendte udbetalinger, de seneste fire ugers gennemsnit, aftalte betalinger og et skøn for moms.'),
      balanceChart(plan),
      h('div', { class: 'pc-controls' },
        h('p', { class: 'muted' }, 'Hvad nu hvis salget bliver anderledes?'),
        segmentedDom('Salg frem i tiden', [['100', 'Som nu'], ['90', '10 % lavere'], ['80', '20 % lavere'], ['70', '30 % lavere']] as const, String(own.salesPercent) as '100' | '90' | '80' | '70', (v) => { update((p) => { p.cash.salesPercent = Number(v); }); redraw(); }))),
    h('section', { class: 'pd-q', 'data-test': 'cash-vat' },
      h('h2', {}, 'Moms, der skal betales'),
      h('p', { class: 'pd-verdict' }, `${vat.label} skal betales ${dayYear(vat.due)}.`),
      h('p', {}, `Hidtil skønnet ${formatKr(vat.ore)}${vat.soFar ? ' og stigende, så længe halvåret kører' : ''}. Det er salgsmoms minus et skøn for købsmoms på dine udgifter, ikke penge, du har til rådighed. Halvårlig frist ifølge skat.dk, hentet 1. december 2026; din virksomheds momsperiode kan være en anden.`)),
    h('section', { class: 'pd-q' },
      h('h2', {}, 'Kendte betalinger frem i tiden'),
      h('table', { class: 'pc-table cardable left-2', 'data-test': 'cash-upcoming' },
        h('thead', {}, h('tr', {}, ['Dato', 'Hvad', 'Sikkerhed', 'Beløb'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, plan.upcoming.filter((f) => f.certainty !== 'forventet').slice(0, 14).map(flowRow))),
      h('form', {
        class: 'pc-inline', 'data-test': 'cash-add',
        onsubmit: (event: Event) => {
          event.preventDefault();
          const ore = parseKr((amount as HTMLInputElement).value);
          const when = (date as HTMLInputElement).value;
          if (ore === null || ore === 0 || when <= context.file.today) { addProblem.textContent = ore === null || ore === 0 ? 'Skriv et beløb som 5.000.' : 'Datoen skal være efter i dag.'; addProblem.hidden = false; return; }
          update((p) => { p.cash.extra = [...p.cash.extra, { date: when, label: (label as HTMLInputElement).value.trim() || 'Egen betaling', ore, certainty: 'aftalt' }]; });
          redraw();
        },
      },
      h('strong', {}, 'Tilføj en betaling'), date, label, amount, h('button', { type: 'submit', class: 'button' }, 'Tilføj'),
      own.extra.length ? h('button', { type: 'button', class: 'link', onclick: () => { update((p) => { p.cash.extra = []; }); redraw(); } }, 'Fjern mine betalinger') : null, addProblem)),
    h('section', { class: 'pd-q', 'data-test': 'cash-sources' },
      h('h2', {}, 'Hvad skal til, før det er rigtigt'),
      h('p', { class: 'muted' }, 'Demoen bygger på opdigtede tal og dine indtastninger. En rigtig likviditetsoversigt kræver data, som ikke findes i appen i dag:'),
      h('ul', { class: 'pc-plain' },
        h('li', {}, tag('Manuelt i piloten', 'tag-demo'), ' Banksaldo: butiksejeren skriver den. En bankforbindelse er ikke valgt og ikke bygget.'),
        h('li', {}, tag('Planlagt', 'tag-planned'), ' Shopifys udbetalinger og gebyrer pr. udbetaling (Shopify Payments).'),
        h('li', {}, tag('Planlagt', 'tag-planned'), ' Afregninger fra MobilePay og Klarna.'),
        h('li', {}, tag('Planlagt', 'tag-planned'), ' Leverandørfakturaer og varekøb, fra bogføringen eller indtastet.'),
        h('li', {}, tag('Planlagt', 'tag-planned'), ' Momsperiode og indberettet moms fra bogføringen.'),
        h('li', {}, tag('Manuelt i piloten', 'tag-demo'), ' Planlagte udgifter som løn, husleje og lån.'))));
}

/** Saldo dag for dag: hidtil som hel linje, forventningen som stiplet, "I dag" og laveste punkt. */
function balanceChart(plan: ReturnType<typeof planFor>): HTMLElement {
  const all = [...plan.history, ...plan.ahead];
  const today = plan.history.length - 1;
  const labels = all.map((p) => dayYear(p.date));
  const lowestAt = Math.max(0, all.findIndex((p) => p.date === plan.lowest.date));
  return lineChart({
    question: 'Hvordan udvikler banksaldoen sig?', label: 'Banksaldo hidtil og forventet',
    series: [
      { name: 'Din saldo hidtil', values: all.map((p, i) => (i <= today ? p.ore : null)), labels },
      { name: 'Forventet', forecast: true, values: all.map((p, i) => (i >= today ? p.ore : null)), labels },
    ],
    ticks: all.map((p) => day(p.date)), format: wholeKr,
    marks: [{ index: today, label: 'I dag' }], start: today,
    pin: { index: lowestAt, series: lowestAt <= today ? 0 : 1, label: `Laveste ${wholeKr(plan.lowest.ore)}` },
  });
}
