/**
 * Almindelige finansdiagrammer til selve appen: sparkline, linjediagram, vandfald, stablet søjle og søjler.
 * Ingen animation, læsbare akser med enheder, og en tekstlinje med tallene for det punkt, man peger på eller
 * flytter til med piletasterne. Trådene hører til forsiden; her er de højst en valgfri detalje.
 */
import { formatKr } from '@reel/engine';
import { h, s } from '../dom.ts';
import type { PointTip } from './chartTip.ts';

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

/** Tal i hele kroner til aksen, uden enhed (enheden står på øverste mærke). */
export const axisKr = (ore: number): string => Math.round(ore / 100).toLocaleString('da-DK');

/** Lille kurve til et nøgletal: fyldt flade og linje, ingen akser. Mindst to punkter. */
export function sparkline(values: Point[], label: string, tone: 'gain' | 'loss' | '' = ''): SVGElement | HTMLElement {
  const real = values.filter((v): v is number => v !== null);
  if (real.length < 2) return h('span', { class: 'ac-spark none' }, 'Ingen kurve for så kort en periode');
  const [min, max] = [Math.min(...real), Math.max(...real)];
  const W = 120;
  const H = 36;
  const x = (i: number) => (i * W) / Math.max(1, values.length - 1);
  const y = (v: number) => (max === min ? H / 2 : 3 + (1 - (v - min) / (max - min)) * (H - 5));
  let d = '';
  let open = false;
  let area = '';
  let run: number[] = [];
  const close = () => {
    if (run.length > 1) area += `M${x(run[0]!).toFixed(1)} ${H}${run.map((i) => `L${x(i).toFixed(1)} ${y(values[i] as number).toFixed(1)}`).join('')}L${x(run.at(-1)!).toFixed(1)} ${H}Z`;
    run = [];
  };
  values.forEach((v, i) => {
    if (v === null) { open = false; close(); return; }
    d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    open = true;
    run.push(i);
  });
  close();
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: `ac-spark ${tone}`.trim(), role: 'img', 'aria-label': label, preserveAspectRatio: 'none' },
    s('path', { d: area, class: 'ac-spark-area' }),
    s('path', { d, class: 'ac-line', fill: 'none', 'vector-effect': 'non-scaling-stroke' }));
  return svg;
}

export interface LineSeries {
  name: string; values: Point[]; labels: string[];
  /** Teksten i signaturforklaringen, fx med periodens datoer. Uden den vises navnet. */
  legend?: string;
  /** Sammenligningen: lysere og stiplet. */
  dashed?: boolean;
  /** Forventning frem i tiden: samme farve som linjen, stiplet. */
  forecast?: boolean;
  /** Punkter, der kun gælder en del af perioden; skrives "hidtil" i aflæsningen. */
  partial?: number[];
}

/**
 * Almindeligt tidsdiagram med akser, svage gitterlinjer og en aflæsning (boks ved musen/fingeren, piletaster).
 * `kind: 'line'` tegner linjer; `kind: 'bar'` tegner søjler pr. punkt, sammenligningen som lysere søjle ved siden af.
 * Første serie er "nu", den anden (valgfri) er sammenligningen eller forventningen, lagt over på samme position.
 */
export function lineChart(options: {
  series: LineSeries[]; label: string; format?: (n: number) => string; axis?: (n: number) => string; question: string;
  kind?: 'line' | 'bar'; start?: number; unit?: string; /** Lav graf (fx på Annoncer), så den ikke fylder mere end siden har brug for. */ compact?: boolean;
  /** Egen aflæsning pr. punkt (begge perioders datoer, forskel og note). Uden den vises navn og tal pr. serie. */
  tooltip?: (index: number) => PointTip; ticks?: string[]; marks?: { index: number; label: string }[]; pin?: { index: number; series: number; label: string };
}): HTMLElement {
  const { series } = options;
  const bars = options.kind === 'bar';
  const format = options.format ?? ((n: number) => formatKr(n));
  const axis = options.axis ?? axisKr;
  const unit = options.axis ? options.unit : (options.unit ?? 'kr.');
  const count = Math.max(...series.map((x) => x.values.length));
  const all = series.flatMap((x) => x.values).filter((v): v is number => v !== null);
  // De tegnede værdier som tekst, så tests og hjælpemidler kan læse præcis det, der er tegnet (null: ingen data).
  const box = h('div', { class: `ac-chart${bars ? ' bars' : ''}`, 'data-test': 'line-chart', 'data-points': JSON.stringify(series.map((x) => x.values)) });
  const read = h('p', { class: 'ac-read', role: 'status', 'aria-live': 'polite' });
  const tip = h('div', { class: 'ac-tip', 'aria-hidden': 'true' });
  // Aflæsningen starter ved det seneste punkt, der har et tal i første serie.
  let at = Math.max(0, Math.min(count - 1, options.start ?? Math.max(0, series[0]!.values.findLastIndex((v) => v !== null))));
  let width = 0;
  const labelOf = (i: number) => series.find((x) => x.labels[i])?.labels[i] ?? '';
  const shown = (x: LineSeries, i: number) => { const v = x.values[i]; return v === null || v === undefined ? null : `${format(v)}${x.partial?.includes(i) ? ' (hidtil)' : ''}`; };

  const say = () => {
    if (options.tooltip) {
      const tip0 = options.tooltip(at);
      read.replaceChildren(...tip0.rows.flatMap((r, i) => [h('span', { class: `ac-key k${i}` }, `${r.name}, ${r.dates}: `), h('strong', {}, r.value), ' ']),
        ...(tip0.diff ? [h('span', { class: 'ac-read-diff' }, `${tip0.diff}. `)] : []), ...(tip0.note ? [h('span', { class: 'muted' }, tip0.note)] : []));
      tip.replaceChildren(h('b', {}, tip0.head),
        ...tip0.rows.map((r, i) => h('span', { class: `ac-tip-row k${i}` }, h('i', { class: `ac-dotkey k${i}` }), h('em', {}, r.name, h('small', {}, r.dates)), h('strong', {}, r.value))),
        ...(tip0.diff ? [h('span', { class: 'ac-tip-diff' }, tip0.diff)] : []), ...(tip0.note ? [h('span', { class: 'ac-tip-note' }, tip0.note)] : []));
      return;
    }
    const has = series.filter((x) => shown(x, at) !== null);
    // Hvor forventningen starter, hvor historikken slutter, vises kun historikken.
    const live = has.filter((x) => !(x.forecast && has.some((y) => !y.forecast)));
    const rows = live.length ? live : series.slice(0, 1);
    read.replaceChildren(...rows.flatMap((x) => [h('span', { class: `ac-key k${series.indexOf(x)}` }, `${x.name}, ${x.labels[at] ?? labelOf(at)}: `), h('strong', {}, shown(x, at) ?? 'ingen data'), ' ']));
    tip.replaceChildren(h('b', {}, labelOf(at)), ...rows.map((x) => {
      const i = series.indexOf(x);
      return h('span', { class: `ac-tip-row k${i}` }, h('i', { class: `ac-dotkey k${i}${x.forecast ? ' fc' : ''}` }), h('em', {}, x.name), h('strong', {}, shown(x, at) ?? 'ingen data'));
    }));
  };
  // Behold fokus på diagrammet ved størrelsesændringer og valg af datapunkt.
  const svg = s('svg', { class: 'ac-svg', role: 'img', 'aria-label': `${options.label}. ${options.question}`, tabindex: 0 });
  box.append(svg, tip);
  const draw = () => {
    const W = Math.max(280, Math.round(box.clientWidth || width || 640));
    width = W;
    const narrow = W < 520;
    const H = options.compact ? (narrow ? 150 : 190) : (narrow ? 210 : 280);
    const [left, right, top, bottom] = [(narrow ? 38 : 44) + (unit ? (narrow ? 22 : 24) : 0), bars ? 4 : 10, 12, 24];
    const ticks = niceTicks(Math.min(...all, 0), Math.max(...all, 0));
    const [low, high] = [ticks[0]!, ticks.at(-1)!];
    const slot = (W - left - right) / Math.max(1, count - (bars ? 0 : 1));
    const X = (i: number) => (bars ? left + (i + 0.5) * slot : left + i * slot);
    const Y = (v: number) => top + (1 - (v - low) / (high - low || 1)) * (H - top - bottom);
    const line = (x: LineSeries) => {
      let d = '';
      let on = false;
      x.values.forEach((v, i) => { if (v === null) { on = false; return; } d += `${on ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; on = true; });
      return d;
    };
    const names = options.ticks ?? series[0]!.labels;
    const wanted = narrow ? 3 : count > 12 ? 7 : 6;
    const marksAt = count <= 1 ? [0] : [...new Set(Array.from({ length: Math.min(wanted, count) }, (_, k) => Math.round((k * (count - 1)) / Math.max(1, Math.min(wanted, count) - 1))))];
    const anchor = (i: number) => (i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle');
    const zeroY = Y(0);
    const group = Math.min(bars ? 26 : 0, slot * 0.72);
    const barW = (group - (series.length > 1 ? 1 : 0)) / Math.max(1, series.length);
    const barsDraw = bars
      ? series.flatMap((x, si) => x.values.map((v, i) => {
        if (v === null) return null;
        const y = Y(v);
        const gx = X(i) - group / 2 + si * (barW + 1);
        return s('rect', { class: `ac-bar${x.dashed ? ' before' : ''}${v < 0 ? ' neg' : ''}`, x: gx.toFixed(1), width: Math.max(1, barW).toFixed(1), y: Math.min(y, zeroY).toFixed(1), height: Math.max(1, Math.abs(zeroY - y)).toFixed(1), rx: Math.min(2, barW / 2) });
      })).filter((n): n is SVGElement => !!n)
      : [];
    const pin = options.pin && series[options.pin.series]?.values[options.pin.index] != null ? options.pin : null;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    svg.replaceChildren(
      ...ticks.map((t) => s('path', { class: t === 0 ? 'ac-grid zero' : 'ac-grid', d: `M${left} ${Y(t).toFixed(1)}H${W - right}` })),
      ...ticks.map((t, k) => s('text', { class: 'ac-axis', x: left - 8, y: (Y(t) + 4).toFixed(1), 'text-anchor': 'end' }, `${axis(t)}${unit && k === ticks.length - 1 ? ` ${unit}` : ''}`)),
      ...marksAt.map((i) => s('text', { class: 'ac-axis', x: X(i).toFixed(1), y: H - 6, 'text-anchor': anchor(i) }, names[i] ?? '')),
      ...(bars ? [s('rect', { class: 'ac-band', x: (left + at * slot).toFixed(1), y: top, width: slot.toFixed(1), height: H - top - bottom })] : []),
      ...(!bars && series[0] && !series[0].dashed && series[0].values.every((v) => v !== null) ? [s('path', { class: 'ac-area', d: `${line(series[0])}L${X(count - 1).toFixed(1)} ${Y(Math.max(low, 0)).toFixed(1)}L${X(0).toFixed(1)} ${Y(Math.max(low, 0)).toFixed(1)}Z` })] : []),
      ...barsDraw,
      ...(bars ? [] : [...series].reverse().map((x) => s('path', { class: x.dashed ? 'ac-line before' : x.forecast ? 'ac-line forecast' : 'ac-line', d: line(x), fill: 'none' }))),
      ...(options.marks ?? []).flatMap((m) => [
        s('path', { class: 'ac-mark', d: `M${X(m.index).toFixed(1)} ${top}V${H - bottom}` }),
        s('text', { class: 'ac-axis ac-mark-label', x: (X(m.index) + (X(m.index) > W * 0.8 ? -5 : 5)).toFixed(1), y: top + 9, 'text-anchor': X(m.index) > W * 0.8 ? 'end' : 'start' }, m.label),
      ]),
      ...(pin ? [
        s('circle', { class: 'ac-pin', cx: X(pin.index).toFixed(1), cy: Y(series[pin.series]!.values[pin.index]!).toFixed(1), r: 5 }),
        s('text', { class: 'ac-axis ac-pin-label', x: (X(pin.index) + (X(pin.index) > W * 0.7 ? -9 : 9)).toFixed(1), y: (Y(series[pin.series]!.values[pin.index]!) + 4).toFixed(1), 'text-anchor': X(pin.index) > W * 0.7 ? 'end' : 'start' }, pin.label),
      ] : []),
      ...(bars ? [] : [s('path', { class: 'ac-cursor', d: `M${X(at).toFixed(1)} ${top}V${H - bottom}` })]),
      ...(bars ? [] : series.map((x, i) => (x.values[at] === null || x.values[at] === undefined ? null : s('circle', { class: `ac-dot k${i}${x.forecast ? ' fc' : ''}`, cx: X(at).toFixed(1), cy: Y(x.values[at]!).toFixed(1), r: 4 }))).filter((n): n is SVGElement => !!n)));
    const pick = (clientX: number) => {
      const rect = svg.getBoundingClientRect();
      const px = (clientX - rect.left) * (W / rect.width) - left;
      const i = bars ? Math.floor(px / slot) : Math.round(px / slot);
      at = Math.max(0, Math.min(count - 1, i));
      box.classList.add('touched');
      draw();
    };
    svg.onpointermove = (e) => pick(e.clientX);
    svg.onpointerdown = (e) => pick(e.clientX);
    // Boblen vises kun ved hover, tryk eller piletaster; uden dem står aflæsningen under grafen (read), ikke oven på kurven.
    svg.onpointerleave = (e) => { if (e.pointerType === 'mouse') box.classList.remove('touched'); };
    svg.onblur = () => setTimeout(() => { if (!box.contains(document.activeElement)) box.classList.remove('touched'); }, 0);
    svg.onkeydown = (e) => {
      const key = (e as KeyboardEvent).key;
      if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
      e.preventDefault();
      at = key === 'Home' ? 0 : key === 'End' ? count - 1 : Math.max(0, Math.min(count - 1, at + (key === 'ArrowRight' ? 1 : -1)));
      box.classList.add('touched');
      draw();
    };
    say();
    const xPx = X(at);
    tip.style.left = `${xPx > W * 0.6 ? xPx - 12 : xPx + 12}px`;
    tip.style.transform = xPx > W * 0.6 ? 'translateX(-100%)' : 'none';
    tip.style.top = '8px';
  };
  if (all.length === 0) return h('p', { class: 'state' }, 'Der er ingen data i perioden.');
  new ResizeObserver(() => requestAnimationFrame(() => { if (box.clientWidth && Math.abs(box.clientWidth - width) > 8) draw(); })).observe(box);
  queueMicrotask(draw);
  return h('div', { class: `ac-wrap${bars ? ' bars' : ''}` },
    h('p', { class: 'ac-legend' }, series.map((x, i) => h('span', { class: `ac-key k${i}${x.forecast ? ' fc' : ''}` }, x.legend ?? x.name))), box, read,
    h('p', { class: 'ac-hint hidden-text' }, 'Peg eller brug piletaster for at se dag for dag.'));
}

/** Tolv små søjler (en pr. måned) til sæson: de travleste måneder i accentfarve. Aflæsning via titel og skjult tekst. */
export function miniColumns(options: { values: number[]; labels: string[]; marks: Set<number>; label: string; format?: (n: number) => string }): SVGElement {
  const { values } = options;
  const format = options.format ?? ((n: number) => String(n));
  const max = Math.max(1, ...values);
  const [W, H, base] = [240, 56, 44];
  const slot = W / values.length;
  return s('svg', { class: 'ac-mini', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': options.label, preserveAspectRatio: 'xMidYMid meet' },
    s('path', { class: 'ac-grid zero', d: `M0 ${base}H${W}` }),
    ...values.flatMap((v, i) => [
      s('rect', { class: `ac-bar${options.marks.has(i) ? '' : ' before'}`, x: (i * slot + slot * 0.18).toFixed(1), width: (slot * 0.64).toFixed(1), y: (base - (v / max) * (base - 4)).toFixed(1), height: Math.max(1, (v / max) * (base - 4)).toFixed(1), rx: 1.5 }, s('title', {}, `${options.labels[i]}: ${format(v)}`)),
      s('text', { class: 'ac-axis', x: (i * slot + slot / 2).toFixed(1), y: H - 2, 'text-anchor': 'middle' }, (options.labels[i] ?? '').slice(0, 1).toUpperCase()),
    ]));
}

export interface Step { label: string; value: number; note?: string }

/**
 * Vandfald som rækker: start, hver ændring og slut, med en bjælke på tværs af en fælles skala. Samme tal som
 * tabellen under; ingen tråde og ingen animation.
 */
export function waterfall(options: { start: Step; steps: Step[]; end: Step; format?: (n: number) => string; onOpen?: (index: number) => void; label: string }): HTMLElement {
  const format = options.format ?? ((n: number) => formatKr(n));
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
        ? h('button', { type: 'button', class: 'aw-open', onclick: () => options.onOpen!(i) }, ...body, h('span', { class: 'hidden-text' }, ' Vis ordrerne bag'))
        : h('div', { class: 'aw-open' }, ...body));
    }),
    total(options.end.label, options.end.value, options.end.note));
}

export interface Part { label: string; value: number; note?: string }

/** Én stablet søjle med fordelingen, og en liste under med beløb og andel. */
export function stackedBar(options: { parts: Part[]; label: string; format?: (n: number) => string }): HTMLElement {
  const format = options.format ?? ((n: number) => formatKr(n));
  const parts = options.parts.filter((p) => p.value > 0);
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return h('div', { class: 'ab', 'data-test': 'stacked-bar' },
    h('div', { class: 'ab-bar', role: 'img', 'aria-label': options.label }, parts.map((p, i) => h('span', { class: `ab-part c${i % 6}`, style: `width:${((p.value / total) * 100).toFixed(2)}%`, title: `${p.label}: ${format(p.value)}` }))),
    h('ul', { class: 'ab-list' }, parts.map((p, i) => h('li', {}, h('span', { class: `ab-key c${i % 6}`, 'aria-hidden': 'true' }), h('span', {}, p.label), h('strong', {}, format(p.value)), h('small', {}, `${Math.round((p.value / total) * 100)} %`)))));
}

export interface BarRow { label: string; now: number | null; before?: number | null; note?: string }

/** Vandrette søjler til at sammenligne varer eller kampagner: i år solid, sammenligningen lys. */
export function barRows(options: { rows: BarRow[]; label: string; format?: (n: number) => string; nowName: string; beforeName?: string }): HTMLElement {
  const format = options.format ?? ((n: number) => formatKr(n));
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
