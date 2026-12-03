/**
 * Kvartalsoverblikket på Økonomi: Q1-Q4 for to år, side om side, med tal fra motoren (quarters.ts). Et klik på et kvartal
 * gør det til den globale periode, så alle sider følger. Kvartaler uden data eller uden tal vises som "–" med en grund,
 * aldrig som 0.
 */
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { dropPeriodFromAddress, setView } from '../app/view.ts';
import { format, metric, type Ctx } from '../app/metrics.ts';
import type { PeriodContext } from '../app/period.ts';
import { QUARTER_METRICS, quarterRows, STATE_TEXT, type QuarterCell, type QuarterMetric, type QuarterRow } from '../app/quarters.ts';

const HEAD: Record<QuarterMetric, string> = {
  sales: 'Omsætning', profit: 'Resultat før skat', contribution: 'Dækningsbidrag', margin: 'Margin', ads: 'Annoncer', orders: 'Ordrer', roas: 'ROAS',
};
let shownYear: number | null = null;

export function quarterSection(ctx: Ctx, period: PeriodContext, redraw: () => void): HTMLElement {
  const lastYear = Number(period.today.slice(0, 4));
  const firstYear = Number(period.dataFrom.slice(0, 4));
  const year = Math.min(lastYear, Math.max(firstYear, shownYear ?? lastYear));
  const rows = quarterRows(ctx, period, year);
  const cells = rows.flatMap((r) => [r.current, r.previous]);
  const biggest = Math.max(1, ...cells.map((c) => c.values.sales ?? 0));

  const pick = (cell: QuarterCell) => {
    dropPeriodFromAddress();
    setView((v) => { v.period = 'kvartal'; v.year = cell.year; v.quarter = cell.quarter; v.compare = 'samme-kvartal'; });
    redraw();
    window.scrollTo({ top: 0 });
  };
  const step = (by: number) => { shownYear = Math.min(lastYear, Math.max(firstYear, year + by)); redraw(); };

  const stateNote = (c: QuarterCell): string => c.state === 'in-progress' ? `Igangværende · ${c.days} af ${c.of} dage`
    : c.state === 'partial-data' ? `${STATE_TEXT[c.state]} · data starter ${period.dataFrom.slice(8)}.${period.dataFrom.slice(5, 7)}.${period.dataFrom.slice(0, 4)}` : STATE_TEXT[c.state];
  const unknownWhy = (c: QuarterCell, id: QuarterMetric): string => {
    if (c.state !== 'complete' && c.state !== 'in-progress') return `${STATE_TEXT[c.state]}: tallet er ukendt, ikke 0 kr.`;
    return metric(id)?.unavailable?.(ctx) ?? 'Tallet kan ikke regnes for kvartalet.';
  };
  const cell = (c: QuarterCell, row: QuarterRow, id: QuarterMetric, isCurrent: boolean): HTMLElement => {
    const m = metric(id);
    const value = c.values[id];
    if (!m || value === null) return h('td', { 'data-label': HEAD[id], class: 'q-na' }, h('span', { title: unknownWhy(c, id) }, '–'), h('span', { class: 'hidden-text' }, ` ${unknownWhy(c, id)}`));
    const change = isCurrent ? row.changes[id] : null;
    return h('td', { 'data-label': HEAD[id], 'data-value': String(value) },
      h('span', { class: 'q-val' }, format(m, value)),
      change ? h('small', { class: `q-chg ${change.tone}`, title: 'Mod samme kvartal sidste år', 'aria-label': `Ændring mod samme kvartal sidste år: ${change.text}` }, change.pill) : null,
      id === 'sales' ? h('span', { class: 'q-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.max(2, Math.round((value / biggest) * 100))}%` })) : null);
  };
  const line = (c: QuarterCell, row: QuarterRow, isCurrent: boolean): HTMLElement => h('tr', { class: isCurrent ? 'q-now' : 'q-before', 'data-quarter': `${c.year}-Q${c.quarter}`, 'data-state': c.state },
    h('th', { scope: 'row' },
      h('button', { type: 'button', class: 'link q-pick', 'aria-label': `Brug Q${c.quarter} ${c.year} som periode (${stateNote(c)})`, onclick: () => pick(c) }, `Q${c.quarter} ${c.year}`),
      h('small', { class: `q-state ${c.state}` }, stateNote(c))),
    QUARTER_METRICS.map((id) => cell(c, row, id, isCurrent)));

  return h('section', { class: 'pd-q q-section', id: 'kvartaler', 'data-test': 'quarters', 'aria-labelledby': 'q-title' },
    h('div', { class: 'q-head' },
      h('div', {}, h('h2', { id: 'q-title' }, 'Kvartaler'),
        h('p', { class: 'muted' }, `Q1–Q4 ${year} mod ${year - 1}. Klik på et kvartal for at bruge det som periode på alle sider. Et kvartal uden data vises som –, ikke som 0.`)),
      h('div', { class: 'q-years', role: 'group', 'aria-label': 'Vælg år' },
        h('button', { type: 'button', class: 'vb-step', 'aria-label': 'Forrige år', disabled: year <= firstYear, onclick: () => step(-1) }, icon('prev')),
        h('output', { class: 'vb-year', 'aria-live': 'polite' }, `${year} mod ${year - 1}`),
        h('button', { type: 'button', class: 'vb-step', 'aria-label': 'Næste år', disabled: year >= lastYear, onclick: () => step(1) }, icon('next')))),
    h('p', { class: 'muted q-swipe' }, 'Stryg til siden for at se flere tal.'),
    h('div', { class: 'q-scroll', role: 'region', 'aria-label': 'Kvartalstabel, kan rulles vandret', tabindex: '0' },
      h('table', { class: 'q-table' },
        h('caption', { class: 'hidden-text' }, `Kvartalsoversigt ${year} og ${year - 1}: omsætning, resultat før skat, dækningsbidrag, margin, annoncer, ordrer og ROAS`),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Kvartal'), QUARTER_METRICS.map((id) => h('th', { scope: 'col' }, HEAD[id])))),
        h('tbody', {}, rows.flatMap((r) => [line(r.current, r, true), line(r.previous, r, false)])))),
    h('p', { class: 'muted q-foot' }, 'Beløb uden moms, i hele kroner. Margin er resultat før skat i procent af omsætningen. ROAS er Metas tilskrevne værdi pr. annoncekrone. Ændringen mod samme kvartal sidste år tæller lige mange dage, når kvartalet er igangværende.'));
}
