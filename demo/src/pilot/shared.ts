/**
 * Byggeklodser, som flere pilotskærme deler: den valgte sammenligning med de præcise datoer, "Hvorfor?"-
 * trådene og tillidslinjen. Tal kommer fra tidslinjen (world.ts) og motorens rapporter; her regnes intet om.
 */
import { formatKr, type PeriodReport, type Range } from '@reel/engine';
import {
  campaignFlow, campaignResult, comparison, gapSentence, rangeText, signedKr, trust,
  type CampaignResult, type Comparison, type Lead, type ModeId, type BridgeKey,
} from '@reel/screens';
import { figureButton, showBreakdown } from '@reel/screens/dom';
import { CAMPAIGN_PERIODS } from '../../data/pilot.ts';
import { h, type Child } from '../dom.ts';
import { bridgeFigure, motionButton } from '../studio/threads.ts';
import { tag, type Context } from '../ui.ts';
import { both, currentOrder, STEP_AMOUNT, status, type Side } from '../views/comparisonPage.ts';
import { waterfall } from '../app/charts.ts';
import { roundAmounts, wholeKr } from '../app/metrics.ts';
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
}

export function sideOf(w: World, range: Range): Side {
  return { range, state: 'data', found: w.covered(range) };
}

export function resolve(context: Context, modeOverride?: ModeId): Resolved {
  const w = context.world();
  if (modeOverride !== undefined) {
    const cmp = comparison(modeOverride, w.today, w.range, { campaigns: CAMPAIGN_PERIODS, pick: ['optakt-26', 'optakt-25'] });
    return { cmp, a: cmp.ready && cmp.a ? sideOf(w, cmp.a) : null, b: cmp.ready && cmp.b ? sideOf(w, cmp.b) : null, w, names: [cmp.aName, cmp.bName] as const };
  }
  const v = effectiveView(context.query);
  if (isEvent(v.period)) {
    const mode: ModeId = v.period === 'black-friday' ? 'black-friday' : v.period === 'black-week' ? 'black-week' : 'kampagner';
    const cmp = comparison(mode, w.today, w.range, { campaigns: CAMPAIGN_PERIODS, pick: ['optakt-26', 'optakt-25'] });
    return { cmp, a: cmp.ready && cmp.a ? sideOf(w, cmp.a) : null, b: cmp.ready && cmp.b ? sideOf(w, cmp.b) : null, w, names: [cmp.aName, cmp.bName] as const };
  }
  const res = resolveView(v, w.today);
  const [sa, sb] = [res.a ? sideOf(w, res.a) : null, res.b ? sideOf(w, res.b) : null];
  const covered = !!sa?.found && !!sb?.found;
  const missing = res.a && !sa?.found ? 'Der er ingen data for perioden endnu.' : res.b && !sb?.found ? `Der er ingen data for sammenligningsperioden (data starter ${rangeText({ from: w.range.from, to: w.range.from }).replace(/ til .*/, '')}).` : null;
  const cmp: Comparison = {
    id: 'egen', name: 'Valgt periode', a: res.a, b: res.b, aName: res.aName, bName: res.bName,
    ready: covered && !res.problem, note: res.problem ?? missing ?? res.note, instead: null,
  };
  return { cmp, a: cmp.ready ? sa : null, b: cmp.ready ? sb : null, w, names: [res.aName, res.bName] as const };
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

const stepLabel = (result: CampaignResult, key: BridgeKey): string =>
  key === 'sales' ? (result.sales.change > 0 ? 'Mersalg' : 'Mindre salg') : result.costs.find((s) => s.key === key)!.label;

/**
 * Hvorfor ændrede tallet sig? Salget og dækningsbidraget, forskellen som tråde, og posterne bag, så de
 * summerer til forskellen. Siger kun, hvad der er sket i tallene, aldrig hvorfor kunderne handlede.
 */
export function why(context: Context, r: Resolved, options: { fold?: boolean } = {}): HTMLElement {
  const foldable = (table: HTMLElement): HTMLElement => (options.fold ? h('details', { class: 'pd-more' }, h('summary', {}, 'Vis regnestykket'), table) : table);
  if (!r.a || !r.b) return h('p', { class: 'state' }, r.cmp.note ?? 'Der er ingen sammenligning at vise.');
  const [a, b] = [r.a, r.b];
  const result = campaignResult(a.found!.report, b.found!.report);
  const sentence = gapSentence(result);
  const href = currentOrder(context);
  const open = (key: BridgeKey) => showBreakdown(both(stepLabel(result, key), key, a, b, STEP_AMOUNT[key], r.names), href);
  const detail = (key: BridgeKey) => `nu ${formatKr(STEP_AMOUNT[key](a.found!.report))}, før ${formatKr(STEP_AMOUNT[key](b.found!.report))}`;
  const flow = campaignFlow(result);
  const rows = [...(result.sales.change === 0 ? [] : [{ key: 'sales' as const, effect: result.sales.change }]), ...result.costs];
  return h('div', { class: 'pc-why', 'data-test': 'why' },
    h('p', { class: 'pc-gap' }, h('span', {}, roundAmounts(sentence.happened)), ' ', h('strong', {}, roundAmounts(sentence.open))),
    waterfall({
      label: `Fra dækningsbidraget i ${r.names[1]} til ${r.names[0]}`,
      start: { label: `Dækningsbidrag ${r.names[1]}`, value: result.contribution.before, note: short(b.range) },
      steps: rows.map((row) => ({ label: stepLabel(result, row.key), value: row.effect, note: roundAmounts(detail(row.key)) })),
      end: { label: `Dækningsbidrag ${r.names[0]}`, value: result.contribution.now, note: short(a.range) },
      onOpen: (i) => open(rows[i]!.key),
      format: wholeKr,
    }),
    flow ? h('details', { class: 'pd-more', 'data-test': 'threads' }, h('summary', {}, 'Vis som tråde (valgfri forklaring)'), h('div', { class: 's-dark' },
      bridgeFigure({
        flow,
        label: `Tråde fra dækningsbidraget i ${r.names[1]} til ${r.names[0]}. Tallene står i tabellen under.`,
        start: { label: 'Dækningsbidrag før', value: formatKr(result.contribution.before), detail: `${r.names[1]}, ${short(b.range)}` },
        end: { label: 'Dækningsbidrag nu', value: formatKr(result.contribution.now), detail: `${r.names[0]}, ${short(a.range)}` },
        text: (key, ore, joins) => ({ label: stepLabel(result, key), value: signedKr(joins ? ore : -ore), detail: detail(key) }),
        open,
      }),
      h('p', { class: 's-unit' }, `Hver hel tråd er ${formatKr(flow.unit)} Tryk på en post for ordrerne bag.`),
      motionButton())
) : null,
    foldable(h('table', { class: 's-gap-table' },
      h('caption', {}, `Fra dækningsbidraget i ${r.names[1]} til ${r.names[0]}`),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Post'), h('th', { scope: 'col' }, 'Virkning'))),
      h('tbody', {},
        h('tr', { class: 'sum' }, h('th', { scope: 'row' }, `Dækningsbidrag før`, h('small', {}, r.names[1])), h('td', { 'data-ore': String(result.contribution.before) }, formatKr(result.contribution.before))),
        rows.map((row) => h('tr', { 'data-key': row.key },
          h('th', { scope: 'row' }, stepLabel(result, row.key), h('small', {}, detail(row.key))),
          h('td', { class: row.effect > 0 ? 'gain' : 'loss', 'data-ore': String(row.effect) },
            figureButton(signedKr(row.effect), stepLabel(result, row.key).toLowerCase(), () => open(row.key))))),
        h('tr', { class: 'sum' }, h('th', { scope: 'row' }, `Dækningsbidrag nu`, h('small', {}, r.names[0])), h('td', { 'data-ore': String(result.contribution.now) }, formatKr(result.contribution.now)))))),
    h('p', { class: 'muted' }, 'Dækningsbidrag er salg uden moms efter varekøb, fragt, gebyrer, pakning og annoncer. Faste udgifter trækkes fra bagefter. En sammenhæng i tallene er ikke en årsag.'));
}

/** Refunderinger og perioder, der ikke er færdige, i klar tekst. */
export const periodStatus = (context: Context, r: Resolved): Child =>
  r.a && r.b ? status(context, r.a, r.b, r.names) : null;

export { tag };

/** Det, tallene peger på, den største først. Hver har et link til stedet, hvor det kan undersøges. */
export function leadList(found: Lead[]): HTMLElement {
  if (!found.length) return h('p', { class: 'state' }, 'Intet skiller sig ud i denne sammenligning.');
  return h('ol', { class: 'pd-leads' }, found.map((l, i) => h('li', { class: `pd-lead ${l.kind}`, 'data-kind': l.kind },
    h('span', { class: 'pd-n' }, String(i + 1)),
    h('div', {}, h('h3', {}, roundAmounts(l.title)), h('p', {}, roundAmounts(l.observed)), h('p', { class: 'muted' }, l.check), h('p', {}, h('a', { class: 'more-link', href: l.href }, `${l.action} →`))))));
}
