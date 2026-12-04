/**
 * Første gang: tre korte trin i stedet for seks. Velkommen (Shopify er allerede forbundet, fordi appen installeres
 * i butikken), kostpriserne der betyder mest, og den første indsigt. Intet kræver en konto, alt kan springes over, og
 * man kan til enhver tid gå til overblikket med foreløbige tal og rette resten bagefter. Forløbet huskes kun i denne
 * browser og kan genoptages, gennemgås og nulstilles.
 */
import { confirmSaved } from '../app/saved.ts';
import { formatKr } from '@reel/engine';
import { comparison, leads, refundStatus, trust, verdict, type ModeId } from '@reel/screens';
import { stepList } from '@reel/screens/dom';
import { CAMPAIGN_PERIODS } from '../../data/pilot.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { clearScenarios, saveRules } from '../state.ts';
import { keepInAddress, tag, type Context } from '../ui.ts';
import { clearUndo } from './costHistory.ts';
import { source } from '../source.ts';
import { impactLine } from './costsPage.ts';
import { costBulk, costTable, expensesForm, startMissing } from './costs.ts';
import { costFilter, costTools, costUndoBar } from './costTools.ts';
import { metaConnect } from './metaConnect.ts';
import { compareBar } from '../app/viewBar.ts';
import { leadList, resolve, short, trustLine, why } from './shared.ts';
import { freshPilot, pilot, resetPilot, update } from './state.ts';

export const STEPS = ['Velkommen', 'Kostpriser', 'Første indsigt'];
const LAST = STEPS.length;

/** Ældre gemte tilstande kan have et højere trinnummer. */
const mapStep = (step: number): number => Math.min(Math.max(step, 1), LAST);

/** Nulstiller alt, demoen husker, efter et ekstra tryk. */
export function resetButton(redraw: () => void): HTMLElement {
  let sure = false;
  const button = h('button', {
    type: 'button', class: 'button', 'data-test': 'reset-demo',
    onclick: () => {
      if (!sure) { sure = true; button.textContent = 'Tryk igen for at nulstille demoen'; return; }
      resetPilot();
      clearScenarios();
      clearUndo();
      saveRules(null);
      for (const key of ['feeRules', 'ruleVersions', 'costPrices', 'dashboard'] as const) void source().settings().reset(key);
      history.replaceState(null, '', location.pathname);
      redraw();
    },
  }, 'Nulstil demoen');
  return button;
}

const title = (text: string) => h('h2', { tabindex: '-1' }, text);

export function onboarding(context: Context, redraw: () => void): Child {
  const state = pilot();
  const asked = Number(context.query.get('trin'));
  const done = state.onboarding === 'faerdig' || state.onboarding === 'sprunget-over';
  const reviewing = done && asked >= 1 && asked <= LAST;
  if (done && !reviewing) return hub(state.onboarding, redraw);
  const step = reviewing ? asked : mapStep(state.step);

  const go = (next: number) => {
    if (next === LAST && step === 2 && !reviewing) defaultComparison(context);
    if (reviewing) keepInAddress('/start', context.query, { trin: next > LAST ? '' : String(next) });
    else update((p) => { p.onboarding = 'i-gang'; p.step = Math.max(1, Math.min(LAST, next)); });
    redraw();
    document.querySelector<HTMLElement>('.ob-panel h2')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  const reached = reviewing ? LAST : mapStep(state.step);
  const list = stepList(STEPS, step - 1, (i) => { if (i + 1 <= reached) go(i + 1); else confirmSaved(`Afslut trin ${step} først, så kan du gå videre til ${STEPS[i]}.`); });
  const actions = (next: string, options: { back?: boolean; skip?: string } = {}) => h('p', { class: 'ob-actions' },
    options.back !== false && step > 1 ? h('button', { type: 'button', class: 'button', onclick: () => go(step - 1) }, 'Tilbage') : null,
    options.skip ? h('button', { type: 'button', class: 'button', onclick: () => { update((p) => { p.skipped = [...new Set([...p.skipped, step])]; }); go(step + 1); } }, options.skip) : null,
    h('button', { type: 'button', class: 'button primary', onclick: () => go(step + 1) }, next));

  const body = step === 1 ? welcome(redraw, go, reviewing) : step === 2 ? costsStep(context, redraw, actions) : insight(context, go, redraw, reviewing);
  return h('div', { class: 'ob' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Opsætning'),
      h('p', { class: 'muted' }, `Trin ${step} af ${LAST}. Demoen bruger butikken Fjordlin med opdigtede tal. Intet forbindes, og intet sendes.`)),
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

/** Den første sammenligning: optakten til Black Friday, hvis begge år kan vises, ellers sidste måned. Kan skiftes i indsigten. */
function defaultComparison(context: Context): void {
  const w = context.world();
  const pick: [string, string] = ['optakt-26', 'optakt-25'];
  const ready = (id: ModeId) => comparison(id, w.today, w.range, { campaigns: CAMPAIGN_PERIODS, pick }).ready;
  update((p) => {
    p.comparison.swap = false;
    if (ready('kampagner')) { p.comparison.mode = 'kampagner'; [p.comparison.pickA, p.comparison.pickB] = pick; } else p.comparison.mode = 'sidste-maaned';
  });
}

function welcome(redraw: () => void, go: (n: number) => void, reviewing: boolean): Child {
  return [
    title('Velkommen til OviaMetric'),
    h('p', { class: 'ob-lead' }, 'OviaMetric viser, hvad din webshop tjener, hvorfor det ændrer sig, og hvad du har råd til næste gang.'),
    h('div', { class: 'ob-gain' }, h('h3', {}, 'Om få minutter kan du'),
      h('ul', {},
        h('li', {}, 'se, om du tjener mere end sidste måned og sidste år,'),
        h('li', {}, 'trykke på forskellen og se, hvor pengene blev af,'),
        h('li', {}, 'se, hvor sikre tallene er, og hvad der mangler.'))),
    h('p', { class: 'pc-status' }, h('span', {}, 'Shopify'), tag('Forbundet i demoen', 'tag-active')),
    h('p', { class: 'muted' }, 'Appen er installeret i din butik, så Shopify er allerede forbundet. Du skal ikke oprette en konto eller logge ind igen, og vi spørger ikke om noget, Shopify ved. Her: Fjordlin, 6 varer og ordrer fra 2025 og 2026 (opdigtet).'),
    h('p', { class: 'ob-actions' },
      h('button', { type: 'button', class: 'button primary', 'data-test': 'kom-i-gang', onclick: () => { if (reviewing) go(2); else { beginSetup(); redraw(); window.scrollTo(0, 0); } } }, 'Kom i gang'),
      reviewing ? null : h('button', { type: 'button', class: 'button', 'data-test': 'se-overblik', onclick: () => { startMissing(); update((p) => { p.onboarding = 'i-gang'; p.step = 2; p.meta = { status: 'not-connected', account: null }; }); location.hash = '#/'; } }, 'Se overblikket nu med foreløbige tal'),
      reviewing ? null : h('button', { type: 'button', class: 'link', onclick: () => { update((p) => { p.onboarding = 'sprunget-over'; p.costs = freshPilot().costs; p.meta = freshPilot().meta; }); location.hash = '#/'; } }, 'Se demoen med udfyldte tal')),
  ];
}

function costsStep(context: Context, redraw: () => void, actions: (next: string, o?: { skip?: string }) => HTMLElement): Child {
  const impact = impactLine(context);
  const report = context.world().report(DATA_RANGE);
  return [
    title('Kostpriser'),
    impact ? h('p', { class: 'ob-impact', 'data-test': 'ob-impact', role: 'status' }, h('strong', {}, impact.text), ` Udfyld dem for at gøre tallene sikrere. ${formatKr(report.totals.heldOut)} salg holdes ude de seneste 30 dage, til prisen er skrevet.`)
      : h('p', { class: 'ob-impact', 'data-test': 'ob-impact', role: 'status' }, h('strong', {}, 'Alle varer har en kostpris.'), ' Intet holdes ude.'),
    h('p', { class: 'muted' }, 'Kostpris pr. stk. uden moms. Appen gætter ikke og tæller aldrig en ukendt pris som 0 kr. Du kan springe over og rette senere under Omkostninger.'),
    costUndoBar(redraw),
    costBulk(redraw),
    costTools(redraw),
    costFilter(),
    costTable(context, redraw, { onlyMissing: true }),
    trustLine(report),
    impact ? h('p', { class: 'muted', 'data-test': 'ob-skip-note' }, `Springer du over: ${formatKr(report.totals.heldOut)} salg holdes ude af fortjenesten, og alle tal i appen står som foreløbige, til prisen er skrevet.`) : null,
    h('details', { class: 'pd-more' },
      h('summary', {}, 'Annoncer fra Meta (valgfrit)'),
      h('p', { class: 'muted' }, 'Uden Meta kender appen ikke din annonceudgift, og fortjenesten bliver for høj, til du taster den. Vælg en annoncekonto, eller spring over.'),
      metaConnect(redraw)),
    h('details', { class: 'pd-more' },
      h('summary', {}, 'Andre udgifter (valgfrit)'),
      expensesForm(redraw, context)),
    actions('Fortsæt', impact ? { skip: 'Spring over og gør tallene foreløbige' } : {}),
  ];
}

function insight(context: Context, go: (n: number) => void, redraw: () => void, reviewing: boolean): Child {
  const r = resolve(context);
  const bar = compareBar(context, r, redraw);
  if (!r.a?.found || !r.b?.found) {
    return [title('Første indsigt'), bar, h('p', { class: 'state' }, r.cmp.note ?? 'Vælg en sammenligning.')];
  }
  const [ra, rb] = [r.a.found.report, r.b.found.report];
  const t = trust(ra);
  const refunds = refundStatus(r.a.found.computed, r.a.range, context.file.today);
  const salesUp = ra.totals.net - rb.totals.net;
  const found = leads(ra, rb, { a: r.names[0], b: r.names[1] }, refunds.open, 2);
  return [
    title('Første indsigt'),
    bar,
    h('p', { class: 'ob-lead', 'data-answer': true, 'data-test': 'ob-verdict' }, t.level === 'preliminary' ? 'Foreløbigt: ' : '', verdict(ra, rb, r.names[1])),
    h('p', {}, `Omsætningen ekskl. moms er ${formatKr(Math.abs(salesUp))} ${salesUp >= 0 ? 'højere' : 'lavere'}. `, h('span', { class: 'muted' }, `${short(r.a.range)} mod ${short(r.b.range)}.`)),
    trustLine(ra),
    h('h3', {}, 'De største forklaringer'),
    why(context, r, { fold: true }),
    h('h3', {}, 'Det kan du undersøge nu'),
    leadList(found),
    h('p', { class: 'muted' }, 'Tallene viser, hvad der skete. De siger ikke, hvorfor kunderne handlede, og de afgør ikke alene, om du bør gentage eller stoppe noget.'),
    h('p', { class: 'ob-actions' },
      h('button', { type: 'button', class: 'button', onclick: () => go(2) }, 'Tilbage til kostpriserne'),
      h('button', { type: 'button', class: 'button primary', 'data-test': 'ob-done', onclick: () => {
        if (reviewing) { keepInAddress('/start', context.query, { trin: '' }); redraw(); return; }
        update((p) => { p.onboarding = 'faerdig'; });
        location.hash = '#/';
      } }, reviewing ? 'Tilbage til opsætningen' : 'Gå til overblikket')),
  ];
}
