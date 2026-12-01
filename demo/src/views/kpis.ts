/**
 * Overblikkets nøgletal. Fire vises som udgangspunkt. I redigering kan kort trækkes, flyttes med
 * tastaturet, fjernes og tilføjes. Alle beløb kommer fra motorens rapport.
 */
import {
  Accessibility, DragDropManager, Feedback, KeyboardSensor, PointerActivationConstraints, PointerSensor,
  type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from '@dnd-kit/dom';
import { isSortable, Sortable } from '@dnd-kit/dom/sortable';
import { formatKr, formatTenths, marginTenths, type PeriodReport } from '@reel/engine';
import { DATA_RANGE, FULL_RANGE } from '../../data/periods.ts';
import { metrics } from '../advanced.ts';
import { sparkline } from '../charts.ts';
import { h, type Child } from '../dom.ts';
import { explained, explainKpi, explainLink, explainMetric, type Explanation } from '../explain.ts';
import { change, incompleteOrders, kpis, previousRange, type Day } from '../model.ts';
import { DEFAULT_KPIS, KPI_KEYS, kpiChoice, type KpiCard } from '../state.ts';
import { bigMoney, changeBadge, icon, keepInAddress, localNote, marginValue, marked, plural, type Context } from '../ui.ts';
import { fullName, isRatio, KPI_NAMES, kpiValue, ratioText } from './kpiCatalog.ts';
import { openKpiPanel } from './kpiPanel.ts';

/** Så længe står "Fortryd" der. */
export const UNDO_MS = 5000;
/** Så længe skal fingeren hvile, før et kort tages. Kortere bevægelser ruller siden. */
export const LONG_PRESS_MS = 300;

/** Gemte valg uden gentagelser og ukendte navne. */
const selected = (): KpiCard[] => [...new Set(kpiChoice.read())].filter((k): k is KpiCard => (KPI_KEYS as readonly string[]).includes(k));

/** Kun ét trækværktøj ad gangen; det gamle ryddes, når nøgletallene tegnes om. */
let dragging: DragDropManager | null = null;

function stopDragging(): void {
  dragging?.destroy();
  dragging = null;
}

function dragManager(): DragDropManager {
  stopDragging();
  const name = (id: unknown) => fullName(String(id) as KpiCard);
  const place = (id: unknown) => `plads ${selected().indexOf(String(id) as KpiCard) + 1} af ${selected().length}`;
  dragging = new DragDropManager({
    sensors: [
      PointerSensor.configure({
        activationConstraints: (event) => (event.pointerType === 'touch'
          ? [new PointerActivationConstraints.Delay({ value: LONG_PRESS_MS, tolerance: 8 })]
          : [new PointerActivationConstraints.Distance({ value: 6 })]),
        // Hele kortet kan trækkes med mus og finger; knapperne på det kan ikke.
        activatorElements: (source) => [source.element, source.handle],
        preventActivation: (event) => !!(event.target as Element).closest('.kpi-remove, .kpi-moves'),
      }),
      KeyboardSensor,
    ],
    plugins: (defaults) => [
      ...defaults.filter((p) => p !== Accessibility && p !== Feedback),
      Feedback.configure({ dropAnimation: null }),
      Accessibility.configure({
        screenReaderInstructions: { draggable: 'Tryk mellemrum for at tage kortet. Flyt det med piletasterne, slip med mellemrum, eller fortryd med Escape.' },
        announcements: {
          dragstart: ({ operation }: DragStartEvent) => `${name(operation.source?.id)} er taget fra ${place(operation.source?.id)}.`,
          // Den nye plads læses op fra siden selv, når kortene har flyttet sig.
          dragover: (_: DragOverEvent) => undefined,
          dragend: ({ operation, canceled }: DragEndEvent) => (canceled
            ? `Flytningen er annulleret. ${name(operation.source?.id)} står, hvor det stod.`
            : `${name(operation.source?.id)} er sluppet.`),
        },
      }),
    ],
  });
  return dragging;
}

export interface KeyFigures {
  element: HTMLElement;
  /** "Tilpas nøgletal" / "Færdig". Står oppe ved sidens overskrift. */
  button: HTMLButtonElement;
}

/** Adressen, redigeringen blev åbnet på. Så overlever den, at siden tegnes om, fx når skærmen vendes. */
let editingAt: string | null = null;

/** `limit`: det enkle niveau viser højst så mange kort, uden for redigering. */
export function keyFigures(context: Context, report: PeriodReport, days: Day[], limit?: number): KeyFigures {
  // Et åbent panel hører til den gamle tegning og lukkes.
  document.querySelector<HTMLDialogElement>('dialog.kpi-panel')?.close();
  // Regneeksemplet sammenlignes ikke med noget; det skal kunne efterregnes for sig.
  const compare = context.period.key !== 'facit';
  // Rækker perioden forbi sidste datadag, ville de manglende dage ligne et fald.
  const range = compare && report.to <= DATA_RANGE.to ? previousRange(report, FULL_RANGE.from) : null;
  const previous = range && context.report(range);
  // Dagstallene til de valgfrie kurver regnes først, når et kort skal bruge dem.
  let daily: PeriodReport[] | null = null;
  const series = (key: KpiCard) => {
    daily ??= days.map((d) => context.report({ from: d.date, to: d.date }));
    return daily.map((r) => kpiValue(key, r));
  };

  const cards = h('div', {});
  const status = h('p', { class: 'hidden-text', 'aria-live': 'polite' });
  const help = h('div', { class: 'edit-help' },
    h('p', { class: 'muted' }, 'Træk et kort for at flytte det. På mobil: hold fingeren på kortet et øjeblik først.'), localNote());
  const toast = h('div', { class: 'toast', 'aria-live': 'polite' });
  let editing = context.query.get('tilpas') === '1' || editingAt === location.hash;
  let panel: { refresh: () => void } | null = null;
  let timer = 0;
  let sortables: Sortable[] = [];

  const button = h('button', {
    type: 'button',
    onclick: () => {
      editing = !editing;
      // "Færdig" fjerner også ønsket om redigering fra adressen.
      if (!editing && context.query.has('tilpas')) keepInAddress('/', context.query, { tilpas: '' });
      editingAt = editing ? location.hash : null;
      draw();
    },
  });

  const focus = (...targets: string[]) => {
    for (const target of targets) {
      const found = cards.querySelector<HTMLButtonElement>(`[data-do="${target}"]:not(:disabled)`);
      if (found) return found.focus();
    }
  };

  function write(keys: KpiCard[], said: string) {
    kpiChoice.write(keys);
    draw();
    panel?.refresh();
    status.textContent = said;
  }

  function hideUndo() {
    clearTimeout(timer);
    toast.replaceChildren();
  }

  /** "Kort fjernet · Fortryd". Tiden går ikke, mens knappen har tastaturets fokus. */
  function offerUndo(key: KpiCard, index: number) {
    hideUndo();
    const wait = () => { timer = window.setTimeout(hideUndo, UNDO_MS); };
    const undo = h('button', {
      type: 'button', class: 'link',
      onfocus: () => { if (undo.matches(':focus-visible')) clearTimeout(timer); },
      onblur: () => { if (undo.isConnected) { clearTimeout(timer); wait(); } },
      onclick: () => {
        hideUndo();
        const keys = selected().filter((k) => k !== key);
        keys.splice(Math.min(index, keys.length), 0, key);
        write(keys, `${fullName(key)} er tilbage`);
        if (!panel) focus(`remove:${key}`);
      },
    }, 'Fortryd');
    toast.replaceChildren(h('p', {}, h('span', {}, 'Kort fjernet'), ' · ', undo));
    wait();
    return undo;
  }

  function remove(key: KpiCard, fromKeyboard = false) {
    const keys = selected();
    const index = keys.indexOf(key);
    write(keys.filter((k) => k !== key), `${fullName(key)} er fjernet`);
    const undo = offerUndo(key, index);
    // Med tastaturet går man direkte til "Fortryd"; ellers bliver fokus, hvor det var.
    if (fromKeyboard) undo.focus();
  }

  function move(key: KpiCard, step: -1 | 1) {
    const keys = selected();
    const index = keys.indexOf(key);
    [keys[index], keys[index + step]] = [keys[index + step]!, keys[index]!];
    write(keys, `${fullName(key)} er nu nummer ${index + step + 1} af ${keys.length}`);
    focus(...(step < 0 ? [`up:${key}`, `down:${key}`] : [`down:${key}`, `up:${key}`]));
  }

  function addPanel() {
    hideUndo();
    panel = openKpiPanel({
      report, selected, toast,
      toggle: (key, on) => {
        if (!on) return void remove(key);
        write([...selected(), key], `${fullName(key)} er tilføjet`);
      },
      preset: (keys, name) => {
        hideUndo();
        write([...keys], `Forslaget "${name}" er valgt`);
      },
      closed: () => {
        panel = null;
        element.append(toast);
        focus('add');
      },
    });
  }

  function controls(key: KpiCard, index: number, count: number) {
    const control = (action: string, label: string, content: Child, onclick: (event: Event) => void, kind: string, disabled = false) =>
      h('button', { type: 'button', class: kind, 'data-do': `${action}:${key}`, 'aria-label': label, disabled, onclick }, content);
    const grip = h('button', {
      type: 'button', class: 'kpi-grip', 'data-do': `grip:${key}`, 'aria-label': `Træk ${fullName(key)}`, 'aria-roledescription': 'flytbart kort',
    }, icon('grip'));
    return {
      grip,
      element: h('dd', { class: 'kpi-controls' }, grip,
        // Pilene er til tastaturet: de ses først, når kortets knapper får fokus.
        h('span', { class: 'kpi-moves' },
          control('up', `Flyt ${fullName(key)} op`, icon('up'), () => move(key, -1), 'icon-button', index === 0),
          control('down', `Flyt ${fullName(key)} ned`, icon('down'), () => move(key, 1), 'icon-button', index === count - 1)),
        control('remove', `Fjern ${fullName(key)}`, icon('close'),
          (event) => remove(key, (event as MouseEvent).detail === 0), 'kpi-remove')),
    };
  }

  function draw() {
    for (const sortable of sortables) sortable.destroy();
    sortables = [];
    stopDragging();
    const keys = !editing && limit ? selected().slice(0, limit) : selected();
    button.className = editing ? 'button primary customise' : 'button customise';
    button.replaceChildren(icon(editing ? 'check' : 'settings'), editing ? 'Færdig' : 'Tilpas nøgletal');
    help.hidden = !editing;

    if (keys.length === 0 && !editing) {
      cards.replaceChildren(h('div', { class: 'state', 'data-answer': true },
        h('p', {}, h('strong', {}, 'Ingen nøgletal valgt')),
        h('p', {}, 'Tryk på "Tilpas nøgletal" for at tilføje kort, eller nulstil til de fire.'),
        h('button', { type: 'button', class: 'button', onclick: () => write([...DEFAULT_KPIS], 'Nøgletallene er nulstillet') }, 'Nulstil')));
      return;
    }
    const manager = editing ? dragManager() : null;
    const built = keys.map((key, i) => {
      const own = editing ? controls(key, i, keys.length) : null;
      const element = card(key, report, previous, compare, days, series, own?.element);
      if (own && manager) {
        sortables.push(new Sortable({ id: key, index: i, element, handle: own.grip }, manager));
        // Tallene kan ikke åbnes, mens man redigerer, så et træk ikke åbner et panel.
        for (const inner of element.querySelectorAll<HTMLButtonElement>('.value button, .how button')) inner.disabled = true;
      }
      return element;
    });
    manager?.monitor.addEventListener('dragover', ({ operation }) => {
      const { source } = operation;
      if (!source || !isSortable(source)) return;
      setTimeout(() => { status.textContent = `${fullName(String(source.id) as KpiCard)} er på plads ${source.index + 1} af ${keys.length}`; });
    });
    manager?.monitor.addEventListener('dragend', ({ operation, canceled }) => {
      const { source } = operation;
      if (!source || !isSortable(source)) return;
      const [from, to] = [source.initialIndex, source.index];
      const byKeyboard = operation.activatorEvent instanceof KeyboardEvent;
      const key = String(source.id) as KpiCard;
      // Efter biblioteket selv er færdig med at rydde op.
      setTimeout(() => {
        if (!canceled && from !== to) {
          const next = selected().filter((k) => k !== key);
          next.splice(to, 0, key);
          write(next, `${fullName(key)} er nu nummer ${to + 1} af ${next.length}`);
        } else draw();
        if (byKeyboard) focus(`grip:${key}`);
      });
    });
    cards.replaceChildren(h('dl', {
      class: ['cards', !editing && keys.join() === DEFAULT_KPIS.join() ? 'standard' : '', editing ? 'editing' : ''].join(' ').trim(),
      'data-answer': true,
    }, built,
    editing && h('div', { class: 'add-card' }, h('dt', { class: 'hidden-text' }, 'Nyt kort'),
      h('dd', {}, h('button', { type: 'button', 'data-do': 'add', onclick: addPanel }, icon('plus'), h('span', {}, 'Tilføj nøgletal'))))));
  }

  const element = h('section', { 'aria-label': 'Nøgletal', class: 'key-figures', 'data-tour': 'noegletal' },
    cards,
    report.orders.length === 0 && h('p', { class: 'muted' }, 'Ingen ordrer i perioden. Udgifterne tæller stadig.'),
    help, status, toast);
  draw();
  return { element, button };
}

/** Tallet, ændringen er regnet fra. */
function previousText(key: KpiCard, previous: PeriodReport): string {
  if (key === 'margin') return formatTenths(kpis(previous).margin);
  if (key === 'profit' || key === 'sales' || key === 'expenses') return formatKr(kpis(previous)[key]);
  const value = kpiValue(key, previous);
  return value === null ? '–' : isRatio(key) ? ratioText(value) : formatKr(value);
}

function card(
  key: KpiCard, report: PeriodReport, previous: PeriodReport | null, compare: boolean, days: Day[],
  series: (key: KpiCard) => (number | null)[], controls?: HTMLElement,
): HTMLElement {
  const now = kpis(report);
  const before = previous && kpis(previous);
  const sim = report.simulated;
  const { label, term } = KPI_NAMES[key];
  const build = (name: string, value: Child, badge: Child, explain: () => Explanation, extra: Child[], primary = false) =>
    h('div', { class: primary ? 'card kpi primary' : 'card kpi', 'data-metric': key },
      h('dt', {}, label, term && [' ', h('small', {}, `(${term})`)]),
      controls,
      h('dd', { class: 'value', 'data-test': name }, explained(value, label, explain)),
      compare && h('dd', { class: 'change' }, badge, previous && h('span', { class: 'from' }, ' fra ', previousText(key, previous))),
      extra,
      h('dd', { class: 'how' }, explainLink(`${label}, regnestykket`, explain)));
  const trend = (values: Child) => h('dd', { class: 'trend' }, values);
  const note = (text: Child, name?: string) => h('dd', { class: 'note', 'data-test': name }, text);
  const badge = (current: number | null, old: number | null | undefined, goodWhenUp = true) =>
    changeBadge(current === null || old === null || old === undefined ? null : change(current, old), { goodWhenUp });

  if (key === 'profit') {
    const missing = report.coverage.missing;
    return build('after-fixed', marked(bigMoney(now.profit, false), sim), badge(now.profit, before?.profit),
      () => explainKpi('profit', report), [
        trend(sparkline(days.map((d) => d.profit), 'profit')),
        report.incomplete && note(missing > 0 && report.ordersMissingOther === 0
          ? `Ufuldstændigt: ${plural(missing, 'linje', 'linjer')} uden kostpris`
          : `Ufuldstændigt: data mangler på ${plural(incompleteOrders(report).length, 'ordre', 'ordrer')}`),
        report.estimatedCosts > 0 && note(`Skøn i udgifterne: ${formatKr(report.estimatedCosts)}`, 'estimated'),
      ], true);
  }
  if (key === 'margin') {
    return build('margin', marked(marginValue(now.margin), sim),
      changeBadge(before && now.margin !== null && before.margin !== null ? now.margin - before.margin : null, { goodWhenUp: true, points: true }),
      () => explainKpi('margin', report), [
        trend(sparkline(days.map((d) => d.margin), 'profit', { floor: -500 })),
        note(marked(`${formatTenths(report.margin)} før faste udgifter`, sim)),
      ]);
  }
  if (key === 'sales') {
    return build('sales', bigMoney(now.sales), badge(now.sales, before?.sales), () => explainKpi('sales', report),
      [trend(sparkline(days.map((d) => d.sales), 'sales')), note('Efter rabat og refusion')]);
  }
  if (key === 'expenses') {
    return build('expenses', marked(bigMoney(now.expenses), sim), badge(now.expenses, before?.expenses, false),
      () => explainKpi('expenses', report),
      [trend(sparkline(days.map((d) => d.expenses), 'cost')), note('Med annoncer og faste udgifter')]);
  }

  const value = kpiValue(key, report);
  const old = previous ? kpiValue(key, previous) : null;
  const m = metrics(report);
  const text = {
    mer: 'Salg uden moms pr. krone i annoncer',
    breakeven: 'Under dette taber annoncerne penge',
    cm1: share(m.cm1, report),
    cm2: share(m.cm2, report),
    cm3: `Før faste udgifter · ${share(m.cm3, report)}`,
    aov: `Uden moms · ${m.orderValueGross === null ? '–' : formatKr(m.orderValueGross)} med moms`,
    perorder: `Efter annoncer, før faste · ${m.orders} ordrer`,
  }[key];
  const shown = value === null ? h('span', { class: 'big' }, '–')
    : isRatio(key) ? h('span', { class: 'big amount' }, ratioText(value)) : bigMoney(value);
  const color = key === 'aov' || key === 'mer' ? 'sales' : key === 'breakeven' ? 'cost' : 'profit';
  return build(key, marked(shown, sim), badge(value, old, key !== 'breakeven'), () => explainMetric(key, report),
    [trend(sparkline(series(key), color)), note(text)]);
}

const share = (ore: number, report: PeriodReport) => `${formatTenths(marginTenths(ore, report.totals.net))} af salget`;
