/** Det, der ligger nederst på overblikket: eksport, regnestykket med kilder og sammenligning af perioder. */
import { formatKr, formatTenths, type PeriodReport, type Range } from '@reel/engine';
import {
  compareRange, hasData, metrics, ordersCsv, productsCsv, statementCsv, statementRows, type CompareKind,
} from '../advanced.ts';
import { h } from '../dom.ts';
import { change, kpis } from '../model.ts';
import { dataTable, folded, keepInAddress, money, rangeText, type Context } from '../ui.ts';
import { exportTool, krText, sourceTag, toolRow } from './tools.ts';

export const overviewExport = (report: PeriodReport): HTMLElement => toolRow('overblik', [exportTool([
  ['Regnestykket (CSV)', 'regnestykke', () => statementCsv(report)],
  ['Ordrer (CSV)', 'ordrer', () => ordersCsv(report.orders)],
  ['Produkter (CSV)', 'produkter', () => productsCsv(report)],
], report)]);

export const sourcedStatement = (report: PeriodReport, open: boolean): HTMLElement =>
  folded('more', 'Regnestykket med kilder', open, () => dataTable('sources', ['Post', 'Beløb', 'Kilde'],
    statementRows(report).map(([label, ore, source]) => ({ head: label, cells: [money(ore), sourceTag(source)] }))));

const ratio = (hundredths: number | null) => (hundredths === null ? '–' : formatKr(hundredths).replace(' kr.', ''));

/** Valgt periode mod forrige, en valgfri eller samme periode sidste år. Valget ligger i adressen. */
export const comparison = (context: Context, report: PeriodReport): HTMLElement =>
  folded('more', 'Sammenlign perioder', context.query.has('sml'), () => comparisonTable(context, report));

function comparisonTable(context: Context, report: PeriodReport): HTMLElement {
  const { query } = context;
  const holder = h('div', { class: 'card compare', 'data-test': 'compare' });
  const draw = () => {
    const kind = (['forrige', 'valg', 'sidsteaar'] as const).find((k) => k === query.get('sml')) ?? 'forrige';
    const custom: Range = { from: query.get('sfra') ?? '2026-09-24', to: query.get('stil') ?? '2026-10-23' };
    const other = compareRange(kind, report, custom);
    const covered = other !== null && hasData(other);
    const before = covered ? context.report(other) : null;
    const keep = (values: Record<string, string>) => { keepInAddress('/noegletal', query, values); draw(); };
    const select = h('select', { 'aria-label': 'Sammenlign med', onchange: () => keep({ sml: (select.value as CompareKind) === 'forrige' ? '' : select.value }) },
      ([['forrige', 'Forrige periode'], ['valg', 'Valgfri periode'], ['sidsteaar', 'Samme periode sidste år']] as const)
        .map(([value, label]) => h('option', { value, selected: value === kind }, label)));
    const date = (name: 'sfra' | 'stil', label: string, value: string) => {
      const input = h('input', { type: 'date', value, onchange: () => keep({ [name]: input.value }) });
      return h('label', {}, label, input);
    };
    const rows: [string, (r: PeriodReport) => number | null, (v: number | null) => string, boolean][] = [
      ['Salg uden moms', (r) => r.totals.net, krText, true],
      ['Reel fortjeneste', (r) => kpis(r).profit, krText, true],
      ['Profitmargin', (r) => kpis(r).margin, formatTenths, false],
      ['Ordrer', (r) => metrics(r).orders, String, true],
      ['Gennemsnitlig ordre', (r) => metrics(r).orderValue, krText, true],
      ['Annoncer', (r) => r.adsTotal, krText, true],
      ['Salg pr. annoncekrone (MER)', (r) => metrics(r).ads.mer, ratio, true],
      ['Efter varekøb (CM1)', (r) => metrics(r).cm1, krText, true],
      ['Efter fragt, gebyrer og pakning (CM2)', (r) => metrics(r).cm2, krText, true],
      ['Efter annoncer (CM3)', (r) => metrics(r).cm3, krText, true],
    ];
    holder.replaceChildren(
      h('div', { class: 'toolbar' }, select, kind === 'valg' && [date('sfra', 'Fra', custom.from), date('stil', 'Til', custom.to)]),
      h('p', { class: 'muted' }, other === null ? 'Ugyldig periode.' : `${rangeText(report)} mod ${rangeText(other)}.`,
        other !== null && !covered && ' Demoen har kun data fra 24. sep. til 22. nov. 2026.'),
      dataTable('comparison', ['Tal', 'Valgt', 'Sammenlignet', 'Ændring'],
        rows.map(([label, value, show, relative]) => {
          const now = value(report);
          const then = before ? value(before) : null;
          const difference = now === null || then === null ? null : relative ? change(now, then) : now - then;
          return {
            head: label,
            cells: [show(now), before ? show(then) : 'Ingen data',
              difference === null ? '–' : `${difference > 0 ? '+' : ''}${formatTenths(difference).replace(' %', relative ? ' %' : ' pp')}`],
          };
        })));
  };
  draw();
  return holder;
}
