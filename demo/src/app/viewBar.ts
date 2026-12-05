/**
 * Periode og sammenligning, ens på alle sider: to uafhængige felter, PERIODE og SAMMENLIGN MED. Hvert felt åbner sin egen
 * lille boks (en popover; bottom sheet på mobil). Hurtigvalg, kvartal, måned, år og begivenheder bruges med ét tryk;
 * kun egne datoer kræver "Brug". Under feltene står valget kort ("År til dato · 2026 mod 2025", "1. jan. – 22. nov. i begge
 * år"); detaljerne ligger bag ⓘ. Selve datoregnskabet ligger i period.ts, og valget gemmes lokalt (view.ts).
 */
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { dayYear } from '@reel/screens';
import type { Range } from '@reel/engine';
import { short, type Resolved } from '../pilot/shared.ts';
import type { Context } from '../ui.ts';
import { addDays, coverageOf, formatSpan, monthRange, quarterOf, quarterRange, yearRange, type Quarter } from './period.ts';
import { openPopover, type OpenPopover } from './popover.ts';
import {
  COMPARE_MODES, isCalendarEvent, PERIOD_NAMES, resolveView, summaryOf, type CompareId, type CompareMode, type PeriodId, type View,
} from './range.ts';
import { dropPeriodFromAddress, effectiveView, setView } from './view.ts';

const monthShort = new Intl.DateTimeFormat('da-DK', { month: 'short', timeZone: 'UTC' });
const monthLong = new Intl.DateTimeFormat('da-DK', { month: 'long', timeZone: 'UTC' });
const MONTH_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const QUARTERS: readonly Quarter[] = [1, 2, 3, 4];
const monthAt = (year: number, month: number): Date => new Date(Date.UTC(year, month - 1, 1));
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Hurtigvalg: dem, de fleste bruger. Alt andet vælges som kvartal, måned, år, begivenhed eller egne datoer. */
const QUICK: PeriodId[] = ['i-dag', 'i-gaar', '7', '30', 'denne-maaned', 'sidste-maaned', 'dette-kvartal', 'i-aar'];
const EVENTS: { id: Extract<PeriodId, 'black-friday' | 'black-week' | 'cyber-monday'>; name: string }[] = [
  { id: 'black-friday', name: 'Black Friday' }, { id: 'black-week', name: 'Black Week' }, { id: 'cyber-monday', name: 'Cyber Monday' },
];
const MODE_NAMES: Record<CompareMode, string> = { kvartal: 'Kvartal', maaned: 'Måned', aar: 'År', datoer: 'Datoer' };
const COMPARE_HEAD: Record<CompareId, string> = { forrige: 'Forrige tilsvarende periode', 'sidste-aar': 'Samme periode sidste år', valgt: 'Vælg selv', ingen: 'Ingen sammenligning' };

/** Navnet på valget, med år, kvartal og måned, til feltet. */
export function viewName(v: View, today: string): string {
  const year = v.year ?? Number(today.slice(0, 4));
  if (v.period === 'kvartal') return `Q${v.quarter ?? quarterOf(today)} ${year}`;
  if (v.period === 'maaned') return capital(`${monthLong.format(monthAt(year, v.month ?? Number(today.slice(5, 7))))} ${year}`);
  if (v.period === 'kalenderaar') return `Hele ${year}`;
  if (isCalendarEvent(v.period)) return `${PERIOD_NAMES[v.period]} ${year}`;
  if (v.period === 'egen' && v.from && v.to) return formatSpan({ from: v.from, to: v.to });
  return PERIOD_NAMES[v.period];
}

/** En knap, der er et valg: markeret med aria-pressed, så skærmlæsere og tests kan se, hvad der er valgt. */
function chip(text: string, pressed: boolean, apply: () => void, reason: string | null, key: string): HTMLButtonElement {
  return h('button', { type: 'button', class: 'pv-chip', 'aria-pressed': String(pressed), disabled: reason !== null, title: reason ?? undefined, 'data-key': key, onclick: apply }, text);
}

export function compareBar(context: Context, r: Resolved, redraw: () => void, options: { noCompare?: boolean } = {}): HTMLElement {
  const stored = effectiveView(context.query);
  const today = context.file.today;
  const dataFrom = r.w.range.from;
  const firstYear = Number(dataFrom.slice(0, 4));
  const lastYear = Number(today.slice(0, 4));
  const noCompare = options.noCompare === true;
  const campaign = stored.period === 'kampagne';
  const a = r.cmp.a;
  const b = r.cmp.b;
  const sum = summaryOf(stored, today, dataFrom);

  let open: OpenPopover | null = null;
  const choose = (change: (draft: View) => void): void => {
    dropPeriodFromAddress();
    setView(change);
    open?.close(false);
    redraw();
    queueMicrotask(() => document.getElementById('pv-period')?.focus());
  };

  /** Hvorfor en kalenderperiode ikke kan vælges: før data begynder eller efter sidste dag med data. null: kan vælges. */
  const unavailable = (range: Range): string | null => {
    if (coverageOf(range, { today, dataFrom }) !== 'none') return null;
    return range.from > today ? `Begynder efter den sidste dag med data (${dayYear(today)}).` : `Der er ingen data før ${dayYear(dataFrom)}.`;
  };

  /** Årsrække, som begge felter bruger: ét år ad gangen, så kvartal, måned og år vælges uafhængigt af perioden. */
  const yearRow = (get: () => number, set: (year: number) => void): { row: HTMLElement; refresh: () => void } => {
    const out = h('output', { class: 'pv-year', 'aria-live': 'polite', 'data-test': 'pv-year' });
    const prev = h('button', { type: 'button', class: 'pv-step', 'aria-label': 'Forrige år', onclick: () => set(Math.max(firstYear, get() - 1)) }, icon('prev'));
    const next = h('button', { type: 'button', class: 'pv-step', 'aria-label': 'Næste år', onclick: () => set(Math.min(lastYear, get() + 1)) }, icon('next'));
    const refresh = (): void => { out.textContent = String(get()); prev.disabled = get() <= firstYear; next.disabled = get() >= lastYear; };
    refresh();
    return { row: h('div', { class: 'pv-yearrow' }, h('span', {}, 'År'), prev, out, next), refresh };
  };

  /** Fra/til-datoer; kun her kræves "Brug", fordi to datoer ikke er færdige før begge er skrevet. */
  const dateFields = (prefix: string, from: string, to: string, onUse: (from: string, to: string) => void, useText: string): HTMLElement => {
    let [f, t] = [from, to];
    const problem = h('p', { class: 'pv-problem', role: 'status' });
    const use = h('button', { type: 'button', class: 'button primary', 'data-test': `${prefix}-brug`, onclick: () => onUse(f, t) }, useText);
    const check = (): void => {
      const text = !f || !t ? 'Vælg både fra- og til-dato.' : f > t ? 'Fra-datoen skal være før eller samme dag som til-datoen.' : t > today ? 'Til-datoen ligger efter den sidste dag med data.' : '';
      problem.textContent = text;
      use.disabled = text !== '';
    };
    const field = (name: string, text: string, value: string, set: (v: string) => void): HTMLElement => {
      const input = h('input', { type: 'date', name, value, max: today });
      const update = (): void => { set(input.value); check(); };
      input.addEventListener('input', update);
      input.addEventListener('change', update);
      input.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !use.disabled) { event.preventDefault(); onUse(f, t); } });
      return h('label', { class: 'pv-date' }, h('span', {}, text), input);
    };
    const box = h('div', { class: 'pv-dates', 'data-test': `${prefix}-datoer` }, field(`${prefix}-fra`, 'Fra', f, (x) => { f = x; }), field(`${prefix}-til`, 'Til', t, (x) => { t = x; }), use, problem);
    check();
    return box;
  };

  const group = (text: string, ...children: HTMLElement[]): HTMLElement => h('div', { class: 'pv-group' }, h('span', { class: 'pv-gl' }, text), ...children);
  const same = (shown: number | null | undefined, mine: number, year: number, yearOfChoice: number | null | undefined, fallback: number): boolean =>
    shown === mine && (yearOfChoice ?? fallback) === year;

  // ---------------------------------------------------------------- PERIODE
  const periodPanel = (): HTMLElement => {
    let year = stored.year ?? lastYear;
    const quick = h('div', { class: 'pv-chips pv-quick', role: 'group', 'aria-label': 'Hurtigvalg' }, QUICK.map((id) =>
      chip(PERIOD_NAMES[id], stored.period === id, () => choose((d) => { d.period = id; }), null, id)));
    const units = h('div', { class: 'pv-units' });
    const years = yearRow(() => year, (n) => { year = n; years.refresh(); draw(); });
    function draw(): void {
      const quarters = QUARTERS.map((n) => chip(`Q${n}`, stored.period === 'kvartal' && same(stored.quarter, n, year, stored.year, lastYear),
        () => choose((d) => { d.period = 'kvartal'; d.quarter = n; d.year = year; }), unavailable(quarterRange(year, n)), `kvartal-${n}`));
      const months = MONTH_NUMBERS.map((n) => chip(capital(monthShort.format(monthAt(year, n))), stored.period === 'maaned' && same(stored.month, n, year, stored.year, lastYear),
        () => choose((d) => { d.period = 'maaned'; d.month = n; d.year = year; }), unavailable(monthRange(year, n)), `maaned-${n}`));
      const whole = chip(`Hele ${year}`, stored.period === 'kalenderaar' && (stored.year ?? lastYear) === year,
        () => choose((d) => { d.period = 'kalenderaar'; d.year = year; }), unavailable(yearRange(year)), 'kalenderaar');
      const events = EVENTS.map((e) => chip(`${e.name} ${year}`, stored.period === e.id && (stored.year ?? lastYear) === year, () => choose((d) => { d.period = e.id; d.year = year; }), null, e.id));
      units.replaceChildren(
        group('Kvartal', h('div', { class: 'pv-chips pv-q' }, quarters)),
        group('Måned', h('div', { class: 'pv-chips pv-m' }, months)),
        group('År', h('div', { class: 'pv-chips' }, whole)),
        group('Begivenhed', h('div', { class: 'pv-chips' }, events, chip(PERIOD_NAMES.kampagne, campaign, () => choose((d) => { d.period = 'kampagne'; }), null, 'kampagne'))));
    }
    draw();
    const own = stored.period === 'egen';
    const custom = dateFields('egen', own ? stored.from : addDays(today, -29), own ? stored.to : today, (from, to) => choose((d) => { d.period = 'egen'; d.from = from; d.to = to; }), 'Brug perioden');
    return h('div', { class: 'pv-panel' },
      h('section', { class: 'pv-sec' }, h('h3', {}, 'Hurtigvalg'), quick),
      h('section', { class: 'pv-sec' }, h('h3', {}, 'Kvartal, måned eller år'), years.row, units),
      h('section', { class: 'pv-sec' }, h('h3', {}, 'Egen periode'), custom));
  };

  // ---------------------------------------------------------------- SAMMENLIGN MED
  const comparePanel = (): HTMLElement => {
    let mode: CompareMode = stored.cmode;
    let year = stored.cyear ?? lastYear - 1;
    const events = isCalendarEvent(stored.period);
    const option = (id: Exclude<CompareId, 'valgt'>): HTMLElement => {
      const res = id === 'ingen' ? null : resolveView({ ...stored, compare: id }, today, dataFrom);
      const dates = res?.b ? formatSpan(res.b) : id === 'ingen' ? 'Kun den valgte periode vises.' : res?.problem ?? '';
      const label = id === 'forrige' && events ? 'Samme begivenhed sidste år' : COMPARE_HEAD[id];
      return h('button', { type: 'button', class: 'pv-opt', 'aria-pressed': String(stored.compare === id), 'data-compare': id, onclick: () => choose((d) => { d.compare = id; }) },
        h('span', { class: 'pv-opt-name' }, label), h('small', {}, dates));
    };
    const self = h('div', { class: 'pv-self', 'data-test': 'pv-self' });
    const applySelf = (change: (d: View) => void): void => choose((d) => { d.compare = 'valgt'; change(d); });
    const isSelf = stored.compare === 'valgt';
    const years = yearRow(() => year, (n) => { year = n; drawSelf(); });
    function drawSelf(): void {
      years.refresh();
      const chosen = (m: CompareMode): boolean => isSelf && stored.cmode === m;
      const modes = h('div', { class: 'segmented pv-modes', role: 'group', 'aria-label': 'Sammenlign med et' }, COMPARE_MODES.map((m) =>
        h('button', { type: 'button', 'aria-pressed': String(m === mode), 'data-mode': m, onclick: () => { mode = m; drawSelf(); } }, MODE_NAMES[m])));
      let body: HTMLElement;
      if (mode === 'datoer') {
        const own = chosen('datoer');
        body = dateFields('sam', own ? stored.cfrom : addDays(today, -59), own ? stored.cto : addDays(today, -30), (from, to) => applySelf((d) => { d.cmode = 'datoer'; d.cfrom = from; d.cto = to; }), 'Brug sammenligningen');
      } else if (mode === 'kvartal') {
        body = h('div', {}, years.row, h('div', { class: 'pv-chips pv-q' }, QUARTERS.map((n) => chip(`Q${n}`, chosen('kvartal') && same(stored.cquarter, n, year, stored.cyear, lastYear - 1),
          () => applySelf((d) => { d.cmode = 'kvartal'; d.cquarter = n; d.cyear = year; }), unavailable(quarterRange(year, n)), `kvartal-${n}`))));
      } else if (mode === 'maaned') {
        body = h('div', {}, years.row, h('div', { class: 'pv-chips pv-m' }, MONTH_NUMBERS.map((n) => chip(capital(monthShort.format(monthAt(year, n))), chosen('maaned') && same(stored.cmonth, n, year, stored.cyear, lastYear - 1),
          () => applySelf((d) => { d.cmode = 'maaned'; d.cmonth = n; d.cyear = year; }), unavailable(monthRange(year, n)), `maaned-${n}`))));
      } else {
        body = h('div', {}, years.row, h('div', { class: 'pv-chips' }, chip(`Hele ${year}`, chosen('aar') && (stored.cyear ?? lastYear - 1) === year,
          () => applySelf((d) => { d.cmode = 'aar'; d.cyear = year; }), unavailable(yearRange(year)), 'aar')));
      }
      self.replaceChildren(h('div', { class: 'pv-opt-self', 'data-selected': String(isSelf) }, h('span', { class: 'pv-opt-name' }, COMPARE_HEAD.valgt),
        h('small', {}, 'Kvartal, måned, år eller egne datoer, uafhængigt af perioden.')), modes, body);
    }
    drawSelf();
    return h('div', { class: 'pv-panel' },
      h('div', { class: 'pv-opts', role: 'group', 'aria-label': 'Sammenlign med' }, option('forrige'), ...(events ? [] : [option('sidste-aar')]), option('ingen')), self);
  };

  // ---------------------------------------------------------------- Felterne og den korte visning
  const compareText = ((): string => {
    if (campaign) return 'Samme kampagne sidste år';
    if (stored.compare === 'valgt') {
      const res = resolveView(stored, today, dataFrom);
      return res.b ? (stored.cmode === 'datoer' ? formatSpan(res.b) : capital(res.bName)) : 'Vælg selv';
    }
    return stored.compare === 'forrige' && isCalendarEvent(stored.period) ? 'Samme begivenhed sidste år' : COMPARE_HEAD[stored.compare];
  })();
  const field = (id: 'pv-period' | 'pv-compare', cap: string, text: string, panel: () => HTMLElement, title: string, width: number, disabled = false): HTMLElement => {
    const trigger = h('button', {
      type: 'button', class: 'vb-trigger pv-trigger', id, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', disabled,
      'data-test': id === 'pv-period' ? 'period-field' : 'compare-field', 'aria-label': `${cap}: ${text}. Åbn for at ændre.`,
    }, icon(id === 'pv-period' ? 'calendar' : 'campaign'), h('span', { class: 'vb-trigger-text' }, text), icon('chevron'));
    trigger.addEventListener('click', () => {
      if (open?.root.dataset['for'] === id) { open.close(true); return; }
      open = openPopover({ anchor: trigger, title, body: panel(), width, testId: id === 'pv-period' ? 'period-panel' : 'compare-panel', onClose: () => { open = null; } });
      open.root.dataset['for'] = id;
    });
    return h('div', { class: 'pv-field' }, h('span', { class: 'pv-cap' }, cap), trigger);
  };

  const info = h('button', { type: 'button', class: 'pv-info', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-label': 'Om perioden og sammenligningen', 'data-test': 'period-info' }, icon('info'));
  info.addEventListener('click', () => {
    if (open?.root.dataset['for'] === 'info') { open.close(true); return; }
    const lines = noCompare && a ? [`${PERIOD_NAMES[stored.period] === viewName(stored, today) ? '' : `${viewName(stored, today)}: `}${formatSpan(a)}.`, `Data til og med ${dayYear(today)}.`]
      : campaign && a && b ? [`${short(a)} mod ${short(b)}.`, ...(r.cmp.note ? [r.cmp.note] : []), `Data til og med ${dayYear(today)}.`]
      : a ? sum.details : [r.cmp.note ?? 'Vælg en periode.'];
    open = openPopover({ anchor: info, title: 'Periode og sammenligning', body: h('div', { class: 'pv-about' }, lines.map((text) => h('p', text.startsWith('Data til og med') ? { 'data-test': 'data-until' } : {}, text))), width: 380, testId: 'period-about', onClose: () => { open = null; } });
    open.root.dataset['for'] = 'info';
  });

  const title = noCompare ? viewName(stored, today) : campaign ? `${PERIOD_NAMES.kampagne} · ${r.names[0] || 'perioden'} mod ${r.names[1] || 'sammenligning'}` : sum.title;
  const dates = noCompare ? (a ? formatSpan(a) : sum.problem ?? 'Vælg en periode.') : campaign ? (a && b ? `${short(a)} mod ${short(b)}` : r.cmp.note ?? 'Vælg en periode.') : sum.dates;
  return h('section', { class: 'vb pc-bar', 'aria-label': 'Periode og sammenligning', 'data-test': 'compare-bar' },
    h('div', { class: 'pv-fields' },
      field('pv-period', 'Periode', viewName(stored, today), periodPanel, 'Vælg periode', 440),
      noCompare ? null : field('pv-compare', 'Sammenlign med', compareText, comparePanel, 'Sammenlign med', 400, campaign)),
    h('p', { class: 'pc-dates', 'aria-live': 'polite' },
      h('strong', { 'data-test': 'period-title' }, title), ' ',
      h('span', { class: sum.problem && !campaign ? 'pc-none' : 'pc-range', 'data-test': 'period-dates' }, dates), info));
}
