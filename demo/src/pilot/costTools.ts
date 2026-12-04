/**
 * Hurtigere kostpriser: søg i varerne, sæt samme pris på flere, og indsæt fra et regneark eller en CSV-fil med
 * forhåndsvisning. Intet gemmes, før butiksejeren trykker; ukendt, ugyldigt og for højt afvises og tæller aldrig som 0 kr.
 * Alt kan fortrydes. Dagens pris gælder kun sidste år, når butiksejeren siger det, og så er den et skøn.
 */
import { formatKr, parseKr } from '@reel/engine';
import { parseCostSheet, type ImportRow } from '@reel/screens';
import { CATALOG } from '../../data/pilot.ts';
import { h } from '../dom.ts';
import { tag } from '../ui.ts';
import { canUndo, pushUndo, setNote, takeNote, undo } from './costHistory.ts';
import { update } from './state.ts';

const PRODUCTS = CATALOG.map((c) => ({ productId: c.productId, title: c.title, sku: c.sku, maxCost: Math.round(c.price * 0.8) }));
const EXAMPLE = 'Varenummer;Kostpris\nFJ-HD-01;72,50\nFJ-SW-01;58,00\nFJ-KA-01;29,90\nFJ-XX-99;10,00';
const STATUS: Record<ImportRow['status'], [string, string]> = {
  ok: ['Klar', 'tag-active'], 'ukendt-vare': ['Ukendt vare', 'tag-missing'], 'ugyldigt-beloeb': ['Ugyldigt beløb', 'tag-missing'],
  'over-salgspris': ['For høj', 'tag-missing'], dublet: ['Dublet', 'tag-planned'],
};

/** Søgefelt, der skjuler rækker i kostprislisten, som ikke passer på navn eller varenummer. */
export function costFilter(): HTMLElement {
  const input = h('input', {
    type: 'search', name: 'soeg-vare', placeholder: 'Søg vare eller varenummer', 'aria-label': 'Søg i varerne',
    oninput: () => {
      const q = (input as HTMLInputElement).value.trim().toLowerCase();
      let shown = 0;
      document.querySelectorAll<HTMLElement>('.pc-costs tbody tr').forEach((row) => {
        const hit = q === '' || (row.textContent ?? '').toLowerCase().includes(q);
        row.hidden = !hit;
        if (hit) shown++;
      });
      none.hidden = shown > 0;
    },
  });
  const none = h('p', { class: 'state', hidden: true, role: 'status' }, 'Ingen vare passer på søgningen.');
  return h('div', { class: 'pc-filter' }, input, none);
}

/** Fortryd og en besked om det sidste, der skete. */
export function costUndoBar(redraw: () => void): HTMLElement | null {
  const text = takeNote();
  if (!canUndo() && !text) return null;
  return h('p', { class: 'pc-undo', role: 'status', 'data-test': 'cost-undo' }, text ? `${text} ` : '',
    canUndo() ? h('button', { type: 'button', class: 'link', onclick: () => { undo(); redraw(); } }, 'Fortryd') : null);
}

export function costTools(redraw: () => void): HTMLElement {
  const area = h('textarea', { rows: '5', name: 'indsaet', 'aria-label': 'Kostpriser indsat fra regneark eller CSV', placeholder: 'Varenummer;Kostpris\nFJ-HD-01;72,50', spellcheck: 'false' }) as HTMLTextAreaElement;
  const preview = h('div', { class: 'pc-preview', 'aria-live': 'polite', 'data-test': 'import-preview' });
  const since = h('input', { type: 'date', name: 'gaelder-fra', value: '2026-01-01', 'aria-label': 'Gælder fra' }) as HTMLInputElement;
  const same = h('input', { type: 'checkbox', name: 'samme-sidste-aar' }) as HTMLInputElement;
  const apply = h('button', { type: 'button', class: 'button primary', disabled: true, 'data-test': 'import-apply' }, 'Brug priserne') as HTMLButtonElement;
  let accepted: ImportRow[] = [];

  const draw = () => {
    const { rows, accepted: ok } = parseCostSheet(area.value, PRODUCTS);
    accepted = ok;
    apply.disabled = ok.length === 0;
    apply.textContent = ok.length === 0 ? 'Brug priserne' : `Brug ${ok.length} ${ok.length === 1 ? 'pris' : 'priser'}`;
    apply.title = ok.length === 0 ? 'Slået fra, til mindst én række er gyldig' : '';
    if (area.value.trim() === '') { preview.replaceChildren(h('p', { class: 'muted' }, 'Indsæt rækker med varenummer og kostpris. Knappen er slået fra, til mindst én række er gyldig.')); return; }
    preview.replaceChildren(
      rows.length === 0 ? h('p', { class: 'state' }, 'Ingen linjer at læse. Skriv én linje pr. vare: varenummer eller navn, så prisen.') : h('table', { class: 'pc-table cardable' },
        h('thead', {}, h('tr', {}, ['Linje', 'Vare', 'Kostpris', 'Resultat'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, rows.map((r) => h('tr', { 'data-status': r.status },
          h('th', { scope: 'row' }, String(r.line)), h('td', { 'data-label': 'Vare' }, r.title),
          h('td', { 'data-label': 'Kostpris' }, r.ore === null ? '–' : formatKr(r.ore)),
          h('td', { 'data-label': 'Resultat' }, tag(STATUS[r.status][0], STATUS[r.status][1]), h('small', {}, ` ${r.message}`)))))),
      h('p', { class: 'muted' }, `${ok.length} af ${rows.length} linjer er klar. Afviste linjer bruges ikke.`));
  };
  area.addEventListener('input', draw);

  apply.addEventListener('click', () => {
    if (!accepted.length) return;
    pushUndo();
    const date = since.value || '2026-01-01';
    update((p) => {
      for (const r of accepted) {
        const entry = (p.costs.entries[r.productId!] ??= {});
        entry.now = r.ore!;
        entry.since = date;
        if (same.checked) entry.before = 'same';
      }
    });
    setNote(`${accepted.length} ${accepted.length === 1 ? 'pris' : 'priser'} er brugt${same.checked ? ' (også på sidste år, som skøn)' : ''}.`);
    redraw();
  });

  const file = h('input', {
    type: 'file', accept: '.csv,.tsv,.txt,text/csv,text/plain', 'aria-label': 'Vælg en CSV-fil',
    onchange: (event: Event) => {
      const chosen = (event.target as HTMLInputElement).files?.[0];
      if (chosen) void chosen.text().then((text) => { area.value = text; draw(); });
    },
  });

  // Samme pris til flere varer ad gangen.
  const boxes = CATALOG.map((c) => h('label', { class: 'pc-pick' }, h('input', { type: 'checkbox', name: 'vare', value: c.productId }), h('span', {}, c.title, h('small', {}, ` ${c.sku}`))));
  const groupPrice = h('input', { type: 'text', inputmode: 'decimal', name: 'gruppepris', autocomplete: 'off', placeholder: 'Skriv beløb', 'aria-label': 'Kostpris pr. stk. uden moms' }) as HTMLInputElement;
  const groupProblem = h('small', { class: 'pc-problem', role: 'alert', hidden: true });
  const group = h('form', {
    class: 'pc-group', 'data-test': 'group-rule',
    onsubmit: (event: Event) => {
      event.preventDefault();
      const chosen = boxes.map((b) => b.querySelector('input')!).filter((i) => i.checked).map((i) => i.value);
      const ore = parseKr(groupPrice.value);
      const over = chosen.map((id) => CATALOG.find((c) => c.productId === id)!).find((c) => ore !== null && ore >= Math.round(c.price * 0.8));
      const problem = chosen.length === 0 ? 'Vælg mindst én vare.' : ore === null || ore === 0 ? 'Skriv et beløb som 45,00. Tomt og 0 tæller ikke som en kostpris.'
        : over ? `Kostprisen er for høj i forhold til salgsprisen uden moms på ${over.title}.` : '';
      groupProblem.textContent = problem;
      groupProblem.hidden = !problem;
      if (problem) return;
      pushUndo();
      update((p) => { for (const id of chosen) { const entry = (p.costs.entries[id] ??= {}); entry.now = ore!; entry.since = '2026-01-01'; } });
      setNote(`${chosen.length} ${chosen.length === 1 ? 'vare har' : 'varer har'} fået samme kostpris.`);
      redraw();
    },
  }, h('fieldset', {}, h('legend', {}, 'Hvilke varer koster det samme?'), boxes),
  h('p', { class: 'pc-inline' }, h('label', {}, 'Kostpris pr. stk. uden moms ', h('span', { class: 'pc-field' }, groupPrice, h('span', { class: 'pc-unit' }, 'kr.'))),
    h('button', { type: 'submit', class: 'button' }, 'Sæt prisen på de valgte')), groupProblem);

  return h('div', { class: 'pc-tools' },
    h('details', { class: 'pd-more', 'data-test': 'import-box' },
      h('summary', {}, 'Indsæt fra regneark eller CSV-fil'),
      h('p', { class: 'muted' }, 'Kopiér to kolonner fra dit regneark (varenummer eller navn, og kostpris pr. stk. uden moms) og indsæt dem her, eller vælg en CSV-fil. Du ser, hvad der bliver brugt, før noget gemmes.'),
      area,
      h('p', { class: 'pc-actions' }, h('label', { class: 'pc-file' }, 'Eller vælg en fil ', file),
        h('button', { type: 'button', class: 'link', onclick: () => { area.value = EXAMPLE; draw(); } }, 'Prøv med et eksempel')),
      preview,
      h('p', { class: 'pc-inline' },
        h('label', {}, 'Gælder fra ', since),
        h('label', { class: 'pc-check' }, same, ' Samme pris gjaldt sidste år (et skøn)')),
      h('p', { class: 'muted' }, 'Priserne bruges på alle ordrer i år. Sidste års pris ændres kun, hvis du sætter hak. Datoen vises ved varen; i demoen ændrer den ikke, hvilke ordrer prisen rammer.'),
      apply),
    h('details', { class: 'pd-more' }, h('summary', {}, 'Sæt samme pris på flere varer'), group));
}
