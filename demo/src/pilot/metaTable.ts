/**
 * Kampagnetabellen på Annoncer (Q3): sortering, filtre, kolonnevalg og forklaringer. Tabellen tegnes for sig, så sortering og filtre
 * ikke tegner hele siden forfra. Kampagnetal er Metas egne (platformsattribution) og summeres aldrig til butikkens salg.
 * Annoncesæt og annoncer findes ikke i eksempeldata og vises derfor ikke; det står der, i stedet for at blive opfundet.
 */
import { formatKr } from '@reel/engine';
import {
  COLUMNS, STATUS_TEXT, cleanColumns, filterCampaigns, signedKr, sortCampaigns, statusOf,
  type CampaignFilter, type CampaignStatus, type ColumnId, type CampaignRow, type MetaCampaign, type CampaignSortDir,
} from '@reel/screens';
import { formatRatio } from '../app/format.ts';
import { select } from '../app/select.ts';
import { h } from '../dom.ts';
import { saved } from '../state.ts';
import { tag } from '../ui.ts';

const isColumns = (value: unknown): value is ColumnId[] => Array.isArray(value);
const chosen = saved<ColumnId[]>('meta-kolonner', cleanColumns(null), isColumns);

interface Mine { column: ColumnId; dir: CampaignSortDir; filter: CampaignFilter }
let mine: Mine = { column: 'spend', dir: 'desc', filter: { query: '', status: 'all', campaign: 'all' } };

const STATUS_OPTIONS: { value: CampaignStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'Alle' },
  ...(['spend', 'nospend', 'nopurchase'] as const).map((value) => ({ value, label: STATUS_TEXT[value] })),
];

export interface MetaTableInput {
  campaigns: readonly MetaCampaign[];
  before: readonly MetaCampaign[];
  nowName: string;
  beforeName: string;
  totalSpend: number;
}

/** Tallet i en celle for en kolonne. Ukendt vises som en streg, aldrig som 0. */
function cell(column: ColumnId, row: CampaignRow, input: MetaTableInput): (string | HTMLElement)[] {
  const { campaign: c, before } = row;
  switch (column) {
    case 'spend': return [formatKr(c.spend)];
    case 'value': return [formatKr(c.value)];
    case 'roas': return [formatRatio(c.roas), ...(before ? [h('small', {}, `${formatRatio(before.roas)} i ${input.beforeName}`)] : [])];
    case 'purchases': return [String(c.purchases)];
    case 'cpa': return [c.costPerPurchase === null ? '–' : formatKr(c.costPerPurchase)];
    case 'share': return [input.totalSpend > 0 ? `${((c.spend * 100) / input.totalSpend).toFixed(1).replace('.', ',')} %` : '–'];
    case 'spendChange': return [before ? signedKr(c.spend - before.spend) : '–'];
    case 'roasBefore': return [before ? formatRatio(before.roas) : '–'];
  }
}

export function campaignTable(input: MetaTableInput): HTMLElement {
  const host = h('div', { 'data-test': 'meta-table-host' });
  const bySpend = new Map(input.before.map((c) => [c.id, c]));
  const all: CampaignRow[] = input.campaigns.map((campaign) => ({ campaign, before: bySpend.get(campaign.id) ?? null }));
  const columns = () => COLUMNS.filter((c) => cleanColumns(chosen.read()).includes(c.id));

  const draw = () => {
    const shown = sortCampaigns(filterCampaigns(all, mine.filter), mine.column, mine.dir, input.totalSpend);
    const cols = columns();
    const head = h('tr', {},
      h('th', { scope: 'col' }, 'Kampagne'),
      ...cols.map((c) => h('th', { scope: 'col', 'aria-sort': mine.column === c.id ? (mine.dir === 'asc' ? 'ascending' : 'descending') : 'none', 'data-column': c.id },
        h('button', {
          type: 'button', class: 'cx-sort', 'data-test': `sort-${c.id}`, title: c.hint,
          onclick: () => { mine = { ...mine, column: c.id, dir: mine.column === c.id && mine.dir === 'desc' ? 'asc' : 'desc' }; draw(); refreshSorter(); document.querySelector<HTMLElement>(`[data-test="sort-${c.id}"]`)?.focus(); },
        }, c.label, mine.column === c.id ? h('span', { 'aria-hidden': 'true' }, mine.dir === 'asc' ? ' ▲' : ' ▼') : null))));
    const table = shown.length === 0
      ? h('p', { class: 'state', role: 'status', 'data-test': 'meta-table-empty' }, all.length === 0 ? 'Ingen kampagner i perioden.' : 'Ingen kampagner passer på filteret. Ryd søgningen eller vælg Alle.')
      : h('table', { class: 'pc-table cardable cx-table', 'data-test': 'meta-table' },
        h('caption', { class: 'hidden-text' }, `Meta-kampagner, sorteret efter ${COLUMNS.find((c) => c.id === mine.column)?.label ?? ''}`),
        h('thead', {}, head),
        h('tbody', {}, shown.map((row) => h('tr', { 'data-campaign': row.campaign.id },
          h('th', { scope: 'row' }, row.campaign.name, h('small', {}, STATUS_TEXT[statusOf(row.campaign)])),
          ...cols.map((c) => h('td', { 'data-label': c.label, 'data-column': c.id }, ...cell(c.id, row, input)))))));
    host.replaceChildren(table, h('p', { class: 'muted', 'data-test': 'meta-table-count' }, `${shown.length} af ${all.length} kampagner.`));
  };

  // På mobil er tabellens overskrifter skjult (kort i stedet), så sortering kan også vælges her.
  const sorter = () => h('div', { class: 'cx-field cx-sorter', 'data-test': 'meta-sorter' }, h('span', { class: 'cx-label' }, 'Sortér efter'),
    h('span', { class: 'cx-actions' },
      select({ label: 'Sortér efter', value: mine.column, test: 'meta-sort-select', options: columns().map((c) => ({ value: c.id, label: c.label })),
        onChange: (value) => { const found = columns().find((c) => c.id === value); if (found) mine = { ...mine, column: found.id }; draw(); refreshSorter(); } }),
      h('button', { type: 'button', class: 'button', 'data-test': 'meta-sort-dir', 'aria-label': mine.dir === 'asc' ? 'Stigende. Vend rækkefølgen' : 'Faldende. Vend rækkefølgen',
        onclick: () => { mine = { ...mine, dir: mine.dir === 'asc' ? 'desc' : 'asc' }; draw(); refreshSorter(); } }, mine.dir === 'asc' ? 'Stigende ▲' : 'Faldende ▼')));
  let sorterHost = sorter();
  function refreshSorter() { const next = sorter(); sorterHost.replaceWith(next); sorterHost = next; }

  const filters = h('div', { class: 'cx-filters', role: 'group', 'aria-label': 'Filtre for kampagner' },
    h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, 'Søg kampagne'),
      h('input', { type: 'search', name: 'soeg-kampagne', autocomplete: 'off', 'data-test': 'meta-search', value: mine.filter.query, oninput: (e: Event) => { mine = { ...mine, filter: { ...mine.filter, query: (e.target as HTMLInputElement).value } }; draw(); } })),
    h('div', { class: 'cx-field' }, h('span', { class: 'cx-label' }, 'Kampagne'),
      select({ label: 'Kampagne', value: mine.filter.campaign, test: 'meta-campaign-filter', options: [{ value: 'all', label: 'Alle kampagner' }, ...all.map((r) => ({ value: r.campaign.id, label: r.campaign.name }))],
        onChange: (value) => { mine = { ...mine, filter: { ...mine.filter, campaign: value } }; draw(); } })),
    h('div', { class: 'cx-field' }, h('span', { class: 'cx-label' }, 'Status i perioden'),
      select({ label: 'Status', value: mine.filter.status, test: 'meta-status-filter', options: STATUS_OPTIONS,
        onChange: (value) => { const found = STATUS_OPTIONS.find((o) => o.value === value); if (found) mine = { ...mine, filter: { ...mine.filter, status: found.value } }; draw(); } })));

  const picker = h('details', { class: 'pd-more', 'data-test': 'meta-columns' },
    h('summary', {}, 'Vælg kolonner'),
    h('fieldset', { class: 'cx-fieldset' },
      h('legend', {}, 'Kolonner i tabellen'),
      ...COLUMNS.map((c) => h('label', { class: 'cx-check' },
        h('input', { type: 'checkbox', name: `kolonne-${c.id}`, checked: columns().some((x) => x.id === c.id), onchange: (e: Event) => {
          const on = (e.target as HTMLInputElement).checked;
          const now = cleanColumns(chosen.read());
          chosen.write(cleanColumns(on ? [...now, c.id] : now.filter((x) => x !== c.id)));
          if (!columns().some((x) => x.id === mine.column)) mine = { ...mine, column: columns()[0]?.id ?? 'spend' };
          draw();
          refreshSorter();
        } }),
        h('span', {}, c.label, h('small', {}, ` ${c.hint}`)))),
      h('button', { type: 'button', class: 'link', 'data-test': 'meta-columns-reset', onclick: () => { chosen.write(cleanColumns(null)); picker.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((box, i) => { box.checked = COLUMNS[i]?.standard ?? false; }); draw(); } }, 'Standardkolonner')));

  draw();
  return h('div', { 'data-test': 'meta-campaign-block' },
    h('p', { class: 'cx-callout', 'data-test': 'meta-explain' }, h('strong', {}, 'ROAS er Metas eget tal (platformsattribution), ikke butikkens salg. '),
      'Meta tæller et køb med, hvis kunden har set eller klikket på en annonce inden for attributionsvinduet, også når Google eller andre kanaler tæller det samme køb. ',
      'Derfor kan kampagnernes tilskrevne omsætning ikke lægges sammen, og den må ikke lægges oven i butikkens salg. Butikkens facit er ordrerne.'),
    h('p', { class: 'muted', 'data-test': 'meta-source' }, tag('Eksempeldata', 'tag-demo'), ' Kilde: opdigtede Meta-tal og en opdigtet kobling mellem køb og kampagne. ',
      tag('Kræver rigtig API', 'tag-planned'), ' Annoncesæt og annoncer er også opdigtede og står under tabellen. Visninger, klik og CTR findes først, når Metas API er forbundet; de vises ikke.'),
    filters, sorterHost, picker, host);
}
