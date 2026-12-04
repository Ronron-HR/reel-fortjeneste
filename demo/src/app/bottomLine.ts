/**
 * Bundlinjen som ark: Resultat før skat som en opstilling med konkrete beløb. Hver post kan foldes ud og viser, om den
 * hviler på faktiske, estimerede eller manuelle tal, hvad der mangler, og hvor man kan se eller rette det. Beløbene
 * kommer fra statementOf (motorens totaler); her regnes intet. Resultatet er markeret "foreløbigt", når noget mangler.
 */
import { formatKr, type Dataset, type PeriodReport } from '@reel/engine';
import { BASIS_TEXT, statementOf, type Basis, type Statement, type StatementLine } from '@reel/screens';
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { definition } from './dictionary.ts';

const BASES: Basis[] = ['actual', 'estimated', 'manual', 'missing'];

/** "−7.213,00 kr." for fradrag og "21.662,00 kr." for omsætning; oplysningslinjer har ingen beløb. */
export const lineAmount = (line: StatementLine): string => (line.memo ? '' : `${line.ore < 0 ? '−' : ''}${formatKr(Math.abs(line.ore))}`);

/** Grundlaget som tekst: "Faktisk 12 · Estimeret 3". Tom, når linjen ikke har tal bag sig. */
export function basisText(line: StatementLine): string {
  return BASES.filter((b) => line.basis[b] > 0).map((b) => `${BASIS_TEXT[b]} ${line.basis[b].toLocaleString('da-DK')}`).join(' · ');
}

function lineRow(line: StatementLine, close: () => void): HTMLElement {
  const basis = basisText(line);
  const flag = line.missing.length > 0 || line.basis.missing > 0;
  return h('li', { class: `st-row${line.memo ? ' memo' : ''}${line.key === 'sales' ? ' start' : ''}`, 'data-line': line.key },
    h('details', { class: 'st-line' },
      h('summary', {},
        h('span', { class: 'st-label' }, line.key === 'sales' ? '' : line.memo ? '' : '− ', line.label, flag ? h('span', { class: 'tag tag-missing' }, 'Mangler') : null),
        h('span', { class: 'st-amount amount' }, lineAmount(line)),
        h('span', { class: 'hidden-text' }, ' Vis detaljer')),
      h('div', { class: 'st-detail' },
        h('p', {}, line.about),
        basis ? h('p', { class: 'st-basis' }, h('strong', {}, 'Kilde: '), basis, h('small', { class: 'muted' }, ' (antal beløb bag posten)')) : null,
        line.missing.length ? h('ul', { class: 'st-missing' }, line.missing.map((m) => h('li', {}, m))) : null,
        h('p', { class: 'st-links' }, line.links.map((l) => h('a', { class: 'more-link', href: l.href, onclick: close }, l.text))))));
}

export function showBottomLine(report: PeriodReport, data: Pick<Dataset, 'adSpend' | 'fixedCosts'>, period: string): HTMLDialogElement {
  const statement: Statement = statementOf(report, data);
  document.querySelector<HTMLDialogElement>('dialog.explain-dialog')?.close();
  const dialog = h('dialog', { class: 'sheet explain-dialog st-sheet', 'aria-labelledby': 'st-title', 'data-test': 'bottom-line' });
  const close = () => dialog.close();
  const def = definition('profit');
  dialog.append(
    h('div', { class: 'sheet-head' },
      h('h2', { id: 'st-title' }, def.name, statement.preliminary ? h('span', { class: 'tag tag-planned st-prelim', 'data-test': 'prelim' }, 'Foreløbigt') : null),
      h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Luk', onclick: close }, icon('close'))),
    h('p', { class: 'muted' }, period),
    h('p', {}, def.meaning),
    ...(statement.preliminary ? [h('p', { class: 'st-warning', role: 'status' }, `Foreløbigt: ${statement.reasons.join(' ')}`)] : []),
    h('ol', { class: 'st-list', 'aria-label': 'Opstilling af Resultat før skat' }, statement.lines.map((l) => lineRow(l, close))),
    h('p', { class: 'st-total' }, h('span', {}, `${def.name}${statement.preliminary ? ' (foreløbigt)' : ''}`), h('strong', { class: 'amount', 'data-ore': String(statement.result), 'data-test': 'statement-result' }, formatKr(statement.result))),
    h('p', { class: 'muted' }, 'Tryk på en post for at se kilden, hvad der mangler, og hvor du kan rette det. Alle beløb er ekskl. moms. Skat er ikke trukket fra, og tallet er ikke penge på kontoen.'));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  const leave = () => close();
  window.addEventListener('hashchange', leave);
  dialog.addEventListener('close', () => { window.removeEventListener('hashchange', leave); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
