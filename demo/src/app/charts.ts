/**
 * Almindelige finansdiagrammer til selve appen: sparkline, linjediagram, vandfald, stablet søjle og søjler.
 * Ingen animation, læsbare akser med enheder, og en tekstlinje med tallene for det punkt, man peger på eller
 * flytter til med piletasterne. Trådene hører til forsiden; her er de højst en valgfri detalje.
 */
import { formatKr, type Ore } from '@reel/engine';
import { h, s } from '../dom.ts';

type Point = number | null;

/** Pæne akseværdier: 1, 2 eller 5 gange en tierpotens. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const low = Math.min(0, min);
  const high = Math.max(0, max, low + 1);
  const raw = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  const ticks: number[] = [];
  for (let v = Math.floor(low / step) * step; v <= high + step * 0.999; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

/** Tal i hele kroner til aksen. */
export const axisKr = (ore: number): string => `${Math.round(ore / 100).toLocaleString('da-DK')} kr.`;

/** Lille kurve til et nøgletal: ingen akser, kun forløbet. Mindst to punkter. */
export function sparkline(values: Point[], label: string): HTMLElement {
  const real = values.filter((v): v is number => v !== null);
  if (real.length < 2) return h('span', { class: 'ac-spark none' }, 'Ingen kurve for så kort en periode');
  const [min, max] = [Math.min(...real), Math.max(...real)];
  const W = 120;
  const H = 36;
  const x = (i: number) => 2 + (i * (W - 4)) / Math.max(1, values.length - 1);
  const y = (v: number) => (max === min ? H / 2 : 4 + (1 - (v - min) / (max - min)) * (H - 8));
  let d = '';
  let open = false;
  values.forEach((v, i) => { if (v === null) { open = false; return; } d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; open = true; });
  const last = values.map((v, i) => [v, i] as const).filter(([v]) => v !== null).at(-1)!;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ac-spark', role: 'img', 'aria-label': label, preserveAspectRatio: 'none' },
    s('path', { d, class: 'ac-line', fill: 'none' }),
    s('circle', { cx: x(last[1]).toFixed(1), cy: y(last[0]!).toFixed(1), r: 2.6, class: 'ac-dot' }));
  return svg as unknown as HTMLElement;
}

export interface LineSeries { name: string; values: Point[]; dashed?: boolean; labels: string[] }

/**
 * Linjediagram med akser, gitter og en aflæsning. Første serie er "nu", den anden (valgfri) er sammenligningen,
 * lagt over på samme position. `format` skriver et tal; aksen viser hele kroner, hvis intet andet er givet.
 */
export function lineChart(options: { series: LineSeries[]; label: string; format?: (n: number) => string; axis?: (n: number) => string; question: string }): HTMLElement {
  const { series } = options;
  const format = options.format ?? ((n: number) => formatKr(n as Ore));
  const axis = options.axis ?? axisKr;
  const count = Math.max(...series.map((x) => x.values.length));
  const all = series.flatMap((x) => x.values).filter((v): v is number => v !== null);
  const box = h('div', { class: 'ac-chart', 'data-test': 'line-chart' });
  const read = h('p', { class: 'ac-read', role: 'status', 'aria-live': 'polite' });
  const tip = h('div', { class: 'ac-tip', 'aria-hidden': 'true' });
  let at = Math.max(0, count - 1);
  let width = 0;

  const say = () => {
    read.replaceChildren(...series.flatMap((x, i) => {
      const v = x.values[at];
      return [h('span', { class: `ac-key k${i}` }, `${x.labels[at] ?? ''}: `), h('strong', {}, v === null || v === undefined ? 'ingen data' : format(v)), ' '];
    }));
    tip.replaceChildren(h('b', {}, series[0]!.labels[at] ?? ''), ...series.map((x, i) => {
      const v = x.values[at];
      return h('span', { class: `ac-tip-row k${i}` }, h('i', { class: `ac-dotkey k${i}` }), h('em', {}, x.name), h('strong', {}, v === null || v === undefined ? 'ingen data' : format(v)));
    }));
  };
  const draw = () => {
    const W = Math.max(280, Math.round(box.clientWidth || width || 640));
    width = W;
    const narrow = W < 520;
    const H = narrow ? 220 : 300;
    const [left, right, top, bottom] = [narrow ? 58 : 66, 10, 10, 24];
    const ticks = niceTicks(Math.min(...all, 0), Math.max(...all, 0));
    const [low, high] = [ticks[0]!, ticks.at(-1)!];
    const X = (i: number) => left + (i * (W - left - right)) / Math.max(1, count - 1);
    const Y = (v: number) => top + (1 - (v - low) / (high - low || 1)) * (H - top - bottom);
    const line = (x: LineSeries) => {
      let d = '';
      let on = false;
      x.values.forEach((v, i) => { if (v === null) { on = false; return; } d += `${on ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; on = true; });
      return d;
    };
    const names = series[0]!.labels;
    const wanted = narrow ? 3 : 6;
    const marks = count <= 1 ? [0] : [...new Set(Array.from({ length: Math.min(wanted, count) }, (_, k) => Math.round((k * (count - 1)) / Math.max(1, Math.min(wanted, count) - 1))))];
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'ac-svg', role: 'img', 'aria-label': `${options.label}. ${options.question}`, tabindex: 0 },
      ...ticks.map((t) => s('path', { class: t === 0 ? 'ac-grid zero' : 'ac-grid', d: `M${left} ${Y(t).toFixed(1)}H${W - right}` })),
      ...ticks.map((t) => s('text', { class: 'ac-axis', x: left - 8, y: (Y(t) + 4).toFixed(1), 'text-anchor': 'end' }, axis(t))),
      ...marks.map((i) => s('text', { class: 'ac-axis', x: X(i).toFixed(1), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle' }, names[i] ?? '')),
      ...(series[0] && !series[0].dashed && series[0].values.every((v) => v !== null) ? [s('path', { class: 'ac-area', d: `${line(series[0])}L${X(count - 1).toFixed(1)} ${Y(Math.max(low, 0)).toFixed(1)}L${X(0).toFixed(1)} ${Y(Math.max(low, 0)).toFixed(1)}Z` })] : []),
      ...[...series].reverse().map((x) => s('path', { class: x.dashed ? 'ac-line before' : 'ac-line', d: line(x), fill: 'none' })),
      s('path', { class: 'ac-cursor', d: `M${X(at).toFixed(1)} ${top}V${H - bottom}` }),
      ...series.map((x, i) => (x.values[at] === null || x.values[at] === undefined ? null : s('circle', { class: `ac-dot k${i}`, cx: X(at).toFixed(1), cy: Y(x.values[at]!).toFixed(1), r: 4 }))).filter((n): n is SVGElement => !!n));
    const pick = (clientX: number) => {
      const rect = (svg as unknown as Element).getBoundingClientRect();
      const i = Math.round(((clientX - rect.left) * (W / rect.width) - left) / ((W - left - right) / Math.max(1, count - 1)));
      at = Math.max(0, Math.min(count - 1, i));
      draw();
    };
    svg.addEventListener('pointermove', (e) => pick((e as PointerEvent).clientX));
    svg.addEventListener('pointerdown', (e) => pick((e as PointerEvent).clientX));
    svg.addEventListener('keydown', (e) => {
      const key = (e as KeyboardEvent).key;
      if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
      e.preventDefault();
      at = key === 'Home' ? 0 : key === 'End' ? count - 1 : Math.max(0, Math.min(count - 1, at + (key === 'ArrowRight' ? 1 : -1)));
      draw();
      box.querySelector<SVGElement>('svg')?.focus();
    });
    box.replaceChildren(svg as unknown as HTMLElement, tip);
    say();
    const xPx = X(at);
    tip.style.left = `${xPx > W * 0.6 ? xPx - 12 : xPx + 12}px`;
    tip.style.transform = xPx > W * 0.6 ? 'translateX(-100%)' : 'none';
    tip.style.top = '8px';
  };
  if (all.length === 0) return h('p', { class: 'state' }, 'Der er ingen data i perioden.');
  new ResizeObserver(() => requestAnimationFrame(() => { if (box.clientWidth && Math.abs(box.clientWidth - width) > 8) draw(); })).observe(box);
  queueMicrotask(draw);
  return h('div', { class: 'ac-wrap' },
    h('p', { class: 'ac-legend' }, series.map((x, i) => h('span', { class: `ac-key k${i}` }, x.name))), box, read,
    h('p', { class: 'ac-hint hidden-text' }, 'Peg eller brug piletaster for at se dag for dag.'));
}

export interface Step { label: string; value: number; note?: string }

/**
 * Vandfald som rækker: start, hver ændring og slut, med en bjælke på tværs af en fælles skala. Samme tal som
 * tabellen under; ingen tråde og ingen animation.
 */
export function waterfall(options: { start: Step; steps: Step[]; end: Step; format?: (n: number) => string; onOpen?: (index: number) => void; label: string }): HTMLElement {
  const format = options.format ?? ((n: number) => formatKr(n as Ore));
  const sign = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${format(Math.abs(n))}`;
  const totals: number[] = [options.start.value];
  for (const step of options.steps) totals.push(totals.at(-1)! + step.value);
  // Skalaen rummer også negative værdier (fx et negativt dækningsbidrag), så ingen bjælke kan stikke ud af sporet.
  const all = [...totals, options.end.value, 0];
  const lo = Math.min(...all);
  const span = Math.max(...all) - lo || 1;
  const at = (n: number) => `${(((n - lo) / span) * 100).toFixed(2)}%`;
  const wide = (n: number) => `${((Math.abs(n) / span) * 100).toFixed(2)}%`;
  const total = (label: string, value: number, note?: string) => h('li', { class: 'aw-row total' },
    h('span', { class: 'aw-label' }, label, note ? h('small', {}, note) : null),
    h('span', { class: 'aw-track', 'aria-hidden': 'true' }, h('span', { class: 'aw-bar sum', style: `left:${at(Math.min(0, value))};width:${wide(value)}` })),
    h('strong', { class: 'aw-value' }, format(value)));
  return h('ol', { class: 'aw', 'aria-label': options.label, 'data-test': 'waterfall' },
    total(options.start.label, options.start.value, options.start.note),
    ...options.steps.map((step, i) => {
      const [from, to] = [totals[i]!, totals[i + 1]!];
      const body = [
        h('span', { class: 'aw-label' }, step.label, step.note ? h('small', {}, step.note) : null),
        h('span', { class: 'aw-track', 'aria-hidden': 'true' }, h('span', { class: `aw-bar ${step.value >= 0 ? 'up' : 'down'}`, style: `left:${at(Math.min(from, to))};width:${wide(step.value)}` })),
        h('strong', { class: `aw-value ${step.value >= 0 ? 'gain' : 'loss'}` }, sign(step.value)),
      ];
      return h('li', { class: 'aw-row' }, options.onOpen
        ? h('button', { type: 'button', class: 'aw-open', onclick: () => options.onOpen!(i), 'aria-label': `${step.label}: ${sign(step.value)}. Vis ordrerne bag` }, ...body)
        : h('div', { class: 'aw-open' }, ...body));
    }),
    total(options.end.label, options.end.value, options.end.note));
}

export interface Part { label: string; value: number; note?: string }

/** Én stablet søjle med fordelingen, og en liste under med beløb og andel. */
export function stackedBar(options: { parts: Part[]; label: string; format?: (n: number) => string }): HTMLElement {
  const format = options.format ?? ((n: number) => formatKr(n as Ore));
  const parts = options.parts.filter((p) => p.value > 0);
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return h('div', { class: 'ab', 'data-test': 'stacked-bar' },
    h('div', { class: 'ab-bar', role: 'img', 'aria-label': options.label }, parts.map((p, i) => h('span', { class: `ab-part c${i % 6}`, style: `width:${((p.value / total) * 100).toFixed(2)}%`, title: `${p.label}: ${format(p.value)}` }))),
    h('ul', { class: 'ab-list' }, parts.map((p, i) => h('li', {}, h('span', { class: `ab-key c${i % 6}`, 'aria-hidden': 'true' }), h('span', {}, p.label), h('strong', {}, format(p.value)), h('small', {}, `${Math.round((p.value / total) * 100)} %`)))));
}

export interface BarRow { label: string; now: number | null; before?: number | null; note?: string }

/** Vandrette søjler til at sammenligne varer eller kampagner: i år solid, sammenligningen lys. */
export function barRows(options: { rows: BarRow[]; label: string; format?: (n: number) => string; nowName: string; beforeName?: string }): HTMLElement {
  const format = options.format ?? ((n: number) => formatKr(n as Ore));
  const max = Math.max(1, ...options.rows.flatMap((r) => [r.now ?? 0, r.before ?? 0]));
  const width = (n: number | null | undefined) => `${(((n ?? 0) > 0 ? (n ?? 0) : 0) / max * 100).toFixed(2)}%`;
  return h('div', { class: 'ar', role: 'group', 'aria-label': options.label, 'data-test': 'bar-rows' },
    h('p', { class: 'ac-legend' }, h('span', { class: 'ac-key k0' }, options.nowName), options.beforeName ? h('span', { class: 'ac-key k1' }, options.beforeName) : null),
    h('ul', {}, options.rows.map((r) => h('li', { class: 'ar-row' },
      h('span', { class: 'ar-label' }, r.label, r.note ? h('small', {}, r.note) : null),
      h('span', { class: 'ar-bars', 'aria-hidden': 'true' },
        h('span', { class: 'ar-bar now', style: `width:${width(r.now)}` }),
        r.before !== undefined ? h('span', { class: 'ar-bar before', style: `width:${width(r.before)}` }) : null),
      h('span', { class: 'ar-value' }, r.now === null ? 'ingen data' : format(r.now), r.before !== undefined ? h('small', {}, r.before === null ? 'ingen data' : format(r.before)) : null)))));
}
