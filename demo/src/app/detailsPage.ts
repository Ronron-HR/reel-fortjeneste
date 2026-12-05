/**
 * Regnskab i detaljer med den globale periode: samme periodevælger, kanaltabel, bundlinje og bro som Overblik, regnet på den
 * fælles økonomimotor. Dækker data ikke perioden, siger siden det (resolve), i stedet for at vise andre tal. Den gamle side med
 * regneeksemplet (tre ordrer, ?periode=facit) findes stadig som kontrol og linkes til nederst.
 */
import { h, type Child } from '../dom.ts';
import { planFor } from '../pilot/cash.ts';
import { resolve, trustLine, why } from '../pilot/shared.ts';
import { pilot } from '../pilot/state.ts';
import { type Context } from '../ui.ts';
import { overviewExport, sourcedStatement } from '../views/details.ts';
import { attributionCard } from './attributionCard.ts';
import { showBottomLine } from './bottomLine.ts';
import { bridgeVerdict, financeBridge } from './bridge.ts';
import { wholeKr } from './metrics.ts';
import { statementCard } from './statementCard.ts';
import { short } from '../pilot/shared.ts';

export function accountingDetails(context: Context, redraw: () => void): Child {
  const r = resolve(context);
  const ctx = { metaConnected: pilot().meta.status === 'connected', plan: planFor(context) };
  const a = r.a?.found;
  const b = r.b?.found;
  const open = (): void => { if (a && r.a) showBottomLine(a.report, a.data, `${r.names[0]} (${short(r.a.range)})`); };
  const bridge = a && b
    ? h('section', { class: 'card', 'aria-labelledby': 'dt-why', 'data-test': 'q-why' }, h('h2', { id: 'dt-why' }, 'Hvad ændrede sig?'),
      h('p', { class: 'pd-verdict', 'data-answer': true }, bridgeVerdict(financeBridge(a.report, b.report), r.names[1], wholeKr)), why(context, r, { fold: true, compact: true }))
    : h('section', { class: 'card' }, h('h2', {}, 'Hvad ændrede sig?'), h('p', { class: 'state' }, r.cmp.note ?? 'Vælg en sammenligning for at se, hvad der ændrede sig.'));
  return h('div', { class: 'pd pd-app ov dt', 'data-test': 'accounting-details' },
    h('div', { class: 'ov-body' },
      h('div', { class: 'ov-main' },
        a ? statementCard({ r, open }) : h('section', { class: 'card' }, h('p', { class: 'state' }, r.cmp.note ?? 'Der er ingen data for perioden.')),
        attributionCard({ r, metaConnected: ctx.metaConnected, redraw }),
        bridge,
        a ? h('section', { class: 'card dt-sources', 'aria-labelledby': 'dt-src' },
          h('h2', { id: 'dt-src' }, 'Regnestykke og eksport'),
          overviewExport(a.report), sourcedStatement(a.report, false), trustLine(a.report, '#/omkostninger')) : null,
        h('p', { class: 'muted dt-links' }, 'Regneeksempel med tre ordrer og afstemning mod butikken: ', h('a', { href: '#/okonomi?fane=detaljer&periode=facit' }, 'Åbn regneeksemplet'), '. ',
          h('a', { href: '#/tab' }, 'Ordrer med tab: se hvorfor →')))));
}
