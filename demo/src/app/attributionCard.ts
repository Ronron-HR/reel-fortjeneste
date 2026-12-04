/**
 * Omsætning og ROAS pr. kanal, direkte på Overblik. Følger den globale periode og sammenligning (Q1-Q4 inkl.).
 * Tal og regler står i packages/screens/src/attribution.ts; her tegnes kun tabellen: sortérbare kolonner, rækker der folder
 * kampagnerne ud, "ikke relevant" i stedet for 0, og en tydelig skelnen mellem Shopify-omsætning og platformens egen
 * tilskrivning. Kanalerne kommer fra datakilden (source.ts), så rigtige API-data kan skiftes ind uden at tabellen ændres.
 */
import { attributionTable, sortRows, type AttributionRow, type SortKey } from '@reel/screens';
import { h, type Child } from '../dom.ts';
import { tag } from '../ui.ts';
import type { Resolved } from '../pilot/shared.ts';
import { emailConnected } from '../emailState.ts';
import { source } from '../source.ts';
import { definition } from './dictionary.ts';
import { wholeKr } from './metrics.ts';

let sortKey: SortKey | null = null;
let direction: 'asc' | 'desc' = 'desc';
const opened = new Set<string>();

const COLUMNS: { key: SortKey; text: string; title: string }[] = [
  { key: 'spend', text: 'Forbrug', title: 'Det, der er brugt på annoncer i kanalen.' },
  { key: 'claimed', text: 'Tilskrevet omsætning (platform, inkl. moms)', title: 'Platformens egen påstand: værdi inkl. moms uden refusioner. Er ikke Shopify-omsætning og summeres aldrig.' },
  { key: 'shopify', text: 'Shopify-omsætning', title: 'Omsætning uden moms for de Shopify-ordrer, der hører til kanalen. Rækkerne summerer til Shopify i alt.' },
  { key: 'orders', text: 'Ordrer', title: 'Ordrer med salg i perioden.' },
  { key: 'roas', text: 'ROAS (platform)', title: 'Tilskrevet omsætning inkl. moms ÷ forbrug ekskl. moms: platformens egen ROAS. Blended ROAS (MER) står i en egen række nederst og er regnet uden moms.' },
  { key: 'cpa', text: 'CPA', title: 'Forbrug pr. ordre. Kun for betalte kanaler med forbrug og ordrer.' },
];

const ratioText = (n: number) => (n / 100).toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const countText = (n: number) => n.toLocaleString('da-DK');

/** Procentændring mod sammenligningen med samme præcision som nøgletalskortene (én decimal); null når den ikke kan regnes (ukendt eller 0 før). 0 kun ved præcis ingen ændring. */
export function deltaPct(now: number | null, before: number | null): number | null {
  if (now === null || before === null || before === 0) return null;
  return ((now - before) / Math.abs(before)) * 100;
}
const pctText = (p: number) => (p === 0 ? 'uændret' : `${p > 0 ? '+' : '−'}${Math.abs(p).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %`);

export function attributionCard(options: { r: Resolved; metaConnected: boolean; redraw: () => void }): HTMLElement {
  const { r, metaConnected, redraw } = options;
  const src = source();
  const now = r.a?.found;
  const before = r.b?.found;
  const section = h('section', { class: 'card attr', 'aria-labelledby': 'k-attr', 'data-test': 'attribution' });
  const head = h('div', { class: 'attr-head' },
    h('h2', { id: 'k-attr' }, 'Omsætning og ROAS pr. kanal'),
    src.synthetic ? tag(src.label, 'tag-demo') : null);
  if (!now) {
    section.append(head, h('p', { class: 'state' }, r.cmp.note ?? 'Der er ingen data for perioden.'));
    return section;
  }
  const channels = src.channels({ metaConnected, emailConnected: emailConnected() });
  const table = attributionTable(now.report, now.data.adSpend, r.w.attribution, channels);
  const prior = before ? attributionTable(before.report, before.data.adSpend, r.w.attribution, channels) : null;
  // Nøglerne er entydige på tværs af niveauer (kanal, kampagne, annoncesæt, annonce), så sammenligningen slås op direkte.
  const before_ = new Map<string, AttributionRow>();
  const collect = (row: AttributionRow) => { before_.set(row.key, row); row.children.forEach(collect); };
  if (prior) { [...prior.rows, prior.total].forEach(collect); }
  const priorRow = (row: AttributionRow): AttributionRow | null => before_.get(row.key) ?? null;
  /** Hvem hører til hvem, så en lukket kanal også skjuler dens annoncesæt og annoncer. */
  const parentOf = new Map<string, string>();

  const order = (rows: AttributionRow[]) => (sortKey ? sortRows(rows, sortKey, direction) : rows);
  const delta = (now: number | null, was: number | null, good: boolean) => {
    const p = deltaPct(now, was);
    return p === null ? null : h('small', { class: `attr-delta${good && p !== 0 ? (p > 0 ? ' gain' : ' loss') : ''}`, title: `Mod ${r.names[1]}` }, pctText(p));
  };
  const cell = (text: string | null, extra: Child | null = null, title?: string, muted = false) =>
    h('td', { class: muted || text === null ? 'attr-muted' : '', title }, text ?? '–', extra);
  const roasCell = (row: AttributionRow, was: AttributionRow | null) => {
    if (row.status === 'total') return cell(null, null, 'Blended ROAS (MER) står i rækken nedenfor, fordi den er regnet uden moms og ikke kan sammenlignes direkte med kanalernes ROAS.');
    if (row.roas !== null) return cell(ratioText(row.roas), delta(row.roas, was?.roas ?? null, true), undefined);
    if (row.roasNote === 'ikke-relevant') return cell('Ikke relevant', null, 'Kanalen har intet annonceforbrug, så ROAS er ikke relevant. Omsætningen vises alligevel.', true);
    return cell(null, null, row.roasNote === 'intet-forbrug' ? 'Intet forbrug i perioden, så ROAS er ukendt.' : 'Kanalen er ikke forbundet.');
  };

  const below: Record<AttributionRow['level'], string> = { channel: 'kampagner', campaign: 'annoncesæt', adset: 'annoncer', ad: '' };
  const visible = (key: string, parent: AttributionRow): boolean => { let up: string | undefined = parent.key; while (up !== undefined) { if (!opened.has(up)) return false; up = parentOf.get(up); } return key !== ''; };
  const line = (row: AttributionRow, parent?: AttributionRow): HTMLElement[] => {
    const was = priorRow(row);
    if (parent) parentOf.set(row.key, parent.key);
    const kids = order(row.children);
    const isOpen = opened.has(row.key);
    const toggle = kids.length > 0
      ? h('button', {
        type: 'button', class: 'attr-toggle', 'aria-expanded': String(isOpen), 'aria-controls': kids.map((k) => `attr-row-${k.key}`).join(' '), 'data-test': 'attr-toggle',
        'aria-label': `${isOpen ? 'Skjul' : 'Vis'} ${below[row.level]} for ${row.label}`, 'data-level': row.level,
        onclick: (event: Event) => {
          const next = !opened.has(row.key);
          if (next) opened.add(row.key); else opened.delete(row.key);
          const button = event.currentTarget as HTMLElement;
          button.setAttribute('aria-expanded', String(next));
          button.setAttribute('aria-label', `${next ? 'Skjul' : 'Vis'} ${below[row.level]} for ${row.label}`);
          // En række vises kun, når alle forfædre er åbne.
          const shown = (key: string): boolean => { const up = parentOf.get(key); return up === undefined || (opened.has(up) && shown(up)); };
          section.querySelectorAll<HTMLElement>('[data-parent]').forEach((n) => { n.hidden = !shown(n.dataset['key'] ?? ''); });
        },
      }, h('span', { class: 'attr-chevron', 'aria-hidden': 'true' }))
      : null;
    const status = row.status === 'not-connected' ? tag('Ikke forbundet', 'tag-planned') : null;
    const label = h('th', { scope: 'row', class: parent ? `attr-child-label attr-${row.level}` : '' },
      h('span', { class: 'attr-name' }, toggle, h('span', {}, row.label), status),
      row.note && row.status !== 'total' && (row.status !== 'data' || row.kind === 'owned' || row.key === 'Google') ? h('small', { class: 'attr-note' }, row.note, row.key === 'Meta' && row.status === 'not-connected' ? [' ', h('a', { href: '#/meta' }, 'Forbind Meta')] : null) : null);
    const total = row.status === 'total';
    const main = h('tr', { id: `attr-row-${row.key}`, class: `attr-row${total ? ' attr-total' : ''}${parent ? ' attr-child' : ''}`, 'data-key': row.key, 'data-level': row.level, ...(parent ? { 'data-parent': parent.key, hidden: !visible(row.key, parent) } : {}) },
      label,
      cell(row.spend === null ? null : wholeKr(row.spend), delta(row.spend, was?.spend ?? null, false)),
      total ? cell(null, null, 'Platformenes tilskrevne omsætning summeres aldrig; den er ikke Shopify-omsætning og kan overlappe.') : cell(row.claimed === null ? null : wholeKr(row.claimed), delta(row.claimed, was?.claimed ?? null, true)),
      cell(row.shopify === null ? null : wholeKr(row.shopify), delta(row.shopify, was?.shopify ?? null, true)),
      cell(row.orders === null ? null : countText(row.orders), delta(row.orders, was?.orders ?? null, true)),
      roasCell(row, was),
      cell(row.cpa === null ? null : wholeKr(row.cpa), null, row.cpa === null ? 'Forbrug pr. ordre kan ikke regnes uden forbrug og ordrer.' : undefined));
    main.querySelectorAll('td').forEach((td, i) => td.setAttribute('data-label', COLUMNS[i]?.text ?? ''));
    return [main, ...kids.flatMap((k) => line(k, row))];
  };

  /** Blended ROAS (MER) står for sig: Shopify-omsætning uden moms ÷ alle annoncer, ikke samme grundlag som kanalernes ROAS. */
  const merRow = (): HTMLElement => {
    const was = priorRow(table.total);
    const t = table.total;
    const void_ = (label: string) => h('td', { class: 'attr-void', 'data-label': label, 'aria-hidden': 'true' });
    return h('tr', { class: 'attr-row attr-mer', 'data-key': 'mer', 'data-test': 'attr-mer' },
      h('th', { scope: 'row' }, h('span', { class: 'attr-name' }, h('span', {}, 'Blended ROAS (MER), ekskl. moms'))),
      ...COLUMNS.map((c) => c.key !== 'roas' ? void_(c.text)
        : h('td', { 'data-label': 'Blended ROAS (MER)', class: t.roas === null ? 'attr-muted' : '', title: `MER: ${definition('mer').short}` },
          t.roas === null ? '–' : ratioText(t.roas), t.roas === null ? null : delta(t.roas, was?.roas ?? null, true))));
  };

  const sortable = (c: (typeof COLUMNS)[number]) => {
    const active = sortKey === c.key;
    return h('th', { scope: 'col', 'aria-sort': active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none', title: c.title },
      h('button', {
        type: 'button', class: 'attr-sort', 'data-sort': c.key,
        onclick: () => { if (sortKey === c.key) direction = direction === 'desc' ? 'asc' : 'desc'; else { sortKey = c.key; direction = 'desc'; } redraw(); },
      }, c.text, h('span', { class: 'attr-arrow', 'aria-hidden': 'true' }, active ? (direction === 'asc' ? '▲' : '▼') : '')));
  };

  section.append(head,
    h('p', { class: 'muted attr-lead' }, 'Shopify-omsætning er butikkens egne ordrer og er den, der tæller. Tilskrevet omsætning er platformens egen påstand og lægges aldrig sammen.',
      r.names[1] && prior ? ` Små tal viser ændring mod ${r.names[1]}.` : ''),
    h('div', { class: 'q-scroll attr-scroll' },
      h('table', { class: 'q-table attr-table' },
        h('caption', { class: 'hidden-text' }, 'Omsætning og ROAS pr. kanal'),
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col', 'aria-sort': sortKey === 'label' ? (direction === 'asc' ? 'ascending' : 'descending') : 'none' },
            h('button', { type: 'button', class: 'attr-sort', 'data-sort': 'label', onclick: () => { if (sortKey === 'label') direction = direction === 'desc' ? 'asc' : 'desc'; else { sortKey = 'label'; direction = 'asc'; } redraw(); } }, 'Kanal',
              h('span', { class: 'attr-arrow', 'aria-hidden': 'true' }, sortKey === 'label' ? (direction === 'asc' ? '▲' : '▼') : ''))),
          ...COLUMNS.map(sortable))),
        h('tbody', {}, ...order(table.rows).flatMap((row) => line(row))),
        h('tfoot', {}, ...line(table.total), merRow()))),
    h('p', { class: 'muted attr-foot' },
      `${table.total.note} MER = ${table.total.roas === null ? 'ukendt, når der intet annonceforbrug er' : `Shopify-omsætning uden moms ${wholeKr(table.total.shopify ?? 0)} ÷ ${wholeKr(table.total.spend ?? 0)} i alle annoncer`}. Fold kanalen ud til kampagner, annoncesæt og annoncer; hvert niveau summerer til niveauet over. E-mail har intet annonceforbrug, så ROAS er ikke relevant. `,
      src.synthetic ? 'Eksempeldata: kampagner, annoncesæt, annoncer og e-mailomsætning er opdigtede og afledt af ordrerne; rigtige platformstal kan afvige og overlappe. ' : '',
      h('a', { href: '#/meta' }, 'Se Meta-annoncer →')));
  return section;
}
