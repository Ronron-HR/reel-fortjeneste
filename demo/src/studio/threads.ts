/**
 * Trådene fra Studio-designet: ét beløb delt i tråde, der går hver sin vej. Geometrien er designfilens;
 * beløbene kommer fra kalderen. Etiketterne er almindelige HTML-elementer oven på tegningen, så de kan
 * læses op og trykkes på. Hver figur tegnes igen, når bredden ændrer sig.
 */
import { formatKr, type Ore } from '@reel/engine';
import { threadUnit, type Flow, type ThreadKey } from '@reel/screens';
import { ticks } from '@reel/screens/dom';
import { h, s, type Child } from '../dom.ts';

export type ThreadColour = ThreadKey | 'profit';

type Point = [number, number];
interface Path { pts: Point[]; key: ThreadColour; width: number }
interface Drawing { height: number; paths: Path[]; extra?: SVGElement[]; tags: HTMLElement[]; light: number; speed: number }

const kr = (ore: Ore) => formatKr(ore);
const signed = (ore: Ore) => `${ore > 0 ? '+' : ''}${formatKr(ore)}`;
const at = (x: number, y: number) => `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px`;
const dOf = (pts: readonly Point[]) => `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`;
const line = (pts: readonly Point[], key: ThreadColour, width: number) =>
  s('path', { d: dOf(pts), class: `t t-${key}`, 'stroke-width': width.toFixed(2), 'data-k': key, fill: 'none' });
const quarter = (point: (angle: number) => Point): Point[] => Array.from({ length: 19 }, (_, i) => point((i / 18) * (Math.PI / 2)));

/* Lys, der bevæger sig langs trådene. Kun pynt: kan sættes på pause og står stille ved reduceret bevægelse. */
interface Scene { canvas: HTMLCanvasElement; parts: { path: Path & { cum: number[] }; at: number; speed: number }[]; visible: boolean }
const scenes = new Set<Scene>();
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let paused: boolean | null = null;
let frame = 0;
let last = 0;

export const motionPaused = (): boolean => paused ?? reduced();

function pointAt(path: Scene['parts'][number]['path'], distance: number): Point {
  let [low, high] = [0, path.cum.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (path.cum[middle]! < distance) low = middle; else high = middle;
  }
  const t = (distance - path.cum[low]!) / (path.cum[high]! - path.cum[low]! || 1);
  const [a, b] = [path.pts[low]!, path.pts[high]!];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function clear(scene: Scene): void {
  scene.canvas.getContext('2d')?.clearRect(0, 0, scene.canvas.width, scene.canvas.height);
}

function tick(now: number): void {
  const step = Math.min(0.05, (now - (last || now)) / 1000);
  last = now;
  for (const scene of scenes) {
    if (!scene.canvas.isConnected) { scenes.delete(scene); continue; }
    if (!scene.visible) continue;
    const pen = scene.canvas.getContext('2d')!;
    clear(scene);
    pen.lineCap = 'round';
    pen.strokeStyle = getComputedStyle(scene.canvas).color;
    for (const part of scene.parts) {
      const length = part.path.cum.at(-1)!;
      part.at = (part.at + part.speed * step) % (length + 60);
      const [from, to] = [Math.max(0, part.at - 46), Math.min(part.at, length)];
      if (to <= from) continue;
      pen.beginPath();
      pen.moveTo(...pointAt(part.path, from));
      for (let i = 1; i <= 5; i++) pen.lineTo(...pointAt(part.path, from + ((to - from) * i) / 5));
      pen.globalAlpha = 0.6;
      pen.lineWidth = part.path.width * 0.8;
      pen.stroke();
    }
    pen.globalAlpha = 1;
  }
  frame = scenes.size && !motionPaused() ? requestAnimationFrame(tick) : 0;
}

function run(): void {
  // Figurer fra en tidligere visning glemmes, også når intet bevæger sig.
  for (const scene of scenes) if (!scene.canvas.isConnected) scenes.delete(scene);
  if (motionPaused()) {
    cancelAnimationFrame(frame);
    frame = 0;
    scenes.forEach(clear);
  } else if (!frame && scenes.size) {
    last = 0;
    frame = requestAnimationFrame(tick);
  }
}

/** Knappen, der sætter trådenes bevægelse på pause. */
export function motionButton(): HTMLButtonElement {
  const text = () => (motionPaused() ? 'Afspil animationen' : 'Sæt animationen på pause');
  const button = h('button', {
    type: 'button', class: 's-motion',
    onclick: () => { paused = !motionPaused(); button.textContent = text(); run(); },
  }, text());
  return button;
}

/** En figur, der tegnes efter sin egen bredde. */
function stage(kind: string, label: string, draw: (width: number) => Drawing): HTMLElement {
  const svg = s('svg', { role: 'img', 'aria-label': label });
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const tags = h('div', { class: 's-tags' });
  const art = h('div', { class: 's-art' }, svg as unknown as Node, canvas, tags);
  const figure = h('figure', { class: `s-stage ${kind}` }, art);
  const scene: Scene = { canvas, parts: [], visible: false };
  let width = 0;
  const build = (next: number) => {
    if (!next || next === width) return;
    width = next;
    const drawing = draw(width);
    art.style.height = `${drawing.height}px`;
    svg.setAttribute('viewBox', `0 0 ${width} ${drawing.height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(drawing.height));
    svg.replaceChildren(...drawing.paths.map((p) => line(p.pts, p.key, p.width)), ...(drawing.extra ?? []));
    const focused = tags.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset['k'] : undefined;
    tags.replaceChildren(...drawing.tags);
    if (focused) tags.querySelector<HTMLElement>(`button[data-k="${focused}"]`)?.focus({ preventScroll: true });
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(drawing.height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${drawing.height}px`;
    canvas.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, 0);
    const measured = drawing.paths.map((p) => {
      let total = 0;
      const cum = p.pts.map((q, i) => (total += i ? Math.hypot(q[0] - p.pts[i - 1]![0], q[1] - p.pts[i - 1]![1]) : 0));
      return { ...p, cum };
    });
    scene.parts = Array.from({ length: measured.length ? drawing.light : 0 }, (_, i) => {
      const path = measured[Math.floor(((i * 0.754877 + 0.13) % 1) * measured.length)]!;
      return { path, at: ((i * 0.618034) % 1) * (path.cum.at(-1)! + 60), speed: drawing.speed * (0.8 + ((i * 0.414) % 1) * 0.5) };
    });
    scenes.add(scene);
    run();
  };
  new ResizeObserver(([entry]) => requestAnimationFrame(() => build(Math.round(entry!.contentRect.width)))).observe(art);
  new IntersectionObserver(([entry]) => { scene.visible = entry!.isIntersecting; }, { rootMargin: '40px' }).observe(art);
  return figure;
}

/** Fremhæver én posts tråde, mens musen eller fokus står på den. */
function focusable(tag: HTMLElement, key: ThreadColour): HTMLElement {
  const set = (on: boolean) => {
    const svg = tag.closest('.s-art')?.querySelector('svg');
    svg?.classList.toggle('dim', on);
    svg?.querySelectorAll<SVGElement>('path.t').forEach((p) => p.classList.toggle('on', on && p.dataset['k'] === key));
  };
  for (const [event, on] of [['pointerenter', true], ['focus', true], ['pointerleave', false], ['blur', false]] as const) {
    tag.addEventListener(event, () => set(on));
  }
  return tag;
}

export interface Post { key: ThreadColour; label: string; ore: Ore; note: string; open: () => void }

/** Periodens salg delt i udgiftsposter og fortjeneste. Fortjenesten bliver i sporet; hver udgift drejer fra. */
export function flowFigure(options: {
  total: Ore; posts: readonly Post[]; profit: { ore: Ore; label: string; open: () => void }; label: string;
}): { figure: HTMLElement; unit: Ore } {
  const { total, profit } = options;
  const posts = options.posts.filter((p) => p.ore > 0);
  const unit = threadUnit(total, 110);
  const figure = stage('s-flow', options.label, (W) => {
    const upright = W < 1180;
    const lanes: { key: ThreadColour; part: number; v: number }[] = [];
    const add = (key: ThreadColour, ore: Ore) => {
      for (let rest = ore; rest > 0; rest -= unit) lanes.push({ key, part: Math.min(1, rest / unit), v: 0 });
    };
    add('profit', profit.ore);
    [...posts].reverse().forEach((p) => add(p.key, p.ore));
    const count = lanes.reduce((a, l) => a + l.part, 0);
    const step = upright ? Math.min(2, (W - 150) / (count + 12)) : Math.min(3, Math.max(2.3, W / 480));
    let used = 0;
    for (const lane of lanes) {
      lane.v = used + (lane.part * step) / 2;
      used += lane.part * step + (lane.part < 1 ? step * 0.25 : 0);
    }
    const v0 = upright ? 14 : 96;
    const radius = upright ? 12 : 26;
    const vEnd = upright ? Math.max(v0 + used + radius + 22, W - (W > 500 ? 190 : 118)) : v0 + used + radius + 20;
    const spans = posts.map((post) => {
      const own = lanes.filter((l) => l.key === post.key);
      const [lo, hi] = [own[0]!.v, own.at(-1)!.v];
      return { post, lo, hi, width: hi - lo + radius, start: 0 };
    });
    const first = upright ? 92 : Math.max(96, W * 0.07);
    const limit = W - Math.max(400, W * 0.375);
    const pitch = (limit - first) / Math.max(1, spans.length - 1);
    // Etiketterne står midt for hver posts tråde og skal have hver sin plads.
    let u = first;
    let labelled = -Infinity;
    for (const span of spans) {
      const middle = (radius + span.width) / 2;
      span.start = Math.max(u, labelled + (upright ? 70 : Math.min(pitch, 150)) - middle);
      labelled = span.start + middle;
      u = span.start + span.width + (upright ? 22 : 30);
    }
    const height = upright ? u + 128 : vEnd + 96;
    const turn = (pts: Point[]) => (upright ? pts.map(([a, b]): Point => [b, a]) : pts);
    const paths: Path[] = lanes.map((lane) => {
      const v = v0 + lane.v;
      const span = spans.find((x) => x.post.key === lane.key);
      let pts: Point[] = [[-10, v], [upright ? height - 118 : W + 10, v]];
      if (span) {
        const centre = v0 + span.hi + radius;
        const r = centre - v;
        pts = [[-10, v], ...quarter((a) => [span.start + r * Math.sin(a), centre - r * Math.cos(a)]), [span.start + r, vEnd]];
      }
      return { pts: turn(pts), key: lane.key, width: Math.max(0.55, lane.part * step * (lane.key === 'profit' ? 0.74 : 0.62)) };
    });
    const tags: HTMLElement[] = [h('p', {
      class: 's-tag s-in', style: upright ? at(v0 + used + 14, 8) : at(Math.max(16, W * 0.042), 0),
    }, h('span', {}, 'Salg uden moms'), h('b', {}, kr(total)))];
    for (const span of spans) {
      const middle = (span.start + radius + span.start + span.width) / 2;
      const { post } = span;
      tags.push(focusable(h('button', {
        type: 'button', class: `s-tag s-post ${upright ? 'side' : 'under'} c-${post.key}`, 'data-k': post.key,
        style: upright ? at(vEnd + 8, middle) : at(middle, vEnd + 10), onclick: post.open,
      }, h('span', {}, post.label), h('b', {}, signed(-post.ore)), h('small', {}, post.note)), post.key));
    }
    const profitWidth = lanes.filter((l) => l.key === 'profit').reduce((a, l) => a + l.part * step, 0);
    tags.push(focusable(h('button', {
      type: 'button', class: 's-tag s-big', 'data-k': 'profit', onclick: profit.open,
      style: upright ? `left:14px;top:${height - 108}px` : `right:${Math.max(16, W * 0.03)}px;top:${(v0 + profitWidth + 40).toFixed(0)}px`,
    }, h('span', {}, profit.label), h('b', {}, kr(profit.ore))), 'profit'));
    return { height, paths, tags, light: upright ? 30 : 60, speed: upright ? 100 : 170 };
  });
  return { figure, unit };
}

export interface BridgeLabel { label: string; value: string; detail: string }

/**
 * Trådene fra sidste års dækningsbidrag til i års: mersalg og lavere udgifter kommer ind fra højre,
 * højere udgifter går fra, og det, der bliver, ender nederst.
 */
export function bridgeFigure(options: {
  flow: Flow; start: BridgeLabel; end: BridgeLabel; label: string;
  text: (key: Flow['leaves'][number]['key'], ore: Ore, joins: boolean) => BridgeLabel; open: (key: Flow['leaves'][number]['key']) => void;
}): HTMLElement {
  const { flow, start, end } = options;
  return stage('s-bridge', options.label, (W) => {
    const narrow = W < 620;
    const count = flow.threads.reduce((a, t) => a + t.ore / flow.unit, 0);
    const step = Math.max(1.6, narrow ? Math.min(6, (W * 0.5) / count) : Math.min(11, (W * 0.4) / count));
    const x0 = narrow ? 12 : Math.max(18, W * 0.03);
    let used = 0;
    const lanes = flow.threads.map((t) => {
      const part = t.ore / flow.unit;
      const v = x0 + used + (part * step) / 2;
      used += part * step + (part < 1 ? step * 0.3 : 0);
      return { ...t, part, v };
    });
    const right = x0 + used;
    const radius = narrow ? 12 : 28;
    const labelX = narrow ? Math.max(right + radius + 16, W - 150) : Math.min(W - 280, right + Math.max(90, W * 0.2));
    const joining = lanes.filter((l) => l.from !== 'base');
    // Plads til sidste års tal og til det, der kommer til, over de indgående tråde: side om side, når
    // der er bredde til det, ellers det ene under det andet.
    const baseRight = Math.max(x0, ...lanes.filter((l) => l.from === 'base').map((l) => l.v));
    const startX = Math.min(baseRight + 18, W - 170);
    const stacked = narrow || startX + 520 > W;
    const yIn = stacked ? (narrow ? 110 : 142) + flow.joins.length * 28 : Math.max(150, 40 + flow.joins.length * 30);
    const bend = joining.length ? joining.at(-1)!.v - joining[0]!.v + radius : radius;
    let y = yIn + bend + 44;
    let labelled = -Infinity;
    const turns = flow.leaves.map(({ key, ore }) => {
      const own = lanes.filter((l) => l.to === key);
      const [lo, hi] = [own[0]!.v, own.at(-1)!.v];
      // Etiketten står midt for postens tråde; to etiketter må aldrig ligge oven i hinanden.
      const middle = radius + (hi - lo) / 2;
      const turn = { key, ore, lo, hi, y: Math.max(y, labelled + (narrow ? 96 : 88) - middle) };
      labelled = turn.y + middle;
      y = turn.y + hi - lo + radius + 24;
      return turn;
    });
    y = Math.max(y, labelled + 24);
    const height = y + (narrow ? 120 : 150);
    const paths: Path[] = lanes.map((lane) => {
      const x = lane.v;
      const turn = turns.find((t) => t.key === lane.to);
      let pts: Point[] = [[x, -10]];
      if (lane.from !== 'base') {
        const centre = joining.at(-1)!.v + radius;
        const r = centre - x;
        const middle = yIn + bend;
        pts = [[W + 10, middle - r], ...quarter((a) => [centre - r * Math.sin(a), middle - r * Math.cos(a)])];
      }
      if (!turn) pts.push([x, height - (narrow ? 106 : 132)]);
      else {
        const centre = turn.hi + radius;
        const r = centre - x;
        pts.push(...quarter((a) => [centre - r * Math.cos(a), turn.y + r * Math.sin(a)]), [labelX - 12, turn.y + r]);
      }
      // Farven følger det, tråden ender som; det, der bliver, farves efter, hvor det kom fra.
      const key: ThreadColour = turn ? turn.key : lane.from === 'base' ? 'profit' : lane.from === 'sales' ? 'sales' : lane.from;
      return { pts, key, width: Math.max(1, lane.part * step * 0.56) };
    });
    const total = (kind: string, found: BridgeLabel, style: string) =>
      h('p', { class: `s-tag s-total ${kind}`, style }, h('span', {}, found.label), h('b', {}, found.value), h('small', {}, found.detail));
    const tags: HTMLElement[] = [total('from', start, at(startX, 0))];
    if (flow.joins.length) {
      tags.push(h('div', { class: 's-joins', style: `right:${narrow ? 12 : Math.max(24, W * 0.04)}px;top:${yIn - 6}px` },
        flow.joins.map((j) => {
          const found = options.text(j.key, j.ore, true);
          return h('button', { type: 'button', class: `s-tag s-step c-${j.key}`, 'data-k': j.key, onclick: () => options.open(j.key) },
            h('span', {}, found.label), h('b', {}, found.value));
        })));
    }
    for (const turn of turns) {
      const found = options.text(turn.key, turn.ore, false);
      tags.push(focusable(h('button', {
        type: 'button', class: `s-tag s-step leaves c-${turn.key}`, 'data-k': turn.key,
        style: at(labelX, turn.y + radius + (turn.hi - turn.lo) / 2), onclick: () => options.open(turn.key),
      }, h('span', {}, found.label), h('b', {}, found.value), h('small', {}, found.detail)), turn.key));
    }
    tags.push(total('end', end, at(x0, height - (narrow ? 98 : 122))));
    return { height, paths, tags, light: narrow ? 20 : 34, speed: narrow ? 80 : 110 };
  });
}

export interface WeaveRow { key: ThreadColour; label: string; ore: Ore; source: string; mark: string }

/** Én ordre vævet: båndene er så brede, som beløbene er store, og hver ender i sin linje. */
export function weaveFigure(options: { total: WeaveRow; rows: readonly WeaveRow[]; name: string; extra: string; label: string }): HTMLElement {
  const rows = options.rows.filter((r) => r.ore > 0);
  return stage('s-weave', options.label, (W) => {
    const narrow = W < 760;
    const cx = narrow ? 14 : Math.max(40, W * 0.075);
    const cw = narrow ? Math.min(110, W * 0.28) : Math.min(430, W * 0.31);
    const wefts = narrow ? 82 : 70;
    const step = narrow ? 6.2 : 7.4;
    const ch = wefts * step;
    const cy = narrow ? 128 : 120;
    const ledX = narrow ? cx + cw + 38 : cx + cw + Math.max(150, W * 0.17);
    const ledR = W - (narrow ? 14 : Math.max(24, W * 0.045));
    const wave = (x: number, y: number) => y + Math.sin(((x - cx) / cw) * 5.2 + y / 150) * (narrow ? 3.5 : 7) + ((x - cx) / cw) * (narrow ? -4 : -12);
    // Bånd efter beløb; mindst ét, så en lille post også kan ses.
    const sum = rows.reduce((a, r) => a + r.ore, 0);
    const bands: WeaveRow[] = [];
    let passed = 0;
    for (const row of rows) {
      const own = Math.max(1, Math.round(((passed + row.ore) / sum) * wefts) - Math.round((passed / sum) * wefts));
      for (let i = 0; i < own; i++) bands.push(row);
      passed += row.ore;
    }
    const rowY = rows.map((_, i) => cy + ch * (0.06 + (0.88 * i) / Math.max(1, rows.length - 1)));
    const paths: Path[] = [];
    bands.forEach((row, j) => {
      const y = cy + j * step + step / 2;
      const cloth: Point[] = Array.from({ length: 29 }, (_, i) => { const x = cx + (cw * i) / 28; return [x, wave(x, y)]; });
      paths.push({ pts: cloth, key: row.key, width: step * 0.86 });
      const first = bands.indexOf(row);
      const own = bands.lastIndexOf(row) - first + 1;
      const rel = own > 1 ? (j - first) / (own - 1) - 0.5 : 0;
      const target = rowY[rows.indexOf(row)]! + rel * Math.min(own * (narrow ? 1.1 : 1.8), narrow ? 22 : 36);
      const [ex, ey] = cloth.at(-1)!;
      const mx = (ex + ledX) / 2;
      paths.push({
        key: row.key, width: narrow ? 1 : 1.5, pts: Array.from({ length: 31 }, (_, i): Point => {
          const t = i / 30;
          const [a, b, c, d] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
          return [a * ex + b * mx + c * mx + d * (ledX - 10), a * ey + b * ey + c * target + d * target];
        }),
      });
      paths.push({ key: row.key, width: narrow ? 1 : 1.4, pts: [[cx - (narrow ? 6 : 16) - ((j * 7) % 11), wave(cx, y) + ((j % 3) - 1)], cloth[0]!] });
    });
    // Islætten: lyse tråde hen over hveranden skudtråd.
    const warps = Math.floor(cw / step);
    let warp = '';
    for (let i = 0; i < warps; i++) {
      const x = cx + ((i + 0.5) * cw) / warps;
      for (let j = i % 2; j < bands.length; j += 2) warp += `M${x.toFixed(1)} ${(wave(x, cy + j * step) + 0.4).toFixed(1)}v${(step - 0.8).toFixed(1)}`;
    }
    const topY = cy - (narrow ? 26 : 40);
    const extra = [
      s('path', { d: warp, class: 's-warp', 'stroke-width': ((cw / warps) * 0.46).toFixed(2), fill: 'none' }),
      ...rowY.map((y, i) => s('path', { d: `M${ledX - 10} ${y}H${ledR}`, class: `t t-${rows[i]!.key}`, 'stroke-width': i === rows.length - 1 ? 3 : 1.25 })),
      s('path', { d: `M${ledX - 10} ${topY}H${ledR}`, class: 's-rule', 'stroke-width': 1.25 }),
    ];
    const width = ledR - ledX + 10;
    const entry = (row: WeaveRow, y: number, kind: string): Child => h('p', {
      class: `s-tag s-led ${kind}`, style: `${at(ledX - 10, y)};width:${width.toFixed(0)}px`,
    }, h('span', { class: 's-led-name' }, row.label, h('small', {}, row.source)), h('b', {}, h('small', {}, row.mark), kr(row.ore)));
    const tags = [
      h('p', { class: 's-tag s-hang', style: at(cx, narrow ? 14 : 10) }, h('b', {}, options.name), h('span', {}, options.extra)),
      entry(options.total, topY, 'head'),
      ...rows.map((row, i) => entry(row, rowY[i]!, i === rows.length - 1 ? 'sum' : '')),
    ] as HTMLElement[];
    return { height: cy + ch + (narrow ? 40 : 60), paths, extra, tags, light: narrow ? 12 : 24, speed: narrow ? 55 : 90 };
  });
}

/** Blød kurve gennem punkterne uden at skyde over dem. */
function monotone(points: readonly Point[]): Point[] {
  const n = points.length;
  if (n < 2) return [...points];
  const slope = points.slice(1).map((p, i) => (p[1] - points[i]![1]) / (p[0] - points[i]![0]));
  const tangent = points.map((_, i) => (i === 0 ? slope[0]! : i === n - 1 ? slope[n - 2]!
    : slope[i - 1]! * slope[i]! <= 0 ? 0 : 2 / (1 / slope[i - 1]! + 1 / slope[i]!)));
  return [points[0]!, ...points.slice(1).flatMap(([x1, y1], i) => {
    const [x0, y0] = points[i]!;
    const length = x1 - x0;
    return Array.from({ length: 24 }, (_, k): Point => {
      const t = (k + 1) / 24;
      const [t2, t3] = [t * t, t * t * t];
      return [x0 + length * t, (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * length * tangent[i]!
        + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * length * tangent[i + 1]!];
    });
  })];
}

/** To år oven på hinanden, dag for dag og lagt sammen, med tråde i mellemrummet. */
export function yearChart(options: {
  now: { year: string; values: readonly Ore[]; days: readonly string[] };
  before: { year: string; values: readonly Ore[]; days: readonly string[] };
}): HTMLElement {
  const { now, before } = options;
  const count = now.values.length;
  let chosen = count - 1;
  const readout = h('p', { class: 's-readline', role: 'status' });
  const svg = s('svg', { 'aria-hidden': 'true' });
  let move: (() => void) | null = null;
  const say = () => {
    const [a, b] = [now.values[chosen]!, before.values[chosen]!];
    readout.textContent = `Efter dag ${chosen + 1}: ${kr(a)} til ${now.days[chosen]} ${now.year}, ${kr(b)} til ${before.days[chosen]} ${before.year}. Forskel ${signed(a - b)}`;
    slider.value = String(chosen);
    slider.setAttribute('aria-valuetext', readout.textContent);
    move?.();
  };
  const slider = h('input', {
    type: 'range', min: '0', max: String(count - 1), step: '1', value: String(chosen), class: 's-range',
    oninput: (event: Event) => { chosen = Number((event.target as HTMLInputElement).value); say(); },
  });
  const holder = h('div', { class: 's-plot' }, svg as unknown as Node);
  let width = 0;
  const draw = (W: number) => {
    const narrow = W < 760;
    const H = narrow ? 320 : Math.min(480, Math.max(380, W * 0.32));
    const [left, right, top, bottom] = [narrow ? 66 : 96, narrow ? 14 : 40, 24, 34];
    const found = ticks(Math.min(0, ...now.values, ...before.values) / 100, Math.max(0, ...now.values, ...before.values) / 100);
    const [low, high] = [found[0]! * 100, found.at(-1)! * 100];
    const X = (i: number) => left + (i * (W - left - right)) / Math.max(1, count - 1);
    const Y = (v: number) => top + (1 - (v - low) / (high - low || 1)) * (H - top - bottom);
    const a = monotone(now.values.map((v, i) => [X(i), Y(v)]));
    const b = monotone(before.values.map((v, i) => [X(i), Y(v)]));
    const threads: SVGElement[] = [];
    for (let x = X(0), j = 0; x <= X(count - 1); x += narrow ? 3.6 : 5.4) {
      while (j < a.length - 2 && a[j + 1]![0] < x) j++;
      const between = (pts: Point[]) => pts[j]![1] + ((pts[j + 1]![1] - pts[j]![1]) * (x - pts[j]![0])) / (pts[j + 1]![0] - pts[j]![0] || 1);
      const [ya, yb] = [between(a), between(b)];
      threads.push(s('path', { d: `M${x.toFixed(1)} ${ya.toFixed(1)}V${yb.toFixed(1)}`, class: ya <= yb ? 's-more' : 's-less' }));
    }
    const rule = s('path', { class: 's-rule', d: '' });
    const dots = [s('circle', { class: 's-dot-before', r: 5 }), s('circle', { class: 's-dot-now', r: 7 })] as const;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    svg.replaceChildren(
      ...found.map((v) => s('path', { class: v === 0 ? 's-grid zero' : 's-grid', d: `M8 ${Y(v * 100)}H${W}` })),
      ...found.map((v) => s('text', { class: 's-axis', x: 8, y: Y(v * 100) - 6 }, `${v.toLocaleString('da-DK')} kr.`)),
      ...threads,
      s('path', { class: 's-before', d: dOf(b) }), s('path', { class: 's-now', d: dOf(a) }),
      ...now.values.flatMap((_, i) => ((count <= 8 && !narrow) || i === 0 || i === count - 1
        ? [s('text', { class: 's-axis', x: X(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle' }, `Dag ${i + 1}`)] : [])),
      rule, ...dots);
    move = () => {
      rule.setAttribute('d', `M${X(chosen)} ${top - 10}V${H - bottom}`);
      [before.values, now.values].forEach((values, i) => {
        dots[i]!.setAttribute('cx', String(X(chosen)));
        dots[i]!.setAttribute('cy', String(Y(values[chosen]!)));
      });
    };
    move();
  };
  const pick = (event: Event) => {
    const box = svg.getBoundingClientRect();
    const x = (event as PointerEvent).clientX - box.left;
    const [from, to] = [width < 760 ? 66 : 96, width - (width < 760 ? 14 : 40)];
    chosen = Math.max(0, Math.min(count - 1, Math.round(((x - from) / (to - from)) * (count - 1))));
    say();
  };
  svg.addEventListener('pointerdown', pick);
  svg.addEventListener('pointermove', pick);
  new ResizeObserver(([entry]) => {
    const next = Math.round(entry!.contentRect.width);
    if (next && next !== width) { width = next; requestAnimationFrame(() => draw(next)); }
  }).observe(holder);
  say();
  return h('figure', { class: 's-chart' }, holder,
    h('figcaption', {}, h('span', { class: 's-key' }, `Fortjeneste ${now.year}, lagt sammen`), h('span', { class: 's-key before' }, before.year)),
    h('label', { class: 's-scrub' }, h('span', {}, 'Vælg dag'), slider), readout);
}
