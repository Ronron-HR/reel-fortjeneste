/** Diagrammer i SVG og CSS. Farver kommer udelukkende fra tokens i style.css. */
import { formatKr, formatTenths } from '@reel/engine';
import { h, s } from './dom.ts';
import type { Day, Step } from './model.ts';
import { day, dayYear, marginValue, money, result, simTag } from './ui.ts';

/** Lille udviklingskurve uden akser. null giver et hul. */
export function sparkline(values: (number | null)[]): SVGElement | null {
  const known = values.filter((v): v is number => v !== null);
  if (values.length < 2 || known.length === 0) return null;
  const min = Math.min(0, ...known);
  const max = Math.max(0, ...known);
  const y = (v: number) => 30 - ((v - min) / (max - min || 1)) * 28;
  return s('svg', { class: 'spark', viewBox: '0 0 100 32', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    min < 0 && s('line', { class: 'zero', x1: 0, x2: 100, y1: y(0), y2: y(0) }),
    s('path', { class: 'trend', d: linePath(values, (i) => (i / (values.length - 1)) * 100, y) }));
}

function linePath(values: (number | null)[], x: (i: number) => number, y: (v: number) => number): string {
  let path = '';
  let drawing = false;
  values.forEach((value, i) => {
    if (value === null) {
      drawing = false;
      return;
    }
    path += `${drawing ? 'L' : 'M'}${x(i).toFixed(1)} ${y(value).toFixed(1)}`;
    drawing = true;
  });
  return path;
}

/** Runde trin til hjælpelinjerne. */
function ticks(values: number[], minStep: number): number[] {
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const raw = Math.max((max - min) / 4, minStep);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((m) => m >= raw)!;
  const result: number[] = [];
  const last = Math.ceil(max / step) || 1;
  for (let i = Math.floor(min / step); i <= last; i++) result.push(i * step);
  return result;
}

const kroner = (ore: number) => formatKr(ore).replace(',00 kr.', '');
const percent = (tenths: number) => `${Math.round(tenths / 10)} %`;

export type ChartMode = 'kr' | 'margin';
let chartCount = 0;

/**
 * "Salg og fortjeneste pr. dag": søjler for salg uden moms og en linje for fortjeneste. I margin-visningen
 * får linjen sit eget felt over søjlerne, så de to skalaer aldrig deler akse.
 */
export function dailyChart(options: {
  days: Day[]; mode: ChartMode; simulated: boolean; onMode: (mode: ChartMode) => void;
}): HTMLElement {
  const { days } = options;
  let mode = options.mode;
  let width = 0;
  let selected: number | null = null;
  let place: (index: number | null) => void = () => {};
  const id = ++chartCount;

  const tooltip = h('div', { class: 'tooltip', role: 'status', hidden: true });
  const canvas = h('div', {});
  const plot = h('div', {
    class: 'plot', tabindex: '0', role: 'group',
    'aria-label': 'Graf over salg og fortjeneste pr. dag. Brug venstre og højre piletast.',
    onkeydown: (event: Event) => {
      const { key } = event as KeyboardEvent;
      if (key === 'Escape') return select(null);
      if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
      event.preventDefault();
      const next = (selected ?? days.length) + (key === 'ArrowLeft' ? -1 : 1);
      select(Math.max(0, Math.min(days.length - 1, next)));
    },
    onfocus: () => { if (selected === null) select(days.length - 1); },
    onblur: () => select(null),
  }, canvas, tooltip);

  const legend = h('ul', { class: 'legend' });
  const toggle = h('div', { class: 'toggle', role: 'group', 'aria-label': 'Linjen viser' },
    ([['kr', 'Fortjeneste i kr.'], ['margin', 'Profitmargin i %']] as const).map(([value, label]) => h('button', {
      type: 'button', 'data-mode': value,
      onclick: () => { mode = value; options.onMode(value); draw(); },
    }, label)));

  function select(index: number | null) {
    selected = index;
    place(index);
    const d = index === null ? undefined : days[index];
    tooltip.hidden = !d;
    if (!d) return;
    const line = (label: string, value: Node) => h('div', {}, h('span', {}, label), value);
    tooltip.replaceChildren(...[
      h('strong', {}, dayYear(d.date)),
      line('Salg uden moms', money(d.sales)),
      line('Udgifter', money(d.expenses)),
      d.excluded > 0 ? line('Ikke regnet med', money(d.excluded)) : null,
      line('Fortjeneste', result(d.profit)),
      line('Margin', marginValue(d.margin)),
    ].filter((node): node is HTMLElement => node !== null));
  }

  function draw() {
    for (const button of toggle.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
    const item = (kind: string, label: string) => h('li', {}, h('span', { class: `key ${kind}`, 'aria-hidden': 'true' }), label);
    legend.replaceChildren(item('sales', 'Salg uden moms'),
      item('gain', mode === 'kr' ? 'Fortjeneste' : 'Profitmargin'), item('loss', 'Tab'));
    if (width === 0) return;

    const narrow = width < 560;
    const left = narrow ? 48 : 64;
    const band = (width - left - 8) / days.length;
    const x = (i: number) => left + band * (i + 0.5);
    const svg = s('svg', { width, class: 'daily', 'aria-hidden': 'true' });

    /** Et felt med egne hjælpelinjer. Returnerer værdiernes lodrette placering. */
    const panel = (top: number, height: number, values: number[], minStep: number, format: (v: number) => string) => {
      const marks = ticks(values, minStep);
      const [low, high] = [marks[0]!, marks.at(-1)!];
      const y = (v: number) => top + height - ((v - low) / (high - low)) * height;
      for (const mark of marks) {
        svg.append(
          s('line', { class: mark === 0 ? 'zero' : 'grid', x1: left, x2: width - 8, y1: y(mark), y2: y(mark) }),
          s('text', { class: 'axis', x: left - 8, y: y(mark) + 4, 'text-anchor': 'end' }, format(mark)));
      }
      return y;
    };

    const bars = (y: (v: number) => number) => days.forEach((d, i) => {
      const w = Math.max(2, Math.min(28, band * 0.6));
      const [zero, end] = [y(0), y(d.sales)];
      const r = Math.min(4, w / 2, Math.abs(end - zero));
      const up = end <= zero ? 1 : -1;
      const x0 = x(i) - w / 2;
      svg.append(s('path', {
        class: 'bar', 'data-date': d.date,
        d: `M${x0} ${zero}V${end + up * r}Q${x0} ${end} ${x0 + r} ${end}H${x0 + w - r}Q${x0 + w} ${end} ${x0 + w} ${end + up * r}V${zero}Z`,
      }));
    });

    /** Grøn over nul-linjen, rød under. Dage med tab får desuden en markør. */
    const line = (values: (number | null)[], y: (v: number) => number, top: number, bottom: number) => {
      const zero = y(0);
      const path = linePath(values, x, y);
      for (const [kind, from, to] of [['gain', top - 6, zero], ['loss', zero, bottom + 6]] as const) {
        const clip = `clip-${id}-${kind}`;
        svg.append(
          s('clipPath', { id: clip }, s('rect', { x: 0, y: from, width, height: Math.max(0, to - from) })),
          s('path', { class: `line ${kind}`, d: path, 'clip-path': `url(#${clip})` }));
      }
      values.forEach((value, i) => {
        if (value === null || (value >= 0 && days.length > 10)) return;
        svg.append(s('circle', { class: `dot ${value < 0 ? 'loss' : 'gain'}`, cx: x(i), cy: y(value), r: 4 }));
      });
    };

    let bottom: number;
    if (mode === 'kr') {
      const height = narrow ? 180 : 232;
      const y = panel(12, height, days.flatMap((d) => [d.sales, d.profit]), 100, kroner);
      bars(y);
      line(days.map((d) => d.profit), y, 12, 12 + height);
      bottom = 12 + height;
    } else {
      const upper = narrow ? 120 : 152;
      const lower = narrow ? 72 : 88;
      const margins = days.map((d) => d.margin);
      const y = panel(12, upper, margins.filter((m): m is number => m !== null), 10, percent);
      line(margins, y, 12, 12 + upper);
      const salesY = panel(12 + upper + 32, lower, days.map((d) => d.sales), 100, kroner);
      bars(salesY);
      bottom = 12 + upper + 32 + lower;
    }

    // Datoer med så stor afstand, at de ikke støder sammen; den sidste dag er altid med.
    const every = Math.max(1, Math.ceil(56 / band));
    days.forEach((d, i) => {
      if ((days.length - 1 - i) % every !== 0) return;
      svg.append(s('text', { class: 'axis', x: x(i), y: bottom + 20, 'text-anchor': 'middle' }, day(d.date)));
    });
    svg.setAttribute('height', String(bottom + 28));

    const cursor = s('line', { class: 'cursor', y1: 12, y2: bottom, x1: -10, x2: -10 });
    svg.append(cursor);
    place = (index) => {
      const at = index === null ? -10 : x(index);
      cursor.setAttribute('x1', String(at));
      cursor.setAttribute('x2', String(at));
      if (index !== null) tooltip.style.left = `${at > width / 2 ? Math.max(0, at - 232) : Math.min(width - 220, at + 12)}px`;
    };
    const pick = (event: Event) => {
      const offset = (event as PointerEvent).clientX - svg.getBoundingClientRect().left;
      select(Math.max(0, Math.min(days.length - 1, Math.floor((offset - left) / band))));
    };
    svg.addEventListener('pointermove', pick);
    svg.addEventListener('pointerdown', pick);
    // Med mus forsvinder boksen, når man går væk; ved tryk bliver den, til man trykker et andet sted.
    svg.addEventListener('pointerleave', (event) => { if ((event as PointerEvent).pointerType === 'mouse') select(null); });
    canvas.replaceChildren(svg);
    select(selected);
  }

  new ResizeObserver(() => {
    if (plot.clientWidth === width) return;
    width = plot.clientWidth;
    draw();
  }).observe(plot);
  draw();

  return h('section', { class: 'card chart' },
    h('div', { class: 'chart-head' },
      h('h2', {}, 'Salg og fortjeneste pr. dag', options.simulated && [' ', simTag()]),
      toggle),
    legend, plot,
    h('div', { class: 'hidden-text' }, h('table', { 'data-test': 'daily' },
      h('caption', {}, 'Tal pr. dag'),
      h('thead', {}, h('tr', {}, ['Dato', 'Salg uden moms', 'Udgifter', 'Ikke regnet med', 'Fortjeneste', 'Margin']
        .map((label) => h('th', {}, label)))),
      h('tbody', {}, days.map((d) => h('tr', {}, h('th', {}, day(d.date)),
        [formatKr(d.sales), formatKr(d.expenses), formatKr(d.excluded), formatKr(d.profit), formatTenths(d.margin)]
          .map((value) => h('td', {}, value))))))));
}

/**
 * Vandfald som trappe: lodrette søjler på brede skærme, en liste med vandrette søjler på mobil
 * (styres i CSS). Det lille vandfald er altid lodret og viser beløb uden "kr.".
 */
export function waterfallChart(steps: Step[], options: { label: string; mini?: boolean }): HTMLElement {
  const ends = steps.flatMap((step) => [step.from, step.to]);
  const low = Math.min(0, ...ends);
  const span = Math.max(0, ...ends) - low || 1;
  const position = (v: number) => ((v - low) / span) * 100;
  const list = h('ol', { class: options.mini ? 'waterfall mini' : 'waterfall', 'aria-label': options.label },
    steps.map((step) => {
      const [bottom, top] = [Math.min(step.from, step.to), Math.max(step.from, step.to)];
      const direction = step.kind === 'result' ? (step.amount < 0 ? 'loss' : 'gain')
        : step.kind === 'cost' && step.amount > 0 ? 'back' : '';
      const bar = h('span', { class: 'bar', 'aria-hidden': 'true' },
        step.kind === 'excluded' && hatch());
      const text = options.mini ? formatKr(step.amount).replace(' kr.', '') : formatKr(step.amount);
      const item = h('li', { class: `step ${step.kind} ${direction}`.trim(), 'data-step': step.key },
        h('span', { class: 'name' }, step.label),
        h('span', { class: 'track' }, h('span', { class: 'scale' }, bar, h('span', { class: 'value amount' }, text))));
      item.style.setProperty('--lo', `${position(bottom)}%`);
      item.style.setProperty('--hi', `${position(top)}%`);
      item.style.setProperty('--size', `${position(top) - position(bottom)}%`);
      return item;
    }));
  list.style.setProperty('--zero', `${position(0)}%`);
  list.style.setProperty('--steps', String(steps.length));
  return list;
}

let hatchCount = 0;
function hatch(): SVGElement {
  const id = `hatch-${++hatchCount}`;
  return s('svg', { width: '100%', height: '100%' },
    s('pattern', { id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      s('line', { class: 'hatch', x1: 0, y1: 0, x2: 0, y2: 6 })),
    s('rect', { width: '100%', height: '100%', fill: `url(#${id})` }));
}
