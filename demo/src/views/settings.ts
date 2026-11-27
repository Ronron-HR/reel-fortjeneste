/** "Indstillinger": omkostningsreglerne, der udfylder det, data ikke har. Gemmes kun i browseren. */
import {
  CARRIERS, PAYMENT_METHODS, RULE_FIELDS, rulesFromValues, rulesToValues, type CostKey, type RuleField,
} from '@reel/engine';
import { DEMO_RULES, factsOf } from '../../data/rules.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { explainLink, explainQuality } from '../explain.ts';
import { formatKr, parseKr } from '@reel/engine';
import { goal, readRules, saveRules } from '../state.ts';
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
  const gaps = context.raw.orders.filter((o) => keys[group].some((k) => o.costs[k].ore === null));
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

  const input = (item: RuleField) => h('span', { class: 'input' },
    h('input', {
      name: item.key, inputmode: 'decimal', autocomplete: 'off', value: values[item.key] ?? '', placeholder: 'ingen',
      'aria-label': item.label,
    }),
    h('span', { class: 'unit', 'aria-hidden': 'true' }, item.unit));
  const field = (item: RuleField) => h('label', { class: 'field' }, h('span', {}, item.label), input(item));

  /** Satser med to tal pr. navn vises som en lille tabel. */
  const matrix = (headings: [string, string], rows: readonly string[], keys: (name: string) => [string, string]) => {
    const of = (key: string) => input(RULE_FIELDS.find((f) => f.key === key)!);
    return h('div', { class: 'matrix' },
      h('span', {}), headings.map((text) => h('span', { class: 'column', 'aria-hidden': 'true' }, text)),
      rows.map((name) => [h('span', { class: 'name' }, name), keys(name).map(of)]));
  };
  const body = (group: RuleField['group']) => {
    if (group === 'Betalingsgebyr pr. metode') {
      return matrix(['Procent', 'Fast beløb'], PAYMENT_METHODS, (m) => [`fee.${m}.percent`, `fee.${m}.fixed`]);
    }
    if (group === 'Fragt pr. fragtfirma og pakke') {
      return matrix(['1 vare', '2+ varer'], CARRIERS, (c) => [`ship.${c}.S`, `ship.${c}.M`]);
    }
    return h('div', { class: 'fields' }, RULE_FIELDS.filter((f) => f.group === group).map(field));
  };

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
    body(group)))),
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
    goalSection(changed),
    h('h2', { class: 'section-title', id: 'regler' }, 'Omkostningsregler'),
    answer(`Reglerne skønner ${plural(estimated, 'beløb', 'beløb')} i de seneste 30 dage`,
      'Den faktiske værdi vinder altid. Findes den ikke, bruges reglen og mærkes "Skøn". Uden regel står der "Mangler", og salget regnes ikke som fortjeneste.'),
    h('p', { class: 'quality-line' }, tag(readRules() ? 'Dine satser' : 'Opdigtede satser', 'tag-demo'), ' ',
      h('span', { 'data-test': 'quality' },
        `${rangeText(DATA_RANGE)}: ${actual} faktiske beløb, ${estimated} skøn, ${missing} mangler.`),
      ' Alle beløb ekskl. moms. Tomt felt = ingen regel. ', explainLink('datagrundlag', () => explainQuality(report))),
    form,
  ];
}

function goalSection(changed: () => void): HTMLElement {
  const current = goal.read();
  const input = h('input', {
    id: 'goal', inputmode: 'decimal', autocomplete: 'off', placeholder: 'fx 8.000', 'aria-describedby': 'goal-error',
    value: current > 0 ? formatKr(current).replace(' kr.', '') : '',
  });
  const error = h('p', { id: 'goal-error', class: 'form-errors', role: 'alert' });
  return h('section', { class: 'card setting', id: 'maal' },
    h('h2', {}, 'Månedsmål'),
    h('p', { class: 'muted' }, 'Hvad vil du gerne have tilbage pr. måned, når alle udgifter er betalt? Overblikket viser, hvor langt du er. Gemmes kun i denne browser.'),
    h('form', {
      class: 'inline-form', novalidate: true,
      onsubmit: (event: Event) => {
        event.preventDefault();
        const text = input.value.trim();
        const ore = text === '' ? 0 : parseKr(text);
        input.setAttribute('aria-invalid', String(ore === null));
        error.textContent = ore === null ? 'Skriv et beløb på 0 kr. eller mere, fx 8.000.' : '';
        if (ore === null) return;
        goal.write(ore);
        changed();
      },
    },
      h('label', { for: 'goal' }, 'Fortjenestemål pr. måned (kr.)'), input,
      h('button', { type: 'submit', class: 'button primary' }, 'Gem mål'),
      current > 0 && h('button', { type: 'button', class: 'button', onclick: () => { goal.write(0); changed(); } }, 'Fjern mål')),
    error,
    current > 0 && h('p', { role: 'status', class: 'muted' }, `Målet er ${formatKr(current)} pr. måned.`));
}
