/**
 * Periode og sammenligning, ens på alle sider: én knap, der åbner én boks. I boksen vælges periode (grupperede valg,
 * kvartaler med år, kalender til egne datoer) og sammenligning, og en forhåndsvisning siger "X sammenlignes med Y" med de
 * faktiske datoer, før valget bruges. Valget gælder nøgletal, grafer og sammenligninger overalt og gemmes lokalt. Den valgte
 * periode med datoer står under knappen, også når boksen er lukket. Selve datoregnskabet ligger i period.ts.
 */
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { dayYear } from '@reel/screens';
import { short, type Resolved } from '../pilot/shared.ts';
import type { Context } from '../ui.ts';
import { addDays, quarterOf, type Quarter } from './period.ts';
import {
  COMPARE_NAMES, compareBlocked, isCalendarEvent, isEvent, PERIOD_NAMES, resolveView, type CompareId, type PeriodId, type View,
} from './range.ts';
import { dropPeriodFromAddress, effectiveView, setView } from './view.ts';

interface Item { id: PeriodId; quarter?: Quarter; text: (year: number) => string }
const plain = (id: PeriodId): Item => ({ id, text: () => PERIOD_NAMES[id] });
const quarter = (q: Quarter): Item => ({ id: 'kvartal', quarter: q, text: (year) => `Q${q} ${year}` });
/** Standardvisningen: de valg, de fleste bruger. Resten foldes ud under "Flere perioder". */
const QUICK: Item[] = [plain('i-dag'), plain('i-gaar'), plain('7'), plain('30'), plain('denne-maaned'), plain('sidste-maaned'), plain('dette-kvartal'), plain('i-aar')];
const FOLDS: { id: string; title: string; items: Item[] }[] = [
  { id: 'kvartaler', title: 'Kvartaler', items: [plain('sidste-kvartal'), quarter(1), quarter(2), quarter(3), quarter(4)] },
  { id: 'aar', title: 'År', items: [plain('sidste-aar'), { id: 'kalenderaar', text: (year) => `Hele ${year}` }] },
  { id: 'begivenheder', title: 'Begivenheder', items: [
    { id: 'black-friday', text: (year) => `Black Friday ${year}` }, { id: 'black-week', text: (year) => `Black Week ${year}` },
    { id: 'cyber-monday', text: (year) => `Cyber Monday ${year}` }, plain('kampagne'),
  ] },
];
/** Sammenligninger i standardvisningen; de øvrige foldes ud. */
const MAIN_COMPARES: CompareId[] = ['forrige', 'sidste-aar', 'ingen'];
const MORE_COMPARES: CompareId[] = ['forrige-maaned', 'forrige-kvartal', 'samme-kvartal', 'egen'];
const key = (item: Item): string => (item.quarter ? `kvartal-${item.quarter}` : item.id);

/** Navnet på valget, med år og kvartal, til knappen. */
export function viewName(v: View, today: string): string {
  const year = v.year ?? Number(today.slice(0, 4));
  if (v.period === 'kvartal') return `Q${v.quarter ?? quarterOf(today)} ${year}`;
  if (v.period === 'kalenderaar') return `Hele ${year}`;
  if (isCalendarEvent(v.period)) return `${PERIOD_NAMES[v.period]} ${year}`;
  return PERIOD_NAMES[v.period];
}
/** Kort navn til knappen; boksen og linjen under har det fulde. */
const SHORT_COMPARE: Record<CompareId, string> = {
  forrige: 'forrige periode', 'sidste-aar': 'samme periode sidste år', 'forrige-maaned': 'sidste måned', 'forrige-kvartal': 'sidste kvartal',
  'samme-kvartal': 'samme kvartal sidste år', egen: 'egen periode', ingen: 'ingen sammenligning',
};
const compareName = (v: View): string => (isEvent(v.period) || isCalendarEvent(v.period) ? 'samme begivenhed sidste år' : SHORT_COMPARE[v.compare]);

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href]';

export function compareBar(context: Context, r: Resolved, redraw: () => void, options: { noCompare?: boolean } = {}): HTMLElement {
  const stored = effectiveView(context.query);
  const today = context.file.today;
  const dataFrom = r.w.range.from;
  const firstYear = Number(dataFrom.slice(0, 4));
  const lastYear = Number(today.slice(0, 4));
  const noCompare = options.noCompare === true;
  const a = r.cmp.a;
  const b = r.cmp.b;

  // ---- Knappen og den valgte periode, der står tilbage, når boksen er lukket
  const label = a ? `${viewName(stored, today)}${noCompare || !b ? '' : ` · mod ${compareName(stored)}`}` : 'Vælg periode';
  const root = h('section', { class: 'vb pc-bar', 'aria-label': 'Periode og sammenligning', 'data-test': 'compare-bar' });
  const trigger = h('button', {
    type: 'button', class: 'vb-trigger', id: 'vb-trigger', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': 'vb-pop',
    'aria-label': `Periode og sammenligning: ${label}. Åbn for at ændre.`,
  }, icon('calendar'), h('span', { class: 'vb-trigger-text' }, label), icon('chevron'));
  const dates = h('p', { class: 'pc-dates', 'aria-live': 'polite' },
    a ? [h('strong', {}, r.names[0] || 'Periode'), ' ', h('span', {}, short(a)),
      b && !noCompare ? [h('span', { class: 'pc-vs' }, 'mod'), h('strong', {}, r.names[1] || 'sammenligning'), ' ', h('span', {}, short(b))]
        : noCompare ? null : h('span', { class: 'pc-none' }, ' · ingen sammenligning')]
      : h('span', { class: 'pc-none' }, r.cmp.note ?? 'Vælg en periode'),
    // "I dag" og "Seneste 30 dage" regnes fra datas slutdato, ikke fra dags dato.
    h('small', { class: 'pc-until', 'data-test': 'data-until', title: '"I dag" og "Seneste 30 dage" tæller til datas slutdato.' }, ` · Data til og med ${dayYear(today)}`));
  const note = r.cmp.note && a ? h('p', { class: 'pc-note' }, r.cmp.note) : null;

  // ---- Boksen: et udkast, der først bruges ved "Anvend"
  const backdrop = h('div', { class: 'vb-backdrop', hidden: true });
  const pop = h('div', { class: 'vb-pop', id: 'vb-pop', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'vb-pop-title', hidden: true });
  const draft: View = { ...stored, year: stored.year ?? lastYear, quarter: stored.quarter ?? quarterOf(today) };
  const yearOf = (): number => draft.year ?? lastYear;

  const periodRadios: { input: HTMLInputElement; item: Item; text: HTMLElement }[] = [];
  const compareRadios: { input: HTMLInputElement; id: CompareId; label: HTMLElement; hint: HTMLElement }[] = [];
  const periodInput = (item: Item): HTMLElement => {
    const input = h('input', { type: 'radio', name: 'vb-periode', value: key(item), 'data-key': key(item) });
    const text = h('span', {}, item.text(yearOf()));
    periodRadios.push({ input, item, text });
    input.addEventListener('change', () => {
      draft.period = item.id;
      if (item.quarter) draft.quarter = item.quarter;
      if (item.id === 'egen' && !draft.from) { draft.from = addDays(today, -29); draft.to = today; }
      sync();
    });
    return h('label', { class: 'vb-opt' }, input, text);
  };
  const stepYear = (by: number) => { draft.year = Math.min(lastYear, Math.max(firstYear, yearOf() + by)); sync(); };
  /** Årsvælgeren findes i hver fold, der bruger et år; alle opdateres samtidig. */
  const yearControls: { out: HTMLElement; prev: HTMLButtonElement; next: HTMLButtonElement }[] = [];
  const yearRow = (note: string): HTMLElement => {
    const prev = h('button', { type: 'button', class: 'vb-step', 'aria-label': 'Forrige år', onclick: () => stepYear(-1) }, icon('prev'));
    const next = h('button', { type: 'button', class: 'vb-step', 'aria-label': 'Næste år', onclick: () => stepYear(1) }, icon('next'));
    const out = h('output', { class: 'vb-year', 'aria-live': 'polite' });
    yearControls.push({ out, prev, next });
    return h('div', { class: 'vb-yearrow' }, h('span', {}, 'Vælg år'), prev, out, next, h('small', {}, note));
  };

  const dateField = (name: string, text: string, value: string, apply: (value: string) => void): HTMLElement => {
    const input = h('input', { type: 'date', name, value, max: today });
    const update = () => { apply(input.value); sync(); };
    input.addEventListener('input', update);
    input.addEventListener('change', update);
    return h('label', { class: 'vb-date' }, h('span', {}, text), input);
  };
  const customPeriod = h('div', { class: 'vb-dates', 'data-test': 'custom-periods' },
    dateField('egen-fra', 'Fra', draft.from, (v) => { draft.from = v; draft.period = 'egen'; }),
    dateField('egen-til', 'Til', draft.to, (v) => { draft.to = v; draft.period = 'egen'; }));
  const customCompare = h('div', { class: 'vb-dates' },
    dateField('sam-fra', 'Fra', draft.cfrom, (v) => { draft.cfrom = v; draft.compare = 'egen'; }),
    dateField('sam-til', 'Til', draft.cto, (v) => { draft.cto = v; draft.compare = 'egen'; }));

  const compareInput = (id: CompareId): HTMLElement => {
    const input = h('input', { type: 'radio', name: 'vb-sammenlign', value: id, 'data-key': `s-${id}` });
    const hint = h('small', { hidden: true });
    const row = h('label', { class: 'vb-row-opt' }, input, h('span', {}, h('span', {}, COMPARE_NAMES[id]), hint));
    compareRadios.push({ input, id, label: row, hint });
    input.addEventListener('change', () => {
      draft.compare = id;
      if (id === 'egen' && !draft.cfrom) { draft.cfrom = addDays(today, -59); draft.cto = addDays(today, -30); }
      sync();
    });
    return row;
  };

  const preview = h('div', { class: 'vb-preview', 'aria-live': 'polite', 'data-test': 'period-preview' });
  const apply = h('button', { type: 'button', class: 'button primary', 'data-test': 'period-apply', onclick: () => commit() }, 'Anvend');
  const cancel = h('button', { type: 'button', class: 'button', onclick: () => close(true) }, 'Annuller');
  const reset = h('button', { type: 'button', class: 'link', onclick: () => {
    Object.assign(draft, { period: '30', from: '', to: '', compare: 'forrige', cfrom: '', cto: '', year: lastYear, quarter: quarterOf(today) });
    sync();
  } }, 'Nulstil');

  /** En fold er skjult som standard og åbner af sig selv, når det aktuelle valg ligger i den. */
  const folds: { el: HTMLDetailsElement; holds: () => boolean }[] = [];
  const fold = (title: string, holds: () => boolean, ...body: (HTMLElement | null)[]): HTMLElement => {
    const el = h('details', { class: 'vb-fold' }, h('summary', {}, title), h('div', { class: 'vb-fold-body' }, ...body)) as HTMLDetailsElement;
    folds.push({ el, holds });
    return el;
  };
  const chips = (items: Item[]) => h('div', { class: 'vb-chips' }, items.map(periodInput));
  const yearNote: Record<string, string> = { kvartaler: 'Gælder Q1–Q4', aar: 'Gælder hele år', begivenheder: 'Gælder begivenhederne' };
  const periodColumn = h('div', { class: 'vb-col' }, h('h2', { id: 'vb-pop-title' }, 'Periode'),
    h('fieldset', { class: 'vb-group vb-quick' }, h('legend', {}, 'Hurtigvalg'), chips(QUICK)),
    h('div', { class: 'vb-folds' }, FOLDS.map((g) => fold(g.title, () => g.items.some((i) => i.id === draft.period), yearRow(yearNote[g.id] ?? ''), chips(g.items))),
      fold('Egen periode', () => draft.period === 'egen', h('div', { class: 'vb-chips' }, periodInput(plain('egen'))), customPeriod)));
  const compareColumn = noCompare ? null : h('div', { class: 'vb-col' }, h('h2', {}, 'Sammenlign med'),
    h('fieldset', { class: 'vb-group vb-compare' }, h('legend', { class: 'hidden-text' }, 'Sammenlign med'),
      MAIN_COMPARES.map((id) => compareInput(id)),
      fold('Flere sammenligninger', () => MORE_COMPARES.includes(draft.compare), ...MORE_COMPARES.map((id) => h('div', {}, compareInput(id), id === 'egen' ? customCompare : null)))),
    h('p', { class: 'vb-fixed muted' }, 'En igangværende måned, et kvartal eller år sammenlignes som standard over lige så mange forløbne dage.'));

  pop.append(
    h('div', { class: 'vb-head' }, h('strong', {}, noCompare ? 'Vælg periode' : 'Vælg periode og sammenligning'),
      h('button', { type: 'button', class: 'icon-button vb-close', 'aria-label': 'Luk', onclick: () => close(true) }, icon('close'))),
    h('div', { class: 'vb-body' }, periodColumn, compareColumn),
    h('div', { class: 'vb-foot' }, preview, h('div', { class: 'vb-actions' }, reset, cancel, apply)));

  /** Opdaterer valg, tekster, utilgængelige sammenligninger og forhåndsvisningen efter hver ændring. */
  function sync(): void {
    if (noCompare) draft.compare = 'ingen';
    const campaign = draft.period === 'kampagne';
    const event = isCalendarEvent(draft.period);
    if (!campaign && compareBlocked(draft, draft.compare, today)) draft.compare = 'forrige';
    if (event && draft.compare === 'sidste-aar') draft.compare = 'forrige';
    for (const { input, item, text } of periodRadios) {
      input.checked = item.id === draft.period && (!item.quarter || item.quarter === draft.quarter);
      text.textContent = item.text(yearOf());
    }
    for (const { out, prev, next } of yearControls) {
      out.textContent = String(yearOf());
      prev.disabled = yearOf() <= firstYear;
      next.disabled = yearOf() >= lastYear;
    }
    for (const { input, id, label: row, hint } of compareRadios) {
      // Samme begivenhed sidste år er én sammenligning; "samme periode sidste år" er den samme og skjules.
      row.hidden = event && id === 'sidste-aar';
      const reason = campaign ? 'Kampagnen sammenlignes med samme kampagne sidste år.' : compareBlocked(draft, id, today);
      input.disabled = reason !== null;
      input.title = reason ?? '';
      input.checked = !campaign && id === draft.compare;
      hint.textContent = reason ?? (event && id === 'forrige' ? 'Samme begivenhed sidste år' : '');
      hint.hidden = hint.textContent === '';
    }
    for (const f of folds) if (f.holds()) f.el.open = true;
    customPeriod.hidden = draft.period !== 'egen';
    customCompare.hidden = draft.compare !== 'egen' || campaign;
    const lines: HTMLElement[] = [];
    if (campaign) {
      lines.push(h('p', { class: 'vb-sentence' }, 'Optakten til Black Friday sammenlignes med samme kampagne sidste år. Datoerne står under knappen, når valget er anvendt.'));
      apply.disabled = false;
    } else {
      const res = resolveView(draft, today, dataFrom);
      lines.push(h('p', { class: `vb-sentence${res.problem ? ' problem' : ''}`, 'data-test': 'period-sentence' }, res.full.explanation));
      if (!res.problem) for (const text of res.full.notes) lines.push(h('p', { class: 'vb-note' }, text));
      apply.disabled = res.problem !== null;
    }
    preview.replaceChildren(...lines);
  }

  function commit(): void {
    if (apply.disabled) return;
    dropPeriodFromAddress();
    setView((v) => {
      v.period = draft.period; v.from = draft.from; v.to = draft.to; v.year = draft.year ?? null; v.quarter = draft.quarter ?? null;
      if (!noCompare) { v.compare = draft.compare; v.cfrom = draft.cfrom; v.cto = draft.cto; }
    });
    close(false);
    redraw();
    queueMicrotask(() => document.getElementById('vb-trigger')?.focus());
  }

  function open(): void {
    Object.assign(draft, stored, { year: stored.year ?? lastYear, quarter: stored.quarter ?? quarterOf(today) });
    sync();
    for (const f of folds) f.el.open = f.holds();
    pop.hidden = false;
    backdrop.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    root.classList.add('open');
    (pop.querySelector<HTMLInputElement>('input[name="vb-periode"]:checked') ?? pop.querySelector<HTMLElement>(FOCUSABLE))?.focus();
  }
  function close(refocus: boolean): void {
    pop.hidden = true;
    backdrop.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    root.classList.remove('open');
    if (refocus) trigger.focus();
  }

  trigger.addEventListener('click', () => (pop.hidden ? open() : close(true)));
  backdrop.addEventListener('click', () => close(true));
  pop.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'date') { event.preventDefault(); commit(); return; }
    if (event.key !== 'Tab') return;
    // Fokus bliver i boksen, mens den er åben.
    const items = Array.from(pop.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest('[hidden]') && el.getClientRects().length > 0);
    const [first, last] = [items[0], items.at(-1)];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  sync();
  root.append(h('div', { class: 'vb-anchor' }, trigger, backdrop, pop), dates, ...(note ? [note] : []));
  return root;
}
