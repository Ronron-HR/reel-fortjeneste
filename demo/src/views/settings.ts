/** "Indstillinger": omkostningsreglerne, der udfylder det, data ikke har. Gemmes kun i browseren. */
import {
  COST_KEYS, RULE_FIELDS, rulesFromValues, rulesToValues, type CostKey, type RuleField,
} from '@reel/engine';
import { DEMO_RULES, factsOf } from '../../data/rules.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { readRules, saveRules } from '../state.ts';
import { answer, plural, rangeText, tag, type Context } from '../ui.ts';

/** Antal ordrer i demodata, hvor en regel i gruppen har noget at udfylde. */
function usage(context: Context, group: RuleField['group']): string {
  if (group === 'Faste udgifter') {
    return 'Demodata har faktiske faste udgifter i september, oktober og november, så reglen bruges ikke her.';
  }
  const keys: Record<Exclude<RuleField['group'], 'Faste udgifter'>, CostKey[]> = {
    'Emballage og pluk/pak': ['packaging', 'pickPack'],
    'Betalingsgebyr pr. metode': ['paymentFee'],
    'Fragt pr. fragtfirma og pakke': ['shipping'],
  };
  const gaps = context.raw.orders.filter((o) => keys[group].some((k) => COST_KEYS.includes(k) && o.costs[k].ore === null));
  if (gaps.length === 0) return 'Demodata har faktiske værdier på alle ordrer, så reglen ændrer intet her.';
  const text = `Udfylder ${plural(gaps.length, 'ordre', 'ordrer')} i demodata (fra 24. sep.).`;
  if (group !== 'Betalingsgebyr pr. metode') return text;
  const methods = ['Kort', 'MobilePay', 'Klarna']
    .map((m) => `${m} ${gaps.filter((o) => factsOf(o).method === m).length}`);
  return `${text} ${methods.join(', ')}.`;
}

export function settings(context: Context, changed: () => void): Child {
  const values = rulesToValues(readRules() ?? DEMO_RULES);
  const report = context.report(DATA_RANGE);
  const { actual, estimated, missing } = report.dataQuality;
  const errors = h('div', { class: 'form-errors', role: 'alert' });
  const status = h('p', { class: 'muted', role: 'status' });

  const field = (item: RuleField) => h('label', { class: 'field' },
    h('span', {}, item.label),
    h('span', { class: 'input' },
      h('input', { name: item.key, inputmode: 'decimal', autocomplete: 'off', value: values[item.key] ?? '', placeholder: 'ingen regel' }),
      h('span', { class: 'unit', 'aria-hidden': 'true' }, item.unit)));

  const groups = [...new Set(RULE_FIELDS.map((f) => f.group))];
  const form = h('form', {
    class: 'rules', novalidate: true,
    onsubmit: (event: Event) => {
      event.preventDefault();
      const data = new FormData(form);
      const next = Object.fromEntries(RULE_FIELDS.map((f) => [f.key, String(data.get(f.key) ?? '')]));
      const parsed = rulesFromValues(next);
      if (!parsed.ok) {
        errors.replaceChildren(h('p', {}, h('strong', {}, 'Reglerne er ikke gemt.')),
          h('ul', {}, parsed.errors.map((e) => h('li', {}, e))));
        status.textContent = '';
        return;
      }
      saveRules(parsed.rules);
      changed();
    },
  },
  h('div', { class: 'rule-groups' }, groups.map((group) => h('fieldset', { class: 'card' },
    h('legend', {}, h('h2', {}, group)),
    h('p', { class: 'muted' }, usage(context, group)),
    h('div', { class: 'fields' }, RULE_FIELDS.filter((f) => f.group === group).map(field))))),
  errors,
  h('div', { class: 'start-actions' },
    h('button', { type: 'submit', class: 'button primary' }, 'Gem regler'),
    h('button', {
      type: 'button', class: 'button',
      onclick: () => { saveRules(null); changed(); },
    }, 'Nulstil til demoens regler')),
  status);

  if (readRules()) status.textContent = 'Du bruger dine egne regler. De er kun gemt i denne browser.';

  return [
    h('h1', {}, 'Indstillinger'),
    answer('Omkostningsregler',
      'For hvert beløb bruges den faktiske værdi. Findes den ikke, bruges reglen og mærkes "Skøn". Uden regel står der "Mangler", og salget regnes ikke som fortjeneste.'),
    h('p', { class: 'quality-line' }, tag('Opdigtede satser', 'tag-demo'), ' ',
      h('span', { 'data-test': 'quality' },
        `${rangeText(DATA_RANGE)}: ${actual} faktiske beløb, ${estimated} skøn, ${missing} mangler.`)),
    h('p', { class: 'muted' }, 'Alle beløb ekskl. moms. Et tomt felt betyder ingen regel. Er kun procent eller fast beløb udfyldt, er det andet 0.'),
    form,
  ];
}
