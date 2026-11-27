import './style.css';
import { buildReport, computeDataset, emptyDataset, formatKr, mergeImport, withShippingScenario, type Dataset } from '@reel/engine';
import { h, type Child } from './dom.ts';
import { link, periodFrom, readScenario, saveScenario } from './state.ts';
import { empty, simTag, type Context } from './ui.ts';
import { orderDetail } from './views/order.ts';
import { orders } from './views/orders.ts';
import { overview } from './views/overview.ts';
import { productDetail, products } from './views/products.ts';

const view = document.querySelector<HTMLElement>('#view')!;
const nav = document.querySelector<HTMLElement>('#nav')!;
const banner = h('div', {});
view.before(banner);

let source: Dataset | null = null;

function contextFor(query: URLSearchParams): Context {
  const data = withShippingScenario(source!, readScenario());
  const computed = computeDataset(data);
  return { data, computed, query, period: periodFrom(query), report: (range) => buildReport(computed, range, data) };
}

function route() {
  const [path = '', search = ''] = location.hash.slice(1).split('?');
  const [section = '', id = ''] = path.split('/').filter(Boolean);
  return { section, id, query: new URLSearchParams(search) };
}

function drawBanner() {
  const changes = Object.entries(readScenario()).flatMap(([orderId, ore]) => {
    const order = source?.orders.find((o) => o.id === orderId);
    return order ? [`#${order.number}: ${formatKr(ore)}`] : [];
  });
  banner.replaceChildren(...(changes.length === 0 ? [] : [h('div', { class: 'scenario-banner', role: 'status' },
    h('p', {}, simTag(), ` Ændret butiksfragt på ${changes.join(', ')}`),
    h('button', { type: 'button', class: 'button', onclick: () => { saveScenario({}); render(); } }, 'Nulstil scenarie'))]));
}

function render() {
  if (!source) return;
  const { section, id, query } = route();
  const context = contextFor(query);
  const current = section === '' ? '/' : section.startsWith('ordre') ? '/ordrer' : '/produkter';
  nav.replaceChildren(...([['/', 'Overblik'], ['/ordrer', 'Ordrer'], ['/produkter', 'Produkter']] as const).map(([path, label]) =>
    h('a', { href: link(path, query), 'aria-current': path === current ? 'page' : undefined }, label)));

  let content: Child;
  if (section === '') content = overview(context);
  else if (section === 'ordrer' && !id) content = orders(context);
  else if (section === 'ordre') content = orderDetail(id, context, () => contextFor(query), drawBanner);
  else if (section === 'produkter' && !id) content = products(context);
  else if (section === 'produkt') content = productDetail(decodeURIComponentSafe(id), context);
  else content = empty('Siden findes ikke', 'Linket peger på noget, demoen ikke har.', h('a', { href: '#/' }, 'Gå til overblikket'));

  view.replaceChildren(h('div', {}, content));
  drawBanner();
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function load() {
  view.replaceChildren(h('p', { class: 'state', role: 'status' }, 'Henter demodata…'));
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data.json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    source = mergeImport(emptyDataset(), (await response.json()) as Dataset);
    render();
  } catch {
    view.replaceChildren(h('div', { class: 'state error', role: 'alert' },
      h('p', {}, h('strong', {}, 'Demodata kunne ikke hentes.')),
      h('p', {}, 'Tjek forbindelsen, og prøv igen.'),
      h('button', { type: 'button', class: 'button primary', onclick: () => void load() }, 'Prøv igen')));
  }
}

let lastPath = '';
window.addEventListener('hashchange', () => {
  render();
  // Ny side starter øverst; periodeskift bliver, hvor man er.
  const path = location.hash.split('?')[0]!;
  if (path !== lastPath) window.scrollTo(0, 0);
  lastPath = path;
});
lastPath = location.hash.split('?')[0]!;
void load();
