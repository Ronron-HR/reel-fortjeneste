/**
 * LineChart: det ene diagram til alle tidsserier. A er den viste periode, B den, der sammenlignes med.
 * null er manglende data: et hul i linjen og "Ingen data" i boksen, aldrig 0. Ved nye data tweenes linjer
 * og akse fra det viste. Farverne læses fra CSS-variabler på elementet.
 */
import { formatKr, formatTenths } from '@reel/engine';
import { h, type Child } from './h.ts';
import { animate, DURATION } from './tween.ts';

export type Value = number | null;
/** Øre, tiendedele procent eller et antal. */
export type Unit = 'kr' | 'pct' | 'antal';

export interface Series {
  a: Value[];
  b?: Value[] | undefined;
  /** Søjler bag linjerne, fx salg. */
  bars?: Value[] | undefined;
  /** Et felt for sig under linjerne med egen akse. */
  lower?: { values: Value[]; unit: Unit; kind: string } | undefined;
  unit: Unit;
  /** Datoer til boksen, ét pr. punkt. */
  labelsA: string[];
  labelsB?: string[] | undefined;
  /** Datoer under grafen, ét pr. punkt. */
  xLabels: string[];
  /** Fremhæver en begivenhed fra og med punkt til og med punkt. */
  band?: { from: number; to: number; label: string } | undefined;
  notes?: { i: number; k: 'a' | 'b'; t: string }[] | undefined;
}

export interface LineChartOptions extends Series {
  /** Hvad A og B hedder i boksen. */
  names: [string, string];
  /** Om en stigning er god. Styrer farven på forskellen. */
  good?: 'up' | 'down';
  theme?: 'light' | 'dark';
  height?: number;
  /** Udeladt = rette linjer uden udjævning. */
  curve?: 'smooth';
  area?: boolean;
  /** Plads til slutværdierne til højre. 0 = ingen. */
  padRight?: () => number;
  axisWidth?: () => number;
  /** Punkterne midt i hver sit felt (med søjler) eller fra kant til kant. */
  layout?: 'edge' | 'band';
  /** Linjen A farves efter fortegn: grøn over nul, rød under. */
  sign?: boolean;
  /** Klasser på lærredets ramme. */
  kind?: string;
  label: string;
  /** Egne linjer i boksen i stedet for de faste. */
  rows?: (index: number) => Child[];
  /** Klik med mus eller Enter på et punkt. */
  onPick?: (index: number) => void;
}

export interface LineChart {
  element: HTMLElement;
  update: (next: Series & { names?: [string, string]; good?: 'up' | 'down'; label?: string }) => void;
}

const minus = (text: string) => text.replace('-', '−');
const grouped = (value: number) => minus(String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.'));

export const unitText = (unit: Unit, value: number): string =>
  unit === 'kr' ? formatKr(value) : unit === 'pct' ? formatTenths(value) : grouped(value);

const axisText = (unit: Unit, value: number): string =>
  unit === 'kr' ? grouped(Math.round(value / 100)) : unit === 'pct' ? `${grouped(Math.round(value / 10))} %` : grouped(value);

/** cubic-bezier(.2,.7,.2,1) */
function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const at = (t: number, p1: number, p2: number) => 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3;
  return (x) => {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (low + high) / 2;
      if (at(mid, x1, x2) < x) low = mid;
      else high = mid;
    }
    return at(low, y1, y2);
  };
}
const EASE = bezier(0.2, 0.7, 0.2, 1);

/** Den viste serie lagt om til en ny længde, så to perioder med forskelligt antal dage kan tweenes. */
export function resample(values: readonly Value[], length: number): Value[] {
  if (values.length === length) return [...values];
  return Array.from({ length }, (_, i) => {
    if (values.length === 0) return null;
    const at = length === 1 ? 0 : (i * (values.length - 1)) / (length - 1);
    const [low, high] = [values[Math.floor(at)] ?? null, values[Math.ceil(at)] ?? null];
    return low === null || high === null ? null : low + (high - low) * (at - Math.floor(at));
  });
}

const blend = (from: readonly Value[], to: readonly Value[], share: number): Value[] => {
  const start = resample(from, to.length);
  return to.map((value, i) => {
    const old = start[i] ?? null;
    return value === null || old === null ? value : old + (value - old) * share;
  });
};

/** Pæne akseværdier: trin på 1, 2, 2,5 eller 5 gange en tierpotens, altid med nul. */
export function ticks(low: number, high: number, count = 5): number[] {
  const [from, to] = [Math.min(0, low), Math.max(0, high)];
  const span = to - from || 1;
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const first = Math.floor(from / step) * step;
  const found: number[] = [];
  for (let v = first; v < to + step * 0.999; v += step) found.push(v);
  return found;
}

const extent = (...series: (readonly Value[] | undefined)[]): [number, number] => {
  const all = series.flatMap((s) => (s ?? []).filter((v): v is number => v !== null));
  const found = ticks(Math.min(0, ...all), Math.max(0, ...all));
  return [found[0]!, found.at(-1)!];
};

export function lineChart(options: LineChartOptions): LineChart {
  let names = options.names;
  let good = options.good ?? 'up';
  let data: Series = options;
  /** Det, der står på skærmen lige nu. */
  let view = { a: data.a, b: data.b, bars: data.bars, lower: data.lower?.values, y: [0, 1] as [number, number], low: [0, 1] as [number, number] };
  const target = () => ({
    a: data.a, b: data.b, bars: data.bars, lower: data.lower?.values,
    y: extent(data.a, data.b, data.bars), low: extent(data.lower?.values),
  });
  view = target();

  let selected: number | null = null;
  let stop = () => {};
  let queued = 0;
  let touch = false;
  let drawnWidth = 0;
  let drawnHeight = 0;

  const holder = (kind: string, height?: number) => {
    const canvas = h('canvas', { 'aria-hidden': 'true' });
    return { canvas, box: h('div', { class: kind, style: height ? `height:${height}px` : undefined }, canvas) };
  };
  const main = holder(options.kind ?? 'canvas', options.height);
  const lower = data.lower ? holder(data.lower.kind) : null;
  const tooltip = h('div', { class: 'tooltip chart-tip', role: 'status', hidden: true });
  const plot = h('div', {
    class: `plot linechart${options.theme === 'dark' ? ' dark' : ''}`, tabindex: '0', role: 'group', 'aria-label': options.label,
  }, main.box, lower?.box, tooltip);

  const count = () => data.a.length;

  /** Vandret plads: venstre akse, højre til slutværdier, og hvor punkt i står. */
  function frame(width: number) {
    const left = options.axisWidth?.() ?? 56;
    const right = options.padRight?.() ?? 0;
    const room = Math.max(1, width - left - right);
    const n = count();
    const band = options.layout === 'band';
    const x = (i: number) => (band ? left + ((i + 0.5) * room) / n : left + (n === 1 ? room / 2 : (i * room) / (n - 1)));
    const index = (px: number) => {
      const at = band ? Math.floor(((px - left) * n) / room) : Math.round(((px - left) * (n - 1)) / room);
      return Math.max(0, Math.min(n - 1, at));
    };
    return { left, right, room, x, index, slot: room / Math.max(1, n) };
  }

  function paintPanel(canvas: HTMLCanvasElement, panel: 'main' | 'lower'): void {
    const width = canvas.parentElement!.clientWidth;
    const height = canvas.parentElement!.clientHeight;
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(ratio, ratio);
    const style = getComputedStyle(plot);
    const color = (name: string) => style.getPropertyValue(name).trim();
    const font = (weight: number, size = 11) => `${weight} ${size}px ${color('--chart-font') || 'sans-serif'}`;
    const f = frame(width);
    const unit = panel === 'main' ? data.unit : data.lower!.unit;
    const [low, high] = panel === 'main' ? view.y : view.low;
    const dates = panel === 'lower' || !data.lower;
    const top = 8;
    const bottom = height - (dates ? 22 : 6);
    const y = (v: number) => bottom - ((v - low) * (bottom - top)) / (high - low || 1);

    if (panel === 'main' && data.band) {
      const [from, to] = [f.x(data.band.from) - f.slot / 2, f.x(data.band.to) + f.slot / 2];
      ctx.fillStyle = color('--chart-band');
      ctx.fillRect(from, top, to - from, bottom - top);
      ctx.fillStyle = color('--chart-text');
      ctx.font = font(500);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(data.band.label, from + 4, top + 2);
    }

    ctx.font = font(400);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const value of ticks(low, high)) {
      if (value < low - 1e-6 || value > high + 1e-6) continue;
      ctx.fillStyle = color(value === 0 ? '--chart-zero' : '--chart-grid');
      ctx.fillRect(f.left, Math.round(y(value)), width - f.left - f.right, 1);
      ctx.fillStyle = color('--chart-text');
      ctx.fillText(axisText(unit, value), f.left - 8, y(value));
    }

    const bars = panel === 'main' ? view.bars : view.lower;
    if (bars) {
      ctx.fillStyle = color('--chart-bar');
      const size = Math.max(1, Math.min(24, f.slot * 0.68));
      bars.forEach((v, i) => {
        if (v !== null) ctx.fillRect(f.x(i) - size / 2, Math.min(y(v), y(0)), size, Math.abs(y(0) - y(v)));
      });
    }

    const path = (values: readonly Value[]) => {
      // Hvert stykke uden hul tegnes for sig.
      const runs: [number, number][][] = [[]];
      values.forEach((v, i) => (v === null ? runs.push([]) : runs.at(-1)!.push([f.x(i), y(v)])));
      return runs.filter((r) => r.length > 0);
    };
    const trace = (run: [number, number][]) => {
      ctx.beginPath();
      ctx.moveTo(...run[0]!);
      for (let i = 1; i < run.length; i++) {
        const [x1, y1] = run[i]!;
        if (options.curve === 'smooth') {
          const mid = (run[i - 1]![0] + x1) / 2;
          ctx.bezierCurveTo(mid, run[i - 1]![1], mid, y1, x1, y1);
        } else ctx.lineTo(x1, y1);
      }
    };
    const stroke = (values: readonly Value[], paint: string, size: number, dash: number[] = [], clip?: [number, number]) => {
      ctx.save();
      if (clip) {
        ctx.beginPath();
        ctx.rect(0, clip[0], width, clip[1] - clip[0]);
        ctx.clip();
      }
      ctx.strokeStyle = paint;
      ctx.fillStyle = paint;
      ctx.lineWidth = size;
      ctx.lineJoin = 'miter';
      ctx.setLineDash(dash);
      for (const run of path(values)) {
        // Et enligt punkt mellem huller får et kvadrat, så det kan ses.
        if (run.length === 1) ctx.fillRect(run[0]![0] - 2.5, run[0]![1] - 2.5, 5, 5);
        else { trace(run); ctx.stroke(); }
      }
      ctx.restore();
    };

    if (panel === 'main') {
      if (view.b) stroke(view.b, color('--chart-b'), 1.5, [5, 4]);
      if (options.area) {
        ctx.save();
        ctx.globalAlpha = 0.1;
        ctx.fillStyle = color('--chart-a');
        for (const run of path(view.a)) {
          if (run.length < 2) continue;
          trace(run);
          ctx.lineTo(run.at(-1)![0], y(0));
          ctx.lineTo(run[0]![0], y(0));
          ctx.fill();
        }
        ctx.restore();
      }
      if (options.sign) {
        const zero = y(0);
        stroke(view.a, color('--positive'), 2.5, [], [0, zero]);
        stroke(view.a, color('--negative'), 2.5, [], [zero, height]);
        // Hver tabsdag markeres, så fortegnet ikke kun står i farven på linjen.
        view.a.forEach((v, i) => {
          if (v === null || v >= 0) return;
          ctx.fillStyle = color('--negative');
          ctx.fillRect(f.x(i) - 3.5, y(v) - 3.5, 7, 7);
        });
      } else stroke(view.a, color('--chart-a'), 2.5);

      ctx.save();
      ctx.globalAlpha = selected === null ? 1 : 0.3;
      ctx.font = font(500);
      ctx.textBaseline = 'bottom';
      for (const note of data.notes ?? []) {
        const value = (note.k === 'a' ? view.a : view.b)?.[note.i];
        if (value === null || value === undefined) continue;
        const px = f.x(note.i);
        ctx.fillStyle = color('--chart-strong');
        ctx.fillRect(px - 3, y(value) - 3, 6, 6);
        ctx.textAlign = px > width / 2 ? 'right' : 'left';
        ctx.fillText(note.t, px + (px > width / 2 ? -6 : 6), Math.max(top + 12, y(value) - 6));
      }
      ctx.restore();

      if (f.right > 0) {
        const last = (values: readonly Value[] | undefined) => {
          for (let i = (values?.length ?? 0) - 1; i >= 0; i--) {
            const v = values![i];
            if (v !== null && v !== undefined) return v;
          }
          return null;
        };
        const ends = [['a', last(view.a)], ['b', last(view.b)]]
          .filter((e): e is ['a' | 'b', number] => e[1] !== null)
          .map(([key, v]) => ({ key, v: Math.round(v), at: y(v) }))
          .sort((m, n) => m.at - n.at);
        // Mindst 16 px mellem de to slutværdier.
        if (ends.length === 2 && ends[1]!.at - ends[0]!.at < 16) {
          const middle = (ends[0]!.at + ends[1]!.at) / 2;
          ends[0]!.at = middle - 8;
          ends[1]!.at = middle + 8;
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (const end of ends) {
          ctx.font = font(end.key === 'a' ? 700 : 400, 12);
          ctx.fillStyle = color(end.key === 'a' ? '--chart-a' : '--chart-text');
          ctx.fillText(axisText(unit, end.v), width - f.right + 8, Math.max(top, Math.min(bottom, end.at)));
        }
      }
    }

    if (dates) {
      ctx.font = font(400);
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = color('--chart-text');
      const widest = Math.max(...data.xLabels.map((t) => ctx.measureText(t).width), 1);
      const every = Math.max(1, Math.ceil((widest + 16) / f.slot));
      data.xLabels.forEach((text, i) => {
        if (i % every !== 0) return;
        const half = ctx.measureText(text).width / 2;
        ctx.textAlign = 'center';
        ctx.fillText(text, Math.max(f.left + half - 6, Math.min(width - half, f.x(i))), height - 2);
      });
    }

    if (selected !== null) {
      const px = f.x(selected);
      ctx.fillStyle = color('--chart-zero');
      ctx.fillRect(Math.round(px), top, 1, bottom - top);
      const marks: [Value | undefined, string][] = panel === 'main'
        ? [[view.b?.[selected], color('--chart-b')],
          [view.a[selected], options.sign ? color((view.a[selected] ?? 0) < 0 ? '--negative' : '--positive') : color('--chart-a')]]
        : [];
      for (const [value, paint] of marks) {
        if (value === null || value === undefined) continue;
        ctx.fillStyle = paint;
        ctx.fillRect(px - 4.5, y(value) - 4.5, 9, 9);
      }
    }
    canvas.dataset['drawn'] = 'true';
  }

  function paint(): void {
    if (!plot.isConnected) return;
    drawnWidth = plot.clientWidth;
    drawnHeight = plot.clientHeight;
    paintPanel(main.canvas, 'main');
    if (lower) paintPanel(lower.canvas, 'lower');
  }

  /** Højst én tegning pr. billede. */
  function schedule(): void {
    if (queued) return;
    const run = () => {
      if (!queued) return;
      cancelAnimationFrame(queued);
      queued = 0;
      paint();
    };
    queued = requestAnimationFrame(run);
    window.setTimeout(run, 64);
  }

  function boxRows(index: number): Child[] {
    if (options.rows) return options.rows(index);
    const line = (label: string, value: string, tone = '') => h('div', {}, h('span', {}, label), h('span', { class: tone || undefined }, value));
    const a = data.a[index] ?? null;
    const b = data.b?.[index] ?? null;
    const value = (v: Value) => (v === null ? 'Ingen data' : unitText(data.unit, v));
    const diff = a === null || b === null ? null : a - b;
    const tone = diff === null || diff === 0 ? '' : (diff > 0) === (good === 'up') ? 'gain' : 'loss';
    const sign = (n: number) => (n > 0 ? '+' : '');
    const share = diff === null || b === null || b === 0 || data.unit === 'pct' ? null : Math.round((diff * 1000) / Math.abs(b));
    return [
      h('strong', {}, data.labelsA[index] ?? ''),
      line(names[0], value(a)),
      data.b && line(`${names[1]} ${data.labelsB?.[index] ?? ''}`.trim(), value(b)),
      data.b && line('Forskel', diff === null ? '–' : data.unit === 'pct'
        ? `${sign(diff)}${formatTenths(diff).replace(' %', ' pp')}` : `${sign(diff)}${unitText(data.unit, diff)}`, tone),
      share !== null && line('I procent', `${sign(share)}${formatTenths(share)}`, tone),
    ];
  }

  function show(index: number): void {
    selected = index;
    tooltip.replaceChildren(...boxRows(index).filter((node): node is Node => node instanceof Node));
    tooltip.hidden = false;
    const room = plot.clientWidth;
    const x = frame(room).x(index);
    const wide = tooltip.offsetWidth || 232;
    tooltip.style.left = `${Math.max(0, x > room / 2 ? x - wide - 12 : Math.min(room - wide, x + 12))}px`;
    schedule();
  }

  function hide(): void {
    selected = null;
    tooltip.hidden = true;
    schedule();
  }

  const at = (event: PointerEvent): number | null => {
    if (!(event.target instanceof HTMLCanvasElement)) return null;
    const box = event.target.getBoundingClientRect();
    return frame(box.width).index(event.clientX - box.left);
  };
  plot.addEventListener('pointermove', (event) => {
    touch = event.pointerType !== 'mouse';
    const index = at(event);
    if (index !== null && index !== selected) show(index);
  });
  plot.addEventListener('pointerdown', (event) => {
    touch = event.pointerType !== 'mouse';
    const index = at(event);
    if (touch && index !== null) show(index);
  });
  // Et tryk med finger bliver stående, til man trykker et andet sted.
  plot.addEventListener('pointerleave', () => { if (!touch) hide(); });
  plot.addEventListener('click', (event) => {
    if (event.target instanceof HTMLCanvasElement && !touch && selected !== null) options.onPick?.(selected);
  });
  plot.addEventListener('keydown', (event) => {
    const { key } = event;
    if (key === 'Escape') return hide();
    if (key === 'Enter' && options.onPick) {
      // Ellers ville samme tryk ramme lukkeknappen i det nye ark.
      event.preventDefault();
      return options.onPick(selected ?? count() - 1);
    }
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
    event.preventDefault();
    const next = (selected ?? count()) + (key === 'ArrowLeft' ? -1 : 1);
    show(Math.max(0, Math.min(count() - 1, next)));
  });
  plot.addEventListener('focus', () => { if (selected === null) show(count() - 1); });
  plot.addEventListener('blur', () => hide());

  const watch = new ResizeObserver(() => {
    // Kun en rigtig størrelsesændring tegner igen, så tegningen ikke kan udløse sig selv.
    if (Math.abs(plot.clientWidth - drawnWidth) >= 1 || Math.abs(plot.clientHeight - drawnHeight) >= 1) schedule();
  });
  watch.observe(plot);
  // Skriften hentes, før lærredet får tekst.
  const family = () => getComputedStyle(plot).getPropertyValue('--chart-font').trim() || 'sans-serif';
  queueMicrotask(function ready() {
    if (!plot.isConnected) return void requestAnimationFrame(ready);
    void Promise.all([400, 700].map((w) => document.fonts.load(`${w} 12px ${family()}`))).catch(() => []).then(schedule);
  });

  return {
    element: plot,
    update(next) {
      stop();
      const from = view;
      data = next;
      names = next.names ?? names;
      good = next.good ?? good;
      if (next.label) plot.setAttribute('aria-label', next.label);
      // Et valgt punkt bliver stående, hvis det stadig findes, så tastaturet ikke mister sin plads.
      if (selected !== null && selected < count()) show(selected);
      else {
        selected = null;
        tooltip.hidden = true;
      }
      const to = target();
      const range = (a: [number, number], b: [number, number], p: number): [number, number] =>
        [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p];
      stop = animate(DURATION, (share) => {
        const p = share >= 1 ? 1 : EASE(share);
        const mix = (a: Value[] | undefined, b: Value[] | undefined) => (b && a && p < 1 ? blend(a, b, p) : b);
        view = {
          a: mix(from.a, to.a)!, b: mix(from.b, to.b), bars: mix(from.bars, to.bars), lower: mix(from.lower, to.lower),
          y: p < 1 ? range(from.y, to.y, p) : to.y, low: p < 1 ? range(from.low, to.low, p) : to.low,
        };
        paint();
      });
    },
  };
}
