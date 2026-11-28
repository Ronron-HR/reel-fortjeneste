/** Panelet "Tilføj nøgletal": forslag, søgning og en kontakt pr. nøgletal. Fra siden; på mobil fra bunden. */
import type { PeriodReport } from '@reel/engine';
import { h } from '../dom.ts';
import { KPI_KEYS, type KpiCard } from '../state.ts';
import { icon, localNote } from '../ui.ts';
import { fullName, GROUPS, KPI_NAMES, kpiText, kpiValue, PRESETS } from './kpiCatalog.ts';

export interface PanelActions {
  report: PeriodReport;
  selected: () => KpiCard[];
  toggle: (key: KpiCard, on: boolean) => void;
  preset: (keys: readonly KpiCard[], name: string) => void;
  /** Hvor "Fortryd" skal vises, mens panelet dækker siden. */
  toast: HTMLElement;
  closed: () => void;
}

export function openKpiPanel(actions: PanelActions): { refresh: () => void } {
  const same = (keys: readonly KpiCard[]) => keys.join() === actions.selected().join();
  const presets = PRESETS.map((preset) => h('button', {
    type: 'button', class: 'button small', onclick: () => actions.preset(preset.keys, preset.name),
  }, preset.name));

  const rows = KPI_KEYS.map((key) => {
    const { label, term, about, group } = KPI_NAMES[key];
    const box = h('input', {
      type: 'checkbox', role: 'switch', class: 'toggle-switch', 'aria-label': fullName(key), 'aria-describedby': `about-${key}`,
      onchange: () => actions.toggle(key, box.checked),
    });
    const element = h('li', { 'data-key': key },
      h('label', {},
        h('span', { class: 'metric-text' },
          h('strong', {}, label, term && [' ', h('small', {}, `(${term})`)]),
          h('small', { id: `about-${key}` }, about)),
        h('span', { class: 'amount metric-value' }, kpiText(key, kpiValue(key, actions.report))),
        box));
    return { key, group, box, element, words: `${label} ${term ?? ''} ${about} ${group}`.toLocaleLowerCase('da') };
  });
  const groups = GROUPS.map((group) => {
    const own = rows.filter((r) => r.group === group);
    return { own, element: h('section', {}, h('h3', {}, group), h('ul', {}, own.map((r) => r.element))) };
  });
  const none = h('p', { class: 'muted', hidden: true }, 'Ingen nøgletal matcher søgningen.');
  const search = h('input', {
    type: 'search', 'aria-label': 'Søg i nøgletal', placeholder: 'Søg, fx annoncer', autocomplete: 'off',
    oninput: () => {
      const words = search.value.toLocaleLowerCase('da').split(/\s+/).filter(Boolean);
      for (const row of rows) row.element.hidden = !words.every((w) => row.words.includes(w));
      for (const group of groups) group.element.hidden = group.own.every((r) => r.element.hidden);
      none.hidden = rows.some((r) => !r.element.hidden);
    },
  });

  const dialog = h('dialog', { class: 'kpi-panel', 'aria-labelledby': 'kpi-panel-title' });
  const close = () => dialog.close();
  dialog.append(
    h('div', { class: 'panel-head' },
      h('div', { class: 'sheet-head' }, h('h2', { id: 'kpi-panel-title' }, 'Tilføj nøgletal'),
        h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Luk', onclick: close }, icon('close'))),
      search),
    h('div', { class: 'panel-body' },
      h('div', { class: 'presets', role: 'group', 'aria-label': 'Færdige forslag' }, presets),
      groups.map((g) => g.element), none, localNote()),
    actions.toast);
  // Klik på baggrunden lukker.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  const leave = () => close();
  window.addEventListener('hashchange', leave);
  dialog.addEventListener('close', () => {
    window.removeEventListener('hashchange', leave);
    dialog.remove();
    actions.closed();
  });

  const refresh = () => {
    for (const row of rows) row.box.checked = actions.selected().includes(row.key);
    PRESETS.forEach((preset, i) => presets[i]!.setAttribute('aria-pressed', String(same(preset.keys))));
  };
  refresh();
  document.body.append(dialog);
  dialog.showModal();
  // På en berøringsskærm ville søgefeltet åbne tastaturet hen over listen.
  if (window.matchMedia('(pointer: fine)').matches) search.focus();
  return { refresh };
}
