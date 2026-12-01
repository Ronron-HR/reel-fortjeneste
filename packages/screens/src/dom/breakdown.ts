/**
 * "Forklar tallet" som en almindelig <dialog>: regnestykket linje for linje og posterne bag det.
 * Værten giver adressen til en ordre; komponenten kender ikke appens ruter.
 */
import type { Breakdown, Item, Parts } from '../breakdown.ts';
import { h, type Child } from './h.ts';

/** null = ordren har ingen side. */
export type OrderHref = (order: number) => string | null;

/** Så mange poster vises, før gruppen foldes sammen. */
const OPEN_LIMIT = 12;

function itemRow(item: Item, orderHref: OrderHref | undefined, close: () => void): HTMLElement {
  const href = item.order !== undefined && orderHref ? orderHref(item.order) : null;
  const label = href ? h('a', { href, onclick: close }, item.label) : item.label;
  return h('li', {}, h('span', {}, label), h('span', { class: 'amount' }, item.value));
}

/** Posterne bag et tal, foldet ud, når de er få. Bruges også af andre ark. */
export function partsBlock(parts: Parts, open: boolean, orderHref: OrderHref | undefined, close: () => void): HTMLElement {
  return h('details', { class: 'sum-parts', open: open && parts.items.length <= OPEN_LIMIT },
    h('summary', {}, `${parts.title} (${parts.items.length})`),
    parts.items.length === 0 ? h('p', { class: 'muted' }, 'Ingen poster.')
      : h('ul', {}, parts.items.map((item) => itemRow(item, orderHref, close))),
    h('p', { class: 'sum-total' }, h('span', {}, `${parts.total.label} i alt`), h('span', { class: 'amount' }, parts.total.value)));
}

export function showBreakdown(found: Breakdown, orderHref?: OrderHref): HTMLDialogElement {
  document.querySelector<HTMLDialogElement>('dialog.explain-dialog')?.close();
  const dialog = h('dialog', { class: 'sheet explain-dialog', 'aria-labelledby': 'explain-title' });
  const close = () => dialog.close();
  const link: Child = found.link
    ? h('p', {}, h('a', { class: 'more-link', href: found.link.href, onclick: close }, found.link.text)) : null;
  dialog.append(...[
    h('div', { class: 'sheet-head' }, h('h2', { id: 'explain-title' }, found.title),
      h('button', { type: 'button', class: 'button small', onclick: close }, 'Luk')),
    h('p', {}, found.meaning),
    found.rows.length > 0 && h('dl', { class: 'sum-list' }, found.rows.map((r) =>
      h('div', { class: r.total ? 'total' : '' }, h('dt', {}, r.label), h('dd', { class: 'amount' }, r.value)))),
    found.parts?.map((parts, i) => partsBlock(parts, i === 0, orderHref, close)),
    found.note ? h('p', { class: 'muted' }, found.note) : null,
    link,
  ].flat().filter((node): node is HTMLElement => node instanceof Node));
  // Klik på baggrunden lukker.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  const leave = () => close();
  window.addEventListener('hashchange', leave);
  dialog.addEventListener('close', () => { window.removeEventListener('hashchange', leave); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** Et tal, man kan trykke på. Den prikkede streg viser, at der er et regnestykke bag. */
export function figureButton(value: Child, label: string, open: () => void): HTMLButtonElement {
  const shown = h('span', {}, value);
  // Skærmlæsere skal høre tallet, ikke kun at det kan forklares.
  return h('button', {
    type: 'button', class: 'explain', 'aria-label': `Forklar ${label}: ${shown.textContent}`,
    onclick: (event: Event) => { event.stopPropagation(); open(); },
  }, shown);
}
