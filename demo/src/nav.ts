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
  { path: '/okonomi', label: 'Økonomi', icon: 'trend' },
  { path: '/likviditet', label: 'Likviditet', icon: 'cash' },
  { path: '/meta', label: 'Annoncer', icon: 'campaigns' },
  { path: '/produkter', label: 'Produkter', icon: 'products' },
  { path: '/ordrer', label: 'Ordrer', icon: 'orders' },
];
/** Det, der bruges sjældnere: i menuspalten under de faste sider og under "Mere" på mobil. */
export const EXTRA: Page[] = [];
/** Indstillinger: omkostninger, opsætning, forbindelser og konfiguration samlet ét sted. */
export const MORE: Page[] = [
  { path: '/omkostninger', label: 'Omkostninger', icon: 'coins' },
  { path: '/start', label: 'Opsætning', icon: 'check' },
  { path: '/forbindelser', label: 'Integrationer', icon: 'plug' },
  { path: '/indstillinger', label: 'Indstillinger', icon: 'settings' },
];
/** Konceptsiderne er ikke en del af hovedmenuen. De ligger under "Koncepter", så de ikke forveksles med det, der virker i dag. */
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
  : ['sammenlign', 'udvikling', 'rapporter', 'okonomi'].includes(section) ? '/okonomi'
  : section === 'planlaeg' ? '/likviditet' : section === 'tab' ? '/ordrer'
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
  const dropdown = (kind: string, summary: Child, label: string, isCurrent: boolean, items: HTMLElement[]) =>
    h('details', { class: `dropdown ${kind}` },
      h('summary', { 'aria-label': label, class: isCurrent ? 'current' : '' }, summary),
      h('div', { class: 'menu' }, h('ul', {}, items.map((item) => (item.tagName === 'LI' ? item : h('li', {}, item))))));
  const label = (text: string, kind = '') => h('li', { class: `menu-label ${kind}`.trim() }, text);

  document.querySelector('.menu-top')!.replaceChildren(...MAIN.map((p) => entry(p, current, query, true)));
  // Opsætning ligger også i menuspalten på brede skærme; tandhjulet har dem stadig, og smalle skærme bruger "Mere".
  document.querySelector('.menu-extra')!.replaceChildren(...EXTRA.map((p) => entry(p, current, query)), ...MORE.filter((p) => p.path !== '/start').map((p) => entry(p, current, query, true)));
  // Tandhjulet: opsætning og forbindelser, og på smalle skærme også det, menuspalten ellers viser.
  const concept = () => [label('Koncepter (demodata)'), ...CONCEPT.map((p) => entry(p, current, query, true))];
  document.querySelector('#tools')!.replaceChildren(
    h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Søg', title: 'Søg (Ctrl+K eller ⌘K)', 'aria-keyshortcuts': 'Control+K Meta+K', onclick: find }, icon('search')),
    dropdown('gear', icon('settings'), 'Indstillinger og forbindelser', [...MORE, ...EXTRA, ...CONCEPT].some((p) => p.path === current),
      [...MORE.map((p) => entry(p, current, query, true)),
        ...EXTRA.map((p) => h('li', { class: 'narrow-only' }, entry(p, current, query, true))), ...concept()]));

  // På mobil ligger alt ud over de fire vigtigste sider under "Mere".
  const inRest = (path: string) => [...MAIN.slice(BOTTOM), ...EXTRA, ...MORE, ...CONCEPT].some((p) => p.path === path);
  document.querySelector('.menu-bottom')!.replaceChildren(
    ...MAIN.slice(0, BOTTOM).map((p) => entry(p, current, query, true)),
    dropdown('rest', [icon('more'), h('span', {}, 'Mere')], 'Mere', inRest(current), [
      ...MAIN.slice(BOTTOM).map((p) => entry(p, current, query, true)),
      ...EXTRA.map((p) => entry(p, current, query, true)),
      ...MORE.map((p) => entry(p, current, query, true)),
      ...concept(),
    ]));
}
