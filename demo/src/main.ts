import '@fontsource-variable/inter';
import './style.css';
import '@reel/screens/screens.css';
import './om/tokens.css';
import './om/overview.css';
// Studio-designet ligger sidst og styrer farver, skrift og form på alle skærme.
import './studio/studio.css';
import './studio/pilot.css';
import './app/system.css';
import './app/f1.css';
import './app/f2.css';
import './costs/costs.css';
import { buildReport, computeDataset, emptyDataset, mergeImport, withShippingScenario, type Dataset, type Range } from '@reel/engine';
import { h, type Child } from './dom.ts';
import { DATA_RANGE, FULL_RANGE } from '../data/periods.ts';
import type { DemoFile } from '../data/file.ts';
import { applyExtras } from '@reel/screens';
import { applyModel, currentModel } from './costModel.ts';
import { pilot } from './pilot/state.ts';
import { worldFor } from './pilot/world.ts';
import { byCarrier } from './model.ts';
import { countUp } from './count.ts';
import { keepRounded } from './app/whole.ts';
import { composeHeader, WIDE } from './app/pageHead.ts';
import { nextTask } from './task.ts';
import { conceptTabs, drawMenus, sectionOf } from './nav.ts';
import { markSimulated, withCostScenario } from './scenario.ts';
import { clearScenarios, periodFrom, readScenario, tick } from './state.ts';
import { source as source_ } from './source.ts';
import { SHOPS } from './shops.ts';
import { settingsFor } from './settings.ts';
import { openSearch } from './search.ts';
import { endTour, startTour } from './tour.ts';
import { tourSteps } from './tourSteps.ts';
import { empty, periodPicker, type Context } from './ui.ts';
import { ads } from './views/ads.ts';
import { ask } from './views/ask.ts';
import { campaignPage } from './views/campaign.ts';
import { channelsPage } from './views/channelsPage.ts';
import { comparisonPage } from './views/comparisonPage.ts';
import { connections } from './views/connections.ts';
import { customers } from './views/customers.ts';
import { daily } from './views/daily.ts';
import { losses } from './views/losses.ts';
import { reports } from './views/reports.ts';
import { orderDetail } from './views/order.ts';
import { pricingPage } from './views/pricingPage.ts';
import { orders } from './views/orders.ts';
import { overview } from './views/overview.ts';
import { productDetail, products } from './views/products.ts';
import { settings } from './views/settings.ts';
import { setupPage } from './views/setupPage.ts';
import { start } from './views/start.ts';
import { vision } from './views/vision.ts';
import { comparePage } from './pilot/compare.ts';
import { costsPage } from './pilot/costsPage.ts';
import { overview as appOverview } from './app/overview.ts';
import { isEvent, resolveView } from './app/range.ts';
import { view as globalView } from './app/view.ts';
import { compareBar } from './app/viewBar.ts';
import { closePopovers } from './app/popover.ts';
import { resolve } from './pilot/shared.ts';
import { barRows } from './app/charts.ts';
import { wholeKr } from './app/metrics.ts';
import { metaPage } from './pilot/meta.ts';
import { onboarding } from './pilot/onboarding.ts';
import { planPage } from './pilot/plan.ts';
import { economyPage, liquidityPage } from './pilot/economy.ts';
import { trendsPage } from './pilot/trends.ts';

const TITLE = document.title;
const view = document.querySelector<HTMLElement>('#view')!;
const periodSlot = document.querySelector<HTMLElement>('#period')!;
const toolsSlot = document.querySelector<HTMLElement>('#tools')!;
const banner = document.querySelector<HTMLElement>('#simulation')!;

let source: Dataset | null = null;
/** "Til startsiden" viser forsiden, også efter en færdig opsætning. */
let landingRequested = false;
let file: DemoFile | null = null;

/** Produkter, Ordrer og Tab-analyse følger den globale periode, når de ikke er åbnet med en udtrykkelig ?periode=. */
const GLOBAL_PERIOD_PAGES = ['ordrer', 'produkter', 'tab', 'annoncer', 'kunder', 'kanaler'];
let periodNote: string | null = null;

/** Sider uden global periode: hvorfor, i én linje under titlen. */
const INDEPENDENT: Record<string, string> = {
  likviditet: 'Følger ikke periodevalget: viser din saldo og de kommende betalinger fra i dag.',
  planlaeg: 'Følger ikke periodevalget: regner fra i dag og frem.',
  omkostninger: 'Følger ikke periodevalget: omkostningerne gælder alle ordrer; en ny sats eller kostpris gælder fra en startdato, og tidligere ordrer ændres ikke.',
  indstillinger: 'Følger ikke periodevalget: indstillingerne gælder hele butikken.',
  forbindelser: 'Følger ikke periodevalget: viser status for forbindelserne lige nu.',
  start: 'Følger ikke periodevalget.',
  kampagne: 'Vælger selv sin periode (højst 60 dage, mod samme datoer sidste år). Periodevælgerens periode kan hentes i trin 1.',
};

function contextFor(query: URLSearchParams): Context {
  // Først reglerne på det, data mangler; derefter brugerens simuleringer.
  const own = pilot();
  const model = currentModel();
  const base = applyExtras(applyModel(source!, model, own.costs, FULL_RANGE), own.expenses.extras, FULL_RANGE);
  const data = withCostScenario(withShippingScenario(base, readScenario('fragt')), readScenario('kostpris'));
  const computed = computeDataset(data);
  const report: Context['report'] = (range, carrier) => markSimulated(
    buildReport(carrier ? byCarrier(computed, base, carrier) : computed, range, data));
  // Året før regnes først, når en skærm beder om det.
  let before: { data: Dataset; computed: ReturnType<typeof computeDataset> } | null = null;
  const within = (range: Range, covered: Range) => range.from >= covered.from && range.to <= covered.to;
  const covered: Context['covered'] = (range) => {
    if (within(range, file!.covered.current)) return { report: report(range), data, computed };
    if (!within(range, file!.covered.lastYear)) return null;
    if (!before) {
      const earlier = applyExtras(applyModel(file!.lastYear, model, own.costs, file!.covered.lastYear), own.expenses.extras, file!.covered.lastYear);
      before = { data: earlier, computed: computeDataset(earlier) };
    }
    return { report: buildReport(before.computed, range, before.data), ...before };
  };
  const world = () => worldFor({
    file: file!, source: source!, model, book: own.costs, extras: own.expenses.extras, shipping: readScenario('fragt'), costs: readScenario('kostpris'),
  });
  let period = periodFrom(query);
  periodNote = null;
  if (!query.get('periode')) {
    const chosen = globalView();
    const res = isEvent(chosen.period) ? null : resolveView(chosen, file!.today, file!.covered.lastYear.from);
    if (res?.a && res.a.from === DATA_RANGE.from && res.a.to === DATA_RANGE.to) period = periodFrom(new URLSearchParams());
    else if (res?.a && covered(res.a)) period = { key: 'egen', range: res.a, from: res.a.from, to: res.a.to };
    else if (res?.problem || !res?.a || chosen.period !== '30') {
      periodNote = res?.problem ?? 'Den valgte periode kan ikke vises her. Siden viser de seneste 30 dage, som er de ordrer, den har.';
    }
  }
  return { data, raw: source!, source: base, computed, query, period, report, file: file!, covered, world };
}

/** Omsætning (ekskl. moms) pr. vare i den valgte periode som almindelige søjler, over tabellen. */
function productBars(context: Context): Child {
  const found = context.period.range ? context.covered(context.period.range) : null;
  if (!found) return null;
  const rows = found.report.products.filter((p) => p.net > 0).sort((a, b) => b.net - a.net).map((p) => ({ label: p.title, now: p.net }));
  return rows.length ? h('section', { class: 'pd-q', 'data-test': 'product-bars' }, h('h2', {}, 'Salg pr. vare'), barRows({ rows, label: 'Omsætning (ekskl. moms) pr. vare', nowName: 'Omsætning (ekskl. moms)', format: wholeKr })) : null;
}

function route() {
  const [path = '', search = ''] = location.hash.slice(1).split('?');
  const [section = '', id = ''] = path.split('/').filter(Boolean);
  return { path: path || '/', section, id, query: new URLSearchParams(search) };
}

/** Så længe en simulering er gemt, siger alle sider det. */
function drawBanner() {
  const [shipping, costs] = [readScenario('fragt'), readScenario('kostpris')];
  const shop = source_().activeShop();
  const active = source?.orders.some((o) => o.id in shipping || o.lines.some((l) => l.id in costs));
  const line = (text: string, reset: () => void) => h('p', { role: 'status' }, `${text} · `,
    h('button', {
      type: 'button', class: 'link',
      onmousedown: (event: Event) => event.preventDefault(),
      onclick: () => { reset(); render(); },
    }, 'Nulstil'));
  banner.replaceChildren(...[
    active && line('Simulering aktiv', clearScenarios),
    shop.id !== SHOPS[0]?.id && h('p', { role: 'status', 'data-test': 'shop-banner' }, `Butik: ${shop.name} (${shop.note.toLowerCase()}) · `, h('button', { type: 'button', class: 'link', onclick: () => { source_().selectShop(SHOPS[0]!.id); render(); } }, `Skift til ${SHOPS[0]!.name}`)),
  ].filter((n): n is HTMLParagraphElement => !!n));
}

function draw() {
  if (!source) return;
  closePopovers();
  const { path, section, id, query } = route();
  // Gamle adresser flytter til deres nye sted; et bart "Alle nøgletal" er det nye Overblik.
  const MOVED: Record<string, string> = { sammenlign: '/okonomi?fane=resultat', udvikling: '/okonomi?fane=udvikling', rapporter: '/okonomi?fane=rapporter', planlaeg: '/likviditet?fane=planlaeg' };
  if (location.hash !== '' && !id) {
    const to = MOVED[section] ?? (section === 'noegletal' ? (query.size === 0 ? '/' : '/okonomi?fane=detaljer') : null);
    if (to) {
      const [target, extra = ''] = to.split('?');
      const merged = new URLSearchParams(extra);
      query.forEach((value, key) => { if (key !== 'fane') merged.set(key, value); });
      location.replace(`#${target}${merged.size ? `?${merged}` : ''}`);
      return;
    }
  }
  const context = contextFor(query);
  // Efter en færdig opsætning åbner appen direkte på overblikket.
  if (location.hash === '' && pilot().onboarding === 'faerdig' && !landingRequested) history.replaceState(null, '', '#/');
  // Uden adresse vises startsiden. Alle direkte links går uden om den.
  const landing = location.hash === '';
  document.body.classList.toggle('on-start', landing);
  // "Alle nøgletal" er det gamle, tætte overblik og har sin egen opbygning (klassen "om").
  const detailsTab = section === 'okonomi' && query.get('fane') === 'detaljer';
  const om = !landing && (section === 'noegletal' || (detailsTab && !!query.get('periode')));
  document.documentElement.classList.toggle('om', om);
  const TITLES: Record<string, string> = {
    '': 'Overblik', noegletal: 'Alle nøgletal', kampagne: 'Kampagne', sammenlign: 'Sammenlign', udvikling: 'Udvikling', meta: 'Annoncer',
    likviditet: 'Likviditet', planlaeg: 'Hvad har jeg råd til?', okonomi: 'Økonomi', omkostninger: 'Omkostninger', start: 'Opsætning',
  };
  document.title = !landing && section in TITLES ? `${TITLES[section]} · OviaMetric` : TITLE;
  // Kom-i-gang-listen krydser af, når siden er set.
  if (section === 'tab') tick({ tab: true });
  if (section === 'indstillinger' && query.get('sektion') === 'regler') tick({ rules: true });
  drawMenus(sectionOf(section), query, find);
  // Perioden styrer tal; startside, forbindelser, indstillinger og de faste rapporter har ingen.
  const timeless = ['', 'forbindelser', 'indstillinger', 'rapporter', 'vision', 'priser', 'opsaetning', 'kampagne', 'sammenlign', 'udvikling', 'meta', 'likviditet', 'planlaeg', 'okonomi', 'omkostninger', 'start'].includes(section) && !detailsTab;
  const globalPeriod = ((GLOBAL_PERIOD_PAGES.includes(section) && !id) || detailsTab) && !query.get('periode');
  periodSlot.replaceChildren(...(landing || timeless || globalPeriod ? [] : [periodPicker(path, context.period, query)]));
  const tour = () => {
    location.hash = '/';
    startTour(tourSteps());
  };

  let content: Child;
  if (landing) content = start(context, tour);
  else if (section === '') content = appOverview(context, render, tour);
  else if (section === 'noegletal') content = overview(context, tour, render);
  else if (section === 'sammenlign') content = comparePage(context, render);
  else if (section === 'udvikling') content = trendsPage(context, render);
  else if (section === 'meta') content = metaPage(context, render);
  else if (section === 'likviditet') content = liquidityPage(context, render);
  else if (section === 'planlaeg') content = planPage(context, render);
  else if (section === 'okonomi') content = economyPage(context, render);
  else if (section === 'omkostninger') content = costsPage(context, render);
  else if (section === 'start') content = onboarding(context, render);
  else if (section === 'forbindelser') content = connections(render);
  else if (section === 'kampagne' && !id) content = campaignPage(context, render);
  else if (section === 'indstillinger') content = settings(context, render);
  else if (section === 'sammenligning' && !id) content = comparisonPage(context, render);
  else if (section === 'kanaler' && !id) content = channelsPage(context);
  else if (section === 'priser' && !id) content = pricingPage(context);
  else if (section === 'opsaetning' && !id) content = setupPage(context, render);
  else if (section === 'ordrer' && !id) content = orders(context);
  else if (section === 'tab' && !id) content = losses(context);
  else if (section === 'rapporter' && !id) content = reports(context);
  else if (section === 'annoncer' && !id) content = ads(context);
  else if (section === 'kunder' && !id) content = customers(context);
  else if (section === 'spoerg' && !id) content = ask(context);
  else if (section === 'dagsrapport' && !id) content = daily(context, render);
  else if (section === 'vision' && !id) content = vision(tour);
  else if (section === 'ordre') content = orderDetail(id, context, () => contextFor(query), drawBanner);
  else if (section === 'produkter' && !id) content = products(context);
  else if (section === 'produkt') content = productDetail(decodeURIComponentSafe(id), context);
  else content = empty('Siden findes ikke', 'Linket peger på noget, demoen ikke har.', h('a', { href: '#/' }, 'Gå til overblikket'));

  const resolved = globalPeriod ? resolve(context) : null;
  // Søg og tandhjul kan have fået plads i sidehovedet; de flyttes tilbage, før siden tegnes igen.
  const tools = document.getElementById('tools');
  const bar = document.querySelector('.bar-top');
  if (tools && bar && tools.parentElement !== bar) bar.append(tools);
  if (bar && periodSlot.parentElement !== bar) bar.append(periodSlot);
  view.replaceChildren(h('div', {}, conceptTabs(sectionOf(section), query),
    resolved ? compareBar(context, resolved, render, { noCompare: !(detailsTab && !query.get('periode')) }) : null,
    resolved && periodNote ? h('p', { class: 'state', role: 'status', 'data-test': 'period-note' }, periodNote) : null,
    resolved && section === 'ordrer' ? h('p', { class: 'pd-links' }, h('a', { class: 'more-link', href: '#/tab' }, 'Ordrer med tab: se hvorfor →')) : null,
    content, resolved && section === 'produkter' ? productBars(context) : null));
  // Sider, der ikke følger periodevalget, siger det under titlen (krav P4).
  const independent = !landing && !id ? INDEPENDENT[section] : undefined;
  const title = view.querySelector('h1');
  if (independent && title && !title.nextElementSibling?.matches('[data-test="independent-note"]')) {
    title.after(h('p', { class: 'muted pc-independent', 'data-test': 'independent-note' }, independent));
  }
  // Ét sidehoved: titel, periode/sammenligning og faner samles ens på alle sider.
  composeHeader(view.firstElementChild as HTMLElement, document.getElementById('tools'), periodSlot);
  // Hele kroner i oversigter; detaljevisninger og indtastning viser øre.
  view.toggleAttribute('data-exact-scope', ['ordre', 'omkostninger', 'indstillinger', 'start', 'opsaetning', 'noegletal'].includes(section) || (detailsTab && !!query.get('periode')));
  keepRounded(view);
  drawBanner();
  countUp(view);
  // Siden er tegnet: bruges af browsertests til at vente på det rigtige tidspunkt.
  document.body.dataset['drawn'] = location.hash.slice(1);
  // Direkte links til et afsnit, fx #/indstillinger?sektion=maal.
  const target = query.get('sektion');
  if (target) requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: 'start' }));
}

/** En fejl på en side må aldrig give en blank skærm. */
/** Søg, tandhjul og periode flyttes ind i sidehovedet; før hver tegning (og ved fejl) går de tilbage i topbaren, så de aldrig går tabt. */
function restoreTop() {
  const bar = document.querySelector('.bar-top');
  if (!bar) return;
  if (toolsSlot.parentElement !== bar) bar.append(toolsSlot);
  if (periodSlot.parentElement !== bar) bar.append(periodSlot);
}

function render() {
  restoreTop();
  try {
    draw();
  } catch (error) {
    console.warn(error);
    restoreTop();
    view.replaceChildren(h('div', { class: 'state error', role: 'alert' },
      h('h1', {}, 'Siden kunne ikke vises'),
      h('p', {}, 'Prøv igen, eller gå til overblikket. Dine tal og valg er ikke ændret.'),
      h('div', { class: 'start-actions' },
        h('button', { type: 'button', class: 'button primary', onclick: render }, 'Prøv igen'),
        h('a', { class: 'button', href: '#/' }, 'Gå til overblikket'))));
  }
}

/** Søgningen bruger tallene, som de ser ud lige nu. */
function find(): void {
  if (source) openSearch(contextFor(route().query));
}
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
  event.preventDefault();
  find();
});

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Grå felter i samme form som siden, så den ikke hopper, når tallene kommer. */
const skeleton = () => h('div', { class: 'skeleton' },
  h('p', { class: 'muted', role: 'status' }, 'Henter demodata…'),
  h('div', { class: 'cards', 'aria-hidden': 'true' }, [0, 1, 2, 3].map(() => h('div', { class: 'bone tile' }))),
  h('div', { class: 'bone wide', 'aria-hidden': 'true' }),
  h('div', { class: 'bone low', 'aria-hidden': 'true' }));

async function load() {
  view.replaceChildren(skeleton());
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data.json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const loaded = (await response.json()) as DemoFile;
    // Browseren får et øjeblik, før siden bygges.
    await nextTask();
    file = loaded;
    source = mergeImport(emptyDataset(), loaded);
    render();
  } catch {
    view.replaceChildren(h('div', { class: 'state error', role: 'alert' },
      h('p', {}, h('strong', {}, 'Demodata kunne ikke hentes.')),
      h('p', {}, 'Tjek forbindelsen, og prøv igen.'),
      h('button', { type: 'button', class: 'button primary', onclick: () => void load() }, 'Prøv igen')));
  }
}

// "Gå til demoen" i topbaren og linket til startsiden.
document.querySelector('#about')?.addEventListener('click', (event) => {
  event.preventDefault();
  endTour();
  landingRequested = true;
  history.pushState(null, '', location.pathname);
  render();
  window.scrollTo(0, 0);
});

// Topbarens menuer (butik og periode) lukkes med Escape, ved klik udenfor og efter et valg.
const openMenus = () => [...document.querySelectorAll<HTMLDetailsElement>('.top details[open], .menu-bottom details[open], main .page-head details[open]:not(.vb-fold), main .ov-head details[open]:not(.vb-fold)')];
document.addEventListener('click', (event) => {
  const target = event.target as Element;
  for (const menu of openMenus()) if (!menu.contains(target) || target.closest('.menu a')) menu.open = false;
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  for (const menu of openMenus()) {
    menu.open = false;
    menu.querySelector('summary')?.focus();
  }
});

// Vandfaldet skifter retning mellem mobil og bred skærm.
window.matchMedia('(max-width: 640px)').addEventListener('change', () => render());
window.matchMedia(WIDE).addEventListener('change', () => render());

let lastPath = '';
window.addEventListener('hashchange', () => {
  render();
  // Ny side starter øverst; periodeskift bliver, hvor man er.
  const path = location.hash.split('?')[0]!;
  if (path !== lastPath && !location.hash.includes('sektion=')) window.scrollTo(0, 0);
  lastPath = path;
});
lastPath = location.hash.split('?')[0]!;
// En skrivning, der mislykkes, ruller indstillingen tilbage; siden skal så vise det rigtige.
for (const shop of SHOPS) settingsFor(shop).onRollback(() => render());
void load();
