/**
 * Én fælles popover til periodevælger, sammenligning og forklaringer (ⓘ). Den ligger i `document.body` (en "portal"),
 * er absolut/fast placeret ud for sit anker og tager derfor aldrig plads i sidens layout: gridets mål er de samme, før og
 * efter den åbnes. På smalle skærme er den et bottom sheet med mørk baggrund. Escape, klik udenfor og ny navigation
 * lukker den; fokus går ind i den, bliver i den og vender tilbage til ankeret.
 */
import { h } from '../dom.ts';
import { icon } from '../icons.ts';

export const SHEET_QUERY = '(max-width: 640px)';
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export interface PopoverOptions {
  /** Det element, popoveren hører til (knappen). Den placeres ud for det, og fokus vender tilbage til det. */
  anchor: HTMLElement;
  /** Overskrift, som også er dialogens navn. */
  title: string;
  body: HTMLElement;
  /** Bredde på computer i px (mindst muligt; begrænses til skærmen). */
  width?: number;
  /** Fastsæt til højre kant af ankeret i stedet for venstre. */
  alignEnd?: boolean;
  /** Fokus ved åbning: som standard første element i indholdet. */
  initialFocus?: () => HTMLElement | null;
  onClose?: () => void;
  testId?: string;
  /** Uden overskrift og lukkeknap: en lille menu, der lukker ved valg, Escape og klik udenfor. */
  menu?: boolean;
}

export interface OpenPopover { close: (refocus?: boolean) => void; root: HTMLElement }

let current: OpenPopover | null = null;

/** Lukker den åbne popover, fx når siden tegnes igen. Fokus flyttes ikke. */
export function closePopovers(): void {
  current?.close(false);
}

export function openPopover(options: PopoverOptions): OpenPopover {
  current?.close(false);
  const sheet = (): boolean => window.matchMedia(SHEET_QUERY).matches;
  const { anchor } = options;
  const titleId = `pop-title-${Math.random().toString(36).slice(2, 8)}`;
  const backdrop = h('div', { class: 'pop-backdrop' });
  const closeButton = h('button', { type: 'button', class: 'icon-button pop-close', 'aria-label': 'Luk', onclick: () => api.close(true) }, icon('close'));
  const root = options.menu
    ? h('div', { class: 'pop pop-menu', role: 'dialog', 'aria-label': options.title, 'data-test': options.testId ?? 'popover' }, h('div', { class: 'pop-body' }, options.body))
    : h('div', { class: 'pop', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'data-test': options.testId ?? 'popover' },
      h('div', { class: 'pop-head' }, h('strong', { id: titleId }, options.title), closeButton),
      h('div', { class: 'pop-body' }, options.body));
  const holder = h('div', { class: 'pop-layer' }, backdrop, root);

  const place = (): void => {
    holder.classList.toggle('is-sheet', sheet());
    if (sheet()) { root.style.cssText = ''; return; }
    const box = anchor.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(options.width ?? 360, window.innerWidth - 2 * margin);
    root.style.width = `${width}px`;
    const left = options.alignEnd ? box.right - width : box.left;
    root.style.left = `${Math.max(margin, Math.min(left, window.innerWidth - width - margin))}px`;
    const below = window.innerHeight - box.bottom - margin - 6;
    const above = box.top - margin - 6;
    const useAbove = below < 260 && above > below;
    root.style.maxHeight = `${Math.max(200, useAbove ? above : below)}px`;
    if (useAbove) { root.style.top = ''; root.style.bottom = `${window.innerHeight - box.top + 6}px`; }
    else { root.style.bottom = ''; root.style.top = `${box.bottom + 6}px`; }
  };

  let closed = false;
  const api: OpenPopover = {
    root,
    close: (refocus = true) => {
      if (closed) return;
      closed = true;
      window.removeEventListener('resize', place);
      document.removeEventListener('keydown', onKey, true);
      holder.remove();
      anchor.setAttribute('aria-expanded', 'false');
      if (current === api) current = null;
      options.onClose?.();
      if (refocus && anchor.isConnected) anchor.focus();
    },
  };
  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); api.close(true); return; }
    if (event.key !== 'Tab') return;
    const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest('[hidden]') && el.getClientRects().length > 0);
    const [first, last] = [items[0], items.at(-1)];
    if (!first || !last) return;
    const active = document.activeElement;
    if (!root.contains(active)) { event.preventDefault(); first.focus(); }
    else if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
  }
  backdrop.addEventListener('pointerdown', () => api.close(true));
  document.body.append(holder);
  window.addEventListener('resize', place);
  document.addEventListener('keydown', onKey, true);
  anchor.setAttribute('aria-expanded', 'true');
  place();
  current = api;
  (options.initialFocus?.() ?? root.querySelector<HTMLElement>(`.pop-body ${FOCUSABLE.split(', ').join(', .pop-body ')}`) ?? closeButton).focus({ preventScroll: true });
  return api;
}
