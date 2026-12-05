/**
 * Byggeklodser, som flere pilotskærme deler: den valgte sammenligning med de præcise datoer, "Hvorfor?"-
 * trådene og tillidslinjen. Tal kommer fra tidslinjen (world.ts) og motorens rapporter; her regnes intet om.
 */
import { formatKr, type PeriodReport, type Range } from '@reel/engine';
import { bridgeChart } from '../app/bridgeChart.ts';
import { financeBridge, type BridgeKind } from '../app/bridge.ts';
import { type Observation } from '../app/observations.ts';
import {
  comparison, rangeText, signedKr, trust,
  type Comparison, type Lead, type ModeId, type BridgeKey,
} from '@reel/screens';
import { figureButton, showBreakdown } from '@reel/screens/dom';
import { CAMPAIGN_PERIODS } from '../../data/pilot.ts';
import { h, type Child } from '../dom.ts';
import { tag, type Context } from '../ui.ts';
import { both, currentOrder, STEP_AMOUNT, status, type Side } from '../views/comparisonPage.ts';
import { definition } from '../app/dictionary.ts';
import { roundAmounts } from '../app/metrics.ts';
import { lengthOf } from '../app/period.ts';
import { isEvent, resolveView } from '../app/range.ts';
import { effectiveView } from '../app/view.ts';
import type { World } from './world.ts';


/** "1.–22. nov. 2026" når perioden ligger i én måned, ellers den fulde tekst. */
export function short(range: Range): string {
  if (range.from === range.to) return rangeText(range);
  if (range.from.slice(0, 7) === range.to.slice(0, 7)) {
    const month = new Intl.DateTimeFormat('da-DK', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${range.to}T00:00:00Z`));
    return `${Number(range.from.slice(8))}.–${Number(range.to.slice(8))}. ${month}`;
  }
  return rangeText(range);
}

export interface Resolved {
  cmp: Comparison;
  a: Side | null;
  b: Side | null;
  w: World;
  /** A og B med nyeste først eller byttet, som butiksejeren har valgt. */
  names: readonly [string, string];
  /** Er sammenligningen kortet ned til lige så mange forløbne dage, eller er perioderne ikke lige lange: en kort note til grafens aflæsning. */
  adjusted: string | null;
}


/** Noten til grafens aflæsning, når perioderne er justeret efter forløbne dage eller ikke er lige lange. */
export function adjustmentNote(res: { a: Range | null; b: Range | null; bName: string; full: { adjusted: boolean } }): string | null {
  if (!res.a || !res.b) return null;
  const [na, nb] = [lengthOf(res.a), lengthOf(res.b)];
  if (res.full.adjusted) return `Justeret efter forløbne dage: kun de første ${nb} dage af ${res.bName} er med, så begge perioder er lige lange.`;
  return na === nb ? null : `Perioderne er ikke lige lange (${na} og ${nb} dage); punkterne står side om side i rækkefølge.`;
}

export function sideOf(w: World, range: Range): Side {
  return { range, state: 'data', found: w.covered(range) };
}

export function resolve(context: Context, modeOverride?: ModeId): Resolved {
  const w = context.world();
  if (modeOverride !== undefined) {
    const cmp = comparison(modeOverride, w.today, w.range, { campaigns: CAMPAIGN_PERIODS, pick: ['optakt-26', 'optakt-25'] });
    return { cmp, a: cmp.ready && cmp.a ? sideOf(w, cmp.a) : null, b: cmp.ready && cmp.b ? sideOf(w, cmp.b) : null, w, names: [cmp.aName, cmp.bName] as const, adjusted: null };
  }
  const v = effectiveView(context.query);
  // Kun kampagnen (optakten) har sin egen sammenligning af to markerede kampagner; alt andet regnes i period.ts.
  if (isEvent(v.period)) {
    const cmp = comparison('kampagner', w.today, w.range, { campaigns: CAMPAIGN_PERIODS, pick: ['optakt-26', 'optakt-25'] });
    return { cmp, a: cmp.ready && cmp.a ? sideOf(w, cmp.a) : null, b: cmp.ready && cmp.b ? sideOf(w, cmp.b) : null, w, names: [cmp.aName, cmp.bName] as const, adjusted: null };
  }
  const res = resolveView(v, w.today, w.range.from);
  const [sa, sb] = [res.a ? sideOf(w, res.a) : null, res.b ? sideOf(w, res.b) : null];
  // Uden sammenligning (valgt: Ingen) er perioden alene nok.
  const covered = !!sa?.found && (!res.b || !!sb?.found);
  const missing = res.a && !sa?.found ? 'Der er ingen data for perioden endnu.' : res.b && !sb?.found ? `Der er ingen data for sammenligningsperioden (data starter ${rangeText({ from: w.range.from, to: w.range.from }).replace(/ til .*/, '')}).` : null;
  const cmp: Comparison = {
    id: 'egen', name: 'Valgt periode', a: res.a, b: res.b, aName: res.aName, bName: res.bName,
    ready: covered && !res.problem, note: res.problem ?? missing ?? res.note, instead: null,
  };
  return { cmp, a: cmp.ready ? sa : null, b: cmp.ready ? sb : null, w, names: [res.aName, res.bName] as const, adjusted: adjustmentNote(res) };
}

/** "Kan jeg stole på tallene?": hvor meget er kendt, skønnet eller mangler. */
export function trustLine(report: PeriodReport, href = '#/omkostninger'): HTMLElement {
  const t = trust(report);
  const all = t.actual + t.estimated + t.missing || 1;
  const width = (n: number) => `${((n / all) * 100).toFixed(1)}%`;
  return h('div', { class: `trust ${t.level}`, 'data-test': 'trust', 'data-level': t.level },
    h('p', { class: 'trust-head' }, h('strong', {}, roundAmounts(t.headline)), ' ', roundAmounts(t.detail)),
    h('div', { class: 'trust-bar', role: 'img', 'aria-label': `${t.actual} kendte, ${t.estimated} skønnede og ${t.missing} manglende omkostningsbeløb` },
      h('span', { class: 'is-known', style: `width:${width(t.actual)}` }),
      h('span', { class: 'is-estimate', style: `width:${width(t.estimated)}` }),
      h('span', { class: 'is-missing', style: `width:${width(t.missing)}` })),
    h('p', { class: 'trust-key' },
      h('span', { class: 'k-known' }, `Kendt ${t.actual}`), h('span', { class: 'k-estimate' }, `Skøn ${t.estimated}`), h('span', { class: 'k-missing' }, `Mangler ${t.missing}`),
      h('a', { href }, t.level === 'complete' ? 'Se omkostninger' : 'Ret og udfyld')));
}

const AMOUNT_KEY: Partial<Record<BridgeKind, BridgeKey>> = { sales: 'sales', cogs: 'cogs', shipping: 'shipping', ads: 'ads', missing: 'heldOut' };

/**
 * Hvad ændrede sig? Resultat før skat fra forrige periode til nuværende som vandfald (bridge.ts), og posterne bag i en tabel,
 * der summerer til forskellen til øre. Siger kun, hvad der er sket i tallene, aldrig hvorfor kunderne handlede.
 */
export function why(context: Context, r: Resolved, options: { fold?: boolean; compact?: boolean } = {}): HTMLElement {
  const foldable = (table: HTMLElement): HTMLElement => (options.fold ? h('details', { class: 'pd-more' }, h('summary', {}, 'Vis regnestykket med øre'), table) : table);
  if (!r.a || !r.b) return h('p', { class: 'state' }, r.cmp.note ?? 'Der er ingen sammenligning at vise.');
  const [a, b] = [r.a, r.b];
  const bridge = financeBridge(a.found!.report, b.found!.report);
  const href = currentOrder(context);
  const open = (kind: BridgeKind): void => {
    const key = AMOUNT_KEY[kind];
    if (key) showBreakdown(both(bridge.rows.find((row) => row.kind === kind)?.label ?? kind, key, a, b, STEP_AMOUNT[key], r.names), href);
  };
  const preliminary = trust(a.found!.report).level === 'preliminary';
  return h('div', { class: 'pc-why', 'data-test': 'why' },
    bridgeChart({ bridge, names: [r.names[0], r.names[1]], dates: [short(a.range), short(b.range)], onOpen: open, preliminary }),
    foldable(h('table', { class: 's-gap-table', 'data-test': 'bridge-table' },
      h('caption', {}, `Fra Resultat før skat i ${r.names[1]} til ${r.names[0]}`),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Post'), h('th', { scope: 'col' }, 'Virkning'))),
      h('tbody', {},
        h('tr', { class: 'sum' }, h('th', { scope: 'row' }, 'Resultat før skat, før', h('small', {}, r.names[1])), h('td', { 'data-ore': String(bridge.before) }, formatKr(bridge.before))),
        bridge.rows.map((row) => h('tr', { 'data-key': row.kind },
          h('th', { scope: 'row' }, row.label, h('small', {}, `nu ${formatKr(row.after)}, før ${formatKr(row.before)}`)),
          h('td', { class: row.effect > 0 ? 'gain' : row.effect < 0 ? 'loss' : '', 'data-ore': String(row.effect) },
            row.effect !== 0 && AMOUNT_KEY[row.kind] ? figureButton(signedKr(row.effect), row.label.toLowerCase(), () => open(row.kind)) : signedKr(row.effect)))),
        h('tr', { class: 'sum' }, h('th', { scope: 'row' }, 'Resultat før skat, nu', h('small', {}, r.names[0])), h('td', { 'data-ore': String(bridge.after) }, formatKr(bridge.after)))))),
    options.compact ? null : h('p', { class: 'muted' }, `Resultat før skat: ${definition('profit').meaning} Dækningsbidrag: ${definition('contribution').meaning}`));
}

/** Refunderinger og perioder, der ikke er færdige, i klar tekst. */
export const periodStatus = (context: Context, r: Resolved): Child =>
  r.a && r.b ? status(context, r.a, r.b, r.names) : null;

export { tag };

/** Det, tallene peger på, den største først. Hver har et link til stedet, hvor det kan undersøges. */
/** Anbefalingerne som tre-trins iagttagelser (hvad skete der, hvorfor betyder det noget, hvad kan jeg undersøge). */
export function observationList(list: Observation[]): HTMLElement {
  if (!list.length) return h('p', { class: 'state' }, 'Intet skiller sig ud i denne sammenligning.');
  return h('ol', { class: 'pd-leads', 'data-test': 'observations' }, list.map((o, i) => h('li', { class: 'pd-lead', 'data-kind': o.id.split('-')[0] },
    h('span', { class: 'pd-n' }, String(i + 1)),
    h('div', {},
      // Kort og handlingsorienteret: hvad skete der, og det næste skridt som link. Hvorfor det betyder noget ligger bag "Hvorfor?".
      h('p', { class: 'pd-obs', 'data-test': 'obs-what' }, o.what),
      h('p', { class: 'pd-obs-next' }, h('a', { class: 'more-link', href: o.href, 'data-test': 'obs-next' }, `${o.check} →`)),
      h('details', { class: 'pd-why' }, h('summary', {}, 'Hvorfor?'), h('p', { class: 'muted' }, o.why))))));
}

export function leadList(found: Lead[]): HTMLElement {
  if (!found.length) return h('p', { class: 'state' }, 'Intet skiller sig ud i denne sammenligning.');
  return h('ol', { class: 'pd-leads' }, found.map((l, i) => h('li', { class: `pd-lead ${l.kind}`, 'data-kind': l.kind },
    h('span', { class: 'pd-n' }, String(i + 1)),
    h('div', {}, h('h3', {}, roundAmounts(l.title)), h('p', {}, roundAmounts(l.observed)), h('p', { class: 'muted' }, l.check), h('p', {}, h('a', { class: 'more-link', href: l.href }, `${l.action} →`))))));
}
