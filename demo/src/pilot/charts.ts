/**
 * Diagrammer i Studio-designets sprog: tynde tråde i stedet for flader, og to år oven på hinanden. Alle tal
 * kommer fra kalderen; tegningerne har tekst til skærmlæsere og en glider til tastaturet.
 */
import { formatKr, type Ore } from '@reel/engine';
import { ticks } from '@reel/screens/dom';
import { h, s } from '../dom.ts';

type Point = [number, number];
const path = (pts: readonly Point[]) => `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`;

/** En figur, der tegnes igen, når bredden ændrer sig. */
function responsive(kind: string, draw: (svg: SVGElement, width: number) => void): { figure: HTMLElement; svg: SVGElement } {
  const svg = s('svg', { 'aria-hidden': 'true' });
  const holder = h('div', { class: 'pc-plot' }, svg as unknown as Node);
  let width = 0;
  new ResizeObserver(([entry]) => {
    const next = Math.round(entry!.contentRect.width);
    if (next && next !== width) { width = next; requestAnimationFrame(() => draw(svg, next)); }
  }).observe(holder);
  return { figure: h('figure', { class: `pc-chart ${kind}` }, holder), svg };
}

export interface TrendSeries {
  name: string;
  values: (number | null)[];
  /** Punkter, der kun gælder en del af perioden: tegnes med åben cirkel. */
  partial?: number[];
}

const money = (n: number) => formatKr(n);

/**
 * To linjer (nu og før) over hinanden, måned for måned. Tråde i mellemrummet er grønne, hvor nu ligger
 * over før, og røde, hvor den ligger under. null er "ingen data" og giver et hul.
 */
export function trendChart(options: {
  now: TrendSeries; before: TrendSeries; labels: string[]; format?: (n: number) => string; label: string; unit?: string;
}): HTMLElement {
  const { now, before, labels } = options;
  const format = options.format ?? money;
  const count = labels.length;
  let chosen = Math.max(0, now.values.findLastIndex((v) => v !== null));
  const readout = h('p', { class: 'pc-read', role: 'status' });
  let move: (() => void) | null = null;
  const say = () => {
    const [a, b] = [now.values[chosen], before.values[chosen]];
    const text = (v: number | null | undefined, series: TrendSeries) => v === null || v === undefined ? `${series.name}: ingen data` : `${series.name}: ${format(v)}${series.partial?.includes(chosen) ? ' (hidtil)' : ''}`;
    readout.textContent = `${labels[chosen]}. ${text(a, now)} · ${text(b, before)}${a !== null && a !== undefined && b !== null && b !== undefined && !now.partial?.includes(chosen) ? ` · Forskel ${a - b > 0 ? '+' : ''}${format(a - b)}` : ''}`;
    slider.value = String(chosen);
    slider.setAttribute('aria-valuetext', readout.textContent);
    move?.();
  };
  const slider = h('input', {
    type: 'range', min: '0', max: String(count - 1), step: '1', value: String(chosen), class: 's-range', 'aria-label': `Vælg måned: ${options.label}`,
    oninput: (event: Event) => { chosen = Number((event.target as HTMLInputElement).value); say(); },
  });
  const { figure } = responsive('pc-trend', (svg, W) => {
    const narrow = W < 640;
    const H = narrow ? 260 : 340;
    const [left, right, top, bottom] = [narrow ? 62 : 96, narrow ? 10 : 24, 18, 30];
    const all = [...now.values, ...before.values].filter((v): v is number => v !== null);
    const found = ticks(Math.min(0, ...all) / 100, Math.max(1, ...all) / 100);
    const [low, high] = [found[0]! * 100, found.at(-1)! * 100];
    const X = (i: number) => left + (i * (W - left - right)) / Math.max(1, count - 1);
    const Y = (v: number) => top + (1 - (v - low) / (high - low || 1)) * (H - top - bottom);
    const line = (values: (number | null)[]) => {
      const parts: Point[][] = [[]];
      values.forEach((v, i) => { if (v === null) parts.push([]); else parts.at(-1)!.push([X(i), Y(v)]); });
      return parts.filter((p) => p.length > 1);
    };
    const threads: SVGElement[] = [];
    for (let i = 0; i < count; i++) {
      const [a, b] = [now.values[i], before.values[i]];
      if (a === null || a === undefined || b === null || b === undefined) continue;
      for (let k = -2; k <= 2; k++) {
        const x = X(i) + k * (narrow ? 3 : 4.5);
        threads.push(s('path', { d: `M${x.toFixed(1)} ${Y(a).toFixed(1)}V${Y(b).toFixed(1)}`, class: a >= b ? 's-more' : 's-less' }));
      }
    }
    const rule = s('path', { class: 's-rule', d: '' });
    const dots = [s('circle', { class: 's-dot-before', r: 5 }), s('circle', { class: 's-dot-now', r: 7 })] as const;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    svg.replaceChildren(
      ...found.map((v) => s('path', { class: v === 0 ? 's-grid zero' : 's-grid', d: `M8 ${Y(v * 100)}H${W}` })),
      ...found.map((v) => s('text', { class: 's-axis', x: 8, y: Y(v * 100) - 6 }, `${v.toLocaleString('da-DK')} kr.`)),
      ...labels.map((l, i) => (narrow && i % 2 ? null : s('text', { class: 's-axis', x: X(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle' }, l))).filter((n): n is SVGElement => !!n),
      ...threads,
      ...line(before.values).map((p) => s('path', { class: 's-before', d: path(p) })),
      ...line(now.values).map((p) => s('path', { class: 's-now', d: path(p) })),
      rule, ...dots);
    move = () => {
      rule.setAttribute('d', `M${X(chosen)} ${top - 8}V${H - bottom}`);
      [before.values, now.values].forEach((values, i) => {
        const v = values[chosen];
        dots[i]!.setAttribute('cx', String(X(chosen)));
        dots[i]!.setAttribute('cy', String(v === null || v === undefined ? -20 : Y(v)));
      });
    };
    move();
    svg.onpointerdown = svg.onpointermove = (event) => {
      const box = svg.getBoundingClientRect();
      chosen = Math.max(0, Math.min(count - 1, Math.round((((event as PointerEvent).clientX - box.left - left) / (W - left - right)) * (count - 1))));
      say();
    };
  });
  say();
  return h('div', { class: 'pc-trend-wrap', role: 'group', 'aria-label': options.label }, figure,
    h('p', { class: 'pc-legend' }, h('span', { class: 's-key' }, now.name), h('span', { class: 's-key before' }, before.name)),
    h('label', { class: 's-scrub' }, h('span', {}, 'Vælg måned'), slider), readout);
}

/** Tynde søjler, én pr. dag. Bruges til annoncer og lignende små serier. */
export function threadBars(options: { values: { label: string; ore: Ore }[]; label: string; unit?: string }): HTMLElement {
  const { values } = options;
  const max = Math.max(1, ...values.map((v) => v.ore));
  let chosen = values.length - 1;
  const readout = h('p', { class: 'pc-read', role: 'status' });
  const say = () => { readout.textContent = `${values[chosen]?.label}: ${formatKr(values[chosen]?.ore ?? 0)}`; };
  const { figure } = responsive('pc-bars', (svg, W) => {
    const H = 170;
    const step = (W - 8) / Math.max(1, values.length);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    svg.replaceChildren(
      s('path', { class: 's-grid zero', d: `M0 ${H - 22}H${W}` }),
      ...values.map((v, i) => s('path', {
        class: i === chosen ? 'pc-bar-on' : 'pc-bar-line', 'stroke-width': Math.max(1.5, Math.min(8, step * 0.55)).toFixed(1),
        d: `M${(4 + step * (i + 0.5)).toFixed(1)} ${H - 22}V${(H - 22 - (v.ore / max) * (H - 44)).toFixed(1)}`,
      })),
      s('text', { class: 's-axis', x: 4, y: H - 4 }, values[0]?.label ?? ''),
      s('text', { class: 's-axis', x: W - 4, y: H - 4, 'text-anchor': 'end' }, values.at(-1)?.label ?? ''),
      s('text', { class: 's-axis', x: 4, y: 14 }, formatKr(max)));
    svg.onpointermove = svg.onpointerdown = (event) => {
      const box = svg.getBoundingClientRect();
      chosen = Math.max(0, Math.min(values.length - 1, Math.floor((((event as PointerEvent).clientX - box.left - 4) / (W - 8)) * values.length)));
      say();
      svg.querySelectorAll('path[class^="pc-bar"]').forEach((p, i) => p.setAttribute('class', i === chosen ? 'pc-bar-on' : 'pc-bar-line'));
    };
  });
  say();
  return h('div', { role: 'group', 'aria-label': options.label }, figure, readout);
}

/** Saldo dag for dag: nutid som en hel linje, forventningen som en stiplet, og laveste punkt. */
export function balanceChart(options: {
  history: { date: string; ore: Ore }[]; ahead: { date: string; ore: Ore }[]; lowest: { date: string; ore: Ore }; label: string;
  marks: { date: string; label: string }[];
}): HTMLElement {
  const { history, ahead, lowest } = options;
  const all = [...history, ...ahead];
  const { figure } = responsive('pc-balance', (svg, W) => {
    const narrow = W < 640;
    const H = narrow ? 250 : 320;
    const [left, right, top, bottom] = [narrow ? 62 : 96, narrow ? 10 : 24, 22, 30];
    const found = ticks(Math.min(0, ...all.map((p) => p.ore)) / 100, Math.max(...all.map((p) => p.ore)) / 100);
    const [low, high] = [found[0]! * 100, found.at(-1)! * 100];
    const index = new Map(all.map((p, i) => [p.date, i]));
    const X = (date: string) => left + ((index.get(date) ?? 0) * (W - left - right)) / Math.max(1, all.length - 1);
    const Y = (v: number) => top + (1 - (v - low) / (high - low || 1)) * (H - top - bottom);
    const todayX = X(history.at(-1)!.date);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    const month = (d: string) => new Intl.DateTimeFormat('da-DK', { month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
    const firsts = all.filter((p, i) => p.date.endsWith('-01') && (!narrow || i % 2 === 0 || true));
    svg.replaceChildren(
      ...found.map((v) => s('path', { class: v === 0 ? 's-grid zero' : 's-grid', d: `M8 ${Y(v * 100)}H${W}` })),
      ...found.map((v) => s('text', { class: 's-axis', x: 8, y: Y(v * 100) - 6 }, `${v.toLocaleString('da-DK')} kr.`)),
      ...firsts.map((p, i) => (narrow && i % 2 ? null : s('text', { class: 's-axis', x: X(p.date), y: H - 8, 'text-anchor': 'middle' }, month(p.date)))).filter((n): n is SVGElement => !!n),
      s('path', { class: 's-now', d: path(history.map((p): Point => [X(p.date), Y(p.ore)])) }),
      s('path', { class: 's-before', d: path([history.at(-1)!, ...ahead].map((p): Point => [X(p.date), Y(p.ore)])) }),
      s('path', { class: 's-rule', d: `M${todayX} ${top - 10}V${H - bottom}` }),
      s('text', { class: 's-axis', x: todayX + 6, y: top }, 'I dag'),
      ...options.marks.filter((m) => index.has(m.date)).map((m) => s('path', { class: 'pc-mark', d: `M${X(m.date)} ${top + 14}V${H - bottom}` })),
      s('circle', { class: 'pc-low', cx: X(lowest.date), cy: Y(lowest.ore), r: 6 }));
  });
  return h('div', { role: 'group', 'aria-label': options.label }, figure,
    h('p', { class: 'pc-legend' }, h('span', { class: 's-key' }, 'Din saldo hidtil'), h('span', { class: 's-key before' }, 'Forventet')));
}

/** Tolv tynde tråde, én pr. måned, så højden viser salget. De tre travleste måneder står mørkegrønne. */
export function seasonStrip(options: { units: number[]; peak: { from: number; to: number }; label: string; max: number }): SVGElement {
  const { units, peak, max } = options;
  const inPeak = (m: number) => (peak.from <= peak.to ? m >= peak.from && m <= peak.to : m >= peak.from || m <= peak.to);
  const months = 'JFMAMJJASOND';
  return s('svg', { class: 'pc-season', viewBox: '0 0 120 40', role: 'img', 'aria-label': options.label, preserveAspectRatio: 'none' },
    ...units.flatMap((u, i) => [
      s('path', { d: `M${6 + i * 9.5} 30V${30 - (u / Math.max(1, max)) * 26}`, class: inPeak(i + 1) ? 'pc-s-peak' : 'pc-s-rest' }),
      s('text', { x: 6 + i * 9.5, y: 38, 'text-anchor': 'middle', class: 'pc-s-axis' }, months[i]!),
    ]));
}
