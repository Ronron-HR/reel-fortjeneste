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
import { autoGrain, changeOf, dayCount, format, GRAIN_NAMES, GRAIN_ORDER, measure, METRICS, metric, type Ctx, type FixedGrain, type Measured, type Metric } from './metrics.ts';
import { formatSpan } from './period.ts';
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

const UNIT_TEXT: Record<FixedGrain, string> = {
  dag: 'Hvert punkt er en dag.', uge: 'Hvert punkt er en uge på 7 dage, regnet fra periodens første dag.',
  maaned: 'Hvert punkt er en kalendermåned.', kvartal: 'Hvert punkt er et kalenderkvartal.',
};

/** Hvad et punkt er, og hvordan punkterne hænger sammen med tallet øverst. Rene tekster, så de kan testes. */
export function unitNote(m: Metric, grain: FixedGrain, smoothed: boolean): string {
  const unit = smoothed ? 'Hvert punkt er en dag, vist som 7 dages glidende tal.' : UNIT_TEXT[grain];
  if (m.aggregation === 'ratio' && m.ratio) return `${unit} ${m.name} er ${m.ratio.numerator.toLowerCase()} ÷ ${m.ratio.denominator.toLowerCase()} af de samlede tal, ikke et gennemsnit af procenter.`;
  if (m.aggregation === 'stock') return `${unit} Tallet er standen på dagen.`;
  return `${unit} Punkterne lægges sammen til tallet øverst.`;
}

/** De punkter, der kun dækker en del af intervallet, med de faktiske datoer (ikke et nul eller et helt interval). */
export const partialNote = (measured: Measured): string | null => {
  const dates = measured.dates.filter((_, i) => measured.partial[i]);
  return dates.length && measured.grain !== 'dag' ? `Delvist interval (mærket «hidtil»): ${dates.join('; ')}.` : null;
};

/**
 * Hvilket nøgletal hovedgrafen viser, gælder kun denne browsersession (sessionStorage): hver ny session åbner på Resultat før skat, også når et
 * ældre gemt dashboard indeholder et andet valg. Kortenes rækkefølge og interval/diagramtype gemmes stadig i dashboardet.
 */
const CHART_KEY = 'reel-fortjeneste:graf-nogletal';
export const chartChoice = (): string | null => { try { return sessionStorage.getItem(CHART_KEY); } catch { return null; } };
const rememberChart = (id: string): void => { try { sessionStorage.setItem(CHART_KEY, id); } catch { /* ingen lagring: valget gælder til næste tegning */ } };

export function trendCard(options: { r: Resolved; ctx: Ctx; ids: string[]; redraw: () => void; testId?: string; heading?: string }): HTMLElement {
  const { r, ctx, redraw } = options;
  const a = r.cmp.a;
  const b = r.cmp.b;
  const lay = layout();
  const chosen = metric(chartChoice() ?? 'profit') ?? metric('profit')!;
  const pickable = METRICS.filter((m) => !m.unavailable?.(ctx) && (m.value || m.atDay));
  const days = a ? dayCount(a) : 0;
  const grain = a ? pickGrain(days, lay.grain, autoGrain(a)) : 'dag';
  const kind = pickKind(chosen, lay.kind);
  const nowM = a ? measure(chosen, ctx, a, grain) : null;
  const beforeM = b ? measure(chosen, ctx, b, grain) : null;
  const names = [r.names[0] || 'Perioden', r.names[1] || 'Sammenligning'] as const;
  const hasBefore = !!(b && beforeM && beforeM.series.length > 1);
  const legend = (side: 'now' | 'before'): string => {
    const range = side === 'now' ? a : b;
    return range ? `${side === 'now' ? names[0] : names[1]} (${formatSpan(range)})` : names[side === 'now' ? 0 : 1];
  };
  const chart = nowM && a && nowM.series.length > 1
    ? lineChart({
      question: `Hvordan udvikler ${chosen.name.toLowerCase()} sig i perioden?`,
      label: `${chosen.name} pr. ${GRAIN_NAMES[grain].toLowerCase()}`,
      series: [{ name: names[0], legend: legend('now'), values: nowM.series, labels: nowM.labels },
        ...(hasBefore ? [{ name: names[1], legend: legend('before'), values: beforeM!.series, labels: beforeM!.labels, dashed: true }] : [])],
      format: (n) => format(chosen, n), axis: chosen.unit === 'kr' ? undefined : (n) => format(chosen, n),
      kind,
      tooltip: (i) => pointTip(chosen,
        { name: names[0], dates: nowM.dates[i] ?? '', value: nowM.series[i] ?? null, partial: nowM.partial[i] ?? false },
        hasBefore ? { name: names[1], dates: beforeM!.dates[i] ?? 'ingen periode', value: beforeM!.series[i] ?? null, partial: beforeM!.partial[i] ?? false } : null,
        r.adjusted),
    })
    : h('p', { class: 'state' }, a && days <= 1 ? 'En enkelt dag har ingen kurve. Vælg en længere periode for at se udviklingen.' : 'Der er ingen data i perioden.');
  const change = nowM && beforeM ? changeOf(chosen, nowM.value, beforeM.value) : null;
  const summary = h('div', { class: 'tc-sum', 'data-test': 'chart-summary' },
    h('div', { class: 'tc-main' },
      h('span', { class: 'tc-label' }, `${chosen.name} · ${names[0]}`),
      h('strong', { class: 'tc-value', 'data-test': 'chart-total' }, nowM ? format(chosen, nowM.value) : '–')),
    b ? h('div', { class: 'tc-vs', 'data-test': 'chart-compare' },
      h('span', { class: 'tc-label' }, `mod ${names[1]}`),
      h('strong', {}, beforeM ? format(chosen, beforeM.value) : '–'),
      change ? h('span', { class: `tc-delta ${change.tone}`, 'data-test': 'chart-delta' }, change.text)
        : h('span', { class: 'tc-delta' }, 'Ingen data at sammenligne med')) : null);
  const picker = select({
    label: 'Nøgletal i grafen', value: chosen.id, className: 'kc-pick', test: 'chart-metric',
    options: pickable.map((m) => ({ value: m.id, label: m.name })),
    onChange: (value) => { rememberChart(value); redraw(); },
  });
  // Et interval, der ikke kan bruges, er aria-disabled (ikke disabled): et tryk (mus, touch eller tastatur) siger synligt hvorfor, i stedet for at ingenting sker.
  const reason = h('p', { class: 'muted tc-grain-reason', 'data-test': 'grain-reason', role: 'status', hidden: true });
  const interval = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Interval' }, grainsShown(days).map((g) => {
    const why = grainReason(g, days);
    return h('button', {
      type: 'button', 'aria-pressed': String(g === grain), 'aria-disabled': why ? 'true' : undefined, title: why ?? `Vis pr. ${GRAIN_NAMES[g].toLowerCase()}`,
      'data-grain': g,
      onclick: (event: Event) => {
        if (why) { reason.textContent = why; reason.hidden = false; return; }
        setLayout((d) => { d.grain = g; }); redraw(); refocus(`[data-grain="${g}"]`, event.currentTarget as Element);
      },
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
    summary, reason,
    nowM ? h('p', { class: 'muted ac-hint', 'data-test': 'unit-note' }, unitNote(chosen, grain, nowM.smoothed)) : null,
    nowM?.smoothed ? h('p', { class: 'muted ac-hint', 'data-test': 'smoothed-note' }, '7 dages glidende tal: enkelte dage har for lidt salg til et forhold. Kortets tal gælder hele perioden.') : null,
    nowM && nowM.partial.some(Boolean) ? h('p', { class: 'muted ac-hint', 'data-test': 'partial-note' }, partialNote(nowM) ?? 'Første eller sidste punkt dækker kun en del af intervallet.') : null,
    hasBefore && r.adjusted ? h('p', { class: 'muted ac-hint', 'data-test': 'adjusted-note' }, r.adjusted) : null,
    chart);
}
