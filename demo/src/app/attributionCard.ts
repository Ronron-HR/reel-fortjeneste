/**
 * Kanaler på Overblik: en kompakt tabel i Triple Whales stil. Kanal (med logo), Forbrug, Tilskrevet, ROAS, Ordrer og Bidrag; små tal
 * viser ændring mod sammenligningen. Flere kolonner (Shopify-omsætning, CPA) slås til med én knap. Kanal folder ud til kampagner,
 * annoncesæt og annoncer. Definitionerne ligger bag ⓘ, ikke i rækkerne. Tal og regler står i packages/screens/src/attribution.ts;
 * her tegnes kun tabellen. På mobil er hver række et kort uden vandret scroll. Kanalerne kommer fra datakilden (source.ts).
 */
import { attributionTable, sortRows, type AttributionRow, type SortKey } from '@reel/screens';
import { h, inputOf, type Child } from '../dom.ts';
import { icon } from '../icons.ts';
import { tag } from '../ui.ts';
import type { Resolved } from '../pilot/shared.ts';
import { emailConnected } from '../emailState.ts';
import { source } from '../source.ts';
import { definition } from './dictionary.ts';
import { brandLogo } from './brandLogo.ts';
import { wholeKr } from './metrics.ts';
import { closePopovers, openPopover } from './popover.ts';

let sortKey: SortKey | null = null;
let direction: 'asc' | 'desc' = 'desc';
/** Valgfrie kolonner, brugeren har slået til (Shopify-omsætning, CPA). Huskes, til siden genindlæses. */
const chosen = new Set<SortKey>();
const openedAll = new Set<string>();
const openedOnly = new Set<string>();
let seededOnly = false;

interface Column { key: SortKey; text: string; title: string; extra?: true }
const COLUMNS: Column[] = [
  { key: 'spend', text: 'Forbrug', title: 'Det, der er brugt på annoncer i kanalen.' },
  { key: 'claimed', text: 'Tilskrevet', title: 'Platformens egen påstand om omsætning, inkl. moms og uden refusioner. Er ikke Shopify-omsætning og lægges aldrig sammen.' },
  { key: 'shopify', text: 'Shopify-omsætning', extra: true, title: 'Omsætning uden moms for de Shopify-ordrer, der hører til kanalen. Rækkerne summerer til Shopify i alt.' },
  { key: 'roas', text: 'ROAS', title: 'Tilskrevet ÷ forbrug: platformens egen ROAS. MER står i en egen række og er regnet uden moms.' },
  { key: 'orders', text: 'Ordrer', title: 'Ordrer med salg i perioden.' },
  { key: 'cpa', text: 'CPA', extra: true, title: 'Forbrug pr. ordre. Kun for betalte kanaler med forbrug og ordrer.' },
  { key: 'contribution', text: 'Bidrag', title: 'Kanalens ordrer minus deres omkostninger og kanalens annoncer, før faste udgifter. Vises kun, når alle omkostninger er kendt.' },
];

const ratioText = (n: number) => (n / 100).toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const countText = (n: number) => n.toLocaleString('da-DK');
const signedKr = (ore: number) => `${ore < 0 ? '−' : ''}${wholeKr(Math.abs(ore))}`;

/** Procentændring mod sammenligningen med samme præcision som nøgletalskortene (én decimal); null når den ikke kan regnes (ukendt eller 0 før). 0 kun ved præcis ingen ændring. */
export function deltaPct(now: number | null, before: number | null): number | null {
  if (now === null || before === null || before === 0) return null;
  return ((now - before) / Math.abs(before)) * 100;
}
const pctText = (p: number) => (p === 0 ? 'uændret' : `${p > 0 ? '+' : '−'}${Math.abs(p).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %`);

/**
 * Kanaltabellen. Med `only` (en kanalnøgle, fx 'Meta') er det SAMME komponent som på Overblik, blot med den ene kanal foldet ud til kampagner, annoncesæt og
 * annoncer (Annoncer-siden): ingen totalrække, intet MER og ingen link videre.
 */
export function attributionCard(options: { r: Resolved; metaConnected: boolean; redraw: () => void; only?: string; /** Ekstra forklaring i kortets ene ⓘ (Annoncer). */ explain?: HTMLElement }): HTMLElement {
  const { r, metaConnected, redraw, only, explain } = options;
  const opened = only ? openedOnly : openedAll;
  if (only && !seededOnly) { opened.add(only); seededOnly = true; }
  const src = source();
  const now = r.a?.found;
  const before = r.b?.found;
  const section = h('section', { class: 'card ch', 'aria-labelledby': 'k-attr', 'data-test': only ? 'meta-campaigns' : 'attribution' });
  const infoButton = h('button', {
    type: 'button', class: 'kc-info', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-label': 'Forklaring: kanaltabellen', 'data-test': 'attr-info',
    onclick: () => openPopover({
      anchor: infoButton, title: 'Kanaltabellen', width: 380, testId: 'attr-info-pop',
      body: h('div', {}, explain ?? null, h('dl', { class: 'ch-defs' }, ...COLUMNS.flatMap((c) => [h('dt', {}, c.text), h('dd', {}, c.title)]),
        h('dt', {}, 'MER'), h('dd', {}, `${definition('mer').short} Regnet uden moms på butikkens omsætning, så den er ikke direkte sammenlignelig med kanalernes ROAS.`),
        h('dt', {}, 'Ikke tilskrevet'), h('dd', {}, 'Organisk, direkte og ukendt (og e-mail, hvis den ikke er forbundet). Kan først skilles ad med kildedata.'),
        src.synthetic ? [h('dt', {}, 'Eksempeldata'), h('dd', {}, 'Kampagner, annoncesæt, annoncer og e-mailomsætning er opdigtede og afledt af ordrerne. Rigtige platformstal kan afvige og overlappe.')] : null)),
    }),
  }, icon('info'));
  const columnsButton = h('button', {
    type: 'button', class: 'button ch-cols', 'aria-haspopup': 'dialog', 'aria-pressed': String(chosen.size > 0), 'data-test': 'attr-columns',
    onclick: () => openPopover({
      anchor: columnsButton, title: 'Kolonner', width: 300, alignEnd: true, testId: 'attr-columns-pop',
      body: h('div', { class: 'ch-colpick' },
        h('p', { class: 'muted' }, 'Forbrug, Tilskrevet, ROAS, Ordrer og Bidrag vises altid. Vælg flere:'),
        ...COLUMNS.filter((c) => c.extra).map((c) => h('label', { class: 'ch-colopt' },
          h('input', { type: 'checkbox', name: `kolonne-${c.key}`, checked: chosen.has(c.key), onchange: (event: Event) => { if (inputOf(event).checked) chosen.add(c.key); else chosen.delete(c.key); closePopovers(); redraw(); } }),
          h('span', {}, c.text, h('small', {}, c.title))))),
    }),
  }, 'Kolonner');
  const head = h('div', { class: 'ch-head' },
    h('h2', { id: 'k-attr' }, only ? `Kampagner i ${only}` : 'Kanaler'),
    infoButton,
    src.synthetic ? tag(src.label, 'tag-demo') : null,
    h('span', { class: 'ch-spacer' }),
    columnsButton);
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
  const columns = COLUMNS.filter((c) => !c.extra || chosen.has(c.key));

  const order = (rows: AttributionRow[]) => (sortKey ? sortRows(rows, sortKey, direction) : only ? sortRows(rows, 'spend', 'desc') : rows);
  /** Lille ændring mod sammenligningen. Grøn/rød efter om det er godt: stigning (forbrug er neutralt); ved bidrag gælder fortegnet. */
  const delta = (value: number | null, was: number | null, good: boolean) => {
    const p = deltaPct(value, was);
    if (p === null) return null;
    const better = (value ?? 0) >= (was ?? 0);
    return h('small', { class: `ch-delta${good && p !== 0 ? (better ? ' gain' : ' loss') : ''}`, title: `Mod ${r.names[1]}` }, pctText(p));
  };
  const cell = (key: SortKey, text: string | null, extraChild: Child | null = null, title?: string, muted = false) =>
    h('td', { class: `ch-num${muted || text === null ? ' ch-muted' : ''}`, title, 'data-label': COLUMNS.find((c) => c.key === key)?.text ?? '', 'data-col': key }, h('span', { class: 'ch-val' }, text ?? '–'), extraChild);
  const roasCell = (row: AttributionRow, was: AttributionRow | null) => {
    if (row.status === 'total') return cell('roas', null, null, 'MER står i rækken nedenfor, fordi den er regnet uden moms.');
    if (row.roas !== null) return cell('roas', ratioText(row.roas), delta(row.roas, was?.roas ?? null, true));
    if (row.roasNote === 'ikke-relevant') return cell('roas', 'Ikke relevant', null, 'Kanalen har intet annonceforbrug, så ROAS er ikke relevant. Omsætningen vises alligevel.', true);
    return cell('roas', null, null, row.roasNote === 'intet-forbrug' ? 'Intet forbrug i perioden, så ROAS er ukendt.' : 'Kanalen er ikke forbundet.');
  };
  const contributionCell = (row: AttributionRow, was: AttributionRow | null) => row.contribution === null
    ? cell('contribution', null, null, row.status === 'not-connected' ? 'Kanalen er ikke forbundet.' : 'Kan ikke regnes pålideligt: en omkostning mangler på en af ordrerne.')
    : cell('contribution', signedKr(row.contribution), delta(row.contribution, was?.contribution ?? null, true),
      row.status === 'total' ? 'Butikkens dækningsbidrag før faste udgifter.' : 'Kanalens ordrer minus deres omkostninger og kanalens annoncer. Faste udgifter er ikke fordelt.');

  const below: Record<AttributionRow['level'], string> = { channel: 'kampagner', campaign: 'annoncesæt', adset: 'annoncer', ad: '' };
  const visible = (key: string, parent: AttributionRow): boolean => { let up: string | undefined = parent.key; while (up !== undefined) { if (!opened.has(up)) return false; up = parentOf.get(up); } return key !== ''; };
  const line = (row: AttributionRow, parent?: AttributionRow): HTMLElement[] => {
    const was = priorRow(row);
    if (parent) parentOf.set(row.key, parent.key);
    const kids = order(row.children);
    const isOpen = opened.has(row.key);
    const toggle = kids.length > 0
      ? h('button', {
        type: 'button', class: 'ch-toggle attr-toggle', 'aria-expanded': String(isOpen), 'aria-controls': kids.map((k) => `attr-row-${k.key}`).join(' '), 'data-test': 'attr-toggle',
        'aria-label': `${isOpen ? 'Skjul' : 'Vis'} ${below[row.level]} for ${row.label}`, 'data-level': row.level,
        onclick: (event: Event) => {
          const next = !opened.has(row.key);
          if (next) opened.add(row.key); else opened.delete(row.key);
          const button = event.currentTarget;
          if (button instanceof HTMLElement) {
            button.setAttribute('aria-expanded', String(next));
            button.setAttribute('aria-label', `${next ? 'Skjul' : 'Vis'} ${below[row.level]} for ${row.label}`);
          }
          // En række vises kun, når alle forfædre er åbne.
          const shown = (key: string): boolean => { const up = parentOf.get(key); return up === undefined || (opened.has(up) && shown(up)); };
          section.querySelectorAll<HTMLElement>('[data-parent]').forEach((n) => { n.hidden = !shown(n.dataset['key'] ?? ''); });
        },
      }, h('span', { class: 'attr-chevron', 'aria-hidden': 'true' }))
      : h('span', { class: 'ch-toggle-gap', 'aria-hidden': 'true' });
    const mark = row.level === 'channel' && row.status !== 'total' && row.status !== 'rest' ? brandLogo(row.key, 20) : null;
    const status = row.status === 'not-connected' ? tag('Ikke forbundet', 'tag-planned') : null;
    const label = h('th', { scope: 'row', class: `ch-name${parent ? ` ch-child ch-${row.level}` : ''}`, title: row.status === 'rest' ? row.note ?? undefined : undefined },
      h('span', { class: 'attr-name' }, toggle, mark, h('span', {}, row.label), status,
        row.key === 'Meta' && row.status === 'not-connected' ? h('a', { href: '#/meta' }, 'Forbind') : null));
    const total = row.status === 'total';
    const cells: Record<SortKey, HTMLElement | null> = {
      label: null,
      spend: cell('spend', row.spend === null ? null : wholeKr(row.spend), delta(row.spend, was?.spend ?? null, false)),
      claimed: total ? cell('claimed', null, null, 'Platformenes tilskrevne omsætning summeres aldrig: den er ikke Shopify-omsætning og kan overlappe.') : cell('claimed', row.claimed === null ? null : wholeKr(row.claimed), delta(row.claimed, was?.claimed ?? null, true)),
      shopify: cell('shopify', row.shopify === null ? null : wholeKr(row.shopify), delta(row.shopify, was?.shopify ?? null, true)),
      orders: cell('orders', row.orders === null ? null : countText(row.orders), delta(row.orders, was?.orders ?? null, true)),
      roas: roasCell(row, was),
      cpa: cell('cpa', row.cpa === null ? null : wholeKr(row.cpa), null, row.cpa === null ? 'Forbrug pr. ordre kan ikke regnes uden forbrug og ordrer.' : undefined),
      contribution: contributionCell(row, was),
    };
    const main = h('tr', { id: `attr-row-${row.key}`, class: `attr-row ch-row${total ? ' attr-total ch-total' : ''}${parent ? ' attr-child ch-sub' : ''}`, 'data-key': row.key, 'data-level': row.level, ...(parent ? { 'data-parent': parent.key, hidden: !visible(row.key, parent) } : {}) },
      label, ...columns.map((c) => cells[c.key]));
    return [main, ...kids.flatMap((k) => line(k, row))];
  };

  /** MER står for sig: Shopify-omsætning uden moms ÷ alle annoncer, ikke samme grundlag som kanalernes ROAS. */
  const merRow = (): HTMLElement => {
    const was = priorRow(table.total);
    const t = table.total;
    return h('tr', { class: 'attr-row ch-row ch-mer', 'data-key': 'mer', 'data-test': 'attr-mer' },
      h('th', { scope: 'row', class: 'ch-name' }, h('span', { class: 'attr-name' }, h('span', {}, 'MER (alle annoncer, ekskl. moms)'))),
      ...columns.map((c) => c.key !== 'roas' ? h('td', { class: 'ch-void', 'aria-hidden': 'true' })
        : h('td', { 'data-label': 'MER', class: `ch-num${t.roas === null ? ' ch-muted' : ''}`, 'data-col': 'roas', title: `MER: ${definition('mer').short}` },
          h('span', { class: 'ch-val' }, t.roas === null ? '–' : ratioText(t.roas)), t.roas === null ? null : delta(t.roas, was?.roas ?? null, true))));
  };

  const sortButton = (key: SortKey, text: string) => h('button', {
    type: 'button', class: 'attr-sort', 'data-sort': key,
    onclick: () => { if (sortKey === key) direction = direction === 'desc' ? 'asc' : 'desc'; else { sortKey = key; direction = key === 'label' ? 'asc' : 'desc'; } redraw(); },
  }, text, h('span', { class: 'attr-arrow', 'aria-hidden': 'true' }, sortKey === key ? (direction === 'asc' ? '▲' : '▼') : ''));
  const sortable = (c: Column) => h('th', { scope: 'col', 'aria-sort': sortKey === c.key ? (direction === 'asc' ? 'ascending' : 'descending') : 'none', title: c.title, class: 'ch-num' }, sortButton(c.key, c.text));

  section.append(head,
    h('div', { class: 'ch-scroll' },
      h('table', { class: `ch-table${chosen.size > 0 ? ' ch-wide' : ''}`, 'data-test': only ? 'meta-table' : undefined },
        h('caption', { class: 'hidden-text' }, 'Kanaler: forbrug, tilskrevet omsætning, ROAS, ordrer og bidrag'),
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col', 'aria-sort': sortKey === 'label' ? (direction === 'asc' ? 'ascending' : 'descending') : 'none' }, sortButton('label', only ? 'Kampagne' : 'Kanal')),
          ...columns.map(sortable))),
        h('tbody', {}, ...order(only ? table.rows.filter((x) => x.key === only) : table.rows).flatMap((row) => line(row))),
        only ? null : h('tfoot', {}, ...line(table.total), merRow()))),
    h('p', { class: 'muted ch-foot' }, 'Tilskrevet er platformens egen påstand inkl. moms og lægges ikke sammen. Bidrag er før faste udgifter. ',
      r.names[1] && prior ? `Små tal: ændring mod ${r.names[1]}. ` : '', only ? null : h('a', { href: '#/meta' }, 'Se annoncerne →')));
  return section;
}
