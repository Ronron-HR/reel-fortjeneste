/**
 * Byggeklodser, som flere pilotskærme deler: den valgte sammenligning med de præcise datoer, "Hvorfor?"-
 * trådene og tillidslinjen. Tal kommer fra tidslinjen (world.ts) og motorens rapporter; her regnes intet om.
 */
import { formatKr, type PeriodReport, type Range } from '@reel/engine';
import {
  campaignFlow, campaignResult, comparison, gapSentence, MODE_NAMES, rangeText, signedKr, trust,
  type CampaignResult, type Comparison, type Lead, type ModeId, type BridgeKey,
} from '@reel/screens';
import { figureButton, showBreakdown } from '@reel/screens/dom';
import { CAMPAIGN_PERIODS } from '../../data/pilot.ts';
import { h, type Child } from '../dom.ts';
import { bridgeFigure, motionButton } from '../studio/threads.ts';
import { tag, type Context } from '../ui.ts';
import { both, currentOrder, STEP_AMOUNT, status, type Side } from '../views/comparisonPage.ts';
import { pilot, update } from './state.ts';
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
  const own = pilot().comparison;
  const id = modeOverride ?? own.mode;
  const cmp = comparison(id, w.today, w.range, {
    custom: own.from && own.to && own.a && own.b ? { a: { from: own.a, to: own.b }, b: { from: own.from, to: own.to } } : undefined,
    campaigns: CAMPAIGN_PERIODS, pick: [own.pickA, own.pickB],
  });
  const swapped = modeOverride === undefined && own.swap && cmp.ready;
  const [a, b] = swapped ? [cmp.b, cmp.a] : [cmp.a, cmp.b];
  const names = swapped ? [cmp.bName, cmp.aName] as const : [cmp.aName, cmp.bName] as const;
  return { cmp, a: cmp.ready && a ? sideOf(w, a) : null, b: cmp.ready && b ? sideOf(w, b) : null, w, names };
}

const GROUPS: { title: string; ids: ModeId[] }[] = [
  { title: 'Måned for måned', ids: ['maaned', 'sidste-maaned', 'forrige'] },
  { title: 'Mod sidste år', ids: ['samme-maaned', 'sidste-aar', 'aar-til-dato', 'helaar'] },
  { title: 'Begivenheder og kampagner', ids: ['optakt', 'black-friday', 'black-week', 'kampagner'] },
  { title: 'Dine egne datoer', ids: ['egen'] },
];

/** Den valgte sammenligning med datoerne, og en menu, der viser, hvad der kan vælges og hvorfor ikke resten. */
export function compareBar(context: Context, r: Resolved, redraw: () => void): HTMLElement {
  const own = pilot().comparison;
  const pick = (mode: ModeId) => { update((p) => { p.comparison.mode = mode; p.comparison.swap = false; }); redraw(); };
  const shown = (id: ModeId) => resolve(context, id);
  const item = (id: ModeId) => {
    const c = id === own.mode ? r.cmp : shown(id).cmp;
    return h('li', { class: id === own.mode ? 'on' : '' },
      h('button', { type: 'button', 'aria-pressed': String(id === own.mode), disabled: !c.ready && id !== 'egen' && id !== 'kampagner', onclick: () => pick(id) }, MODE_NAMES[id]),
      c.ready && c.a && c.b ? h('small', {}, `${short(c.a)} mod ${short(c.b)}`) : h('small', {}, c.note ?? ''));
  };
  const [a, b] = [r.a?.range, r.b?.range];
  return h('section', { class: 'pc-bar', 'aria-label': 'Sammenligning', 'data-test': 'compare-bar' },
    h('p', { class: 'pc-name' }, MODE_NAMES[own.mode]),
    h('p', { class: 'pc-dates', 'aria-live': 'polite' },
      a && b ? [h('strong', {}, r.names[0] || short(a)), ' ', h('span', {}, short(a)), h('span', { class: 'pc-vs' }, 'mod'), h('strong', {}, r.names[1] || short(b)), ' ', h('span', {}, short(b))]
        : h('span', { class: 'pc-none' }, r.cmp.note ?? 'Ingen sammenligning')),
    own.mode === 'egen' && customForm(redraw),
    own.mode === 'kampagner' && campaignForm(redraw),
    r.cmp.ready && r.cmp.note && h('p', { class: 'pc-note' }, r.cmp.note),
    !r.cmp.ready && r.cmp.instead && h('p', { class: 'pc-note' },
      h('button', { type: 'button', class: 'link', onclick: () => pick(r.cmp.instead!) }, `Vis ${MODE_NAMES[r.cmp.instead!].toLowerCase()} i stedet`)),
    h('details', { class: 'pc-menu' },
      h('summary', {}, 'Skift sammenligning'),
      h('div', { class: 'pc-groups' }, GROUPS.map((g) => h('div', {}, h('h3', {}, g.title), h('ul', {}, g.ids.map(item)))),
        r.cmp.ready && h('p', {}, h('button', { type: 'button', class: 'link', onclick: () => { update((p) => { p.comparison.swap = !p.comparison.swap; }); redraw(); } },
          own.swap ? 'Vend tilbage' : 'Byt om på de to perioder')))));
}

function customForm(redraw: () => void): HTMLElement {
  const own = pilot().comparison;
  const input = (name: string, label: string, value: string) => h('label', {}, label, h('input', { type: 'date', name, value }));
  return h('form', {
    class: 'pc-custom', 'data-test': 'custom-periods',
    onsubmit: (event: Event) => {
      event.preventDefault();
      const f = new FormData(event.target as HTMLFormElement);
      update((p) => {
        [p.comparison.a, p.comparison.b, p.comparison.from, p.comparison.to] = ['a-fra', 'a-til', 'b-fra', 'b-til'].map((n) => String(f.get(n))) as [string, string, string, string];
      });
      redraw();
    },
  },
  h('fieldset', {}, h('legend', {}, 'Ny periode'), input('a-fra', 'Fra', own.a || '2026-11-01'), input('a-til', 'Til', own.b || '2026-11-22')),
  h('fieldset', {}, h('legend', {}, 'Sammenlignes med'), input('b-fra', 'Fra', own.from || '2025-11-01'), input('b-til', 'Til', own.to || '2025-11-22')),
  h('button', { type: 'submit', class: 'button primary' }, 'Brug perioderne'));
}

function campaignForm(redraw: () => void): HTMLElement {
  const own = pilot().comparison;
  const select = (name: 'pickA' | 'pickB', label: string) => h('label', {}, label, h('select', {
    onchange: (event: Event) => { const v = (event.target as HTMLSelectElement).value; update((p) => { p.comparison[name] = v; }); redraw(); },
  }, CAMPAIGN_PERIODS.map((c) => h('option', { value: c.id, selected: c.id === own[name] }, `${c.name} (${short(c)})`))));
  return h('div', { class: 'pc-custom' }, select('pickA', 'Kampagne'), select('pickB', 'Sammenlignes med'));
}

/** "Kan jeg stole på tallene?": hvor meget er kendt, skønnet eller mangler. */
export function trustLine(report: PeriodReport, href = '#/omkostninger'): HTMLElement {
  const t = trust(report);
  const all = t.actual + t.estimated + t.missing || 1;
  const width = (n: number) => `${((n / all) * 100).toFixed(1)}%`;
  return h('div', { class: `trust ${t.level}`, 'data-test': 'trust', 'data-level': t.level },
    h('p', { class: 'trust-head' }, h('strong', {}, t.headline), ' ', t.detail),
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
    h('p', { class: 'pc-gap' }, h('span', {}, sentence.happened), ' ', h('strong', {}, sentence.open)),
    flow ? h('div', { class: 's-dark' },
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
      : h('p', { class: 'muted' }, 'Et af de to dækningsbidrag er negativt, så forskellen vises kun som tabel.'),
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
    h('div', {}, h('h3', {}, l.title), h('p', {}, l.observed), h('p', { class: 'muted' }, l.check), h('p', {}, h('a', { class: 'more-link', href: l.href }, `${l.action} →`))))));
}
