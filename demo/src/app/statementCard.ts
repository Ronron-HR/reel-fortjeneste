/**
 * Bundlinjen på Overblik: Resultat før skat som en synlig opstilling (omsætning minus hver omkostning, én gang, til resultatet),
 * med hver posts andel af omsætningen. Beløbene kommer fra statementOf (motorens totaler); her regnes intet nyt. Resultatet står
 * fremtrædende nederst og er markeret foreløbigt, når en omkostning mangler. Detaljer med kilder åbner i det eksisterende ark.
 */
import { formatKr } from '@reel/engine';
import { statementOf, type Statement, type StatementLine } from '@reel/screens';
import { h } from '../dom.ts';
import { tag } from '../ui.ts';
import type { Resolved } from '../pilot/shared.ts';
import { short } from '../pilot/shared.ts';

/** Posterne i opstillingen med dækningsbidraget (før faste udgifter) som mellemtotal. Oplysningslinjer (returer) er ikke fradrag og vises ikke her. */
export interface StatementRow { kind: 'sales' | 'cost' | 'subtotal' | 'result'; label: string; ore: number; key?: string }

export function statementRows(statement: Statement): StatementRow[] {
  const rows: StatementRow[] = [];
  const fixed = statement.lines.find((l) => l.key === 'fixed');
  for (const line of statement.lines) {
    if (line.memo) continue;
    if (line.key === 'fixed') {
      rows.push({ kind: 'subtotal', label: 'Dækningsbidrag', ore: statement.result - line.ore });
    }
    rows.push({ kind: line.key === 'sales' ? 'sales' : 'cost', label: line.label, ore: line.ore, key: line.key });
  }
  if (!fixed) rows.push({ kind: 'subtotal', label: 'Dækningsbidrag', ore: statement.result });
  rows.push({ kind: 'result', label: 'Resultat før skat', ore: statement.result });
  return rows;
}

const share = (ore: number, sales: number): string => (sales > 0 ? `${(Math.abs(ore) / sales * 100).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %` : '');
const signed = (ore: number): string => `${ore < 0 ? '−' : ''}${formatKr(Math.abs(ore))}`;

export function statementCard(options: { r: Resolved; open: () => void }): HTMLElement | null {
  const found = options.r.a?.found;
  if (!found) return null;
  const found_range = options.r.a!.range;
  const statement = statementOf(found.report, found.data);
  const rows = statementRows(statement);
  const sales = rows.find((x) => x.kind === 'sales')?.ore ?? 0;
  const flagged = (key: string | undefined): StatementLine | undefined => statement.lines.find((l) => l.key === key && (l.missing.length > 0 || l.basis.missing > 0));
  return h('section', { class: 'card sc', 'aria-labelledby': 'k-stmt', 'data-test': 'statement-card' },
    h('div', { class: 'sc-head' },
      h('h2', { id: 'k-stmt' }, 'Resultat før skat'),
      statement.preliminary ? tag('Foreløbigt', 'tag-planned') : null,
      h('span', { class: 'ch-spacer' }),
      h('span', { class: 'muted sc-period' }, `${options.r.names[0]} (${short(found_range)})`)),
    h('table', { class: 'sc-table' },
      h('caption', { class: 'hidden-text' }, 'Opstilling af Resultat før skat: hver omkostning trækkes fra én gang'),
      h('tbody', {}, rows.map((row) => h('tr', { class: `sc-row sc-${row.kind}`, 'data-line': row.key ?? row.kind },
        h('th', { scope: 'row' }, row.kind === 'cost' ? '− ' : '', row.label, flagged(row.key) ? h('span', { class: 'tag tag-missing' }, 'Mangler') : null),
        h('td', { class: 'sc-share' }, row.kind === 'cost' ? share(row.ore, sales) : row.kind === 'sales' ? '' : share(row.ore, sales)),
        h('td', { class: 'sc-amount amount', ...(row.kind === 'result' ? { 'data-ore': String(row.ore), 'data-test': 'statement-inline-result' } : {}) }, signed(row.ore)))))),
    h('p', { class: 'muted sc-foot' }, 'Alle beløb ekskl. moms. Faste udgifter er ikke fordelt på kanaler. Skat er ikke trukket fra.',
      ' ', h('button', { type: 'button', class: 'link', 'data-test': 'open-statement-sheet', onclick: options.open }, 'Se kilder og detaljer')));
}
