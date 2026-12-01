/**
 * Opsætning, trin for trin. En gennemgang af, hvordan en butik kommer i gang: intet oprettes, forbindes
 * eller sendes. Tallene er demobutikkens egne.
 */
import { formatKr, rulesToValues } from '@reel/engine';
import { plural } from '@reel/screens';
import { logoSlot, stepList } from '@reel/screens/dom';
import { h, type Child } from '../dom.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { DEMO_RULES } from '../../data/rules.ts';
import { readRules } from '../state.ts';
import { dataTable, keepInAddress, tag, type Context } from '../ui.ts';

const STEPS = ['Opret konto', 'Forbind Shopify', 'Hent historik', 'Forbind annoncer', 'Omkostninger'];

export function setupPage(context: Context, redraw: () => void): Child {
  const asked = Number(context.query.get('trin') ?? 1);
  // Trin 6 er "Klar".
  const current = Number.isInteger(asked) && asked >= 1 && asked <= STEPS.length + 1 ? asked - 1 : 0;
  const go = (step: number) => {
    keepInAddress('/opsaetning', context.query, { trin: step === 0 ? '' : String(step + 1) });
    redraw();
    document.querySelector<HTMLElement>('.setup-step h2')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  const button = (label: string, step: number, kind = '') =>
    h('button', { type: 'button', class: `button ${kind}`.trim(), onclick: () => go(step) }, label);
  const actions = (next: string, back = true, skip?: string) => h('div', { class: 'setup-actions' },
    back && button('Tilbage', current - 1), skip && button(skip, current + 1), button(next, current + 1, 'primary'));

  return [
    h('h1', {}, 'Opsætning'),
    h('p', { class: 'note-line' }, h('strong', {}, 'En gennemgang. '), 'Demoen opretter ingen konto, forbinder intet og sender intet.'),
    h('div', { class: 'setup' },
      h('div', { class: 'setup-aside' },
        h('nav', { 'aria-label': 'Trin i opsætningen' }, stepList(STEPS, current, go)),
        h('p', {}, 'Planlagt: data opbevares i EU og kan slettes. I demoen gemmes intet uden for din browser.')),
      h('section', { class: 'setup-step', 'data-test': 'setup-step', 'data-answer': true }, step(context, current, actions))),
  ];
}

const title = (text: string, ...status: Child[]) => [h('h2', { tabindex: '-1' }, text), status.length ? h('p', { class: 'step-status' }, status) : null];

function step(context: Context, current: number, actions: (next: string, back?: boolean, skip?: string) => HTMLElement): Child {
  const { file, raw } = context;
  if (current === 0) {
    return [
      title('Opret din konto', tag('Planlagt', 'tag-planned')),
      h('p', {}, 'Butiksejeren opretter et login med arbejdsmail. Login findes ikke i demoen, så her er ingen felter at udfylde.'),
      actions('Fortsæt', false),
    ];
  }
  if (current === 1) {
    return [
      title('Forbind din Shopify-butik', tag('Bygget · afventer test', 'tag-demo')),
      h('p', {}, 'Appen beder kun om at læse ordrer og produkter. Den kan ikke ændre noget i butikken.'),
      h('div', { class: 'connect-row' }, logoSlot('Shopify'), h('div', {}, h('strong', {}, file.store), h('p', { class: 'muted' }, 'Demobutik · intet forbindes her'))),
      actions('Fortsæt'),
    ];
  }
  if (current === 2) {
    const orders = raw.orders;
    const products = new Set(orders.flatMap((o) => o.lines.map((l) => l.productId))).size;
    const refunds = orders.reduce((a, o) => a + o.refunds.length, 0);
    const missing = new Set(orders.flatMap((o) => o.lines.filter((l) => l.unitCost.ore === null).map((l) => l.title)));
    return [
      title('Vi henter din historik', tag('Planlagt', 'tag-planned')),
      h('p', {}, 'De seneste 60 dages ordrer hentes fra butikken. Ældre ordrer lægges ind fra en fil, så du kan sammenligne med sidste år.'),
      h('dl', { class: 'facts' },
        fact('Ordrer i demobutikken', `${orders.length} i år og ${file.lastYear.orders.length} året før`),
        fact('Produkter', String(products)),
        fact('Refunderinger i år', String(refunds))),
      missing.size > 0 && h('p', { class: 'setup-warning' },
        `${plural(missing.size, 'produkt mangler', 'produkter mangler')} kostpris på en ordre: ${[...missing].join(', ')}. Det kan tilføjes bagefter.`),
      actions('Fortsæt'),
    ];
  }
  if (current === 3) {
    return [
      title('Forbind dine annoncer', tag('Planlagt', 'tag-planned')),
      h('p', {}, 'Annonceudgiften trækkes fra fortjenesten. Indtil integrationerne findes, tastes forbruget ind manuelt.'),
      h('ul', { class: 'connect-list' }, ['Meta Ads', 'Google Ads', 'TikTok Ads'].map((name) =>
        h('li', {}, logoSlot(name), h('span', { class: 'muted' }, 'Planlagt integration')))),
      actions('Fortsæt', true, 'Spring over'),
    ];
  }
  if (current === 4) {
    const own = readRules();
    const values = rulesToValues(own ?? DEMO_RULES);
    const rules = own ?? DEMO_RULES;
    const fixed = context.report(DATA_RANGE).fixed;
    return [
      title('Dine omkostninger', tag(own ? 'Dine satser' : 'Opdigtede satser', 'tag-demo')),
      h('p', {}, 'Udfyld det, du kender. Resten kan rettes senere. Alle beløb er uden moms.'),
      h('dl', { class: 'facts' },
        fact('Emballage pr. ordre', amount(values['packaging'])),
        fact('Pluk og pak pr. ordre', amount(values['pickPackOrder'])),
        fact('Pluk og pak pr. vare', amount(values['pickPackItem'])),
        fact('Fragt, lille pakke (GLS)', rules.shipping.GLS?.S === undefined ? 'Mangler' : formatKr(rules.shipping.GLS.S)),
        fact('Faste udgifter, seneste 30 dage', formatKr(fixed))),
      h('p', {}, h('a', { class: 'more-link', href: '#/indstillinger' }, 'Ret reglerne i Indstillinger')),
      actions('Se mine tal'),
    ];
  }
  return [
    title('Klar. Her er dit overblik.'),
    h('p', {}, 'Overblikket viser fortjenesten, og Datasundhed viser, hvad der ikke stemmer endnu. Sporingen er planlagt og kører ikke.'),
    h('p', {}, h('a', { class: 'button primary', href: '#/' }, 'Gå til overblikket')),
    dataTable('setup-next', ['Næste skridt', 'Hvor'], [
      { head: 'Undersøg en periode, du allerede har kørt', cells: [h('a', { href: '#/kampagne?trin=1' }, 'Kampagne')] },
      { head: 'Tilføj manglende kostpris', cells: [h('a', { href: '#/ordrer?vis=mangler' }, 'Ordrer med manglende data')] },
      { head: 'Sammenlign med sidste år', cells: [h('a', { href: '#/sammenligning' }, 'Sammenligning')] },
    ]),
  ];
}

/** En tom regel er "Mangler", aldrig 0. */
const amount = (value: string | undefined) => (value ? `${value} kr.` : 'Mangler');
const fact = (label: string, value: string) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
