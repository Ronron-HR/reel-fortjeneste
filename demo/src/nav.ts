/** Menuerne: seks sider og fanen "Koncept" øverst, tandhjul til det øvrige. På smalle skærme fire sider og "Mere" nederst. */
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
  { path: '/kampagne', label: 'Kampagne', icon: 'campaign' },
  { path: '/ordrer', label: 'Ordrer', icon: 'orders' },
  { path: '/produkter', label: 'Produkter', icon: 'products' },
  { path: '/tab', label: 'Tab-analyse', icon: 'losses' },
  { path: '/rapporter', label: 'Rapporter', icon: 'reports' },
];
/** Skærmene fra designlærredet. De står i deres egen gruppe i menuspalten og nås på mobil fra overblikket. */
export const EXTRA: Page[] = [
  { path: '/sammenligning', label: 'Sammenligning', icon: 'reports' },
  { path: '/kanaler', label: 'Annoncer og sporing', icon: 'campaigns' },
  { path: '/priser', label: 'Pris', icon: 'info' },
  { path: '/opsaetning', label: 'Opsætning', icon: 'settings' },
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
  { path: '/vision', label: 'Vision', icon: 'vision' },
];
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
  const badge = () => h('span', { class: 'tab-badge' }, 'Demodata');
  const dropdown = (kind: string, summary: Child, label: string, isCurrent: boolean, items: HTMLElement[]) =>
    h('details', { class: `dropdown ${kind}` },
      h('summary', { 'aria-label': label, class: isCurrent ? 'current' : '' }, summary),
      h('div', { class: 'menu' }, h('ul', {}, items.map((item) => h('li', {}, item)))));
  const concept = h('a', { class: 'concept-tab', href: link(CONCEPT[0]!.path, query), 'aria-current': inConcept(current) ? 'page' : undefined },
    h('span', {}, 'Koncept'), ' ', badge());

  document.querySelector('.menu-top')!.replaceChildren(...MAIN.map((p) => entry(p, current, query)), concept);
  document.querySelector('.menu-extra')!.replaceChildren(...EXTRA.map((p) => entry(p, current, query)));
  document.querySelector('#tools')!.replaceChildren(
    h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Søg', title: 'Søg (Ctrl+K eller ⌘K)', 'aria-keyshortcuts': 'Control+K Meta+K', onclick: find }, icon('search')),
    dropdown('gear', icon('settings'), 'Indstillinger og forbindelser', MORE.some((p) => p.path === current),
      MORE.map((p) => entry(p, current, query, true))));

  // På mobil ligger alt ud over de fire vigtigste sider under "Mere".
  const vision = CONCEPT.find((p) => p.path === '/vision')!;
  const [settings, connections] = MORE as [Page, Page];
  const inRest = (path: string) => [...MAIN.slice(BOTTOM), ...MORE, ...CONCEPT].some((p) => p.path === path);
  const conceptEntry = h('a', {
    class: 'concept-entry', href: link(CONCEPT[0]!.path, query),
    'aria-current': inConcept(current) && current !== vision.path ? 'page' : undefined,
  }, icon('concept'), h('span', {}, 'Koncept'), ' ', badge());
  document.querySelector('.menu-bottom')!.replaceChildren(
    ...MAIN.slice(0, BOTTOM).map((p) => entry(p, current, query, true)),
    dropdown('rest', [icon('more'), h('span', {}, 'Mere')], 'Mere', inRest(current), [
      ...MAIN.slice(BOTTOM).map((p) => entry(p, current, query, true)), conceptEntry,
      ...[vision, connections, settings].map((p) => entry(p, current, query, true)),
    ]));
}
