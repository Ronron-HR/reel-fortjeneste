/** Menuerne: fem sider og fanen "Koncept" øverst, tandhjul til det øvrige. På smalle skærme nederst med "Mere". */
import { h, type Child } from './dom.ts';
import { icon, type IconName } from './icons.ts';
import { link } from './state.ts';

export interface Page {
  path: string;
  label: string;
  icon: IconName;
}

export const MAIN: Page[] = [
  { path: '/', label: 'Overblik', icon: 'overview' },
  { path: '/ordrer', label: 'Ordrer', icon: 'orders' },
  { path: '/produkter', label: 'Produkter', icon: 'products' },
  { path: '/tab', label: 'Tab-analyse', icon: 'losses' },
  { path: '/rapporter', label: 'Rapporter', icon: 'reports' },
];
export const MORE: Page[] = [
  { path: '/indstillinger', label: 'Indstillinger', icon: 'settings' },
  { path: '/forbindelser', label: 'Forbindelser', icon: 'plug' },
];
/** Konceptsiderne ligger samlet under fanen "Koncept", så de ikke forveksles med det, der virker i dag. */
export const CONCEPT: Page[] = [
  { path: '/annoncer', label: 'Annoncer', icon: 'campaigns' },
  { path: '/kunder', label: 'Kunder', icon: 'customers' },
  { path: '/spoerg', label: 'Spørg dine tal', icon: 'ask' },
  { path: '/dagsrapport', label: 'Daglig opsummering', icon: 'phone' },
];
export const VISION: Page = { path: '/vision', label: 'Vision', icon: 'vision' };
const BOTTOM = 4;

/** Den side i menuen, adressen hører til. */
export const sectionOf = (section: string): string => section === '' ? '/'
  : section === 'ordre' ? '/ordrer' : section === 'produkt' ? '/produkter' : `/${section}`;

const inConcept = (path: string) => CONCEPT.some((p) => p.path === path);

const entry = (page: Page, current: string, query: URLSearchParams, withIcon = false) =>
  h('a', { href: link(page.path, query), 'aria-current': page.path === current ? 'page' : undefined },
    withIcon && icon(page.icon), h('span', {}, page.label));

/** Underfanerne øverst på hver konceptside. null på andre sider. */
export const conceptTabs = (current: string, query: URLSearchParams): HTMLElement | null =>
  inConcept(current)
    ? h('nav', { class: 'concept-tabs', 'aria-label': 'Konceptsider' }, CONCEPT.map((p) => entry(p, current, query)))
    : null;

export function drawMenus(current: string, query: URLSearchParams, find: () => void): void {
  const dropdown = (kind: string, summary: Child, label: string, pages: Page[]) =>
    h('details', { class: `dropdown ${kind}` },
      h('summary', { 'aria-label': label, class: pages.some((p) => p.path === current) ? 'current' : '' }, summary),
      h('div', { class: 'menu' }, h('ul', {}, pages.map((p) => h('li', {}, entry(p, current, query, true))))));
  const concept = (withIcon: boolean) =>
    h('a', { class: 'concept-tab', href: link(CONCEPT[0]!.path, query), 'aria-current': inConcept(current) ? 'page' : undefined },
      withIcon && icon('concept'), h('span', {}, 'Koncept'), ' ', h('span', { class: 'tab-badge' }, 'Demodata'));

  document.querySelector('.menu-top')!.replaceChildren(...MAIN.map((p) => entry(p, current, query)), concept(false));
  document.querySelector('#tools')!.replaceChildren(
    h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Søg', title: 'Søg (Ctrl+K eller ⌘K)', 'aria-keyshortcuts': 'Control+K Meta+K', onclick: find }, icon('search')),
    dropdown('gear', icon('settings'), 'Indstillinger og forbindelser', MORE));
  document.querySelector('#vision-nav')!.replaceChildren(entry(VISION, current, query));
  const rest = [...MAIN.slice(BOTTOM), ...MORE];
  document.querySelector('.menu-bottom')!.replaceChildren(
    ...MAIN.slice(0, BOTTOM).map((p) => entry(p, current, query, true)),
    concept(true),
    dropdown('rest', [icon('more'), h('span', {}, 'Mere')], 'Mere', rest));
}
