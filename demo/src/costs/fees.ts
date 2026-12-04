/**
 * Betalingsgebyrer: regler pr. betalingsmetode med procent, fast beløb, tillæg, beregningsgrundlag (inkl./ekskl. moms, med/uden
 * fragt), valuta og gyldighed. Forhåndsvisning efter hvert tastetryk. En ny sats afslutter den gamle dagen før, så ordrer før
 * startdatoen regnes som før. Satsen står aldrig i koden: den kommer fra butikkens indstillinger.
 */
import {
  feeBase, feeOf, formatKr, isEstimate, parseKr, previewFee, supersede, validateFeeRule, vatOnSale, type Order, type PaymentFeeRule,
} from '@reel/engine';
import { methodOf } from '../../data/payments.ts';
import { select, type SelectOption } from '../app/select.ts';
import { h } from '../dom.ts';
import { source } from '../source.ts';
import { dayYear, plural, tag, type Context } from '../ui.ts';
import { confirmDialog, resetDoc, save } from './flow.ts';

export const METHODS = ['MobilePay', 'Shopify Payments', 'Stripe', 'PayPal', 'Klarna', 'Kort', 'Andet'] as const;
const CURRENCIES = ['DKK', 'EUR', 'SEK', 'NOK', 'USD'] as const;

export const percentText = (basisPoints: number): string => `${Math.floor(basisPoints / 100)},${String(basisPoints % 100).padStart(2, '0')} %`;
const plain = (ore: number): string => formatKr(ore).replace(' kr.', '');
export const basisText = (r: Pick<PaymentFeeRule, 'includeVat' | 'includeShipping'>): string =>
  `${r.includeVat ? 'inkl. moms' : 'ekskl. moms'}, ${r.includeShipping ? 'med fragt' : 'uden fragt'}`;
const period = (r: PaymentFeeRule): string => `fra ${dayYear(r.validFrom)}${r.validTo ? ` til ${dayYear(r.validTo)}` : ''}`;

/** Kladden, der overlever, at siden tegnes igen (en valgliste tegner siden forfra). */
interface Draft {
  mode: 'new' | 'successor' | 'fix';
  /** Reglen, der rettes eller afløses. */
  from: PaymentFeeRule | null;
  id: string;
  method: string;
  percent: string;
  fixed: string;
  extra: string;
  includeVat: boolean;
  includeShipping: boolean;
  confirmed: boolean;
  currency: string;
  validFrom: string;
  validTo: string;
  sample: string;
  /** Sat af formularen, så felterne kan opdatere forhåndsvisningen uden at tegne siden forfra. */
  update?: () => void;
}

let draft: Draft | null = null;

const isNode = <T>(n: T | null): n is T => n !== null;
const kr = (ore: number): string => (ore === 0 ? '' : plain(ore));

function blank(today: string): Draft {
  return {
    mode: 'new', from: null, id: crypto.randomUUID(), method: 'MobilePay', percent: '', fixed: '', extra: '',
    includeVat: true, includeShipping: true, confirmed: false, currency: 'DKK', validFrom: today, validTo: '', sample: '1.000',
  };
}

function successor(rule: PaymentFeeRule, today: string): Draft {
  return {
    mode: 'successor', from: rule, id: crypto.randomUUID(), method: rule.method, percent: percentText(rule.basisPoints).replace(' %', ''), fixed: kr(rule.fixedOre), extra: kr(rule.extraOre),
    includeVat: rule.includeVat, includeShipping: rule.includeShipping, confirmed: rule.basisConfirmed, currency: rule.currency,
    validFrom: today > rule.validFrom ? today : rule.validFrom, validTo: '', sample: '1.000',
  };
}

function fixing(rule: PaymentFeeRule): Draft {
  return { ...successor(rule, rule.validFrom), mode: 'fix', id: rule.id, validFrom: rule.validFrom, validTo: rule.validTo ?? '' };
}

/** Læser kladden til en regel, eller de fejl, der står i vejen. */
export function ruleFromDraft(d: Draft): { rule: PaymentFeeRule; errors: string[] } {
  const errors: string[] = [];
  const percent = d.percent.trim() === '' ? null : parseKr(d.percent.replace(/\s*%$/, ''));
  if (percent === null) errors.push('Skriv procenten som 1,6.');
  const money = (text: string, label: string): number => {
    if (text.trim() === '') return 0;
    const ore = parseKr(text);
    if (ore === null) { errors.push(`${label}: skriv et beløb som 1,80.`); return 0; }
    return ore;
  };
  const rule: PaymentFeeRule = {
    id: d.id, method: d.method, basisPoints: percent ?? 0, fixedOre: money(d.fixed, 'Fast beløb'), extraOre: money(d.extra, 'Tillæg pr. ordre'),
    includeVat: d.includeVat, includeShipping: d.includeShipping, basisConfirmed: d.confirmed, currency: d.currency, validFrom: d.validFrom, validTo: d.validTo === '' ? null : d.validTo,
  };
  for (const problem of validateFeeRule(rule)) if (!(percent === null && problem.field === 'basisPoints')) errors.push(problem.message);
  return { rule, errors };
}

interface Impact { later: number; actual: number; earlier: number; noData: boolean }

/** Hvad en regel for metoden rammer: ordrer fra startdatoen uden faktisk gebyr, faktiske (røres ikke) og ordrer før (røres ikke). */
export function impactOf(orders: readonly Order[], method: string, from: string, to: string | null): Impact {
  const mine = orders.filter((o) => methodOf(o) === method);
  const inside = (o: Order) => o.date >= from && (to === null || o.date <= to);
  const actual = (o: Order) => o.costs.paymentFee.ore !== null && !isEstimate({ ore: o.costs.paymentFee.ore, source: o.costs.paymentFee.source });
  return {
    later: mine.filter((o) => inside(o) && !actual(o)).length,
    actual: mine.filter((o) => inside(o) && actual(o)).length,
    earlier: mine.filter((o) => o.date < from).length,
    noData: mine.length === 0,
  };
}

const explain = (): HTMLElement => h('div', { class: 'cx-tiers', 'data-test': 'fee-tiers' },
  h('p', {}, h('strong', {}, 'Sådan vælges gebyret for en ordre')),
  h('ol', {},
    h('li', {}, tag('Faktisk', 'tag-active'), ' Gebyret står i ordren fra Shopify eller en import. Det bruges altid og trækkes kun én gang.'),
    h('li', {}, tag('Regel', 'tag-active'), ' Findes der intet faktisk gebyr, bruges din regel for betalingsmetoden, som gælder på ordrens dato. Er grundlaget bekræftet, er det en regel; ellers er det et skøn.'),
    h('li', {}, tag('Skøn', 'tag-demo'), ' Er grundlaget ikke bekræftet, mærkes tallet som skøn overalt. Findes ingen regel, er gebyret ', h('strong', {}, 'ukendt'), ' (aldrig 0 kr.), og ordren holdes ude af fortjenesten.')));

function previewBox(d: Draft, context: Context): HTMLElement {
  const box = h('div', { class: 'cx-preview', 'aria-live': 'polite', 'data-test': 'fee-preview' });
  const impact = h('div', { class: 'cx-impact', 'aria-live': 'polite', 'data-test': 'fee-impact' });
  const orders = context.world().data.orders;
  const update = () => {
    const { rule, errors } = ruleFromDraft(d);
    const sample = parseKr(d.sample) ?? 100_000;
    if (errors.length) {
      box.replaceChildren(h('p', { class: 'pc-problem', role: 'alert' }, 'Reglen kan ikke gemmes endnu:'), h('ul', {}, errors.map((e) => h('li', {}, e))));
      impact.replaceChildren();
      return;
    }
    const base = d.includeVat ? sample : sample - vatOnSale(sample);
    const preview = previewFee(base, rule);
    const parts = [`${percentText(rule.basisPoints)} af ${formatKr(base)}`, rule.fixedOre ? `+ ${formatKr(rule.fixedOre)} fast` : '', rule.extraOre ? `+ ${formatKr(rule.extraOre)} tillæg` : ''].filter(Boolean);
    const latest = [...orders].reverse().find((o) => methodOf(o) === rule.method && o.shippingCharge.status !== 'missing');
    box.replaceChildren(...[
      h('p', { class: 'cx-calc' }, `${parts.join(' ')} = `, h('strong', {}, formatKr(preview.total)),
        h('span', { class: 'muted' }, d.includeVat ? ` (kundens betaling er ${formatKr(sample)} inkl. moms)` : ` (kundens betaling er ${formatKr(sample)} inkl. moms; ekskl. moms er grundlaget ${formatKr(base)})`)),
      latest ? h('p', { class: 'muted' }, `På den seneste ordre betalt med ${rule.method} (nr. ${latest.number}, ${dayYear(latest.date)}): grundlag ${formatKr(feeBase(latest, rule))} (${basisText(rule)}), gebyr ${formatKr(feeOf(feeBase(latest, rule), rule))}`)
        : h('p', { class: 'muted' }, `Ingen ordrer i eksempeldata er betalt med ${rule.method}, så reglen kan ikke afprøves på en rigtig ordre endnu.`),
      rule.basisConfirmed ? null : h('p', { class: 'cx-skoen' }, tag('Skøn', 'tag-demo'), ' Grundlaget er ikke bekræftet, så gebyrer efter denne regel mærkes som skøn.'),
      rule.currency !== 'DKK' ? h('p', { class: 'cx-skoen' }, tag('Bemærk', 'tag-missing'), ` Reglen er i ${rule.currency}. Eksempeldata er i danske kroner, så reglen bruges ikke på dem, og der regnes ikke automatisk om.`) : null].filter(isNode));
    const hit = impactOf(orders, rule.method, rule.validFrom, rule.validTo);
    const old = d.mode === 'successor' && d.from ? `Den gamle regel (${percentText(d.from.basisPoints)}, ${period(d.from)}) afsluttes dagen før.` : '';
    impact.replaceChildren(...[
      h('p', {}, h('strong', {}, 'Hvad ændres?'), ` ${hit.noData ? 'Ingen ordrer i eksempeldata bruger metoden endnu. ' : ''}`,
        `Fra ${dayYear(rule.validFrom)} får ${plural(hit.later, 'ordre', 'ordrer')} med ${rule.method} et nyt gebyr (dem uden faktisk gebyr). `,
        `${plural(hit.earlier, 'ordre', 'ordrer')} før datoen og ${plural(hit.actual, 'ordre', 'ordrer')} med faktisk gebyr ændres ikke. ${old}`),
      d.mode === 'fix' ? h('p', { class: 'pc-problem' }, 'Du retter en fejl i den eksisterende regel. Det ændrer også ordrer, som reglen allerede har givet et gebyr, fra reglens startdato.') : null].filter(isNode));
  };
  update();
  d.update = update;
  return h('div', {}, box, impact);
}

function editor(context: Context, redraw: () => void): HTMLElement | null {
  const d = draft;
  if (!d) return null;
  const store = source().settings();
  const today = context.file.today;
  const title = d.mode === 'new' ? 'Ny gebyrregel' : d.mode === 'successor' ? `Ny sats for ${d.method}` : `Ret regel for ${d.method}`;
  const text = (name: string, label: string, value: string, unit: string, opts: { hint?: string; key: 'percent' | 'fixed' | 'extra' | 'sample' }) =>
    h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, label),
      h('span', { class: 'pc-field' }, h('input', {
        type: 'text', inputmode: 'decimal', autocomplete: 'off', name, value, 'aria-describedby': opts.hint ? `${name}-hint` : undefined,
        oninput: (event: Event) => { d[opts.key] = (event.target as HTMLInputElement).value; d.update?.(); },
      }), h('span', { class: 'pc-unit' }, unit)),
      opts.hint ? h('small', { id: `${name}-hint` }, opts.hint) : null);
  const choose = (label: string, value: string, options: SelectOption[], set: (v: string) => void, test: string) =>
    h('div', { class: 'cx-field' }, h('span', { class: 'cx-label', 'aria-hidden': 'true' }, label), select({ label, value, options, onChange: (v) => { set(v); redraw(); }, test }));
  const date = (name: string, label: string, value: string, key: 'validFrom' | 'validTo', hint: string) =>
    h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, label),
      h('input', { type: 'date', name, value, 'aria-describedby': `${name}-hint`, oninput: (event: Event) => { d[key] = (event.target as HTMLInputElement).value; d.update?.(); } }),
      h('small', { id: `${name}-hint` }, hint));
  const form = h('form', {
    class: 'cx-editor card', 'aria-labelledby': 'fee-editor-title', novalidate: true, 'data-test': 'fee-editor',
    onsubmit: (event: Event) => {
      event.preventDefault();
      const { rule, errors } = ruleFromDraft(d);
      if (errors.length) { d.update?.(); form.querySelector<HTMLElement>('[data-test="fee-preview"] [role="alert"]')?.focus(); return; }
      const current = store.get('feeRules');
      const next = d.mode === 'fix' ? { rules: current.map((r) => (r.id === rule.id ? rule : r)), closed: [], replaced: [] } : supersede(current, rule);
      void save({
        key: 'feeRules', value: next.rules, redraw,
        done: d.mode === 'fix' ? `Reglen for ${rule.method} er rettet.` : `${rule.method} ${percentText(rule.basisPoints)} gælder fra ${dayYear(rule.validFrom)}.`,
      }).then((result) => { if (result.ok) { draft = null; redraw(); } });
    },
  },
  h('h3', { id: 'fee-editor-title' }, title),
  d.mode === 'successor' && d.from ? h('p', { class: 'muted' }, `Den nuværende sats (${percentText(d.from.basisPoints)}, ${basisText(d.from)}) afsluttes dagen før startdatoen. Ordrer før datoen regnes som hidtil.`) : null,
  d.mode === 'fix' ? h('p', { class: 'pc-problem' }, 'Rettelse af en fejl i en eksisterende regel. Vil du ændre satsen fra en dato, så vælg "Ny sats" i stedet.') : null,
  h('div', { class: 'cx-grid' },
    choose('Betalingsmetode', d.method, METHODS.map((m) => ({ value: m, label: m })), (v) => { d.method = v; }, 'fee-method'),
    text('percent', 'Procent af grundlaget', d.percent, '%', { key: 'percent', hint: 'Fx 1,6 for 1,6 %.' }),
    text('fixed', 'Fast beløb pr. transaktion', d.fixed, 'kr.', { key: 'fixed' }),
    text('extra', 'Tillæg pr. ordre (valgfrit)', d.extra, 'kr.', { key: 'extra', hint: 'Fx valutagebyr. Lægges oven i.' }),
    choose('Moms i grundlaget', d.includeVat ? 'inkl' : 'ekskl', [{ value: 'inkl', label: 'Inkl. moms' }, { value: 'ekskl', label: 'Ekskl. moms' }], (v) => { d.includeVat = v === 'inkl'; }, 'fee-vat'),
    choose('Fragt i grundlaget', d.includeShipping ? 'med' : 'uden', [{ value: 'med', label: 'Med kundens fragt' }, { value: 'uden', label: 'Uden fragt' }], (v) => { d.includeShipping = v === 'med'; }, 'fee-ship'),
    choose('Valuta', d.currency, CURRENCIES.map((c) => ({ value: c, label: c })), (v) => { d.currency = v; }, 'fee-currency'),
    date('from', 'Gælder fra', d.validFrom, 'validFrom', d.mode === 'fix' ? 'Startdatoen for reglen.' : `Normalt i dag (${dayYear(today)}). Tidligere ordrer regnes som før.`),
    date('to', 'Gælder til (valgfrit)', d.validTo, 'validTo', 'Tom = til en ny regel tager over.')),
  h('label', { class: 'cx-check' }, h('input', { type: 'checkbox', name: 'confirmed', checked: d.confirmed, onchange: (event: Event) => { d.confirmed = (event.target as HTMLInputElement).checked; d.update?.(); } }),
    h('span', {}, 'Grundlaget er bekræftet (jeg har set aftalen eller en faktura). Uden hak mærkes gebyrerne som skøn.')),
  text('sample', 'Eksempel: kundens betaling inkl. moms', d.sample, 'kr.', { key: 'sample', hint: 'Bruges kun til forhåndsvisningen.' }),
  previewBox(d, context),
  h('div', { class: 'cx-actions' },
    h('button', { type: 'submit', class: 'button primary', 'data-test': 'fee-save' }, d.mode === 'fix' ? 'Gem rettelsen' : 'Gem regel'),
    h('button', { type: 'button', class: 'button', onclick: () => { draft = null; redraw(); } }, 'Annuller')));
  requestAnimationFrame(() => form.querySelector<HTMLInputElement>('input[name="percent"]')?.focus());
  return form;
}

export function feeSection(context: Context, redraw: () => void): HTMLElement {
  const store = source().settings();
  const rules = store.get('feeRules');
  const today = context.file.today;
  const orders = context.world().data.orders;
  const rows = [...rules].sort((a, b) => a.method.localeCompare(b.method, 'da') || a.validFrom.localeCompare(b.validFrom));
  const open = (next: Draft) => { draft = next; redraw(); };
  const remove = async (rule: PaymentFeeRule) => {
    const hit = impactOf(orders, rule.method, rule.validFrom, rule.validTo);
    const ok = await confirmDialog({
      title: `Slet reglen for ${rule.method}?`, danger: true, confirm: 'Slet regel',
      body: `${plural(hit.later, 'ordre', 'ordrer')} uden faktisk gebyr får ukendt gebyr (ikke 0 kr.) og holdes ude af fortjenesten, til en ny regel er sat. Du kan fortryde bagefter.`,
    });
    if (ok) void save({ key: 'feeRules', value: rules.filter((r) => r.id !== rule.id), redraw, done: `Reglen for ${rule.method} er slettet.` });
  };
  const table = rows.length === 0
    ? h('p', { class: 'state', 'data-test': 'fee-empty' }, 'Ingen gebyrregler. Gebyrer, der ikke står i ordrerne, er ukendte og holdes ude af fortjenesten. Tilføj en regel for at skønne dem.')
    : h('table', { class: 'pc-table cardable cx-table', 'data-test': 'fee-rules' },
      h('caption', { class: 'hidden-text' }, 'Gebyrregler pr. betalingsmetode'),
      h('thead', {}, h('tr', {}, ['Metode', 'Sats', 'Grundlag', 'Gælder', 'Status', 'Ordrer', 'Handling'].map((t) => h('th', { scope: 'col' }, t === 'Handling' ? h('span', { class: 'hidden-text' }, t) : t)))),
      h('tbody', {}, rows.map((rule) => {
        const ended = rule.validTo !== null && rule.validTo < today;
        const hit = impactOf(orders, rule.method, rule.validFrom, rule.validTo);
        const sats = `${percentText(rule.basisPoints)}${rule.fixedOre ? ` + ${formatKr(rule.fixedOre)}` : ''}${rule.extraOre ? ` + ${formatKr(rule.extraOre)} tillæg` : ''}`;
        return h('tr', { 'data-rule': rule.id, class: ended ? 'is-ended' : '' },
          h('th', { scope: 'row' }, rule.method, rule.currency !== 'DKK' ? h('small', {}, rule.currency) : null),
          h('td', { 'data-label': 'Sats' }, sats),
          h('td', { 'data-label': 'Grundlag' }, basisText(rule)),
          h('td', { 'data-label': 'Gælder' }, period(rule), ended ? h('small', {}, 'Afsluttet') : null),
          h('td', { 'data-label': 'Status' }, rule.basisConfirmed ? tag('Regel', 'tag-active') : tag('Skøn', 'tag-demo'), h('small', {}, rule.basisConfirmed ? 'Grundlag bekræftet' : 'Grundlag ubekræftet')),
          h('td', { 'data-label': 'Ordrer' }, hit.noData ? 'Ingen i eksempeldata' : `${hit.later + hit.actual}`, hit.noData ? null : h('small', {}, `${hit.actual} har faktisk gebyr`)),
          h('td', { class: 'cx-row-actions' },
            h('button', { type: 'button', class: 'button', 'aria-label': `Ny sats for ${rule.method} (${percentText(rule.basisPoints)})`, onclick: () => open(successor(rule, today)) }, 'Ny sats'),
            h('button', { type: 'button', class: 'link', 'aria-label': `Ret fejl i reglen for ${rule.method} (${percentText(rule.basisPoints)})`, onclick: () => open(fixing(rule)) }, 'Ret fejl'),
            h('button', { type: 'button', class: 'link danger', 'aria-label': `Slet reglen for ${rule.method} (${percentText(rule.basisPoints)})`, onclick: () => void remove(rule) }, 'Slet')));
      })));
  const custom = store.isCustom('feeRules');
  return h('div', { class: 'cx-section', id: 'gebyrer', 'data-section': 'gebyrer' },
    h('p', { class: 'muted' }, 'Hvert gebyr regnes af en regel for betalingsmetoden. Satserne her er eksempler fra demoen, og grundlaget (moms og fragt) er ikke bekræftet af nogen butik. MobilePay 1,6 % er blot et eksempel: indtast din egen aftale.'),
    explain(),
    h('p', { class: 'cx-callout', 'data-test': 'fee-nochange' }, h('strong', {}, 'Ændringer rammer ikke gamle ordrer.'), ' En ny sats gælder fra en dato, og den gamle afsluttes dagen før. Ordrer før datoen og ordrer med faktisk gebyr regnes uændret.'),
    table,
    draft ? editor(context, redraw) : h('p', { class: 'cx-actions' },
      h('button', { type: 'button', class: 'button primary', 'data-test': 'fee-add', onclick: () => open(blank(today)) }, 'Tilføj gebyrregel'),
      custom ? h('button', { type: 'button', class: 'button', onclick: async () => {
        const ok = await confirmDialog({ title: 'Gendan standardreglerne?', danger: true, confirm: 'Gendan', body: 'Dine egne gebyrregler fjernes, og demoens eksempelsatser bruges igen. Du kan fortryde bagefter.' });
        if (ok) void resetDoc('feeRules', redraw, 'Standardreglerne for gebyrer er gendannet.');
      } }, 'Gendan standard') : null));
}

