/**
 * Hoveddiagrammet: ét nøgletal over perioden som almindeligt linjediagram, sammenligningen stiplet, valg af nøgletal
 * (tilgængelig valgliste), linje/søjle og Dag/Uge/Måned (+Kvartal for lange perioder). Bruges på Overblik og Økonomi.
 * Kun meningsfulde kombinationer kan vælges: forholdstal (margin, ROAS, MER, gns. ordreværdi) tegnes som linje, og et
 * interval, der ikke giver et læseligt diagram for perioden, er slået fra med en forklaring. Forholdstal i uger, måneder
 * og kvartaler regnes af de samlede tal i hvert interval (se metrics.ts), aldrig som gennemsnit af dagsprocenter.
 */
import { h } from '../dom.ts';
import type { Resolved } from '../pilot/shared.ts';
import { pointTip } from './chartTip.ts';
import { lineChart } from './charts.ts';
import type { ChartKind } from './dictionary.ts';
import { autoGrain, dayCount, format, GRAIN_NAMES, GRAIN_ORDER, measure, METRICS, metric, type Ctx, type FixedGrain, type Metric } from './metrics.ts';
import { refocus, select } from './select.ts';
import { layout, setLayout } from './view.ts';


/** Hvorfor et interval ikke kan vælges for en periode (null: kan vælges). */
export function grainReason(grain: FixedGrain, days: number): string | null {
  if (grain === 'dag') return days > 92 ? `Dag giver for mange punkter for ${days} dage (højst 92). Vælg uge eller måned.` : null;
  if (grain === 'uge') return days < 14 ? `Uge kræver mindst 14 dage; perioden er ${days}. Vælg dag.` : null;
  if (grain === 'maaned') return days < 45 ? `Måned kræver mindst 45 dage; perioden er ${days}. Vælg dag eller uge.` : null;
  return days < 180 ? `Kvartal kræver mindst 180 dage; perioden er ${days}. Vælg måned.` : null;
}

/** Intervallerne, der vises: Kvartal kun for lange perioder. */
export const grainsShown = (days: number): FixedGrain[] => GRAIN_ORDER.filter((g) => g !== 'kvartal' || days >= 180);

/** Det interval, grafen bruger: det valgte, hvis det kan bruges, ellers det automatiske eller det første, der kan. */
export function pickGrain(days: number, wanted: FixedGrain | undefined, auto: FixedGrain): FixedGrain {
  const usable = GRAIN_ORDER.filter((g) => !grainReason(g, days));
  return wanted && usable.includes(wanted) ? wanted : usable.includes(auto) ? auto : (usable[0] ?? 'dag');
}

/** Hvorfor en diagramtype ikke passer til nøgletallet (null: den passer). */
export const kindReason = (m: Metric, kind: ChartKind): string | null =>
  m.kinds.includes(kind) ? null : 'Søjler passer ikke til forholdstal og beholdninger; brug linje.';

/** Den diagramtype, der bruges: den valgte, hvis den passer til nøgletallet, ellers linje. */
export const pickKind = (m: Metric, wanted: ChartKind | undefined): ChartKind => (wanted && m.kinds.includes(wanted) ? wanted : 'line');

export function trendCard(options: { r: Resolved; ctx: Ctx; ids: string[]; redraw: () => void; testId?: string; heading?: string }): HTMLElement {
  const { r, ctx, redraw } = options;
  const a = r.cmp.a;
  const b = r.cmp.b;
  const lay = layout();
  const chosen = metric(lay.chart ?? 'profit') ?? metric('profit')!;
  const pickable = METRICS.filter((m) => !m.unavailable?.(ctx) && (m.value || m.atDay));
  const days = a ? dayCount(a) : 0;
  const grain = a ? pickGrain(days, lay.grain, autoGrain(a)) : 'dag';
  const kind = pickKind(chosen, lay.kind);
  const nowM = a ? measure(chosen, ctx, a, grain) : null;
  const beforeM = b ? measure(chosen, ctx, b, grain) : null;
  const names = [r.names[0] || 'Perioden', r.names[1] || 'Sammenligning'] as const;
  const hasBefore = !!(b && beforeM && beforeM.series.length > 1);
  const chart = nowM && a && nowM.series.length > 1
    ? lineChart({
      question: `Hvordan udvikler ${chosen.name.toLowerCase()} sig i perioden?`,
      label: `${chosen.name} pr. ${GRAIN_NAMES[grain].toLowerCase()}`,
      series: [{ name: names[0], values: nowM.series, labels: nowM.labels },
        ...(hasBefore ? [{ name: names[1], values: beforeM!.series, labels: beforeM!.labels, dashed: true }] : [])],
      format: (n) => format(chosen, n), axis: chosen.unit === 'kr' ? undefined : (n) => format(chosen, n),
      kind,
      tooltip: (i) => pointTip(chosen,
        { name: names[0], dates: nowM.dates[i] ?? '', value: nowM.series[i] ?? null, partial: nowM.partial[i] ?? false },
        hasBefore ? { name: names[1], dates: beforeM!.dates[i] ?? 'ingen periode', value: beforeM!.series[i] ?? null, partial: beforeM!.partial[i] ?? false } : null,
        r.adjusted),
    })
    : h('p', { class: 'state' }, a && days <= 1 ? 'En enkelt dag har ingen kurve. Vælg en længere periode for at se udviklingen.' : 'Der er ingen data i perioden.');
  const picker = select({
    label: 'Nøgletal i grafen', value: chosen.id, className: 'kc-pick', test: 'chart-metric',
    options: pickable.map((m) => ({ value: m.id, label: m.name })),
    onChange: (value) => { setLayout((d) => { d.chart = value; }); redraw(); },
  });
  const interval = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Interval' }, grainsShown(days).map((g) => {
    const why = grainReason(g, days);
    return h('button', {
      type: 'button', 'aria-pressed': String(g === grain), 'aria-disabled': why ? 'true' : undefined, disabled: !!why, title: why ?? `Vis pr. ${GRAIN_NAMES[g].toLowerCase()}`,
      'data-grain': g,
      onclick: (event: Event) => { setLayout((d) => { d.grain = g; }); redraw(); refocus(`[data-grain="${g}"]`, event.currentTarget as Element); },
    }, GRAIN_NAMES[g]);
  }));
  const kinds = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Diagramtype' }, ([['line', 'Linje'], ['bar', 'Søjler']] as const).map(([k, name]) => {
    const why = kindReason(chosen, k);
    return h('button', {
      type: 'button', 'aria-pressed': String(kind === k), 'aria-disabled': why ? 'true' : undefined, disabled: !!why, title: why ?? name, 'data-kind': k,
      onclick: (event: Event) => { setLayout((d) => { d.kind = k; }); redraw(); refocus(`[data-kind="${k}"]`, event.currentTarget as Element); },
    }, name);
  }));
  return h('section', { class: 'card ov-chart', 'aria-labelledby': 'k2', 'data-test': options.testId ?? 'q-trend' },
    h('div', { class: 'ov-chart-head' }, h('h2', { id: 'k2', class: 'hidden-text' }, options.heading ?? 'Udvikling'), picker, h('div', { class: 'ov-chart-tools' }, kinds, interval)),
    nowM?.partial.some(Boolean) ? h('p', { class: 'muted ac-hint', 'data-test': 'partial-note' }, 'Første eller sidste punkt dækker kun en del af intervallet.') : null,
    !chosen.kinds.includes('bar') ? h('p', { class: 'muted ac-hint', 'data-test': 'kind-note' }, 'Søjler vises kun for beløb og antal, ikke for forholdstal og beholdninger.') : null,
    nowM?.smoothed ? h('p', { class: 'muted ac-hint', 'data-test': 'smoothed-note' }, '7 dages glidende tal (enkelte dage har for lidt salg til et forhold). Kortets tal gælder hele perioden.') : null,
    hasBefore && r.adjusted ? h('p', { class: 'muted ac-hint', 'data-test': 'adjusted-note' }, r.adjusted) : null,
    chart);
}
