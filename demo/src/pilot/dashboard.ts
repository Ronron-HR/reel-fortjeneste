/**
 * Overblik: tre spørgsmål i den rækkefølge, en butiksejer stiller dem. Hvor meget tjener jeg? Hvorfor har det
 * ændret sig? Hvad bør jeg undersøge? Det øvrige (alle tal, regnestykket, udviklingen) ligger et klik væk.
 * Perioden og datoerne står altid synlige. Én tråd-visning, få primære tal og højst tre ting at gøre.
 */
import { formatKr, formatTenths, type PeriodReport } from '@reel/engine';
import { contribution, figures, leads, monthly, periodProfit, refundStatus, signedKr, trust, verdict } from '@reel/screens';
import { figureButton, showBreakdown } from '@reel/screens/dom';
import { h, type Child } from '../dom.ts';
import { change } from '../model.ts';
import { dayYear, tag, type Context } from '../ui.ts';
import { both, currentOrder } from '../views/comparisonPage.ts';
import { planFor } from './cash.ts';
import { trendChart } from './charts.ts';
import { impactLine } from './costsPage.ts';
import { compareBar, leadList, resolve, short, trustLine, why, type Resolved } from './shared.ts';
import { pilot } from './state.ts';

const SHORT_MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

/** "+1.234,00 kr. (+12,3 %)" med retning i ord, ikke kun farve. */
export function delta(now: number, before: number, compact = false): HTMLElement {
  const diff = now - before;
  const pct = change(now, before);
  const word = compact ? '' : diff > 0 ? ' mere' : diff < 0 ? ' mindre' : '';
  return h('span', { class: diff > 0 ? 'gain' : diff < 0 ? 'loss' : '', 'data-direction': diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat' },
    diff === 0 ? 'Uændret' : `${signedKr(diff)}${word}`, pct !== null && diff !== 0 ? ` (${pct > 0 ? '+' : ''}${formatTenths(pct)})` : '');
}

type Row = readonly [string, (rep: PeriodReport) => number];

/** Alle tal i begge sammenligninger, foldet væk til man beder om dem. */
function figuresTable(main: PeriodReport, mom: Resolved, yoy: Resolved): HTMLElement {
  const rows: Row[] = [
    ['Salg uden moms', (rep) => rep.totals.net], ['Dækningsbidrag', contribution], ['Resultat før skat', periodProfit],
    ['Annoncer', (rep) => rep.adsTotal], ['Ordrer', (rep) => figures(rep).orders],
  ];
  const cell = (x: Resolved, name: string, value: Row[1]) => {
    if (!x.a?.found || !x.b?.found) return '–';
    const [a, b] = [value(x.a.found.report), value(x.b.found.report)];
    return name === 'Ordrer' ? `${a - b > 0 ? '+' : ''}${a - b}` : delta(a, b);
  };
  const head = (text: string) => h('th', { scope: 'col' }, text || 'Tal');
  return h('details', { class: 'pd-more' },
    h('summary', {}, 'Alle tal i sammenligningen'),
    h('table', { class: 'pd-table cardable' },
      h('thead', {}, h('tr', {}, head(''), head(mom.names[0]), head(`Mod ${mom.names[1]}`), head(`Mod ${yoy.names[1]}`))),
      h('tbody', {}, rows.map(([name, value]) => h('tr', {},
        h('th', { scope: 'row' }, name),
        h('td', { 'data-label': mom.names[0] }, name === 'Ordrer' ? String(value(main)) : formatKr(value(main))),
        h('td', { 'data-label': `Mod ${mom.names[1]}` }, cell(mom, name, value)),
        h('td', { 'data-label': `Mod ${yoy.names[1]}` }, cell(yoy, name, value)))))));
}

export function dashboard(context: Context, redraw: () => void, tour?: () => void): Child {
  const r = resolve(context);
  const [mom, yoy] = [resolve(context, 'maaned'), resolve(context, 'samme-maaned')];
  const main = mom.a!.found!.report;
  const t = trust(main);
  const own = pilot();
  const sheet = (name: string, key: 'result' | 'profit', value: (r: PeriodReport) => number) => () => showBreakdown(both(name, key, mom.a!, mom.b!, value, mom.names), currentOrder(context));

  const line = (res: Resolved, value: (rep: PeriodReport) => number) => {
    if (!res.a?.found || !res.b?.found) return null;
    return h('p', { class: 'pd-vs' }, delta(value(res.a.found.report), value(res.b.found.report)), ' mod ', h('strong', {}, res.names[1]), ' ', h('span', { class: 'pd-range' }, `(${short(res.b.range)})`));
  };
  const figure = (title: string, test: string, value: (rep: PeriodReport) => number, note: string, key: 'result' | 'profit') => h('div', { class: 'pd-figure', 'data-test': test },
    h('dt', {}, title),
    h('dd', { class: 'pd-big' }, figureButton(formatKr(value(main)), title.toLowerCase(), sheet(title, key, value))),
    h('dd', { class: 'pd-note' }, note),
    h('dd', {}, line(mom, value), line(yoy, value)));

  // Undersøgelserne følger den sammenligning, der er valgt til "Hvorfor?"; kan den ikke vises, bruges måned mod måned.
  const chosen = r.a?.found && r.b?.found ? r : mom;
  const found = leads(chosen.a!.found!.report, chosen.b!.found!.report, { a: chosen.names[0], b: chosen.names[1] },
    refundStatus(chosen.a!.found!.computed, chosen.a!.range, context.file.today).open, 3);
  const months = monthly(context.world().report, context.world().range);
  const [thisYear, lastYear] = [months.filter((m) => m.year === 2026), months.filter((m) => m.year === 2025)];
  const series = (list: typeof months, partialYear: boolean) => ({
    values: Array.from({ length: 12 }, (_, i) => list.find((m) => m.month === i + 1)?.contribution ?? null),
    partial: partialYear ? list.filter((m) => m.partial).map((m) => m.month - 1) : [],
  });
  const impact = impactLine(context);
  const plan = planFor(context);

  return h('div', { class: 'pd pd-simple' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Overblik'), h('p', { class: 'muted' }, `Fjordlin · Demobutik · fiktive tal til og med ${short({ from: context.file.today, to: context.file.today })}. `, tour ? h('button', { type: 'button', class: 'link', onclick: tour }, 'Vis rundtur') : null)),
    compareBar(context, r, redraw),
    h('section', { class: 'pd-q', 'aria-labelledby': 'q1', 'data-test': 'q-earn' },
      h('h2', { id: 'q1' }, 'Hvor meget tjener jeg?'),
      h('p', { class: 'pd-verdict', 'data-answer': true }, t.level === 'preliminary' ? 'Foreløbigt: ' : '', verdict(main, mom.b!.found!.report, mom.names[1]),
        ' ', h('span', { class: 'muted' }, `Tal for ${short(mom.a!.range)}.`)),
      h('dl', { class: 'pd-figures' },
        figure('Dækningsbidrag', 'pd-contribution', contribution, 'Salget efter varekøb, fragt, gebyrer og annoncer.', 'result'),
        figure('Resultat før skat', 'pd-profit', periodProfit, 'Efter faste udgifter. Ikke det samme som penge på kontoen.', 'profit')),
      trustLine(main),
      h('p', { class: 'pd-cash', 'data-test': 'cash-line' }, h('strong', {}, `Penge på kontoen: ${formatKr(plan.balance)}`),
        ` · laveste forventede de næste 15 uger ${formatKr(plan.lowest.ore)} (${dayYear(plan.lowest.date)}) `, tag('Koncept', 'tag-concept'), ' ',
        h('a', { class: 'more-link', href: '#/planlaeg' }, 'Hvad har jeg råd til? →')),
      figuresTable(main, mom, yoy)),
    h('section', { class: 'pd-q', 'aria-labelledby': 'q2', 'data-test': 'q-why' },
      h('h2', { id: 'q2' }, 'Hvorfor har det ændret sig?'),
      why(context, r, { fold: true })),
    h('section', { class: 'pd-q', 'aria-labelledby': 'q3', 'data-test': 'q-check' },
      h('h2', { id: 'q3' }, 'Hvad bør jeg undersøge?'),
      impact ? h('p', { class: 'pd-act', 'data-test': 'cost-prompt' }, h('strong', {}, impact.text), ' Udfyld dem for at gøre tallene sikrere. ', h('a', { class: 'more-link', href: '#/omkostninger' }, 'Udfyld kostpriser →')) : null,
      h('p', { class: 'muted' }, 'Det, tallene peger på. De siger ikke, hvad der skete, kun hvor det kan betale sig at kigge efter.'),
      leadList(found)),
    h('details', { class: 'pd-more pd-trend' },
      h('summary', {}, 'Udviklingen i dækningsbidraget, måned for måned'),
      trendChart({
        now: { name: '2026', ...series(thisYear, true) }, before: { name: '2025', ...series(lastYear, false) }, labels: SHORT_MONTHS.map((m) => m),
        label: 'Dækningsbidrag pr. måned, 2026 mod 2025',
      }),
      h('p', {}, h('a', { class: 'more-link', href: '#/udvikling' }, 'Udviklingen måned for måned og år for år →'), ' ',
        h('a', { class: 'more-link', href: '#/noegletal' }, 'Alle nøgletal og grafer →'))),
    own.onboarding === 'faerdig' || own.onboarding === 'sprunget-over' ? null : h('p', { class: 'pd-setup' }, 'Opsætningen er ikke færdig. ', h('a', { href: '#/start' }, 'Fortsæt opsætningen')));
}
