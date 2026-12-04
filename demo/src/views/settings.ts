/** "Indstillinger": butik, advarsler, mål og henvisning til omkostningsreglerne (som ligger på siden Omkostninger). Gemmes kun i browseren. */
import { adEfficiency, formatKr, formatTenths, parseKr } from '@reel/engine';
import { DATA_RANGE } from '../../data/periods.ts';
import { resetButton } from '../pilot/onboarding.ts';
import { select } from '../app/select.ts';
import { h, type Child } from '../dom.ts';
import { explainLink, explainQuality } from '../explain.ts';
import { source } from '../source.ts';
import { WARNING_KEYS, type WarningKey, type WarningRules } from '../analysis.ts';
import { goal, warningRules } from '../state.ts';
import { localNote, plural, rangeText, type Context } from '../ui.ts';

export function settings(context: Context, changed: () => void): Child {
  const report = context.report(DATA_RANGE);
  const { actual, estimated, missing } = report.dataQuality;
  return [
    h('h1', {}, 'Indstillinger'),
    h('section', { class: 'card setting', id: 'opsaetning', 'data-test': 'setup-reset' },
      h('h2', {}, 'Opsætning og demodata'),
      h('p', { class: 'muted' }, 'Gennemgå opsætningen igen, ret kostpriser og udgifter, eller nulstil alt, demoen husker i denne browser.'),
      h('p', { class: 'pd-links' }, h('a', { class: 'more-link', href: '#/start' }, 'Opsætning →'), ' ', h('a', { class: 'more-link', href: '#/omkostninger' }, 'Omkostninger →'), ' ', resetButton(changed))),
    shopSection(changed),
    goalSection(changed),
    warningSection(context, changed),
    h('section', { class: 'card setting', id: 'regler', 'data-test': 'rules-moved' },
      h('h2', {}, 'Omkostningsregler'),
      h('p', { class: 'muted' }, `Reglerne for betalingsgebyrer, fragt, emballage, pluk/pak og faste udgifter har nu deres egen side, med gyldighedsdato, forhåndsvisning og fortryd. Reglerne skønner ${plural(estimated, 'beløb', 'beløb')} i de seneste 30 dage (${actual} faktiske, ${missing} mangler).`),
      h('p', { class: 'quality-line' }, h('span', { 'data-test': 'quality' }, `${rangeText(DATA_RANGE)}: ${actual} faktiske beløb, ${estimated} skøn, ${missing} mangler.`), ' ', explainLink('datagrundlag', () => explainQuality(report))),
      h('p', { class: 'pd-links' }, h('a', { class: 'more-link', href: '#/omkostninger?sektion=gebyrer' }, 'Betalingsgebyrer →'), ' ', h('a', { class: 'more-link', href: '#/omkostninger?sektion=fragt' }, 'Fragt →'), ' ', h('a', { class: 'more-link', href: '#/omkostninger?sektion=emballage' }, 'Emballage og pluk/pak →'), ' ', h('a', { class: 'more-link', href: '#/omkostninger?sektion=faste' }, 'Faste udgifter →'))),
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
    h('p', { class: 'muted' }, 'Hvad vil du gerne have tilbage pr. måned, når alle udgifter er betalt? Overblikket viser, hvor langt du er.'),
    localNote(),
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

const plainNumber = (ore: number) => formatKr(ore).replace(' kr.', '');

function warningSection(context: Context, changed: () => void): HTMLElement {
  const current = warningRules.read();
  const ads = adEfficiency(context.report(DATA_RANGE));
  const rows: Record<WarningKey, { label: string; field?: { label: string; unit: string; value: string }; note?: string }> = {
    margin: { label: 'Fortjenstmarginen er under', field: { label: 'Grænse for fortjenstmargin i procent', unit: '%', value: formatTenths(current.margin.limit).replace(' %', '') } },
    loss: { label: 'En ordre har tabt over', field: { label: 'Grænse for tab pr. ordre i kroner', unit: 'kr.', value: plainNumber(current.loss.limit) } },
    ads: { label: 'Annoncerne giver mindre end grænsen', note: ads.breakEven === null ? 'Grænsen beregnes af perioden.' : `Grænsen beregnes: ${formatKr(ads.breakEven)} i salg pr. annoncekrone i de seneste 30 dage.` },
    cost: { label: 'Kostpris mangler på mindst', field: { label: 'Antal varelinjer uden kostpris', unit: 'varelinjer', value: String(current.cost.limit) } },
  };
  /** "27,5" → 275 tiendedele; beløb → øre; antal → heltal. null ved ugyldig tekst. */
  const read = (key: WarningKey, text: string): number | null => {
    if (key === 'loss') return parseKr(text);
    if (key === 'cost') return /^\d{1,6}$/.test(text.trim()) && Number(text) >= 1 ? Number(text) : null;
    const hundredths = parseKr(text.replace(/\s*%$/, ''));
    return hundredths === null || hundredths > 10_000 ? null : Math.round(hundredths / 10);
  };
  const error = h('p', { class: 'form-errors', role: 'alert' });
  const status = h('p', { class: 'muted', role: 'status' });
  const form = h('form', {
    class: 'warning-form', novalidate: true,
    onsubmit: (event: Event) => {
      event.preventDefault();
      const next = structuredClone(current) as WarningRules;
      const wrong: string[] = [];
      for (const key of WARNING_KEYS) {
        next[key].on = form.querySelector<HTMLInputElement>(`input[name="on-${key}"]`)!.checked;
        const input = form.querySelector<HTMLInputElement>(`input[name="${key}"]`);
        if (!input) continue;
        const value = read(key, input.value);
        input.setAttribute('aria-invalid', String(value === null));
        if (value === null) wrong.push(rows[key].field!.label);
        else next[key].limit = value;
      }
      error.textContent = wrong.length ? `Ikke gemt. Ret: ${wrong.join(', ')}.` : '';
      if (wrong.length) return;
      warningRules.write(next);
      changed();
    },
  },
    WARNING_KEYS.map((key) => {
      const { label, field, note } = rows[key];
      return h('div', { class: 'warning-row' },
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', name: `on-${key}`, checked: current[key].on }), h('span', {}, label)),
        field && h('span', { class: 'input' }, h('input', { name: key, inputmode: 'decimal', autocomplete: 'off', 'aria-label': field.label, value: field.value }), h('span', { class: 'unit' }, field.unit)),
        note && h('small', {}, note));
    }),
    error,
    h('button', { type: 'submit', class: 'button primary' }, 'Gem advarsler'),
    status);
  const on = WARNING_KEYS.filter((k) => current[k].on).length;
  status.textContent = on ? `${on} af 4 advarsler er slået til.` : 'Ingen advarsler er slået til.';
  return h('section', { class: 'card setting', id: 'advarsler' },
    h('h2', {}, 'Advarsler'),
    h('p', { class: 'muted' }, 'Udløste advarsler vises på overblikket under "Kræver din opmærksomhed" for den valgte periode. Der sendes ingen mail.'),
    localNote(),
    form);
}

/** Vælg butik. Alle butikker har de samme opdigtede ordrer, men hver sine indstillinger (regler, kostpriser, dashboard). */
function shopSection(changed: () => void): HTMLElement {
  const data = source();
  return h('section', { class: 'card setting', id: 'butik', 'data-test': 'shop-section' },
    h('h2', {}, 'Butik'),
    h('p', { class: 'muted' }, 'Hver butik har sine egne indstillinger: kostpriser, gebyrregler, øvrige regler, dashboard og opsætning. I demoen deler butikkerne de samme opdigtede ordrer; en rigtig kilde giver hver butik sine egne data.'),
    select({
      label: 'Butik', value: data.activeShop().id, className: 'cx-shop', test: 'shop-select',
      options: data.shops().map((s) => ({ value: s.id, label: s.name, hint: s.note })),
      onChange: (id) => { data.selectShop(id); changed(); },
    }),
    h('p', { class: 'muted', role: 'status' }, `Valgt: ${data.activeShop().name}. ${data.activeShop().note}.`));
}
