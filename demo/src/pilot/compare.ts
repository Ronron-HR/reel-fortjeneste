/**
 * Sammenlign: to perioder side om side, med de præcise datoer. Her ligger alle sammenligninger samlet: måned
 * mod måned, år mod år, Black Friday, kampagner og egne datoer. Kampagnen er én af dem, ikke hele produktet.
 */
import { trendCard } from '../app/trendCard.ts';
import { layout } from '../app/view.ts';
import { planFor } from './cash.ts';
import { pilot } from './state.ts';
import { formatRatio } from '../app/format.ts';
import { formatKr, formatTenths, marginTenths, type PeriodReport } from '@reel/engine';
import { contribution, figures, periodProfit, productMoves, signedKr } from '@reel/screens';
import { figureButton, showBreakdown } from '@reel/screens/dom';
import { h, type Child } from '../dom.ts';
import { both, currentOrder } from '../views/comparisonPage.ts';
import { type Context } from '../ui.ts';
import { delta } from './delta.ts';
import { compareBar } from '../app/viewBar.ts';
import { observations } from '../app/observations.ts';
import { bridgeVerdict, financeBridge } from '../app/bridge.ts';
import { wholeKr } from '../app/metrics.ts';
import { observationList, periodStatus, resolve, short, trustLine, why } from './shared.ts';
import { quarterSection } from './quarterTable.ts';

export function comparePage(context: Context, redraw: () => void): Child {
  const r = resolve(context);
  const ctx = { world: context.world(), metaConnected: pilot().meta.status === 'connected', plan: planFor(context) };
  const quarters = quarterSection(ctx, { today: context.file.today, dataFrom: ctx.world.range.from }, redraw);
  const head = [
    h('header', { class: 'pd-head' },
      h('h1', {}, 'Sammenlign')),
    compareBar(context, r, redraw),
  ];
  if (r.a?.found && !r.cmp.b) {
    // Ingen sammenligning valgt: periodens egne tal, uden ændringer og uden bro.
    const rep = r.a.found.report;
    const alone = (title: string, test: string, value: number) => h('div', { class: 'pd-figure', 'data-test': test }, h('dt', {}, title), h('dd', { class: 'pd-big' }, formatKr(value)), h('dd', { class: 'muted' }, `${r.names[0]}, ${short(r.a!.range)}`));
    return h('div', { class: 'pd' }, head,
      h('section', { class: 'pd-q', 'data-test': 'period-only' },
        h('p', { class: 'muted' }, 'Ingen sammenligning er valgt, så der vises kun perioden. Vælg en under Sammenlign med for at se, hvad der ændrede sig.'),
        h('dl', { class: 'pd-figures three' },
          alone('Omsætning (ekskl. moms)', 'only-sales', rep.totals.net), alone('Dækningsbidrag', 'only-contribution', contribution(rep)), alone('Resultat før skat', 'only-profit', periodProfit(rep)))),
      trendCard({ r, ctx, ids: layout().ids, redraw, testId: 'eco-trend' }), quarters);
  }
  if (!r.a?.found || !r.b?.found) return h('div', { class: 'pd' }, head, h('p', { class: 'state', role: 'status' }, r.cmp.note ?? 'Vælg en sammenligning.'), quarters);
  const [a, b] = [r.a, r.b];
  const [ra, rb] = [a.found!.report, b.found!.report];
  const open = (name: string, key: 'sales' | 'result' | 'profit', value: (rep: PeriodReport) => number) => () =>
    showBreakdown(both(name, key, a, b, value, r.names), currentOrder(context));
  const figure = (title: string, test: string, key: 'sales' | 'result' | 'profit', value: (rep: PeriodReport) => number) => h('div', { class: 'pd-figure', 'data-test': test },
    h('dt', {}, title),
    h('dd', { class: 'pd-big' }, figureButton(formatKr(value(ra)), `${title.toLowerCase()} ${r.names[0]}`, open(title, key, value))),
    h('dd', {}, `${r.names[1]}: ${formatKr(value(rb))}`),
    h('dd', {}, delta(value(ra), value(rb))));
  const moves = productMoves(ra, rb).slice(0, 6);
  const [fa, fb] = [figures(ra), figures(rb)];
  const ratio = formatRatio;
  return h('div', { class: 'pd' }, head,
    h('section', { class: 'pd-q' },
      h('p', { class: 'pd-verdict', 'data-answer': true }, bridgeVerdict(financeBridge(ra, rb), r.names[1], wholeKr), ' ', h('span', { class: 'muted' }, `${short(a.range)} mod ${short(b.range)}.`)),
      h('dl', { class: 'pd-figures three' },
        figure('Omsætning (ekskl. moms)', 'cmp-sales', 'sales', (rep) => rep.totals.net),
        figure('Dækningsbidrag', 'cmp-contribution', 'result', contribution),
        figure('Resultat før skat', 'cmp-profit', 'profit', periodProfit)),
      h('details', { class: 'pd-more' }, h('summary', {}, 'Datagrundlag og vilkår for sammenligningen'), trustLine(ra), periodStatus(context, r))),
    trendCard({ r, ctx, ids: layout().ids, redraw, testId: 'eco-trend' }),
    quarters,
    h('section', { class: 'pd-q' }, h('h2', {}, 'Hvor blev forskellen af?'), why(context, r, { fold: true, compact: true })),
    h('section', { class: 'pd-q' },
      h('h2', {}, 'Varerne bag ændringen'),
      h('p', { class: 'muted' }, 'Fortjenesten pr. vare efter annoncer. Varer med mindre salg kan stadig have givet mere, hvis de var billigere at sælge.'),
      h('table', { class: 'pc-table cardable', 'data-test': 'product-moves' },
        h('thead', {}, h('tr', {}, ['Vare', r.names[0], r.names[1], 'Ændring', 'Solgt'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, moves.map((m) => h('tr', {},
          h('th', { scope: 'row' }, h('a', { href: `#/produkt/${m.productId}` }, m.title)),
          h('td', { 'data-label': r.names[0] }, formatKr(m.now)), h('td', { 'data-label': r.names[1] }, formatKr(m.before)),
          h('td', { 'data-label': 'Ændring', class: m.change > 0 ? 'gain' : m.change < 0 ? 'loss' : '' }, signedKr(m.change)),
          h('td', { 'data-label': 'Solgt' }, `${m.unitsNow} mod ${m.unitsBefore} stk.`)))))),
    h('section', { class: 'pd-q' },
      h('h2', {}, 'Annoncer i samme periode'),
      h('dl', { class: 'pd-pairs' },
        h('div', {}, h('dt', {}, 'Annoncer i alt'), h('dd', {}, formatKr(fa.ads), ' mod ', formatKr(fb.ads))),
        h('div', {}, h('dt', {}, 'Salg pr. annoncekrone (MER)'), h('dd', {}, ratio(fa.mer), ' mod ', ratio(fb.mer))),
        h('div', {}, h('dt', {}, 'Annoncer som andel af salget'), h('dd', {}, formatTenths(marginTenths(ra.adsTotal, ra.totals.net)), ' mod ', formatTenths(marginTenths(rb.adsTotal, rb.totals.net))))),
      h('p', {}, h('a', { class: 'more-link', href: '#/meta' }, 'Se kampagnerne i Meta →'))),
    h('section', { class: 'pd-q' }, h('h2', {}, 'Hvad bør jeg undersøge?'), observationList(observations({ now: ra, before: rb, names: [r.names[0], r.names[1]] }))),
    h('p', { class: 'pd-links' },
      h('a', { class: 'more-link', href: `#/sammenligning?valg=egen&a-fra=${a.range.from}&a-til=${a.range.to}&b-fra=${b.range.from}&b-til=${b.range.to}` }, 'Dag for dag og vare for vare →'), ' ',
      h('a', { class: 'more-link', href: '#/kampagne' }, 'Kampagneforløbet, trin for trin →')));
}
