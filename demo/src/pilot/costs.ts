/**
 * Kostpriser og andre udgifter: ét sted, der bruges både i opsætningen og på siden Omkostninger. Ukendt er
 * aldrig 0. Rettelser slår straks igennem i alle tal, og "gælder samme pris sidste år?" skal bekræftes.
 */
import { formatKr, parseKr, type Ore } from '@reel/engine';
import { COST_YEAR_START, figures, missingProducts, type CostEntry, type MissingProduct } from '@reel/screens';
import { segmented } from '@reel/screens/dom';
import { CATALOG, PILOT_MISSING } from '../../data/pilot.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { source } from '../source.ts';
import { percentText } from '../costs/fees.ts';
import { tag, type Context } from '../ui.ts';
import { pushUndo } from './costHistory.ts';
import { pilot, update } from './state.ts';

/** Så mange øre må en kostpris højst være af salgsprisen uden moms, før den afvises som en tastefejl. */
const NET = 0.8;

const input = (name: string, value: string, label: string, onSave: (text: string) => string | null): HTMLElement => {
  const problem = h('small', { class: 'pc-problem', role: 'alert', hidden: true });
  const field = h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', name, value, 'aria-label': label, placeholder: 'Skriv beløb',
    onchange: () => {
      const message = onSave((field as HTMLInputElement).value);
      problem.textContent = message ?? '';
      problem.hidden = !message;
      field.toggleAttribute('aria-invalid', !!message);
    },
  });
  return h('span', { class: 'pc-field' }, field, h('span', { class: 'pc-unit' }, 'kr.'), problem);
};

const text = (ore: Ore | undefined) => (ore === undefined ? '' : formatKr(ore).replace(/ kr\.|\./g, ''));

export interface CostTableOptions {
  /** Kun varer, der mangler en pris, og i rækkefølge efter betydning. */
  onlyMissing: boolean;
}

/** Varerne med kostpris i dag og sidste år, hvor hver kan rettes direkte i rækken. */
export function costTable(context: Context, redraw: () => void, options: CostTableOptions): HTMLElement {
  const own = pilot().costs;
  const w = context.world();
  const yoy = { from: DATA_RANGE.from.replace('2026', '2025'), to: DATA_RANGE.to.replace('2026', '2025') };
  const affected = new Map<string, MissingProduct>(missingProducts([w.data], DATA_RANGE, yoy).map((m) => [m.productId, m]));
  // Salg uden moms pr. vare de seneste 30 dage, også for varer med pris.
  const sales = new Map(w.report(DATA_RANGE).products.map((p) => [p.productId, p.net]));
  const rows = CATALOG.filter((c) => !options.onlyMissing || own.missing.includes(c.productId) || affected.has(c.productId))
    .sort((a, b) => options.onlyMissing
      ? (affected.get(b.productId)?.now ?? 0) + (affected.get(b.productId)?.before ?? 0) - ((affected.get(a.productId)?.now ?? 0) + (affected.get(a.productId)?.before ?? 0))
      : (sales.get(b.productId) ?? 0) - (sales.get(a.productId) ?? 0));

  const save = (id: string, change: (entry: CostEntry) => void) => { update((p) => { change((p.costs.entries[id] ??= {})); }); redraw(); };
  const state = (id: string): { label: string; kind: string } => {
    const entry = own.entries[id];
    if (entry?.now !== undefined) return { label: 'Skrevet af dig', kind: 'tag-active' };
    return own.missing.includes(id) ? { label: 'Mangler', kind: 'tag-missing' } : affected.has(id) ? { label: 'Mangler på nogle ordrer', kind: 'tag-missing' } : { label: 'Fra fil', kind: 'tag-demo' };
  };
  const row = (c: (typeof CATALOG)[number]) => {
    const entry = own.entries[c.productId] ?? {};
    const impact = affected.get(c.productId);
    const lacking = entry.now === undefined && (own.missing.includes(c.productId) || !!impact);
    const st = state(c.productId);
    const shownNow = entry.now ?? (own.missing.includes(c.productId) ? undefined : c.listCostNow);
    const before: 'unknown' | 'same' | 'own' = entry.before === 'same' ? 'same' : typeof entry.before === 'number' ? 'own' : 'unknown';
    const choice = h('select', {
      'aria-label': `Gjaldt samme pris sidste år? ${c.title}`,
      onchange: (event: Event) => {
        const v = (event.target as HTMLSelectElement).value;
        save(c.productId, (e) => { if (v === 'same') e.before = 'same'; else if (v === 'own') e.before = e.before && e.before !== 'same' ? e.before : c.listCostBefore; else delete e.before; });
      },
    },
    h('option', { value: 'unknown', selected: before === 'unknown' }, own.missing.includes(c.productId) ? 'Ved ikke endnu' : 'Som i filen'),
    h('option', { value: 'same', selected: before === 'same' }, 'Samme pris som i dag'),
    h('option', { value: 'own', selected: before === 'own' }, 'En anden pris'));
    return h('tr', { 'data-product': c.productId, class: lacking ? 'is-missing' : '' },
      h('th', { scope: 'row' }, h('span', { class: 'pc-swatch', style: `background:${c.mark}`, 'aria-hidden': 'true' }),
        h('span', {}, h('strong', {}, c.title), h('small', {}, `${c.variants} · ${c.sku}`))),
      h('td', { 'data-label': 'Salg berørt' }, impact ? [formatKr(impact.now), h('small', {}, ` i år · ${formatKr(impact.before)} sidste år`)] : sales.get(c.productId) !== undefined ? [formatKr(sales.get(c.productId)!), h('small', {}, ' seneste 30 dage')] : '–'),
      h('td', { 'data-label': 'Kostpris i dag' },
        input(`now-${c.productId}`, text(shownNow), `Kostpris i dag for ${c.title}, uden moms pr. stk.`, (value) => {
          if (value.trim() === '') { save(c.productId, (e) => { delete e.now; }); return null; }
          const ore = parseKr(value);
          if (ore === null || ore === 0) return 'Skriv et beløb som 72,50. Ukendt er ikke 0 kr.';
          if (ore >= Math.round(c.price * NET)) return `Kostprisen er højere end salgsprisen uden moms (${formatKr(Math.round(c.price * NET))}). Tjek, at beløbet er pr. stk. uden moms.`;
          save(c.productId, (e) => { e.now = ore; });
          return null;
        }),
        entry.now !== undefined ? h('span', { class: 'pc-since' },
          h('label', {}, 'Gælder fra ', h('input', { type: 'date', name: `since-${c.productId}`, value: entry.since ?? COST_YEAR_START, min: COST_YEAR_START, max: context.file.today, onchange: (event: Event) => { const value = (event.target as HTMLInputElement).value; if (value) save(c.productId, (e) => { e.since = value; }); } })),
          h('small', {}, (entry.since ?? COST_YEAR_START) > COST_YEAR_START
            ? ` Skrevet af dig. Ordrer før ${entry.since}: ${typeof entry.before === 'number' ? formatKr(entry.before) : own.missing.includes(c.productId) ? 'ukendt pris, holdes ude af fortjenesten' : 'datafilens egen pris'}. De omskrives ikke.`
            : ' Skrevet af dig. Gælder hele året; vælg en senere dato, hvis prisen først gælder derfra.'))
        : h('small', { class: 'pc-since' }, `Gælder fra ${c.since} · ${c.source}`),
        h('span', { class: 'pc-state' }, tag(st.label, st.kind), lacking && h('button', { type: 'button', class: 'link', onclick: () => save(c.productId, (e) => { e.now = c.listCostNow; if (e.before === undefined && own.missing.includes(c.productId)) e.before = c.listCostBefore; }) }, own.missing.includes(c.productId) ? 'Hent fra prisliste' : `Brug ${formatKr(c.listCostNow)} på dem`))),
      h('td', { 'data-label': 'Sidste år' }, choice,
        before === 'own' ? input(`before-${c.productId}`, text(typeof entry.before === 'number' ? entry.before : undefined), `Kostpris sidste år for ${c.title}`, (value) => {
          const ore = parseKr(value);
          if (ore === null || ore === 0) return 'Skriv et beløb som 69,00.';
          save(c.productId, (e) => { e.before = ore; });
          return null;
        }) : null,
        before === 'same' ? h('small', { class: 'pc-tag-note' }, tag('Skøn', 'tag-demo'), ' Dagens pris bruges på sidste års salg.') : null),
      );
  };
  return h('table', { class: 'pc-costs cardable', 'data-test': 'cost-table' },
    h('thead', {}, h('tr', {}, ['Vare og varenummer', 'Salg berørt', 'Kostpris i dag', 'Sidste år'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, rows.map(row)));
}

/** Samlede handlinger for alle varer i tabellen. */
export function costBulk(redraw: () => void): HTMLElement {
  const only = pilot().costs.missing;
  const fill = (both: boolean) => { pushUndo(); update((p) => { for (const c of CATALOG) { if (only.length && !only.includes(c.productId)) continue; const e = (p.costs.entries[c.productId] ??= {}); e.now = c.listCostNow; if (both) e.before = c.listCostBefore; } }); redraw(); };
  return h('p', { class: 'pc-bulk' },
    h('button', { type: 'button', class: 'button', onclick: () => fill(true) }, 'Udfyld alle fra demoens prisliste'),
    h('button', { type: 'button', class: 'button', onclick: () => { pushUndo(); update((p) => { for (const id of only) { const e = (p.costs.entries[id] ??= {}); if (e.now !== undefined) e.before = 'same'; } }); redraw(); } }, 'Sæt alle til "samme pris sidste år"'),
    h('button', { type: 'button', class: 'button', onclick: () => { pushUndo(); update((p) => { p.costs.entries = {}; }); redraw(); } }, 'Ryd det, jeg har skrevet'));
}

/** Skal opsætningen starte med manglende kostpriser? Kun øvelsen, ikke de faste demodata. */
export function startMissing(): void {
  update((p) => { if (p.costs.missing.length === 0) p.costs.missing = [...PILOT_MISSING]; });
}

const kr = (ore: Ore | null) => (ore === null ? '' : text(ore));

/** Gennemsnit pr. ordre de seneste 30 dage fra butikkens egne filer, til at svare på spørgsmålene med. */
export function averages(context: Context): { orders: number; shipping: Ore; packaging: Ore } | null {
  const report = context.world().report(DATA_RANGE);
  const orders = figures(report).orders;
  if (!orders) return null;
  return { orders, shipping: Math.round(report.totals.shipping / orders), packaging: Math.round((report.totals.packaging + report.totals.pickPack) / orders) };
}

type Answer = 'ukendt' | 'nej' | 'ja';

/** Udgifter ud over varekøb i hverdagssprog: det, der er bekræftet, det, der er skønnet, og det, der mangler. */
export function expensesForm(redraw: () => void, context?: Context, parts: readonly string[] = ['shipping', 'packaging', 'fees', 'ads', 'fixed']): HTMLElement {
  const own = pilot().expenses;
  const feeRules = source().settings().get('feeRules');
  const avg = context ? averages(context) : null;
  const answer = (key: string): Answer => (own.has.includes(key) ? 'ja' : (own.none ?? []).includes(key) ? 'nej' : 'ukendt');
  const choose = (key: string, label: string) => segmented(label, [['ukendt', 'Ved ikke endnu'], ['nej', 'Nej, ingen'], ['ja', 'Ja']] as const, answer(key), (value) => {
    update((p) => {
      p.expenses.has = p.expenses.has.filter((k) => k !== key);
      p.expenses.none = (p.expenses.none ?? []).filter((k) => k !== key);
      if (value === 'ja') p.expenses.has.push(key);
      if (value === 'nej') p.expenses.none.push(key);
    });
    redraw();
  });
  const monthly = (key: 'fixedMonthly' | 'adsMonthly', label: string) => input(key, kr(own.extras[key]), label, (value) => {
    if (value.trim() === '') { update((p) => { p.expenses.extras[key] = null; }); redraw(); return null; }
    const ore = parseKr(value);
    if (ore === null || ore === 0) return 'Skriv et beløb pr. måned som 2.500. Tom betyder, at du ikke har oplyst noget.';
    update((p) => { p.expenses.extras[key] = ore; });
    redraw();
    return null;
  });
  const section = (title: string, state: Child, body: Child, key: string) => (parts.includes(key) ? h('li', { class: 'pc-exp', 'data-exp': key },
    h('div', { class: 'pc-exp-head' }, h('h3', {}, title), state), body) : null);
  const stateOf = (key: 'ads' | 'fixed', amount: Ore | null): Child => {
    const a = answer(key);
    return a === 'ja' ? (amount ? tag('Skøn', 'tag-demo') : tag('Mangler', 'tag-missing')) : a === 'nej' ? tag('Bekræftet: ingen', 'tag-active') : tag('Ved ikke endnu', 'tag-missing');
  };
  const unknownNote = (key: string) => (answer(key) === 'ukendt' ? h('p', { class: 'muted' }, 'Tæller ikke med i resultatet endnu, så resultatet før skat kan være højere, end det i virkeligheden er.') : null);
  const today = context?.file.today ?? '9999-12-31';
  const fees = feeRules.filter((r) => r.validFrom <= today && (r.validTo === null || r.validTo >= today)).map((r) => `${r.method} ${percentText(r.basisPoints)}`).join(' · ') || 'ingen regler';
  return h('div', { class: 'pc-expenses', 'data-test': 'expenses' },
    h('p', { class: 'pc-legend-states' },
      tag('Bekræftet', 'tag-active'), ' kommer fra butikkens egne data eller er indtastet af dig. ', tag('Skøn', 'tag-demo'), ' er en sats eller et beløb, du har sat. ', tag('Mangler', 'tag-missing'), ' er ukendt og tæller aldrig som 0 kr.'),
    h('ul', { class: 'pc-exp-list' },
      section('Hvad koster det dig normalt at sende en pakke?', tag('Bekræftet', 'tag-active'),
        h('p', { class: 'muted' }, avg ? `Butikkens fragtfil siger ${formatKr(avg.shipping)} i snit pr. ordre de seneste 30 dage (${avg.orders} ordrer). Passer det ikke, så ret satserne under Omkostninger.` : 'Fragtomkostningerne kommer fra butikkens fragtfil pr. ordre. Ret satserne under Omkostninger, hvis en ordre mangler.'), 'shipping'),
      section('Hvad betaler du for emballage og pluk/pak pr. ordre?', tag('Bekræftet', 'tag-active'),
        h('p', { class: 'muted' }, avg ? `${formatKr(avg.packaging)} i snit pr. ordre, fra butikkens fil.` : 'Kommer fra butikkens fil pr. ordre.'), 'packaging'),
      section('Hvor meget betaler du for betalingsløsninger?', tag('Skøn', 'tag-demo'),
        h('div', {}, h('p', { class: 'muted' }, `Gebyret er ikke hentet fra betalingsudbyderen, så demoen skønner det med satserne: ${fees}`),
          h('p', {}, h('a', { class: 'more-link', href: '#/omkostninger?sektion=gebyrer' }, 'Ret gebyrreglerne'))), 'fees'),
      section('Har du andre annoncer end Meta og Google?', stateOf('ads', own.extras.adsMonthly),
        h('div', {}, choose('ads', 'Andre annoncer, fx Snapchat eller influencere'), unknownNote('ads'),
          answer('ads') === 'ja' ? h('div', {}, h('p', { class: 'muted' }, 'Skriv en månedlig sum. Det er et skøn, og det trækkes fra fortjenesten hver dag.'), monthly('adsMonthly', 'Andre annoncer pr. måned')) : null), 'ads'),
      section('Hvilke faste udgifter har du hver måned?', stateOf('fixed', own.extras.fixedMonthly),
        h('div', {}, choose('fixed', 'Faste udgifter ud over abonnementer, fx husleje, programmer eller løn'), unknownNote('fixed'),
          answer('fixed') === 'ja' ? h('div', {}, h('p', { class: 'muted' }, 'Abonnementer og apps ligger allerede i data. Skriv kun det, der kommer oveni, pr. måned.'), monthly('fixedMonthly', 'Andre faste udgifter pr. måned')) : null), 'fixed')));
}
