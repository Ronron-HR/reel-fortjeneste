/**
 * Fragt, emballage/pluk-pak og faste udgifter som regler med gyldighedsdato. En ændring er en ny version, der gælder fra en dato;
 * ordrer før datoen regnes med den forrige version. Faktiske værdier i ordrerne går altid forud og røres aldrig. Ukendt er aldrig 0.
 */
import {
  applyRuleVersions, CARRIERS, isEstimate, PARCELS, RULE_FIELDS, rulesFromValues, rulesToValues, versionOn,
  type CostKey, type CostRules, type Order, type RuleField, type RuleVersion,
} from '@reel/engine';
import { factsOf } from '../../data/rules.ts';
import { TIMELINE } from '../../data/timeline.ts';
import { h } from '../dom.ts';
import { source } from '../source.ts';
import { dayYear, plural, type Context } from '../ui.ts';
import { confirmDialog, save } from './flow.ts';

export type RuleGroup = 'fragt' | 'emballage' | 'faste';

interface GroupInfo {
  id: RuleGroup;
  title: string;
  fieldGroup: RuleField['group'];
  keys: readonly CostKey[];
  intro: string;
}

export const GROUPS: Record<RuleGroup, GroupInfo> = {
  fragt: {
    id: 'fragt', title: 'Fragt', fieldGroup: 'Fragt pr. fragtfirma og pakke', keys: ['shipping'],
    intro: 'Det her er din UDGIFT til fragtfirmaet pr. pakke ekskl. moms. Det, kunden betaler for fragt i Shopify, er en indtægt og ikke det samme som udgiften: den tæller med i omsætningen, ikke her. Står den faktiske fragtomkostning i ordren, bruges den; ellers bruges satsen for fragtfirmaet og pakkestørrelsen, når fragtfirmaet er kendt.',
  },
  emballage: {
    id: 'emballage', title: 'Emballage og pluk/pak', fieldGroup: 'Emballage og pluk/pak', keys: ['packaging', 'pickPack'],
    intro: 'Omkostning pr. ordre (ekskl. moms) til emballage og til pluk og pak. Står den allerede i ordren, bruges den; ellers bruges satsen. Pluk/pak pr. vare lægges oven i satsen pr. ordre for hver vare i ordren.',
  },
  faste: {
    id: 'faste', title: 'Faste udgifter', fieldGroup: 'Faste udgifter', keys: [],
    intro: 'Faste udgifter pr. måned ekskl. moms (fx husleje og abonnementer). Beløbet fordeles dokumenteret på dagene i måneden, og kun måneder uden en faktisk fast udgift i data får reglens beløb. Andre faste udgifter og anden annoncering skrives under "Øvrige udgifter".',
  },
};

interface Draft { group: RuleGroup; values: Record<string, string>; from: string; update?: () => void }
let draft: Draft | null = null;

const fieldsOf = (group: RuleGroup): readonly RuleField[] => RULE_FIELDS.filter((f) => f.group === GROUPS[group].fieldGroup);
const strip = ({ fees: _fees, ...rest }: CostRules): RuleVersion['rules'] => rest;

/** Satserne i en version som en kort tekst. */
export function describeVersion(rules: RuleVersion['rules'], group: RuleGroup): string {
  const v = rulesToValues({ ...rules, fees: {} });
  const parts = fieldsOf(group).flatMap((f) => (v[f.key] ? [`${f.label} ${v[f.key]} ${f.unit}`] : []));
  return parts.length ? parts.join(' · ') : 'Ingen satser (ukendt)';
}

/** Stripper skønnede beløb, så en ny version kan prøves på de ordrer, den ville udfylde. */
const withoutEstimates = (order: Order, keys: readonly CostKey[]): Order => ({
  ...order,
  costs: { ...order.costs, ...Object.fromEntries(keys.filter((k) => order.costs[k].ore !== null && isEstimate({ ore: order.costs[k].ore, source: order.costs[k].source })).map((k) => [k, { ore: null, source: 'Shopify' as const }])) },
});

export interface RuleImpact { filled: number; actual: number; unknown: number; before: number }

/** Hvor mange ordrer fra datoen reglen udfylder, hvor mange har et faktisk beløb (røres ikke), og hvor mange forbliver ukendte. */
export function ruleImpact(orders: readonly Order[], versions: readonly RuleVersion[], keys: readonly CostKey[], from: string): RuleImpact {
  const out: RuleImpact = { filled: 0, actual: 0, unknown: 0, before: 0 };
  const stripped = orders.map((o) => withoutEstimates(o, keys));
  const ruled = applyRuleVersions({ orders: stripped, adSpend: [], fixedCosts: [] }, versions, factsOf, TIMELINE).orders;
  ruled.forEach((order, i) => {
    if (order.date < from) { out.before++; return; }
    const original = stripped[i]!;
    for (const key of keys) {
      if (original.costs[key].ore !== null) out.actual++;
      else if (order.costs[key].ore !== null) out.filled++;
      else out.unknown++;
    }
  });
  return out;
}

export function ruleSection(group: RuleGroup, context: Context, redraw: () => void): HTMLElement {
  const info = GROUPS[group];
  const store = source().settings();
  const versions = [...store.get('ruleVersions')].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  const today = context.file.today;
  const nowVersion = versionOn(versions, today) ?? versions[0];
  const orders = context.world().data.orders;
  const fields = fieldsOf(group);
  const open = draft?.group === group ? draft : null;

  const start = () => {
    const base = rulesToValues({ ...(nowVersion?.rules ?? { shipping: {} }), fees: {} });
    draft = { group, from: today, values: Object.fromEntries(fields.map((f) => [f.key, base[f.key] ?? ''])) };
    redraw();
  };

  const currentTable = (() => {
    const v = rulesToValues({ ...(nowVersion?.rules ?? { shipping: {} }), fees: {} });
    if (group === 'fragt') {
      return h('table', { class: 'pc-table cx-table', 'data-test': 'rules-fragt' },
        h('caption', { class: 'hidden-text' }, 'Fragtudgift pr. fragtfirma og pakke'),
        h('thead', {}, h('tr', {}, [h('th', { scope: 'col' }, 'Fragtfirma'), ...PARCELS.map((p) => h('th', { scope: 'col' }, p === 'S' ? '1 vare' : '2+ varer'))])),
        h('tbody', {}, CARRIERS.map((c) => h('tr', {}, h('th', { scope: 'row' }, c), PARCELS.map((p) => h('td', { 'data-label': p === 'S' ? '1 vare' : '2+ varer' }, v[`ship.${c}.${p}`] ? `${v[`ship.${c}.${p}`]} kr.` : h('span', { class: 'cx-unknown' }, 'Ukendt')))))));
    }
    return h('dl', { class: 'cx-values', 'data-test': `rules-${group}` }, fields.flatMap((f) => [h('dt', {}, f.label), h('dd', {}, v[f.key] ? `${v[f.key]} ${f.unit}` : h('span', { class: 'cx-unknown' }, 'Ukendt'))]));
  })();

  const editor = (() => {
    if (!open) return null;
    const d = open;
    const out = h('div', { class: 'cx-impact', 'aria-live': 'polite', 'data-test': 'rule-impact' });
    const build = (): { ok: true; versions: RuleVersion[] } | { ok: false; errors: string[] } => {
      const base = rulesToValues({ ...(versionOn(versions, d.from)?.rules ?? nowVersion?.rules ?? { shipping: {} }), fees: {} });
      const parsed = rulesFromValues({ ...base, ...d.values });
      if (!parsed.ok) return { ok: false, errors: parsed.errors.filter((e) => fields.some((f) => e.startsWith(f.label))) };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.from) || Number.isNaN(Date.parse(`${d.from}T00:00:00Z`))) return { ok: false, errors: ['Vælg en gyldig startdato.'] };
      const version: RuleVersion = { validFrom: d.from, rules: strip(parsed.rules) };
      return { ok: true, versions: [...versions.filter((v) => v.validFrom !== d.from), version].sort((a, b) => a.validFrom.localeCompare(b.validFrom)) };
    };
    const update = () => {
      const built = build();
      if (!built.ok) { out.replaceChildren(h('p', { class: 'pc-problem', role: 'alert' }, 'Satserne kan ikke gemmes endnu:'), h('ul', {}, built.errors.map((e) => h('li', {}, e)))); return; }
      if (group === 'faste') {
        out.replaceChildren(h('p', {}, h('strong', {}, 'Hvad ændres?'), ` Fra ${dayYear(d.from)} bruges beløbet i måneder uden en faktisk fast udgift i data. Måneder før datoen regnes som hidtil.`));
        return;
      }
      const hit = ruleImpact(orders, built.versions, info.keys, d.from);
      out.replaceChildren(h('p', {}, h('strong', {}, 'Hvad ændres?'),
        ` Fra ${dayYear(d.from)} udfylder satserne ${plural(hit.filled, 'beløb', 'beløb')} på ordrer uden faktisk værdi; ${plural(hit.unknown, 'beløb', 'beløb')} forbliver ukendte (fx fordi fragtfirmaet ikke kendes). `,
        `${plural(hit.actual, 'faktisk beløb', 'faktiske beløb')} og ${plural(hit.before, 'ordre', 'ordrer')} før datoen ændres ikke.`));
    };
    d.update = update;
    const input = (f: RuleField) => h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, f.label),
      h('span', { class: 'pc-field' }, h('input', {
        type: 'text', inputmode: 'decimal', autocomplete: 'off', name: f.key, value: d.values[f.key] ?? '', placeholder: 'ingen',
        oninput: (event: Event) => { d.values[f.key] = (event.target as HTMLInputElement).value; d.update?.(); },
      }), h('span', { class: 'pc-unit' }, f.unit)));
    const form = h('form', {
      class: 'cx-editor card', 'aria-label': `Ret ${info.title.toLowerCase()}`, novalidate: true, 'data-test': 'rule-editor',
      onsubmit: (event: Event) => {
        event.preventDefault();
        const built = build();
        if (!built.ok) { d.update?.(); return; }
        void save({ key: 'ruleVersions', value: built.versions, redraw, done: `${info.title}: nye satser gælder fra ${dayYear(d.from)}.` }).then((r) => { if (r.ok) { draft = null; redraw(); } });
      },
    },
    h('h3', {}, `Ret ${info.title.toLowerCase()}`),
    h('p', { class: 'muted' }, 'Tomt felt = ingen regel (ukendt, aldrig 0 kr.). Satserne gælder fra datoen; ordrer før den regnes som hidtil.'),
    h('div', { class: 'cx-grid' }, fields.map(input),
      h('label', { class: 'cx-field' }, h('span', { class: 'cx-label' }, 'Gælder fra'),
        h('input', { type: 'date', name: 'fra', value: d.from, min: TIMELINE.from, oninput: (event: Event) => { d.from = (event.target as HTMLInputElement).value; d.update?.(); } }))),
    out,
    h('div', { class: 'cx-actions' },
      h('button', { type: 'submit', class: 'button primary', 'data-test': 'rule-save' }, 'Gem satser'),
      h('button', { type: 'button', class: 'button', onclick: () => { draft = null; redraw(); } }, 'Annuller')));
    update();
    requestAnimationFrame(() => form.querySelector<HTMLInputElement>('input[type="text"]')?.focus());
    return form;
  })();

  const history = versions.length > 1 ? h('details', { class: 'pd-more', 'data-test': 'rule-history' },
    h('summary', {}, `Tidligere satser (${versions.length} versioner)`),
    h('ul', {}, versions.map((v) => h('li', {}, `Fra ${dayYear(v.validFrom)}: ${describeVersion(v.rules, group)}`, ' ',
      h('button', { type: 'button', class: 'link danger', 'aria-label': `Slet versionen fra ${dayYear(v.validFrom)}`, onclick: async () => {
        const ok = await confirmDialog({ title: 'Slet versionen?', danger: true, confirm: 'Slet', body: `Satserne fra ${dayYear(v.validFrom)} fjernes for alle grupper (fragt, emballage og faste udgifter). Ordrer fra den dato får den foregående version, eller ukendt, hvis ingen findes. Du kan fortryde bagefter.` });
        if (ok) void save({ key: 'ruleVersions', value: versions.filter((x) => x !== v), redraw, done: `Versionen fra ${dayYear(v.validFrom)} er slettet.` });
      } }))))) : null;

  return h('div', { class: 'cx-section', id: group === 'fragt' ? 'fragt' : group === 'emballage' ? 'emballage' : 'faste', 'data-section': group },
    h('p', { class: 'muted' }, info.intro),
    nowVersion ? h('p', { class: 'muted' }, `Gældende i dag: satserne fra ${dayYear(nowVersion.validFrom)}. Satserne er eksempler fra demoen, indtil du retter dem.`) : h('p', { class: 'state' }, 'Ingen satser. Beløb, der ikke står i ordrerne, er ukendte og holdes ude af fortjenesten.'),
    currentTable,
    open ? editor : h('p', { class: 'cx-actions' }, h('button', { type: 'button', class: 'button primary', 'data-test': `rule-edit-${group}`, onclick: start }, `Ret ${info.title.toLowerCase()}`)),
    history,
    null);
}
