/** Diagrammer med Chart.js. Alle farver læses fra tokens i style.css. */
import type { Chart, ChartConfiguration, Plugin, ScriptableContext, TooltipModel } from 'chart.js';
import { formatKr, formatTenths, marginTenths } from '@reel/engine';
import { h } from './dom.ts';
import { nextTask } from './task.ts';
import type { Day, Step } from './model.ts';
import { day, dayYear, marginValue, money, result, simTag } from './ui.ts';

/** Diagrambiblioteket hentes først, når et diagram skal tegnes, så tallene står der hurtigst muligt. */
let library: Promise<typeof Chart> | null = null;
const loadChart = () => (library ??= import('chart.js').then((m) => {
  m.Chart.register(m.BarController, m.BarElement, m.CategoryScale, m.Filler, m.LinearScale, m.LineController, m.LineElement,
    m.PointElement, m.Tooltip);
  return m.Chart;
}));

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const narrowScreen = () => window.matchMedia('(max-width: 640px)').matches;

const live = new Set<Chart>();

/** Fjerner diagrammer, hvis lærred ikke længere er på siden. */
function prune(): void {
  for (const chart of live) {
    if (chart.canvas?.isConnected) continue;
    chart.destroy();
    live.delete(chart);
  }
}

/** Diagrammerne tegnes ét ad gangen, så siden kan reagere imellem dem. */
let queue: Promise<unknown> = Promise.resolve();

/** Tegner, når skrifttypen er klar, og lærredet sidder på siden. */
function mount(canvas: HTMLCanvasElement, config: () => ChartConfiguration, ready?: (chart: Chart) => void): void {
  queue = queue.then(() => Promise.all([loadChart(), document.fonts.ready])).then(async ([Chart]) => {
    await nextTask();
    prune();
    if (!canvas.isConnected) return;
    Chart.defaults.font.family = token('--font');
    Chart.defaults.font.size = 12;
    Chart.defaults.color = token('--text-secondary');
    // Kun varigheden ændres: erstattes hele objektet, mister Chart.js sine standardfelter og fejler.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) Chart.defaults.animation = false;
    else if (Chart.defaults.animation) Chart.defaults.animation.duration = 300;
    const chart = new Chart(canvas, config());
    live.add(chart);
    canvas.dataset.drawn = 'true';
    ready?.(chart);
  }).catch((error: unknown) => console.error(error));
}

const holder = (kind: string, canvas: HTMLCanvasElement) => h('div', { class: `canvas ${kind}` }, canvas);

/** Grøn over nul-linjen og rød under: en farve med skarpt skift ved nul. */
function aroundZero(context: { chart: Chart }): CanvasGradient | string {
  const { chart } = context;
  const { chartArea, scales, ctx } = chart;
  if (!chartArea) return token('--positive');
  const zero = scales['y']!.getPixelForValue(0);
  const at = Math.max(0, Math.min(1, (zero - chartArea.top) / (chartArea.bottom - chartArea.top)));
  const paint = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  paint.addColorStop(0, token('--positive'));
  paint.addColorStop(at, token('--positive'));
  paint.addColorStop(at, token('--negative'));
  paint.addColorStop(1, token('--negative'));
  return paint;
}

const signColor = (context: ScriptableContext<'line'>) =>
  token((context.raw as number) < 0 ? '--negative' : '--positive');

/**
 * Tryk på mobil: boksen vises ud fra selve trykket og bliver stående, til man trykker et andet sted.
 * Nogle browsere sender "musen er væk" lige efter et tryk, og det må ikke lukke den igen.
 * Returnerer, om seneste berøring var med finger eller pen.
 */
function onTouch(host: HTMLElement, tapped: (x: number, y: number) => void): () => boolean {
  let touch = false;
  const track = (event: PointerEvent) => (touch = event.pointerType !== 'mouse');
  host.addEventListener('pointermove', track);
  host.addEventListener('pointerdown', (event) => {
    if (!track(event) || !(event.target instanceof HTMLCanvasElement)) return;
    const box = event.target.getBoundingClientRect();
    tapped(event.clientX - box.left, event.clientY - box.top);
  });
  return () => touch;
}

/** Lille udviklingskurve uden akser. null giver et hul: en dag uden tal tegnes ikke som 0. */
export function sparkline(
  values: (number | null)[], color: 'profit' | 'sales' | 'cost', options: { floor?: number } = {},
): HTMLElement | null {
  if (values.length < 2) return null;
  // Uden et eneste tal står feltet tomt, så kortet har samme højde som de andre.
  if (values.every((v) => v === null)) return h('div', { class: 'canvas spark', 'data-gaps': String(values.length) });
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  mount(canvas, () => ({
    type: 'line',
    data: {
      labels: values.map((_, i) => i),
      datasets: [{
        data: values.map((v) => (v === null || options.floor === undefined ? v : Math.max(v, options.floor))),
        spanGaps: false,
        borderColor: color === 'profit' ? aroundZero : token(color === 'sales' ? '--sales' : '--cost-fees'),
        backgroundColor: token(color === 'profit' ? '--positive-soft' : color === 'sales' ? '--sales-soft' : '--cost-soft'),
        borderWidth: 1.5, fill: 'origin', tension: 0.25,
        // En enkelt dag mellem to huller ville ellers være usynlig.
        pointRadius: values.map((v, i) => (v !== null && (values[i - 1] ?? null) === null && (values[i + 1] ?? null) === null ? 1.5 : 0)),
        pointBackgroundColor: token(color === 'sales' ? '--sales' : color === 'cost' ? '--cost-fees' : '--positive'),
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, events: [], layout: { padding: 2 },
      scales: { x: { display: false }, y: { display: false } },
    },
  }));
  const box = holder('spark', canvas);
  box.dataset['gaps'] = String(values.filter((v) => v === null).length);
  return box;
}

const kroner = (value: string | number) => formatKr(Math.round(Number(value))).replace(',00 kr.', '');
const percent = (value: string | number) => `${Math.round(Number(value))} %`.replace('-', '−');
/** Dage med margin under dette vises ved bunden af feltet; det rigtige tal står i tooltippet. */
export const MARGIN_FLOOR = -100;

export type ChartMode = 'kr' | 'margin';

/**
 * "Salg og fortjeneste pr. dag": søjler for salg uden moms og en linje for fortjeneste. I margin-visningen
 * får linjen sit eget felt over søjlerne, så de to skalaer aldrig deler akse.
 */
export function dailyChart(options: {
  days: Day[]; mode: ChartMode; simulated: boolean; onMode: (mode: ChartMode) => void;
  /** Fortjenesten de samme dage året før. */
  compare?: { label: string; values: () => number[] };
  /** Åbner dagens regnestykke: klik med mus eller Enter på grafen. */
  onDay?: (date: string) => void;
}): HTMLElement {
  const { days } = options;
  let mode = options.mode;
  let selected: number | null = null;
  let charts: Chart[] = [];

  const tooltip = h('div', { class: 'tooltip', role: 'status', hidden: true });
  const canvases = h('div', {});
  const plot = h('div', {
    class: 'plot', tabindex: '0', role: 'group',
    'aria-label': 'Graf over salg og fortjeneste pr. dag. Brug venstre og højre piletast.',
    onkeydown: (event: Event) => {
      const { key } = event as KeyboardEvent;
      if (key === 'Escape') return hide();
      if (key === 'Enter') {
        // Ellers ville samme tryk ramme lukkeknappen i det nye ark.
        event.preventDefault();
        return options.onDay?.(days[selected ?? days.length - 1]!.date);
      }
      if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
      event.preventDefault();
      const next = (selected ?? days.length) + (key === 'ArrowLeft' ? -1 : 1);
      point(Math.max(0, Math.min(days.length - 1, next)));
    },
    onfocus: () => { if (selected === null) point(days.length - 1); },
    onblur: () => hide(),
  }, canvases, tooltip);

  function show(index: number, x: number) {
    const d = days[index]!;
    selected = index;
    const line = (label: string, value: Node) => h('div', {}, h('span', {}, label), value);
    tooltip.replaceChildren(...[
      h('strong', {}, dayYear(d.date)),
      line('Salg uden moms', money(d.sales)),
      line('Udgifter', money(d.expenses)),
      d.excluded > 0 ? line('Ikke regnet med', money(d.excluded)) : null,
      line('Fortjeneste', result(d.profit)),
      line('Margin', marginValue(d.margin)),
      options.compare && mode === 'kr' ? line(options.compare.label, money(options.compare.values()[index]!)) : null,
    ].filter((node): node is HTMLElement => node !== null));
    tooltip.hidden = false;
    const room = plot.clientWidth;
    tooltip.style.left = `${Math.max(0, x > room / 2 ? x - 232 : Math.min(room - 220, x + 12))}px`;
  }

  function point(index: number) {
    const first = charts[0];
    if (first) show(index, first.scales['x']!.getPixelForValue(index));
  }

  function hide() {
    selected = null;
    tooltip.hidden = true;
    for (const chart of charts) {
      if (!chart.canvas) continue;
      chart.setActiveElements([]);
      chart.update('none');
    }
  }

  // Et klik med musen åbner dagens regnestykke; et tryk med finger viser kun boksen.
  plot.addEventListener('click', (event) => {
    if (!(event.target instanceof HTMLCanvasElement) || touching() || selected === null) return;
    options.onDay?.(days[selected]!.date);
  });
  const touching = onTouch(plot, (x) => {
    const scale = charts[0]?.scales['x'];
    if (!scale) return;
    const index = Math.round(scale.getValueForPixel(x) ?? -1);
    if (index >= 0 && index < days.length) show(index, x);
  });

  const external = ({ tooltip: model }: { chart: Chart; tooltip: TooltipModel<'bar' | 'line'> }) => {
    if (model.opacity === 0) {
      if (touching()) return;
      selected = null;
      tooltip.hidden = true;
      return;
    }
    const index = model.dataPoints[0]!.dataIndex;
    if (index !== selected) show(index, model.caretX);
  };

  const legend = h('ul', { class: 'legend' });
  const floorNote = h('p', { class: 'muted', hidden: true }, `Dage under ${percent(MARGIN_FLOOR)} vises ved bunden. Tryk på dagen for tallet.`);
  const toggle = h('div', { class: 'toggle', role: 'group', 'aria-label': 'Linjen viser' },
    ([['kr', 'Fortjeneste i kr.'], ['margin', 'Profitmargin i %']] as const).map(([value, label]) => h('button', {
      type: 'button', 'data-mode': value,
      onclick: () => { mode = value; options.onMode(value); draw(); },
    }, label)));

  /** Fælles akser. `dates: false` skjuler datoerne i det øverste af to felter. */
  const base = (axis: (value: string | number) => string, { dates = true } = {}): NonNullable<ChartConfiguration['options']> => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { tooltip: { enabled: false, external } },
    scales: {
      x: { grid: { display: false }, border: { display: false }, ticks: { display: dates, maxRotation: 0, autoSkipPadding: 12 } },
      y: {
        beginAtZero: true,
        border: { display: false },
        grid: { color: (c) => token(c.tick.value === 0 ? '--sales' : '--line') },
        ticks: { maxTicksLimit: 7, callback: axis },
        // Samme aksebredde i begge felter, så dagene står over hinanden.
        afterFit: (scale) => { scale.width = narrowScreen() ? 52 : 60; },
      },
    },
  });

  const profitLine = (label: string, data: (number | null)[]) => ({
    type: 'line' as const, label, data, order: 0, borderWidth: 2.5, borderColor: aroundZero, spanGaps: false,
    // Tabsdage markeres altid, og en enlig dag mellem huller får en prik, så den kan ses.
    pointRadius: (c: ScriptableContext<'line'>) => {
      const alone = data[c.dataIndex - 1] == null && data[c.dataIndex + 1] == null;
      return (c.raw as number) < 0 || alone || days.length <= 10 ? 4 : 0;
    },
    pointHoverRadius: 5, pointBackgroundColor: signColor, pointBorderColor: token('--surface'), pointBorderWidth: 2,
  });
  const salesBars = () => ({
    type: 'bar' as const, label: 'Salg uden moms', data: days.map((d) => d.sales), order: 1,
    backgroundColor: token('--sales-bar'), hoverBackgroundColor: token('--sales'), borderRadius: 4, maxBarThickness: 28,
  });

  const beforeLine = () => (options.compare ? [{
    type: 'line' as const, label: options.compare.label, data: options.compare.values(), order: 0.5, borderWidth: 1.5,
    borderColor: token('--sales'), borderDash: [5, 4], pointRadius: 0, pointHoverRadius: 0,
  }] : []);

  function draw() {
    for (const button of toggle.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset['mode'] === mode));
    }
    const item = (kind: string, label: string) => h('li', {}, h('span', { class: `key ${kind}`, 'aria-hidden': 'true' }), label);
    legend.replaceChildren(...[item('sales', 'Salg uden moms'),
      item('gain', mode === 'kr' ? 'Fortjeneste' : 'Profitmargin'), item('loss', 'Tab'),
      options.compare && mode === 'kr' ? item('before', `${options.compare.label} (eksempel)`) : null,
    ].filter((n): n is HTMLLIElement => n !== null));
    for (const chart of charts) { chart.destroy(); live.delete(chart); }
    charts = [];
    selected = null;
    tooltip.hidden = true;

    const labels = days.map((d) => day(d.date));
    const add = (kind: string, config: () => ChartConfiguration) => {
      const canvas = h('canvas', { 'aria-hidden': 'true' });
      mount(canvas, config, (chart) => charts.push(chart));
      return holder(kind, canvas);
    };
    floorNote.hidden = mode === 'kr' || !days.some((d) => d.margin !== null && d.margin < MARGIN_FLOOR * 10);
    canvases.replaceChildren(...(mode === 'kr'
      ? [add('daily', () => ({
          type: 'bar',
          data: { labels, datasets: [profitLine('Fortjeneste', days.map((d) => d.profit)), salesBars(), ...beforeLine()] },
          options: base(kroner),
        } as ChartConfiguration))]
      : [add('daily-margin', () => ({
          type: 'line',
          data: {
            labels,
            datasets: [profitLine('Profitmargin',
              days.map((d) => (d.margin === null ? null : Math.max(d.margin / 10, MARGIN_FLOOR))))],
          },
          options: base(percent, { dates: false }),
        } as ChartConfiguration)),
        add('daily-sales', () => ({
          type: 'bar', data: { labels, datasets: [salesBars()] }, options: base(kroner),
        } as ChartConfiguration))]));
  }
  draw();

  return h('section', { class: 'card chart', 'data-tour': 'graf' },
    h('div', { class: 'chart-head' },
      h('h2', {}, 'Salg og fortjeneste pr. dag', options.simulated && [' ', simTag()]),
      toggle),
    legend, plot, floorNote,
    h('p', { class: 'muted chart-note' }, 'Faste udgifter er fordelt jævnt på periodens dage. Klik på en dag (eller vælg den med piletasterne og tryk Enter) for regnestykket.'),
    h('div', { class: 'hidden-text' }, h('table', { 'data-test': 'daily' },
      h('caption', {}, 'Tal pr. dag'),
      h('thead', {}, h('tr', {}, ['Dato', 'Salg uden moms', 'Udgifter', 'Ikke regnet med', 'Fortjeneste', 'Margin']
        .map((label) => h('th', {}, label)))),
      h('tbody', {}, days.map((d) => h('tr', {}, h('th', {}, day(d.date)),
        [formatKr(d.sales), formatKr(d.expenses), formatKr(d.excluded), formatKr(d.profit), formatTenths(d.margin)]
          .map((value) => h('td', {}, value))))))));
}

const STEP_COLORS: Record<Step['key'], string> = {
  start: '--sales', refund: '--cost-ads', vat: '--cost-fees', goods: '--cost-goods', shipping: '--cost-shipping',
  fees: '--cost-fees', ads: '--cost-ads', fixed: '--cost-fixed', expenses: '--cost-shipping', excluded: '--sales',
  profit: '--positive',
};

/** Skravering til "Ikke regnet med". */
function hatch(): CanvasPattern | string {
  const tile = h('canvas', { width: '8', height: '8' });
  const pen = tile.getContext('2d')!;
  pen.strokeStyle = token('--text-secondary');
  pen.lineWidth = 2;
  pen.beginPath();
  for (const offset of [-8, 0, 8]) {
    pen.moveTo(offset, 8);
    pen.lineTo(offset + 8, 0);
  }
  pen.stroke();
  return pen.createPattern(tile, 'repeat') ?? token('--sales');
}

const stepColor = (step: Step) => {
  if (step.kind === 'excluded') return hatch();
  if (step.kind === 'result') return token(step.amount < 0 ? '--negative' : '--positive');
  // Et "fradrag", der lægger til (fx returvarer større end varekøbet), vises som plus.
  if (step.kind === 'cost' && step.amount > 0) return token('--positive');
  return token(STEP_COLORS[step.key]);
};

/** Deler lange navne på to linjer. */
const wrap = (label: string, width: number): string[] =>
  label.split(' ').reduce<string[]>((lines, word) => {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
    return lines;
  }, []);

/**
 * Vandfald som trappe: lodrette søjler på brede skærme og vandrette søjler i en liste på mobil.
 * Det lille vandfald på ordresiden er altid lodret og viser beløb uden "kr.".
 */
export function waterfallChart(steps: Step[], options: { label: string; mini?: boolean }): HTMLElement {
  const { mini = false } = options;
  const flat = !mini && narrowScreen();
  const amounts = steps.map((step) => (mini ? formatKr(step.amount).replace(' kr.', '') : formatKr(step.amount)));
  const canvas = h('canvas', { 'aria-hidden': 'true' });

  /** Beløbet står på hver søjle: over den lodrette, i en fast spalte til højre for den vandrette. */
  const labels: Plugin = {
    id: 'amounts',
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      ctx.save();
      ctx.font = `600 ${mini ? 12 : 13}px ${token('--font')}`;
      chart.getDatasetMeta(0).data.forEach((element, i) => {
        const { x, y, base: foot } = element.getProps(['x', 'y', 'base'], true) as unknown as { x: number; y: number; base: number };
        const step = steps[i]!;
        ctx.fillStyle = token(step.kind !== 'result' ? '--text' : step.amount < 0 ? '--negative' : '--positive');
        if (flat) {
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(amounts[i]!, chart.width - 2, y);
        } else {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(amounts[i]!, x, Math.min(y, foot) - 4);
        }
      });
      ctx.restore();
    },
  };

  const tooltip = h('div', { class: 'tooltip', role: 'status', hidden: true });
  let chart: Chart | null = null;
  let selected: number | null = null;
  const sales = Math.abs(steps[0]!.amount);

  /** Trinnets beløb, andel af startbeløbet og hvad der er tilbage efter trinnet. */
  function show(index: number, x: number, y: number) {
    const step = steps[index]!;
    selected = index;
    const line = (label: string, value: Node | string) => h('div', {}, h('span', {}, label), value);
    const share = marginTenths(Math.abs(step.amount), sales);
    tooltip.replaceChildren(...[
      h('strong', {}, step.label),
      line('Beløb', money(step.amount)),
      index > 0 && share !== null ? line(`Andel af ${steps[0]!.label.toLowerCase()}`, formatTenths(share)) : null,
      step.kind === 'cost' || step.kind === 'excluded' ? line('Tilbage herefter', money(step.to)) : null,
    ].filter((node): node is HTMLElement => node !== null));
    tooltip.hidden = false;
    const room = element.clientWidth;
    tooltip.style.left = `${Math.max(0, x > room / 2 ? x - 232 : Math.min(room - 220, x + 12))}px`;
    tooltip.style.top = `${Math.max(0, mini ? 0 : y - 48)}px`;
  }
  function hide() {
    selected = null;
    tooltip.hidden = true;
  }
  function point(index: number) {
    const bar = chart?.getDatasetMeta(0).data[index];
    if (bar) show(index, bar.x, bar.y);
  }

  mount(canvas, () => {
    const names = {
      grid: { display: false }, border: { display: false },
      ticks: { autoSkip: false, maxRotation: 0, color: token('--text-secondary'), font: { size: mini ? 11 : 12 } },
    };
    const low = Math.min(0, ...steps.flatMap((step) => [step.from, step.to]));
    const high = Math.max(0, ...steps.flatMap((step) => [step.from, step.to]));
    const values = {
      beginAtZero: true,
      suggestedMin: low,
      suggestedMax: high * 1.08 || 1,
      border: { display: false },
      grid: { color: (c: { tick: { value: number } }) => token(c.tick.value === 0 ? '--sales' : '--line') },
      ticks: { maxTicksLimit: mini ? 5 : 6, callback: kroner, font: { size: mini || flat ? 10 : 12 }, maxRotation: 0 },
    };
    return {
      type: 'bar',
      data: {
        labels: steps.map((step) => wrap(step.label, flat ? 18 : 13)),
        datasets: [{
          data: steps.map((step) => [Math.min(step.from, step.to), Math.max(step.from, step.to)]),
          backgroundColor: steps.map(stepColor), borderRadius: 4, borderSkipped: false, minBarLength: 3,
          categoryPercentage: 0.85, barPercentage: 0.85,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, indexAxis: flat ? 'y' : 'x',
        interaction: { mode: 'index', intersect: false, axis: flat ? 'y' : 'x' },
        layout: { padding: flat ? { right: 92 } : { top: 22 } },
        plugins: {
          tooltip: {
            enabled: false,
            external: ({ tooltip: model }: { tooltip: TooltipModel<'bar'> }) => {
              if (model.opacity === 0) {
                if (!touching()) hide();
                return;
              }
              const index = model.dataPoints[0]!.dataIndex;
              if (index !== selected) show(index, model.caretX, model.caretY);
            },
          },
        },
        scales: flat ? { y: names, x: values } : { x: names, y: values },
      },
      plugins: [labels],
    } as ChartConfiguration;
  }, (created) => (chart = created));

  const element: HTMLElement = h('div', {
    class: mini ? 'waterfall mini' : 'waterfall', 'data-orientation': flat ? 'horizontal' : 'vertical',
    tabindex: '0', role: 'group', 'aria-label': `${options.label}. Brug piletasterne.`,
    onkeydown: (event: Event) => {
      const { key } = event as KeyboardEvent;
      if (key === 'Escape') return hide();
      const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      point(Math.max(0, Math.min(steps.length - 1, (selected ?? -1) + step)));
    },
    onblur: () => hide(),
  },
    holder(mini ? 'mini-fall' : 'fall', canvas),
    tooltip,
    // Samme tal som tekst, til skærmlæsere.
    h('ol', { class: 'hidden-text', 'aria-label': options.label }, steps.map((step, i) =>
      h('li', { 'data-step': step.key, class: step.kind },
        h('span', { class: 'name' }, step.label), ' ', h('span', { class: 'value' }, amounts[i])))));
  if (flat) element.querySelector<HTMLElement>('.canvas')!.style.height = `${steps.length * 44 + 24}px`;
  const touching = onTouch(element, (x, y) => {
    const scale = chart?.scales[flat ? 'y' : 'x'];
    if (!scale) return;
    const index = Math.round(scale.getValueForPixel(flat ? y : x) ?? -1);
    if (index >= 0 && index < steps.length) point(index);
  });
  return element;
}

/** Salg pr. annoncekrone dag for dag mod grænsen. Tallene står også i tabellen under diagrammet. */
export function ratioChart(rows: { date: string; mer: number | null; breakEven: number | null }[], label: string): HTMLElement {
  const canvas = h('canvas', { role: 'img', 'aria-label': label });
  const line = (name: string, color: string, values: (number | null)[], dashed = false) => ({
    label: name, data: values.map((v) => (v === null ? null : v / 100)), borderColor: token(color), backgroundColor: token(color),
    borderWidth: 2, borderDash: dashed ? [6, 4] : [], pointRadius: 0, pointHitRadius: 12, spanGaps: true, tension: 0.25,
  });
  mount(canvas, () => ({
    type: 'line',
    data: {
      labels: rows.map((r) => day(r.date)),
      datasets: [
        line('Salg pr. annoncekrone', '--accent', rows.map((r) => r.mer)),
        line('Grænsen', '--negative', rows.map((r) => r.breakEven), true),
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${formatKr(Math.round(Number(c.raw) * 100))}` } } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: () => token('--line') }, ticks: { maxTicksLimit: 6, callback: (v) => `${v} kr.` } },
      },
    },
  }));
  return holder('ratio', canvas);
}

/** Stablede søjler: første køb og genkøb pr. uge. */
export function stackedBars(rows: { label: string; first: number; again: number }[], label: string): HTMLElement {
  const canvas = h('canvas', { role: 'img', 'aria-label': label });
  const bar = (name: string, color: string, data: number[]) =>
    ({ label: name, data, backgroundColor: token(color), borderRadius: 4, maxBarThickness: 48 });
  mount(canvas, () => ({
    type: 'bar',
    data: {
      labels: rows.map((r) => r.label),
      datasets: [bar('Første køb', '--accent', rows.map((r) => r.first)), bar('Genkøb', '--positive', rows.map((r) => r.again))],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      scales: {
        x: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 8 } },
        y: { stacked: true, beginAtZero: true, border: { display: false }, grid: { color: () => token('--line') }, ticks: { precision: 0, maxTicksLimit: 6 } },
      },
    },
  }));
  return holder('stacked', canvas);
}

/** Vandret mini-søjle i en tabelcelle, så rangeringen ses med det samme. */
export function miniBar(value: number, largest: number): HTMLElement {
  const canvas = h('canvas', { class: 'mini-bar', width: '132', height: '8', 'aria-hidden': 'true' });
  mount(canvas, () => ({
    type: 'bar',
    data: {
      labels: [''],
      datasets: [{
        data: [Math.abs(value)], backgroundColor: token(value < 0 ? '--negative' : '--positive'),
        borderRadius: 4, borderSkipped: false, barThickness: 8, minBarLength: 2,
      }],
    },
    options: {
      responsive: false, events: [], indexAxis: 'y',
      // Søjlen vokser fra højre, så den står under tallet.
      scales: { x: { display: false, reverse: true, min: 0, max: largest || 1 }, y: { display: false } },
    },
  }));
  return canvas;
}
