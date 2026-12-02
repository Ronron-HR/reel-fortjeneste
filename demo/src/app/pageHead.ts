/**
 * Ét sidehoved på alle analysesider: titel (og en kort undertekst) til venstre, periode og sammenligning til højre,
 * faner lige under titlen. Siderne bygger stadig deres egne dele; her samles de i samme hoved, så mønsteret er ens
 * overalt. Overblik har sit eget hoved med samme opbygning (klassen "ov-head").
 */
import { h } from '../dom.ts';

export const WIDE = '(min-width: 1141px)';

export function composeHeader(root: HTMLElement, tools: HTMLElement | null, legacyPeriod: HTMLElement | null): void {
  const wide = window.matchMedia(WIDE).matches;
  const own = root.querySelector<HTMLElement>('.ov-head');
  if (own) {
    // Overblik: søg og tandhjul flyttes ind i hovedet på brede skærme.
    if (wide && tools) own.append(tools);
    return;
  }
  const title = root.querySelector<HTMLElement>('h1');
  if (!title) { if (wide && tools) root.prepend(h('header', { class: 'page-head' }, h('span', { class: 'ph-title' }), tools)); return; }
  const vb = root.querySelector<HTMLElement>('.vb');
  const tabs = root.querySelector<HTMLElement>('.eco-tabs, .concept-tabs');
  const crumb = root.querySelector<HTMLElement>('.crumb');
  const sub = title.nextElementSibling instanceof HTMLParagraphElement && title.nextElementSibling.classList.contains('muted') ? title.nextElementSibling : null;

  const left = h('div', { class: 'ph-title' }, title, sub);
  const right = h('div', { class: 'ph-tools' });
  if (vb) right.append(vb);
  else if (legacyPeriod && legacyPeriod.childElementCount) right.append(legacyPeriod);
  if (wide && tools) right.append(tools);
  const head = h('header', { class: 'page-head' }, left, right);

  const wrapper = title.closest('.pd-head');
  root.prepend(head);
  if (crumb) root.prepend(crumb);
  if (tabs) head.after(tabs);
  if (wrapper && !wrapper.children.length) wrapper.remove();
}
