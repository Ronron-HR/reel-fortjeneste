/**
 * Hoveddiagrammet: ét nøgletal over perioden som almindeligt linjediagram, sammenligningen stiplet, valg af nøgletal og
 * af Dag/Uge/Måned. Bruges på Overblik og Økonomi. Intervallerne vises altid; dem, der ikke giver et læseligt diagram for
 * perioden, er slået fra, og en forklaring står på knappen.
 */
import { h } from '../dom.ts';
import type { Resolved } from '../pilot/shared.ts';
import { lineChart } from './charts.ts';
import { autoGrain, format, GRAIN_NAMES, measure, METRICS, metric, type Ctx, type FixedGrain } from './metrics.ts';
import { layout, setLayout } from './view.ts';

const dayCount = (r: { from: string; to: string }) => Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;

/** Hvorfor et interval ikke kan vælges for en periode (null: kan vælges). */
export function grainReason(grain: FixedGrain, days: number): string | null {
  if (grain === 'dag') return days > 92 ? `Dag giver for mange punkter for ${days} dage (højst 92). Vælg uge eller måned.` : null;
  if (grain === 'uge') return days < 14 ? `Uge kræver mindst 14 dage; perioden er ${days}. Vælg dag.` : null;
  return days < 45 ? `Måned kræver mindst 45 dage; perioden er ${days}. Vælg dag eller uge.` : null;
}

export function trendCard(options: { r: Resolved; ctx: Ctx; ids: string[]; redraw: () => void; testId?: string; heading?: string }): HTMLElement {
  const { r, ctx, ids, redraw } = options;
  const a = r.cmp.a;
  const b = r.cmp.b;
  const lay = layout();
  const chosen = metric(lay.chart ?? 'profit') ?? metric('profit')!;
  const pickable = METRICS.filter((m) => (ids.includes(m.id) || m.id === chosen.id) && !m.unavailable?.(ctx));
  const days = a ? dayCount(a) : 0;
  const order: FixedGrain[] = ['dag', 'uge', 'maaned'];
  const usable = order.filter((g) => !grainReason(g, days));
  const grain: FixedGrain = a ? (lay.grain && usable.includes(lay.grain) ? lay.grain : usable.includes(autoGrain(a)) ? autoGrain(a) : (usable[0] ?? 'dag')) : 'dag';
  const nowM = a ? measure(chosen, ctx, a, grain) : null;
  const beforeM = b ? measure(chosen, ctx, b, grain) : null;
  const chart = nowM && a && nowM.series.length > 1
    ? lineChart({
      question: `Hvordan udvikler ${chosen.name.toLowerCase()} sig i perioden?`,
      label: `${chosen.name} pr. ${grain === 'dag' ? 'dag' : grain === 'uge' ? 'uge' : 'måned'}`,
      series: [{ name: r.names[0] || 'Perioden', values: nowM.series, labels: nowM.labels },
        ...(b && beforeM && beforeM.series.length > 1 ? [{ name: r.names[1] || 'Sammenligning', values: beforeM.series, labels: beforeM.labels, dashed: true }] : [])],
      format: (n) => format(chosen, n), axis: chosen.unit === 'kr' ? undefined : (n) => format(chosen, n),
      kind: lay.kind === 'bar' ? 'bar' : 'line',
    })
    : h('p', { class: 'state' }, a && days <= 1 ? 'En enkelt dag har ingen kurve. Vælg en længere periode for at se udviklingen.' : 'Der er ingen data i perioden.');
  const picker = h('label', { class: 'kc-pick' }, h('span', { class: 'hidden-text' }, 'Vis'), h('select', {
    name: 'graf', 'aria-label': 'Nøgletal i grafen',
    onchange: (event: Event) => { setLayout((d) => { d.chart = (event.target as HTMLSelectElement).value; }); redraw(); },
  }, pickable.map((m) => h('option', { value: m.id, selected: m.id === chosen.id }, m.name))));
  const interval = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Interval' }, order.map((g) => {
    const why = grainReason(g, days);
    return h('button', {
      type: 'button', 'aria-pressed': String(g === grain), 'aria-disabled': why ? 'true' : undefined, disabled: !!why, title: why ?? `Vis pr. ${GRAIN_NAMES[g].toLowerCase()}`,
      onclick: () => { setLayout((d) => { d.grain = g; }); redraw(); },
    }, GRAIN_NAMES[g]);
  }));
  const kinds = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Diagramtype' }, ([['line', 'Linje'], ['bar', 'Søjler']] as const).map(([k, name]) => h('button', {
    type: 'button', 'aria-pressed': String((lay.kind ?? 'line') === k), 'data-kind': k,
    onclick: () => { setLayout((d) => { d.kind = k; }); redraw(); },
  }, name)));
  return h('section', { class: 'card ov-chart', 'aria-labelledby': 'k2', 'data-test': options.testId ?? 'q-trend' },
    h('div', { class: 'ov-chart-head' }, h('h2', { id: 'k2', class: 'hidden-text' }, options.heading ?? 'Udvikling'), picker, h('div', { class: 'ov-chart-tools' }, kinds, interval)),
    nowM?.partial.some(Boolean) ? h('p', { class: 'muted ac-hint', 'data-test': 'partial-note' }, 'Første eller sidste punkt dækker kun en del af intervallet.') : null,
    nowM?.smoothed ? h('p', { class: 'muted ac-hint', 'data-test': 'smoothed-note' }, '7 dages glidende tal (enkelte dage har for lidt salg til et forhold). Kortets tal gælder hele perioden.') : null,
    chart);
}
