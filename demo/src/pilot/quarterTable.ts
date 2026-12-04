/**
 * Kvartalsoverblikket på Økonomi: Q1-Q4 for to år, side om side, med tal fra motoren (quarters.ts). Et klik på et kvartal
 * gør det til den globale periode, så alle sider følger. Kvartaler uden data eller uden tal vises som "–" med en grund,
 * aldrig som 0.
 */
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { dropPeriodFromAddress, setView } from '../app/view.ts';
import { definition } from '../app/dictionary.ts';
import { format, metric, type Ctx } from '../app/metrics.ts';
import type { PeriodContext } from '../app/period.ts';
import { select } from '../app/select.ts';
import { QUARTER_METRICS, quarterRows, STATE_TEXT, type QuarterCell, type QuarterMetric, type QuarterRow } from '../app/quarters.ts';

const HEAD: Record<QuarterMetric, string> = {
  sales: definition('sales').name, profit: definition('profit').name, contribution: definition('contribution').name, margin: definition('margin').name,
  ads: definition('ads').name, orders: definition('orders').name, roas: definition('roas').name,
};
let shownYear: number | null = null;
/** Nøgletallet i den kompakte sammenligning af samme kvartal på tværs af år. */
let compareMetric: QuarterMetric = 'sales';

export function quarterSection(ctx: Ctx, period: PeriodContext, redraw: () => void): HTMLElement {
  const sameQuarter = (rows: QuarterRow[], year: number): HTMLElement => sameQuarterTable(ctx, rows, year, redraw);
  const lastYear = Number(period.today.slice(0, 4));
  const firstYear = Number(period.dataFrom.slice(0, 4));
  const year = Math.min(lastYear, Math.max(firstYear, shownYear ?? lastYear));
  const rows = quarterRows(ctx, period, year);
  const cells = rows.flatMap((r) => [r.current, r.previous]);
  const biggest = Math.max(1, ...cells.map((c) => c.values.sales ?? 0));

  /** Går videre til en side med kvartalet som periode (sammenlignet med samme kvartal sidste år). Omkostninger følger ikke perioden. */
  const GO: { href: string; text: string; title: string }[] = [
    { href: '#/produkter', text: 'Produkter', title: 'Produkter i kvartalet' },
    { href: '#/ordrer', text: 'Ordrer', title: 'Ordrer i kvartalet' },
    { href: '#/meta', text: 'Annoncer', title: 'Annoncer i kvartalet' },
    { href: '#/omkostninger', text: 'Omkostninger', title: 'Omkostninger gælder alle perioder og følger ikke kvartalet' },
  ];
  const setQuarter = (cell: QuarterCell) => {
    dropPeriodFromAddress();
    setView((v) => { v.period = 'kvartal'; v.year = cell.year; v.quarter = cell.quarter; v.compare = 'samme-kvartal'; });
  };
  const goLinks = (c: QuarterCell): HTMLElement | null => c.state === 'not-started' ? null
    : h('span', { class: 'q-go', role: 'group', 'aria-label': `Gå videre med Q${c.quarter} ${c.year}` },
      GO.map((g) => h('a', { class: 'q-go-link', href: g.href, title: g.title, 'data-go': g.href.slice(2), onclick: () => setQuarter(c) }, g.text)));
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
      h('small', { class: `q-state ${c.state}` }, stateNote(c)),
      goLinks(c)),
    QUARTER_METRICS.map((id) => cell(c, row, id, isCurrent)));

  return h('section', { class: 'pd-q q-section', id: 'kvartaler', 'data-test': 'quarters', 'aria-labelledby': 'q-title' },
    h('div', { class: 'q-head' },
      h('div', {}, h('h2', { id: 'q-title' }, 'Kvartaler'),
        h('p', { class: 'muted' }, `Q1–Q4 ${year} mod ${year - 1}. Klik på et kvartal for at bruge det som periode på alle sider. Et kvartal uden data vises som –, ikke som 0.`)),
      h('div', { class: 'q-years', role: 'group', 'aria-label': 'Vælg år' },
        h('button', { type: 'button', class: 'vb-step', 'aria-label': 'Forrige år', disabled: year <= firstYear, onclick: () => step(-1) }, icon('prev')),
        h('output', { class: 'vb-year', 'aria-live': 'polite' }, `${year} mod ${year - 1}`),
        h('button', { type: 'button', class: 'vb-step', 'aria-label': 'Næste år', disabled: year >= lastYear, onclick: () => step(1) }, icon('next')))),
    sameQuarter(rows, year),
    h('details', { class: 'q-all', open: !window.matchMedia('(max-width: 640px)').matches }, h('summary', {}, 'Alle tal pr. kvartal (alle nøgletal)'),
    h('p', { class: 'muted q-swipe' }, 'Stryg til siden for at se flere tal.'),
    h('div', { class: 'q-scroll', role: 'region', 'aria-label': 'Kvartalstabel, kan rulles vandret', tabindex: '0' },
      h('table', { class: 'q-table' },
        h('caption', { class: 'hidden-text' }, `Kvartalsoversigt ${year} og ${year - 1}: omsætning, resultat før skat, dækningsbidrag, margin, annoncer, ordrer og ROAS`),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Kvartal'), QUARTER_METRICS.map((id) => h('th', { scope: 'col' }, HEAD[id])))),
        h('tbody', {}, rows.flatMap((r) => [line(r.current, r, true), line(r.previous, r, false)]))))),
    h('p', { class: 'muted q-foot' }, `Beløb uden moms, i hele kroner. ${definition('margin').name}: ${definition('margin').meaning} ${definition('roas').name}: ${definition('roas').short} Ændringen mod samme kvartal sidste år tæller lige mange dage, når kvartalet er igangværende. Produkter, Ordrer og Annoncer åbnes med kvartalet som periode; Omkostninger gælder alle ordrer og følger ikke perioden.`));
}

/**
 * Samme kvartal side om side på tværs af to år: Q1 2026 mod Q1 2025 osv. for ét nøgletal ad gangen. Fire rækker og tre tal
 * passer på en mobil. Et kvartal uden data er "–" med en grund, aldrig 0; ændringen for et igangværende kvartal er over lige så mange dage.
 */
function sameQuarterTable(ctx: Ctx, rows: QuarterRow[], year: number, redraw: () => void): HTMLElement {
  const m = metric(compareMetric);
  const name = HEAD[compareMetric];
  const value = (c: QuarterCell, aligned: number | null = null): HTMLElement => {
    const v = c.values[compareMetric];
    if (!m || v === null) {
      const why = c.state !== 'complete' && c.state !== 'in-progress' ? `${STATE_TEXT[c.state]}: tallet er ukendt, ikke 0.` : (m?.unavailable?.(ctx) ?? 'Tallet kan ikke regnes.');
      return h('td', { class: 'q-na', 'data-label': String(c.year) }, h('span', { title: why }, '–'), h('span', { class: 'hidden-text' }, ` ${why}`));
    }
    // Et igangværende kvartal sammenlignes med de samme dage sidste år: de dages tal er hovedværdien, så rækken ikke modsiger sig selv.
    if (aligned !== null && aligned !== v) {
      return h('td', { 'data-label': String(c.year), 'data-value': String(aligned), 'data-full': String(v) },
        h('span', { 'data-test': 'same-days' }, format(m, aligned)),
        h('small', { class: 'q-full', 'data-test': 'full-quarter' }, `hele kvartalet ${format(m, v)}`));
    }
    return h('td', { 'data-label': String(c.year), 'data-value': String(v) }, format(m, v));
  };
  const change = (row: QuarterRow): HTMLElement => {
    const c = row.changes[compareMetric];
    const aligned = row.current.state === 'in-progress';
    return c ? h('td', { class: `q-sq-chg ${c.tone}`, 'data-label': 'Ændring', title: aligned ? 'Over lige så mange dage som det igangværende kvartal' : 'Mod samme kvartal året før' },
      c.pill, aligned ? h('small', {}, 'lige mange dage') : null) : h('td', { class: 'q-na', 'data-label': 'Ændring' }, h('span', { title: 'Ændringen kan ikke regnes, fordi et af kvartalerne mangler tal.' }, '–'));
  };
  return h('div', { class: 'q-same', 'data-test': 'quarter-compare' },
    h('div', { class: 'q-same-head' },
      h('h3', {}, 'Samme kvartal, to år'),
      select({ label: 'Nøgletal i kvartalssammenligningen', value: compareMetric, className: 'kc-pick q-same-pick', test: 'quarter-compare-metric',
        options: QUARTER_METRICS.map((id) => ({ value: id, label: HEAD[id] })), onChange: (v) => { compareMetric = v as QuarterMetric; redraw(); } })),
    h('table', { class: 'q-same-table' },
      h('caption', { class: 'hidden-text' }, `${name}: Q1 til Q4 ${year} mod ${year - 1}`),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Kvartal'), h('th', { scope: 'col' }, String(year)), h('th', { scope: 'col' }, String(year - 1)), h('th', { scope: 'col' }, 'Ændring'))),
      h('tbody', {}, rows.map((row) => h('tr', { 'data-quarter': `Q${row.current.quarter}` },
        h('th', { scope: 'row' }, `Q${row.current.quarter}`), value(row.current), value(row.previous, row.current.state === 'in-progress' ? row.alignedValues[compareMetric] : null), change(row))))));
}
