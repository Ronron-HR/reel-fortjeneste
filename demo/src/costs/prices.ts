/**
 * Kostpriser: søg vare eller varenummer, ret én vare med gyldighedsdato, sæt samme pris på flere, indsæt fra regneark eller CSV
 * med forhåndsvisning → bekræft → fortryd. Hver ændring gælder fra en dato; historiske ordrer bruger prisen, der gjaldt dengang.
 * Ukendt historik forbliver ukendt, til butiksejeren selv siger, at dagens pris også gjaldt (så er den et mærket skøn).
 */
import { formatKr, isEstimate, parseKr, type Order, type Ore } from '@reel/engine';
import { applyEdits, changesOf, isDate, parseDatedSheet, removeChange, type CostEntry, type DatedRow, type ImportStatus, type PriceChange } from '@reel/screens';
import { CATALOG } from '../../data/pilot.ts';
import { TIMELINE } from '../../data/timeline.ts';
import { refocus } from '../app/select.ts';
import { h } from '../dom.ts';
import { source } from '../source.ts';
import { dayYear, plural, tag, type Context } from '../ui.ts';
import type { CostPrices } from '../settings.ts';
import { confirmDialog, save } from './flow.ts';

type Product = (typeof CATALOG)[number];

/** Så stor en del af salgsprisen uden moms en kostpris højst må være, før den afvises som en tastefejl (som i opsætningen). */
const MAX_SHARE = 0.8;
const PAGE = 25;
const maxCost = (p: Product): Ore => Math.round(p.price * MAX_SHARE);
const plain = (ore: Ore): string => formatKr(ore).replace(' kr.', '');

interface PriceDraft { productId: string; price: string; from: string }

// Skærmens egen tilstand: den overlever, at siden tegnes igen.
let query = '';
let onlyMissing = false;
let page = 0;
let edit: PriceDraft | null = null;
let selected = new Set<string>();
let bulk: { price: string; from: string } | null = null;
let paste = { text: '', from: '' };

export function showMissing(on: boolean): void { onlyMissing = on; page = 0; }

const STATUS_TEXT: Record<ImportStatus, [string, string]> = {
  ok: ['Klar', 'tag-active'], 'ukendt-vare': ['Ukendt vare', 'tag-missing'], 'ugyldigt-beloeb': ['Ugyldig', 'tag-missing'],
  'over-salgspris': ['For høj', 'tag-missing'], dublet: ['Dublet', 'tag-planned'],
};

export interface CostNow { ore: Ore | null; source: Order['lines'][number]['unitCost']['source'] | null; date: string | null }

/** Varens kostpris på den seneste ordrelinje, efter alle regler. null uden ordrer. */
export function costNow(orders: readonly Order[], productId: string): CostNow {
  for (let i = orders.length - 1; i >= 0; i--) {
    const line = orders[i]!.lines.find((l) => l.productId === productId);
    if (line) return { ore: line.unitCost.ore, source: line.unitCost.source, date: orders[i]!.date };
  }
  return { ore: null, source: null, date: null };
}

export interface Unknown { count: number; first: string | null; last: string | null }

/** Ordrelinjer for varen, hvor kostprisen er ukendt (aldrig 0), og hvornår de ligger. */
export function unknownLines(orders: readonly Order[], productId: string): Unknown {
  const out: Unknown = { count: 0, first: null, last: null };
  for (const order of orders) {
    for (const line of order.lines) {
      if (line.productId !== productId || line.unitCost.ore !== null) continue;
      out.count++;
      out.first ??= order.date;
      out.last = order.date;
    }
  }
  return out;
}

export interface LineImpact { from: number; fromSales: number; before: number; beforeUnknown: number }

/** Hvad en pris fra en dato rammer: ordrelinjer fra datoen til næste ændring, og hvad der sker før (uændret). */
export function lineImpact(orders: readonly Order[], productId: string, from: string, until: string | null): LineImpact {
  const out: LineImpact = { from: 0, fromSales: 0, before: 0, beforeUnknown: 0 };
  for (const order of orders) {
    for (const line of order.lines) {
      if (line.productId !== productId) continue;
      if (order.date >= from && (until === null || order.date < until)) { out.from += 1; out.fromSales += Math.floor((line.listGross - line.discountGross) * 0.8); }
      else if (order.date < from) { out.before += 1; if (line.unitCost.ore === null) out.beforeUnknown += 1; }
    }
  }
  return out;
}

function label(entry: CostEntry | undefined, now: CostNow, unknown: Unknown): { text: string; kind: string } {
  if (now.ore === null) return { text: 'Mangler', kind: 'tag-missing' };
  if (unknown.count > 0) return { text: `Mangler på ${plural(unknown.count, 'ordrelinje', 'ordrelinjer')}`, kind: 'tag-missing' };
  if (entry?.history?.some((c) => c.estimate && c.from <= (now.date ?? '')) && now.source && isEstimate({ ore: now.ore, source: now.source })) return { text: 'Skøn (godkendt)', kind: 'tag-demo' };
  if (now.source === 'Simuleret') return { text: 'Indtastet af dig', kind: 'tag-active' };
  return { text: 'Fra butikkens data', kind: 'tag-active' };
}

const isMissing = (orders: readonly Order[], p: Product): boolean => costNow(orders, p.productId).ore === null || unknownLines(orders, p.productId).count > 0;

export function priceSection(context: Context, redraw: () => void): HTMLElement {
  const store = source().settings();
  const prices = store.get('costPrices');
  const orders = context.world().data.orders;
  const today = context.file.today;
  const missingCount = CATALOG.filter((p) => isMissing(orders, p)).length;

  const commit = (edits: { productId: string; from: string; ore: Ore; estimate?: boolean }[], done: string) => {
    const next: CostPrices = {};
    const merged = applyEdits(Object.fromEntries(Object.entries(prices).map(([id, history]) => [id, { history }])), edits);
    for (const [id, entry] of Object.entries(merged)) if (entry.history?.length) next[id] = entry.history;
    return save({ key: 'costPrices', value: next, redraw, done });
  };

  // ---- tabel (søgning og sider tegner kun tabellen forfra)
  const tableHost = h('div', { class: 'cx-table-host' });
  const drawTable = () => {
    const q = query.trim().toLowerCase();
    const shown = CATALOG.filter((p) => (!onlyMissing || isMissing(orders, p)) && (q === '' || `${p.title} ${p.sku} ${p.variants}`.toLowerCase().includes(q)));
    const pages = Math.max(1, Math.ceil(shown.length / PAGE));
    const current = Math.min(page, pages - 1);
    const rows = shown.slice(current * PAGE, (current + 1) * PAGE);
    const row = (p: Product) => {
      const history = changesOf({ history: prices[p.productId] });
      const now = costNow(orders, p.productId);
      const unknown = unknownLines(orders, p.productId);
      const st = label({ history }, now, unknown);
      const last = history.at(-1);
      return h('tr', { 'data-product': p.productId, class: isMissing(orders, p) ? 'is-missing' : '' },
        h('td', { class: 'cx-pick', 'data-label': 'Vælg' }, h('label', { class: 'cx-hit' }, h('input', {
          type: 'checkbox', id: `pick-${p.productId}`, name: 'vaelg', checked: selected.has(p.productId), 'aria-label': `Vælg ${p.title}`,
          onchange: (event: Event) => {
            const box = event.target as HTMLInputElement;
            if (box.checked) selected.add(p.productId); else selected.delete(p.productId);
            redraw();
            refocus(`#pick-${p.productId}`, box);
          },
        }))),
        h('th', { scope: 'row' }, h('span', { class: 'pc-swatch', style: `background:${p.mark}`, 'aria-hidden': 'true' }), h('span', {}, h('strong', {}, p.title), h('small', {}, `${p.sku} · ${p.variants}`))),
        h('td', { 'data-label': 'Kostpris nu' }, now.ore === null ? h('span', { class: 'cx-unknown' }, 'Ukendt') : formatKr(now.ore), h('small', {}, 'pr. stk. ekskl. moms')),
        h('td', { 'data-label': 'Status' }, tag(st.text, st.kind), unknown.count && unknown.first && unknown.last ? h('small', {}, `Ordrer fra ${dayYear(unknown.first)} til ${dayYear(unknown.last)}`) : null),
        h('td', { 'data-label': 'Prishistorik' }, last ? `${plural(history.length, 'ændring', 'ændringer')}, seneste fra ${dayYear(last.from)}` : 'Ingen ændringer endnu'),
        h('td', { class: 'cx-row-actions' }, h('button', {
          type: 'button', class: 'button', 'aria-label': `${now.ore === null ? 'Sæt pris' : 'Ret pris'}: ${p.title}`, 'data-test': `edit-${p.productId}`,
          onclick: () => { edit = { productId: p.productId, price: now.ore === null ? '' : plain(now.ore), from: today }; bulk = null; redraw(); },
        }, now.ore === null ? 'Sæt pris' : 'Ret pris')));
    };
    tableHost.replaceChildren(...[
      rows.length === 0
        ? h('p', { class: 'state', role: 'status', 'data-test': 'price-empty' }, onlyMissing && q === '' ? 'Alle varer har en kostpris.' : 'Ingen vare passer på søgningen.')
        : h('table', { class: 'pc-table cardable cx-table pc-costs', 'data-test': 'cost-table' },
          h('caption', { class: 'hidden-text' }, 'Varernes kostpris'),
          h('thead', {}, h('tr', {}, [h('th', { scope: 'col' }, h('span', { class: 'hidden-text' }, 'Vælg')), ...['Vare og varenummer', 'Kostpris nu', 'Status', 'Prishistorik', 'Handling'].map((t) => h('th', { scope: 'col' }, t === 'Handling' ? h('span', { class: 'hidden-text' }, t) : t))])),
          h('tbody', {}, rows.map(row))),
      pages > 1 ? h('nav', { class: 'cx-pager', 'aria-label': 'Sider' },
        h('button', { type: 'button', class: 'button', disabled: current === 0, onclick: () => { page = current - 1; drawTable(); } }, 'Forrige'),
        h('span', {}, `Side ${current + 1} af ${pages}`),
        h('button', { type: 'button', class: 'button', disabled: current >= pages - 1, onclick: () => { page = current + 1; drawTable(); } }, 'Næste')) : null,
    ].filter((n): n is HTMLElement => n !== null));
  };
  const filters = h('div', { class: 'cx-filters' },
    h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, 'Søg vare eller varenummer'),
      h('input', { type: 'search', name: 'soeg-vare', value: query, autocomplete: 'off', 'data-test': 'price-search', oninput: (event: Event) => { query = (event.target as HTMLInputElement).value; page = 0; drawTable(); } })),
    h('label', { class: 'cx-check' }, h('input', { type: 'checkbox', name: 'kun-mangler', checked: onlyMissing, onchange: (event: Event) => { showMissing((event.target as HTMLInputElement).checked); drawTable(); } }),
      h('span', {}, `Vis kun varer uden kostpris (${missingCount})`)));
  drawTable();

  // ---- redigering af én vare
  const editor = (() => {
    if (!edit) return null;
    const d = edit;
    const product = CATALOG.find((p) => p.productId === d.productId);
    if (!product) return null;
    const history = changesOf({ history: prices[d.productId] });
    const out = h('div', { class: 'cx-impact', 'aria-live': 'polite', 'data-test': 'price-impact' });
    const problem = h('p', { class: 'pc-problem', role: 'alert', hidden: true });
    const update = () => {
      const ore = parseKr(d.price);
      const okDate = isDate(d.from);
      problem.hidden = true;
      if (ore === null || ore === 0 || !okDate) { out.replaceChildren(h('p', { class: 'muted' }, 'Skriv en kostpris (fx 72,50) og en startdato.')); return; }
      const next = history.filter((c) => c.from > d.from)[0]?.from ?? null;
      const hit = lineImpact(orders, d.productId, d.from, next);
      out.replaceChildren(
        h('p', {}, h('strong', {}, 'Hvad ændres?'), ` Fra ${dayYear(d.from)}${next ? ` til ${dayYear(next)}` : ''} får ${plural(hit.from, 'ordrelinje', 'ordrelinjer')} (salg ${formatKr(hit.fromSales)} ekskl. moms) kostprisen ${formatKr(ore)}`),
        h('p', {}, `${plural(hit.before, 'ordrelinje', 'ordrelinjer')} før ${dayYear(d.from)} ændres ikke.${hit.beforeUnknown ? ` ${hit.beforeUnknown} af dem har ukendt kostpris og holdes fortsat ude af fortjenesten.` : ''}`));
    };
    const form = h('form', {
      class: 'cx-editor card', 'aria-labelledby': 'price-editor-title', novalidate: true, 'data-test': 'price-editor',
      onsubmit: (event: Event) => {
        event.preventDefault();
        const ore = parseKr(d.price);
        const why = ore === null || ore === 0 ? 'Skriv en kostpris som 72,50. Ukendt er ikke 0 kr.'
          : ore >= maxCost(product) ? `Kostprisen er højere end salgsprisen uden moms (${formatKr(maxCost(product))}). Tjek, at beløbet er pr. stk. uden moms.`
            : !isDate(d.from) ? 'Vælg en gyldig startdato.' : '';
        if (why || ore === null) { problem.textContent = why; problem.hidden = false; problem.focus(); return; }
        void commit([{ productId: d.productId, from: d.from, ore }], `${product.title}: ${formatKr(ore)} fra ${dayYear(d.from)}.`).then((r) => { if (r.ok) { edit = null; redraw(); } });
      },
    },
    h('h3', { id: 'price-editor-title' }, `Kostpris for ${product.title}`),
    h('p', { class: 'muted' }, `${product.sku} · ${product.variants}. Prisen gælder alle varianter (eksempeldata har ikke kostpris pr. variant).`),
    h('div', { class: 'cx-grid' },
      h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, 'Ny kostpris pr. stk. ekskl. moms'),
        h('span', { class: 'pc-field' }, h('input', { type: 'text', inputmode: 'decimal', name: 'pris', autocomplete: 'off', value: d.price, oninput: (e: Event) => { d.price = (e.target as HTMLInputElement).value; update(); } }), h('span', { class: 'pc-unit' }, 'kr.'))),
      h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, 'Gælder fra'),
        h('input', { type: 'date', name: 'fra', value: d.from, min: TIMELINE.from, max: today, oninput: (e: Event) => { d.from = (e.target as HTMLInputElement).value; update(); } }),
        h('small', {}, 'Ordrer før datoen beholder deres pris.'))),
    problem, out,
    h('div', { class: 'cx-actions' },
      h('button', { type: 'submit', class: 'button primary', 'data-test': 'price-save' }, 'Gem pris'),
      h('button', { type: 'button', class: 'button', onclick: () => { edit = null; redraw(); } }, 'Annuller')),
    history.length ? h('div', { class: 'cx-history', 'data-test': 'price-history' }, h('h4', {}, 'Prishistorik'),
      h('ul', {}, history.map((c: PriceChange) => h('li', {}, `Fra ${dayYear(c.from)}: ${formatKr(c.ore)}`, c.estimate ? [' ', tag('Skøn', 'tag-demo')] : null, ' ',
        h('button', { type: 'button', class: 'link danger', 'aria-label': `Slet prisen fra ${dayYear(c.from)}`, onclick: async () => {
          const ok = await confirmDialog({ title: 'Slet prisændringen?', danger: true, confirm: 'Slet', body: `Prisen ${formatKr(c.ore)} fra ${dayYear(c.from)} fjernes. Ordrer fra den dato får den foregående pris, eller ukendt, hvis ingen findes. Du kan fortryde bagefter.` });
          if (ok) { const next = { ...prices, [d.productId]: removeChange(prices[d.productId], c.from) }; if (!next[d.productId]?.length) delete next[d.productId]; void save({ key: 'costPrices', value: next, redraw, done: `Prisen fra ${dayYear(c.from)} er slettet.` }); }
        } }))))) : null,
    // Ukendt historik: kun en eksplicit godkendelse gør dagens pris til et skøn for tidligere ordrer.
    (() => {
      const first = history[0];
      const now = costNow(orders, d.productId);
      if (!first || now.ore === null) return null;
      const hit = lineImpact(orders, d.productId, first.from, null);
      return hit.beforeUnknown > 0 ? h('div', { class: 'cx-callout', 'data-test': 'price-estimate' },
        h('p', {}, `${plural(hit.beforeUnknown, 'ordrelinje', 'ordrelinjer')} før ${dayYear(first.from)} har ukendt kostpris og holdes ude af fortjenesten. Dagens pris bruges ikke automatisk på dem.`),
        h('button', { type: 'button', class: 'button', onclick: async () => {
          const ok = await confirmDialog({ title: 'Godkend dagens pris som skøn?', confirm: 'Godkend som skøn', body: `${formatKr(first.ore)} bruges som skøn på de ${hit.beforeUnknown} ordrelinjer før ${dayYear(first.from)} og mærkes som skøn overalt. Du kan fortryde bagefter.` });
          if (ok) void commit([{ productId: d.productId, from: TIMELINE.from, ore: first.ore, estimate: true }], `${product.title}: ${formatKr(first.ore)} godkendt som skøn før ${dayYear(first.from)}.`);
        } }, 'Godkend som skøn')) : null;
    })());
    update();
    requestAnimationFrame(() => form.querySelector<HTMLInputElement>('input[name="pris"]')?.focus());
    return form;
  })();

  // ---- masseredigering
  const bulkForm = (() => {
    if (selected.size === 0) return null;
    const chosen = CATALOG.filter((p) => selected.has(p.productId));
    const d = (bulk ??= { price: '', from: today });
    const problem = h('p', { class: 'pc-problem', role: 'alert', hidden: true });
    return h('form', {
      class: 'cx-editor card', 'aria-label': 'Masseredigering', novalidate: true, 'data-test': 'bulk-form',
      onsubmit: async (event: Event) => {
        event.preventDefault();
        const ore = parseKr(d.price);
        const over = ore === null ? undefined : chosen.find((p) => ore >= maxCost(p));
        const why = ore === null || ore === 0 ? 'Skriv en kostpris som 45,00. Tomt og 0 tæller ikke som en kostpris.'
          : over ? `Kostprisen er for høj i forhold til salgsprisen uden moms på ${over.title}.` : !isDate(d.from) ? 'Vælg en gyldig startdato.' : '';
        if (why || ore === null) { problem.textContent = why; problem.hidden = false; return; }
        const ok = await confirmDialog({ title: `Sæt kostpris på ${plural(chosen.length, 'vare', 'varer')}?`, confirm: 'Sæt prisen', body: `${formatKr(ore)} fra ${dayYear(d.from)} på: ${chosen.map((p) => p.title).join(', ')}. Ordrer før datoen ændres ikke. Du kan fortryde bagefter.` });
        if (!ok) return;
        void commit(chosen.map((p) => ({ productId: p.productId, from: d.from, ore })), `${plural(chosen.length, 'vare har', 'varer har')} fået kostprisen ${formatKr(ore)} fra ${dayYear(d.from)}.`).then((r) => { if (r.ok) { selected = new Set(); bulk = null; redraw(); } });
      },
    },
    h('h3', {}, `Masseredigering: ${plural(chosen.length, 'vare valgt', 'varer valgt')}`),
    h('div', { class: 'cx-grid' },
      h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, 'Samme kostpris pr. stk. ekskl. moms'),
        h('span', { class: 'pc-field' }, h('input', { type: 'text', inputmode: 'decimal', name: 'gruppepris', autocomplete: 'off', value: d.price, oninput: (e: Event) => { d.price = (e.target as HTMLInputElement).value; } }), h('span', { class: 'pc-unit' }, 'kr.'))),
      h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, 'Gælder fra'),
        h('input', { type: 'date', name: 'gruppe-fra', value: d.from, min: TIMELINE.from, max: today, oninput: (e: Event) => { d.from = (e.target as HTMLInputElement).value; } }))),
    problem,
    h('div', { class: 'cx-actions' },
      h('button', { type: 'submit', class: 'button primary', 'data-test': 'bulk-save' }, 'Sæt prisen på de valgte'),
      h('button', { type: 'button', class: 'button', onclick: () => { selected = new Set(); bulk = null; redraw(); } }, 'Fjern valg')));
  })();

  // ---- indsæt fra regneark / CSV
  const defaultFrom = paste.from || today;
  const sheetProducts = CATALOG.map((c) => ({ productId: c.productId, title: c.title, sku: c.sku, maxCost: maxCost(c) }));
  const previewHost = h('div', { class: 'pc-preview', 'aria-live': 'polite', 'data-test': 'import-preview' });
  let accepted: DatedRow[] = [];
  const apply = h('button', { type: 'button', class: 'button primary', disabled: true, 'data-test': 'import-apply' }, 'Brug priserne');
  const area = h('textarea', { rows: '5', name: 'indsaet', 'aria-label': 'Kostpriser indsat fra regneark eller CSV', placeholder: 'Varenummer;Kostpris;Gælder fra\nFJ-HD-01;72,50;01-06-2026', spellcheck: 'false', oninput: () => drawPreview() });
  area.value = paste.text;
  const fromInput = h('input', { type: 'date', name: 'gaelder-fra', value: defaultFrom, 'aria-label': 'Gælder fra, når rækken ikke har en dato', min: TIMELINE.from, max: today, oninput: () => drawPreview() });
  function drawPreview() {
    paste = { text: area.value, from: fromInput.value };
    const { rows: parsed, accepted: ok } = parseDatedSheet(area.value, sheetProducts, isDate(fromInput.value) ? fromInput.value : null);
    accepted = ok;
    apply.disabled = ok.length === 0;
    apply.textContent = ok.length === 0 ? 'Brug priserne' : `Brug ${plural(ok.length, 'pris', 'priser')}`;
    apply.title = ok.length === 0 ? 'Slået fra, til mindst én række er gyldig' : '';
    if (area.value.trim() === '') { previewHost.replaceChildren(h('p', { class: 'muted' }, 'Indsæt rækker med varenummer, kostpris og gerne en gyldig-fra-dato. Knappen er slået fra, til mindst én række er gyldig.')); return; }
    previewHost.replaceChildren(
      parsed.length === 0 ? h('p', { class: 'state' }, 'Ingen linjer at læse. Skriv én linje pr. vare: varenummer eller navn, så prisen.')
        : h('table', { class: 'pc-table cardable' },
          h('thead', {}, h('tr', {}, ['Linje', 'Vare', 'Kostpris', 'Gælder fra', 'Resultat'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, parsed.map((r) => h('tr', { 'data-status': r.status },
            h('th', { scope: 'row' }, String(r.line)), h('td', { 'data-label': 'Vare' }, r.title),
            h('td', { 'data-label': 'Kostpris' }, r.ore === null ? '–' : formatKr(r.ore)),
            h('td', { 'data-label': 'Gælder fra' }, r.from ? dayYear(r.from) : '–', r.defaulted && r.from ? h('small', {}, 'valgt ovenfor') : null),
            h('td', { 'data-label': 'Resultat' }, tag(STATUS_TEXT[r.status][0], STATUS_TEXT[r.status][1]), h('small', {}, ` ${r.message}`)))))),
      h('p', { class: 'muted' }, `${ok.length} af ${parsed.length} linjer er klar. Afviste linjer bruges ikke.`));
  }
  apply.addEventListener('click', async () => {
    if (!accepted.length) return;
    const ok = await confirmDialog({ title: `Brug ${plural(accepted.length, 'pris', 'priser')}?`, confirm: 'Brug priserne', body: `${accepted.map((r) => `${r.title} ${formatKr(r.ore ?? 0)} fra ${r.from ? dayYear(r.from) : ''}`).join('; ')}. Ordrer før hver dato ændres ikke. Du kan fortryde bagefter.` });
    if (!ok) return;
    const result = await commit(accepted.flatMap((r) => (r.productId && r.ore !== null && r.from ? [{ productId: r.productId, from: r.from, ore: r.ore }] : [])), `${plural(accepted.length, 'pris er', 'priser er')} brugt.`);
    if (result.ok) { paste = { text: '', from: '' }; redraw(); }
  });
  const file = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv,text/plain', 'aria-label': 'Vælg en CSV-fil', onchange: (event: Event) => {
    const chosen = (event.target as HTMLInputElement).files?.[0];
    if (chosen) void chosen.text().then((text) => { area.value = text; drawPreview(); });
  } });
  drawPreview();

  const importBox = h('details', { class: 'pd-more', 'data-test': 'import-box' },
    h('summary', {}, 'Indsæt fra regneark eller CSV-fil'),
    h('p', { class: 'muted' }, 'Kopiér kolonnerne varenummer (eller navn), kostpris pr. stk. ekskl. moms og eventuelt gyldig fra (fx 01-06-2026) fra dit regneark, eller vælg en CSV-fil. Du ser, hvad der bliver brugt, før noget gemmes, og kan fortryde bagefter.'),
    area,
    h('p', { class: 'pc-inline' }, h('label', {}, 'Gælder fra, når rækken ingen dato har ', fromInput), h('label', { class: 'pc-file' }, 'Eller vælg en fil ', file),
      h('button', { type: 'button', class: 'link', onclick: () => { area.value = 'Varenummer;Kostpris;Gælder fra\nFJ-HD-01;72,50;01-06-2026\nFJ-SW-01;58,00\nFJ-KA-01;29,90;01-03-2026\nFJ-XX-99;10,00'; drawPreview(); } }, 'Prøv med et eksempel')),
    previewHost, apply);
  if (paste.text) importBox.setAttribute('open', '');

  return h('div', { class: 'cx-section', id: 'kostpriser', 'data-section': 'kostpriser' },
    h('p', { class: 'muted' }, 'Kostpris pr. stk. ekskl. moms. Hver ændring gælder fra en dato, og ordrer bruger den pris, der gjaldt dengang. En vare uden pris tæller ikke som 0 kr., men holdes ude af fortjenesten; dagens pris bruges aldrig automatisk på tidligere ordrer.'),
    filters,
    tableHost,
    bulkForm ?? (CATALOG.length > 1 ? h('p', { class: 'muted' }, 'Sæt hak ved flere varer for at give dem samme pris på én gang.') : null),
    editor,
    importBox);
}
