/**
 * Første gang: seks trin, der hver siger, hvorfor de er der, hvad der skal bruges, hvad der kan springes over,
 * og hvad der sker bagefter. Intet forbindes, og intet beder om en konto: Shopify er allerede forbundet, fordi
 * appen installeres i butikken. Forløbet huskes kun i denne browser og kan genoptages, gennemgås og nulstilles.
 */
import { formatKr } from '@reel/engine';
import { comparison, leads, refundStatus, trust, verdict, type Comparison, type ModeId } from '@reel/screens';
import { stepList } from '@reel/screens/dom';
import { CAMPAIGN_PERIODS } from '../../data/pilot.ts';
import { h, type Child } from '../dom.ts';
import { clearScenarios, saveRules } from '../state.ts';
import { keepInAddress, tag, type Context } from '../ui.ts';
import { impactLine } from './costsPage.ts';
import { costBulk, costTable, expensesForm, startMissing } from './costs.ts';
import { metaConnect } from './metaConnect.ts';
import { leadList, resolve, short, trustLine, why } from './shared.ts';
import { freshPilot, pilot, resetPilot, update } from './state.ts';
import { DATA_RANGE } from '../../data/periods.ts';

export const STEPS = ['Velkommen', 'Datakilder', 'Kostpriser', 'Andre udgifter', 'Første sammenligning', 'Første indsigt'];

/** Nulstiller alt, demoen husker, efter et ekstra tryk. */
export function resetButton(redraw: () => void): HTMLElement {
  let sure = false;
  const button = h('button', {
    type: 'button', class: 'button', 'data-test': 'reset-demo',
    onclick: () => {
      if (!sure) { sure = true; button.textContent = 'Tryk igen for at nulstille demoen'; return; }
      resetPilot();
      clearScenarios();
      saveRules(null);
      history.replaceState(null, '', location.pathname);
      redraw();
    },
  }, 'Nulstil demoen');
  return button;
}

const title = (text: string) => h('h2', { tabindex: '-1' }, text);

/** Hvorfor, hvad der skal bruges, hvad der kan springes over, og hvad der sker bagefter. */
const why4 = (items: { why: string; needs: string; skip: string; next: string }) => h('dl', { class: 'ob-why' },
  h('div', {}, h('dt', {}, 'Hvorfor'), h('dd', {}, items.why)),
  h('div', {}, h('dt', {}, 'Det skal vi bruge'), h('dd', {}, items.needs)),
  h('div', {}, h('dt', {}, 'Kan springes over?'), h('dd', {}, items.skip)),
  h('div', {}, h('dt', {}, 'Bagefter'), h('dd', {}, items.next)));

export function onboarding(context: Context, redraw: () => void): Child {
  const state = pilot();
  const asked = Number(context.query.get('trin'));
  const done = state.onboarding === 'faerdig' || state.onboarding === 'sprunget-over';
  const reviewing = done && asked >= 1 && asked <= 6;
  if (done && !reviewing) return hub(state.onboarding, redraw);
  const step = reviewing ? asked : state.step;

  const go = (next: number) => {
    if (reviewing) keepInAddress('/start', context.query, { trin: next > 6 ? '' : String(next) });
    else update((p) => { p.onboarding = 'i-gang'; p.step = Math.max(1, Math.min(6, next)); });
    redraw();
    document.querySelector<HTMLElement>('.ob-panel h2')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  const reached = reviewing ? 6 : state.step;
  const list = stepList(STEPS, step - 1, (i) => { if (i + 1 <= reached) go(i + 1); });
  const actions = (next: string, options: { back?: boolean; skip?: string; disabled?: boolean; onNext?: () => void } = {}) => h('p', { class: 'ob-actions' },
    options.back !== false && step > 1 ? h('button', { type: 'button', class: 'button', onclick: () => go(step - 1) }, 'Tilbage') : null,
    options.skip ? h('button', { type: 'button', class: 'button', onclick: () => { update((p) => { p.skipped = [...new Set([...p.skipped, step])]; }); go(step + 1); } }, options.skip) : null,
    h('button', { type: 'button', class: 'button primary', disabled: options.disabled === true, onclick: () => { options.onNext?.(); go(step + 1); } }, next));

  const body = step === 1 ? welcome(redraw, go, reviewing)
    : step === 2 ? sources(redraw, actions)
      : step === 3 ? costsStep(context, redraw, actions)
        : step === 4 ? expensesStep(redraw, actions)
          : step === 5 ? firstChoice(context, redraw, go)
            : insight(context, go, redraw, reviewing);
  return h('div', { class: 'ob' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Opsætning'),
      h('p', { class: 'muted' }, `Trin ${step} af 6. Demoen bruger butikken Fjordlin med opdigtede tal. Intet forbindes, og intet sendes.`)),
    h('nav', { class: 's-steps', 'aria-label': 'Trin i opsætningen' }, list),
    h('section', { class: 'ob-panel', 'data-test': 'ob-step', 'data-step': String(step) }, body),
    h('p', { class: 'local-note' }, 'Dine valg gemmes kun i denne browser. Du kan til enhver tid vende tilbage eller nulstille demoen.'));
}

/** Efter opsætningen: et overblik, hvor hvert trin kan gennemgås igen. */
function hub(kind: string, redraw: () => void): Child {
  const state = pilot();
  const status = (n: number) => (state.skipped.includes(n) ? tag('Sprunget over', 'tag-planned') : tag('Gennemført', 'tag-active'));
  return h('div', { class: 'ob' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Opsætning'),
      h('p', { class: 'muted' }, kind === 'sprunget-over' ? 'Du sprang opsætningen over og ser demoen med udfyldte tal. Start den, når du vil se, hvordan en ny butik kommer i gang.' : 'Opsætningen er færdig. Ret noget, eller gennemgå et trin igen.')),
    kind === 'sprunget-over' ? h('p', {}, h('button', { type: 'button', class: 'button primary', onclick: () => { beginSetup(); redraw(); } }, 'Start opsætningen')) : null,
    h('ol', { class: 'ob-hub' }, STEPS.map((name, i) => h('li', {}, h('a', { href: `#/start?trin=${i + 1}` }, `${i + 1}. ${name}`), kind === 'sprunget-over' ? null : status(i + 1)))),
    h('p', { class: 'pd-links' }, h('a', { class: 'more-link', href: '#/' }, 'Til overblikket →'), ' ', h('a', { class: 'more-link', href: '#/omkostninger' }, 'Ret kostpriser og udgifter →'), ' ', resetButton(redraw)),
    h('p', { class: 'local-note' }, 'Dine valg gemmes kun i denne browser.'));
}

/** Starter forløbet: butikken har ikke udfyldt kostpriser, og Meta er ikke forbundet. */
function beginSetup(): void {
  startMissing();
  update((p) => { p.onboarding = 'i-gang'; p.step = 2; p.skipped = []; p.meta = { status: 'not-connected', account: null }; });
}

function welcome(redraw: () => void, go: (n: number) => void, reviewing: boolean): Child {
  return [
    title('Velkommen til OviaMetric'),
    h('p', { class: 'ob-lead' }, 'OviaMetric viser, hvad din webshop tjener, hvorfor det ændrer sig, og om tallene kan stoles på.'),
    h('div', { class: 'ob-gain' }, h('h3', {}, 'Når du er færdig, kan du'),
      h('ul', {},
        h('li', {}, 'se, om du tjener mere end sidste måned og sidste år,'),
        h('li', {}, 'trykke på forskellen og se, hvor pengene blev af,'),
        h('li', {}, 'se, hvilke tal der er sikre, og hvad der mangler.'))),
    h('p', {}, 'Det tager omkring ti minutter. Du skal ikke oprette en konto eller logge ind igen: appen åbner i din Shopify, og vi spørger ikke om noget, Shopify allerede ved.'),
    h('p', { class: 'ob-actions' },
      h('button', { type: 'button', class: 'button primary', 'data-test': 'kom-i-gang', onclick: () => { if (reviewing) go(2); else { beginSetup(); redraw(); window.scrollTo(0, 0); } } }, 'Kom i gang'),
      reviewing ? null : h('button', { type: 'button', class: 'button', onclick: () => { update((p) => { p.onboarding = 'sprunget-over'; p.costs = freshPilot().costs; p.meta = freshPilot().meta; }); location.hash = '#/'; } }, 'Se demoen uden opsætning')),
    h('p', { class: 'muted' }, 'Demoen bruger butikken Fjordlin med opdigtede tal. Intet forbindes.'),
  ];
}

function sources(redraw: () => void, actions: (next: string, o?: { skip?: string; disabled?: boolean }) => HTMLElement): Child {
  const status = pilot().meta.status;
  return [
    title('Datakilder'),
    why4({
      why: 'Salget kommer fra Shopify og annonceudgiften fra Meta. Uden dem kan fortjenesten ikke regnes.',
      needs: 'Shopify er allerede forbundet. Vælg den annoncekonto, du bruger til Meta.',
      skip: 'Ja, Meta kan springes over. Så kender appen ikke din annonceudgift, og fortjenesten bliver for høj, til du taster den.',
      next: 'Vi henter historikken og spørger bagefter, hvad dine varer koster.',
    }),
    h('div', { class: 'ob-source' },
      h('p', { class: 'pc-status' }, h('span', {}, 'Shopify'), tag('Forbundet i demoen', 'tag-active')),
      h('p', { class: 'muted' }, 'Forbundet gennem installationen af appen. Du skal ikke gøre noget. Her: Fjordlin, 6 varer og ordrer fra 2025 og 2026 (opdigtet).')),
    metaConnect(redraw),
    actions('Fortsæt', { skip: status === 'connected' ? undefined : 'Spring Meta over', disabled: status === 'connecting' || status === 'importing' }),
  ];
}

function costsStep(context: Context, redraw: () => void, actions: (next: string, o?: { skip?: string }) => HTMLElement): Child {
  const impact = impactLine(context);
  const report = context.world().report(DATA_RANGE);
  return [
    title('Kostpriser'),
    why4({
      why: 'Uden kostpris kan en vares fortjeneste ikke regnes. Appen gætter ikke og tæller aldrig en ukendt pris som 0 kr.',
      needs: 'Hvad hver vare koster dig pr. stk. uden moms, og om samme pris gjaldt sidste år.',
      skip: 'Ja. Varer uden pris holdes ude af fortjenesten, og tallene står som foreløbige, til du udfylder dem.',
      next: 'Du kan altid rette en pris under Omkostninger. Så regnes alle tal om med det samme.',
    }),
    impact ? h('p', { class: 'ob-impact', 'data-test': 'ob-impact', role: 'status' }, h('strong', {}, impact.text), ` ${formatKr(report.totals.heldOut)} salg holdes ude de seneste 30 dage.`)
      : h('p', { class: 'ob-impact', 'data-test': 'ob-impact', role: 'status' }, h('strong', {}, 'Alle varer har en kostpris.'), ' Intet holdes ude.'),
    costBulk(redraw),
    costTable(context, redraw, { onlyMissing: true }),
    trustLine(report),
    impact ? h('p', { class: 'muted', 'data-test': 'ob-skip-note' }, `Springer du over: ${formatKr(report.totals.heldOut)} salg holdes ude af fortjenesten, og alle tal i appen står som foreløbige, til prisen er skrevet.`) : null,
    actions('Fortsæt', impact ? { skip: 'Spring over og gør tallene foreløbige' } : {}),
  ];
}

function expensesStep(redraw: () => void, actions: (next: string, o?: { skip?: string }) => HTMLElement): Child {
  return [
    title('Andre udgifter'),
    why4({
      why: 'Fragt, gebyrer, annoncer og faste udgifter er det, der skiller salg fra fortjeneste.',
      needs: 'Kun det, der gælder dig. Resten spørger vi ikke om.',
      skip: 'Ja. Det, du ikke ved, kan være et skøn, og det, du ikke har, behøver du ikke skrive.',
      next: 'Skønnede udgifter står som skøn i alle tal, til de er afløst af rigtige beløb.',
    }),
    expensesForm(redraw),
    actions('Fortsæt', { skip: 'Spring over' }),
  ];
}

const CHOICES: { id: ModeId; label: string; pick?: [string, string] }[] = [
  { id: 'kampagner', label: 'Optakt til Black Friday (kampagne)', pick: ['optakt-26', 'optakt-25'] },
  { id: 'black-friday', label: 'Black Friday' },
  { id: 'black-week', label: 'Black Week' },
  { id: 'sidste-maaned', label: 'Sidste måned' },
  { id: 'sidste-aar', label: 'Samme periode sidste år' },
  { id: 'egen', label: 'Egne perioder' },
];

function firstChoice(context: Context, redraw: () => void, go: (n: number) => void): Child {
  const w = context.world();
  const own = pilot().comparison;
  const preview = (id: ModeId, pick?: [string, string], custom?: { a: { from: string; to: string }; b: { from: string; to: string } }): Comparison =>
    comparison(id, w.today, w.range, { campaigns: CAMPAIGN_PERIODS, pick, custom });
  let chosen: ModeId = CHOICES.find((c) => preview(c.id, c.pick).ready)?.id ?? 'sidste-maaned';
  const fields = ['a-fra', 'a-til', 'b-fra', 'b-til'].map((n, i) => h('label', {}, ['Ny periode fra', 'til', 'Sammenlignes med fra', 'til'][i]!,
    h('input', { type: 'date', name: n, value: [own.a || '2026-11-01', own.b || '2026-11-22', own.from || '2025-11-01', own.to || '2025-11-22'][i]! })));
  const form = h('form', { class: 'pc-custom ob-custom', hidden: true }, fields);
  const problem = h('p', { class: 'state error', role: 'alert', hidden: true });
  const dates = h('p', { class: 'ob-dates', 'aria-live': 'polite', 'data-test': 'ob-dates' });
  const custom = () => {
    const v = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value;
    return { a: { from: v('a-fra'), to: v('a-til') }, b: { from: v('b-fra'), to: v('b-til') } };
  };
  const draw = () => {
    form.hidden = chosen !== 'egen';
    const c = preview(chosen, CHOICES.find((x) => x.id === chosen)?.pick, chosen === 'egen' ? custom() : undefined);
    problem.textContent = c.ready ? '' : (c.note ?? '');
    problem.hidden = c.ready;
    dates.replaceChildren(...(c.ready && c.a && c.b ? [h('strong', {}, `${c.aName}: `), short(c.a), ' mod ', h('strong', {}, `${c.bName}: `), short(c.b), ...(c.note ? [h('small', {}, ` ${c.note}`)] : [])] : []));
    next.disabled = !c.ready;
  };
  form.addEventListener('input', draw);
  const next = h('button', {
    type: 'button', class: 'button primary', 'data-test': 'ob-see',
    onclick: () => {
      const c = CHOICES.find((x) => x.id === chosen);
      const dated = chosen === 'egen' ? custom() : null;
      update((p) => {
        p.comparison.mode = chosen; p.comparison.swap = false;
        if (c?.pick) { [p.comparison.pickA, p.comparison.pickB] = c.pick; }
        if (dated) { p.comparison.a = dated.a.from; p.comparison.b = dated.a.to; p.comparison.from = dated.b.from; p.comparison.to = dated.b.to; }
      });
      redraw();
      go(6);
    },
  }, 'Se resultatet') as HTMLButtonElement;
  const option = (c: (typeof CHOICES)[number]) => {
    const found = preview(c.id, c.pick);
    const closed = !found.ready && c.id !== 'egen';
    return h('li', { class: closed ? 'closed' : '' }, h('label', {},
      h('input', { type: 'radio', name: 'foerste', value: c.id, checked: c.id === chosen, disabled: closed, onchange: () => { chosen = c.id; draw(); } }),
      h('span', { class: 'ob-opt' }, c.label, c.id === 'kampagner' && found.ready ? tag('Foreslået', 'tag-demo') : null),
      h('small', {}, found.ready && found.a && found.b ? `${short(found.a)} mod ${short(found.b)}` : c.id === 'egen' ? 'Vælg dine egne datoer' : found.note ?? '')));
  };
  const out = [
    title('Hvad vil du undersøge?'),
    why4({
      why: 'Én sammenligning, du kender, er den hurtigste vej til at se, om tallene stemmer med din fornemmelse.',
      needs: 'Et valg. Datoerne for begge perioder står under hvert valg.',
      skip: 'Nej, men du kan skifte sammenligning bagefter.',
      next: 'Du får resultatet, forklaringen og hvad du kan undersøge videre.',
    }),
    h('ul', { class: 's-options', 'data-test': 'ob-options' }, CHOICES.map(option)),
    form, problem, dates,
    h('p', { class: 'muted' }, 'Black Friday følger dagen, ikke datoen, så fredag møder fredag. En kampagne, der stadig kører, tæller kun lige så mange dage som den anden. Det, der ikke er sket endnu, kan ikke vælges.'),
    h('p', { class: 'ob-actions' }, h('button', { type: 'button', class: 'button', onclick: () => go(4) }, 'Tilbage'), next),
  ];
  draw();
  return out;
}

function insight(context: Context, go: (n: number) => void, redraw: () => void, reviewing: boolean): Child {
  const r = resolve(context);
  if (!r.a?.found || !r.b?.found) {
    return [title('Første indsigt'), h('p', { class: 'state' }, r.cmp.note ?? 'Vælg en sammenligning.'), h('p', {}, h('button', { type: 'button', class: 'button', onclick: () => go(5) }, 'Vælg en anden'))];
  }
  const [ra, rb] = [r.a.found.report, r.b.found.report];
  const t = trust(ra);
  const refunds = refundStatus(r.a.found.computed, r.a.range, context.file.today);
  const salesUp = ra.totals.net - rb.totals.net;
  const found = leads(ra, rb, { a: r.names[0], b: r.names[1] }, refunds.open, 2);
  return [
    title('Første indsigt'),
    h('p', { class: 'ob-lead', 'data-answer': true, 'data-test': 'ob-verdict' }, t.level === 'preliminary' ? 'Foreløbigt: ' : '', verdict(ra, rb, r.names[1])),
    h('p', {}, `Salget uden moms er ${formatKr(Math.abs(salesUp))} ${salesUp >= 0 ? 'højere' : 'lavere'}. `, h('span', { class: 'muted' }, `${short(r.a.range)} mod ${short(r.b.range)}.`)),
    trustLine(ra),
    h('h3', {}, 'De største forklaringer'),
    why(context, r),
    h('h3', {}, 'Det kan du undersøge nu'),
    leadList(found),
    h('p', { class: 'muted' }, 'Tallene viser, hvad der skete. De siger ikke, hvorfor kunderne handlede, og de afgør ikke alene, om du bør gentage eller stoppe noget.'),
    h('p', { class: 'ob-actions' },
      h('button', { type: 'button', class: 'button', onclick: () => go(5) }, 'Vælg en anden sammenligning'),
      h('button', { type: 'button', class: 'button primary', 'data-test': 'ob-done', onclick: () => {
        if (reviewing) { keepInAddress('/start', context.query, { trin: '' }); redraw(); return; }
        update((p) => { p.onboarding = 'faerdig'; });
        location.hash = '#/';
      } }, reviewing ? 'Tilbage til opsætningen' : 'Gå til overblikket')),
  ];
}
