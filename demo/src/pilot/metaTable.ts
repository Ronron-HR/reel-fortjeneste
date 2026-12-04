/**
 * Kampagnetabellen på Annoncer (Q3): sortering, filtre, kolonnevalg og forklaringer. Tabellen tegnes for sig, så sortering og filtre
 * ikke tegner hele siden forfra. Kampagnetal er Metas egne (platformsattribution) og summeres aldrig til butikkens salg.
 * Kampagner, annoncesæt og annoncer står i ÉN tabel med foldbare rækker (samme komponent og layout som kanaltabellen på Overblik); hvert niveau
 * summerer til niveauet over. Annoncesæt og annoncer er opdigtede eksempeldata.
 */
import { formatKr } from '@reel/engine';
import {
  COLUMNS, STATUS_TEXT, cleanColumns, filterCampaigns, signedKr, sortCampaigns, statusOf,
  type AttributionRow, type CampaignFilter, type CampaignStatus, type ColumnId, type CampaignRow, type MetaCampaign, type CampaignSortDir,
} from '@reel/screens';
import { formatRatio } from '../app/format.ts';
import { select } from '../app/select.ts';
import { h, inputOf } from '../dom.ts';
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
  /** Kampagnerne med deres annoncesæt og annoncer (fra attributionstræet), slået op på kampagnens id. */
  tree: ReadonlyMap<string, AttributionRow>;
}

const opened = new Set<string>();
const BELOW = { campaign: 'annoncesæt', adset: 'annoncer' } as const;

/** Tallet for en kolonne på annoncesæt- og annonceniveau (ingen sammenligningsperiode findes dér). */
function childCell(column: ColumnId, row: AttributionRow, input: MetaTableInput): string {
  switch (column) {
    case 'spend': return row.spend === null ? '–' : formatKr(row.spend);
    case 'value': return row.claimed === null ? '–' : formatKr(row.claimed);
    case 'roas': return formatRatio(row.roas);
    case 'purchases': return row.orders === null ? '–' : String(row.orders);
    case 'cpa': return row.cpa === null ? '–' : formatKr(row.cpa);
    case 'share': return row.spend !== null && input.totalSpend > 0 ? `${((row.spend * 100) / input.totalSpend).toFixed(1).replace('.', ',')} %` : '–';
    case 'spendChange': case 'roasBefore': return '–';
  }
}

function childValue(column: ColumnId, row: AttributionRow, totalSpend: number): number | null {
  switch (column) {
    case 'spend': return row.spend;
    case 'value': return row.claimed;
    case 'roas': return row.roas;
    case 'purchases': return row.orders;
    case 'cpa': return row.cpa;
    case 'share': return row.spend !== null && totalSpend > 0 ? row.spend / totalSpend : null;
    case 'spendChange': case 'roasBefore': return null;
  }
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
          type: 'button', class: 'attr-sort cx-sort', 'data-test': `sort-${c.id}`, title: c.hint,
          onclick: () => { mine = { ...mine, column: c.id, dir: mine.column === c.id && mine.dir === 'desc' ? 'asc' : 'desc' }; draw(); refreshSorter(); document.querySelector<HTMLElement>(`[data-test="sort-${c.id}"]`)?.focus(); },
        }, c.label, h('span', { class: 'attr-arrow', 'aria-hidden': 'true' }, mine.column === c.id ? (mine.dir === 'asc' ? '▲' : '▼') : '')))));
    const parentOf = new Map<string, string>();
    const shownRow = (key: string): boolean => { const up = parentOf.get(key); return up === undefined || (opened.has(up) && shownRow(up)); };
    const sortKids = (kids: readonly AttributionRow[]) => [...kids].sort((x, y) => {
      const [p, q] = [childValue(mine.column, x, input.totalSpend), childValue(mine.column, y, input.totalSpend)];
      if (p === null || q === null) return p === q ? 0 : p === null ? 1 : -1;
      return (p - q) * (mine.dir === 'asc' ? 1 : -1);
    });
    const toggle = (key: string, label: string, level: 'campaign' | 'adset', kids: readonly AttributionRow[]) => h('button', {
      type: 'button', class: 'attr-toggle', 'aria-expanded': String(opened.has(key)), 'aria-controls': kids.map((k) => `meta-row-${k.key}`).join(' '), 'data-test': 'attr-toggle', 'data-level': level,
      'aria-label': `${opened.has(key) ? 'Skjul' : 'Vis'} ${BELOW[level]} for ${label}`,
      onclick: (event: Event) => {
        const next = !opened.has(key);
        if (next) opened.add(key); else opened.delete(key);
        const button = event.currentTarget;
        if (button instanceof HTMLElement) { button.setAttribute('aria-expanded', String(next)); button.setAttribute('aria-label', `${next ? 'Skjul' : 'Vis'} ${BELOW[level]} for ${label}`); }
        host.querySelectorAll<HTMLElement>('[data-parent]').forEach((n) => { n.hidden = !shownRow(n.dataset['key'] ?? ''); });
      },
    }, h('span', { class: 'attr-chevron', 'aria-hidden': 'true' }));
    const childLines = (row: AttributionRow, parent: string): HTMLElement[] => {
      parentOf.set(row.key, parent);
      const kids = row.level === 'ad' ? [] : sortKids(row.children);
      const level = row.level === 'adset' ? 'adset' : 'ad';
      return [h('tr', { id: `meta-row-${row.key}`, class: 'attr-row attr-child', 'data-key': row.key, 'data-parent': parent, 'data-level': level, hidden: !shownRow(row.key) },
        h('th', { scope: 'row', class: `attr-child-label attr-${level}` }, h('span', { class: 'attr-name' }, kids.length ? toggle(row.key, row.label, 'adset', kids) : null, h('span', {}, row.label))),
        ...cols.map((c) => h('td', { 'data-label': c.label, 'data-column': c.id, class: childCell(c.id, row, input) === '–' ? 'attr-muted' : '' }, childCell(c.id, row, input)))),
      ...kids.flatMap((k) => childLines(k, row.key))];
    };
    const lines = (row: CampaignRow): HTMLElement[] => {
      const node = input.tree.get(row.campaign.id);
      const kids = node ? sortKids(node.children) : [];
      return [h('tr', { id: `meta-row-${row.campaign.id}`, class: 'attr-row', 'data-campaign': row.campaign.id, 'data-key': row.campaign.id, 'data-level': 'campaign' },
        h('th', { scope: 'row' }, h('span', { class: 'attr-name' }, kids.length ? toggle(row.campaign.id, row.campaign.name, 'campaign', kids) : null, h('span', {}, row.campaign.name)), h('small', { class: 'attr-note' }, STATUS_TEXT[statusOf(row.campaign)])),
        ...cols.map((c) => h('td', { 'data-label': c.label, 'data-column': c.id }, ...cell(c.id, row, input)))),
      ...kids.flatMap((k) => childLines(k, row.campaign.id))];
    };
    const table = shown.length === 0
      ? h('p', { class: 'state', role: 'status', 'data-test': 'meta-table-empty' }, all.length === 0 ? 'Ingen kampagner i perioden.' : 'Ingen kampagner passer på filteret. Ryd søgningen eller vælg Alle.')
      : h('div', { class: 'q-scroll attr-scroll' }, h('table', { class: 'q-table attr-table attr-meta', 'data-test': 'meta-table' },
        h('caption', { class: 'hidden-text' }, `Meta-kampagner med annoncesæt og annoncer, sorteret efter ${COLUMNS.find((c) => c.id === mine.column)?.label ?? ''}`),
        h('thead', {}, head),
        h('tbody', {}, shown.flatMap(lines))));
    host.replaceChildren(table, h('p', { class: 'muted', 'data-test': 'meta-table-count' }, `${shown.length} af ${all.length} kampagner. Fold en kampagne ud til dens annoncesæt og annoncer.`));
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
      h('input', { type: 'search', name: 'soeg-kampagne', autocomplete: 'off', 'data-test': 'meta-search', value: mine.filter.query, oninput: (e: Event) => { mine = { ...mine, filter: { ...mine.filter, query: inputOf(e).value } }; draw(); } })),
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
          const on = inputOf(e).checked;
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
      tag('Kræver rigtig API', 'tag-planned'), ' Annoncesæt og annoncer er også opdigtede; forbruget er fordelt på dem, så hvert niveau summerer til kampagnen.'),
    filters, sorterHost, picker, host);
}
