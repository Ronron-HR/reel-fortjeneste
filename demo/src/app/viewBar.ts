/**
 * Periode og sammenligning, ens på alle sider: to valg øverst og de præcise datoer under. Valget gemmes lokalt og
 * gælder nøgletal, grafer og sammenligninger overalt. Begivenheder (Black Friday) følger dagen og sammenlignes
 * automatisk med samme begivenhed sidste år.
 */
import { addDays } from '@reel/screens';
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { short, type Resolved } from '../pilot/shared.ts';
import type { Context } from '../ui.ts';
import { COMPARE_NAMES, EVENT_PERIODS, isEvent, isMonth, PERIOD_NAMES, type CompareId, type PeriodId } from './range.ts';
import { dropPeriodFromAddress, effectiveView, setView, view } from './view.ts';

const STANDARD: PeriodId[] = ['i-dag', 'i-gaar', '7', '30', 'denne-maaned', 'sidste-maaned', 'i-aar', 'sidste-aar', 'egen'];
const COMPARES: CompareId[] = ['forrige', 'sidste-aar', 'forrige-maaned', 'egen', 'ingen'];

/** På smalle skærme er periode og sammenligning samlet i ét valg, der åbner et panel. Tests åbner altid panelet. */
const forceOpen = (() => { try { return localStorage.getItem('reel-fortjeneste:exakt') === '1'; } catch { return false; } })();
let vbOpen = forceOpen;

export function compareBar(context: Context, r: Resolved, redraw: () => void, options: { noCompare?: boolean } = {}): HTMLElement {
  const v = effectiveView(context.query);
  const today = context.file.today;
  const set = (change: (draft: ReturnType<typeof view>) => void) => {
    vbOpen = forceOpen;
    dropPeriodFromAddress();
    setView((draft) => { Object.assign(draft, v); change(draft); });
    redraw();
  };
  const option = (value: string, text: string, selected: boolean, disabled = false) => h('option', { value, selected, disabled }, text);
  const period = h('select', {
    name: 'periode', id: 'vb-periode',
    onchange: (event: Event) => set((d) => {
      d.period = (event.target as HTMLSelectElement).value as PeriodId;
      if (d.period === 'egen' && !d.from) { d.from = addDays(today, -29); d.to = today; }
      if (d.compare === 'forrige-maaned' && !isMonth(d.period)) d.compare = 'forrige';
    }),
  }, h('optgroup', { label: 'Perioder' }, STANDARD.map((id) => option(id, PERIOD_NAMES[id], v.period === id))),
  h('optgroup', { label: 'Begivenheder' }, EVENT_PERIODS.map((id) => option(id, PERIOD_NAMES[id], v.period === id))));
  const compare = h('select', {
    name: 'sammenlign', id: 'vb-sammenlign', disabled: isEvent(v.period),
    onchange: (event: Event) => set((d) => {
      d.compare = (event.target as HTMLSelectElement).value as CompareId;
      if (d.compare === 'egen' && !d.cfrom) { d.cfrom = addDays(today, -59); d.cto = addDays(today, -30); }
    }),
  }, isEvent(v.period) ? [option('forrige', 'Samme begivenhed sidste år', true)]
    : COMPARES.map((id) => option(id, COMPARE_NAMES[id], v.compare === id, id === 'forrige-maaned' && !isMonth(v.period))));
  const date = (name: string, label: string, value: string, apply: (d: ReturnType<typeof view>, value: string) => void) =>
    h('label', {}, label, h('input', { type: 'date', name, value, max: today, onchange: (event: Event) => set((d) => apply(d, (event.target as HTMLInputElement).value)) }));
  const a = r.cmp.a;
  const b = r.cmp.b;
  const chipLabel = a ? `${r.names[0] || 'Periode'}${b && !options.noCompare ? ` · mod ${r.names[1] || 'sammenligning'}` : ''}` : 'Vælg periode';
  const root = h('section', { class: `vb pc-bar${vbOpen ? ' open' : ''}`, 'aria-label': 'Periode og sammenligning', 'data-test': 'compare-bar' });
  const chip = h('button', {
    type: 'button', class: 'vb-chip', 'aria-expanded': String(vbOpen), 'aria-label': `Periode og sammenligning: ${chipLabel}`,
    onclick: () => { vbOpen = !vbOpen; root.classList.toggle('open', vbOpen); chip.setAttribute('aria-expanded', String(vbOpen)); },
  }, h('span', {}, chipLabel), icon('chevron'));
  const panel = h('div', { class: 'vb-panel' },
    h('div', { class: 'vb-row' },
      h('label', { for: 'vb-periode' }, 'Periode', period),
      options.noCompare ? null : h('label', { for: 'vb-sammenlign' }, 'Sammenlign med', compare)),
    v.period === 'egen' ? h('div', { class: 'vb-row vb-dates', 'data-test': 'custom-periods' }, date('egen-fra', 'Fra', v.from, (d, x) => { d.from = x; }), date('egen-til', 'Til', v.to, (d, x) => { d.to = x; })) : null,
    v.compare === 'egen' && !isEvent(v.period) && !options.noCompare ? h('div', { class: 'vb-row vb-dates' }, date('sam-fra', 'Sammenlign fra', v.cfrom, (d, x) => { d.cfrom = x; }), date('sam-til', 'Til', v.cto, (d, x) => { d.cto = x; })) : null,
    h('p', { class: 'pc-dates', 'aria-live': 'polite' },
      a ? [h('strong', {}, r.names[0] || 'Periode'), ' ', h('span', {}, short(a)), b && !options.noCompare ? [h('span', { class: 'pc-vs' }, 'mod'), h('strong', {}, r.names[1] || 'sammenligning'), ' ', h('span', {}, short(b))] : options.noCompare ? null : h('span', { class: 'pc-none' }, ' · ingen sammenligning')]
        : h('span', { class: 'pc-none' }, r.cmp.note ?? 'Vælg en periode')),
    r.cmp.note && a ? h('p', { class: 'pc-note' }, r.cmp.note) : null,
    h('p', {}, h('button', { type: 'button', class: 'link', onclick: () => set((d) => { Object.assign(d, { period: '30', from: '', to: '', compare: 'forrige', cfrom: '', cto: '' }); }) }, 'Nulstil periode')));
  root.append(chip, panel);
  return root;
}
