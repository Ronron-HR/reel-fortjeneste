/** Små byggeklodser til forsiden. */
import { amountParts, rangeText, sourceOf, type AmountKey } from '@reel/screens';
import { h, showBreakdown } from '@reel/screens/dom';
import type { Found } from './model.ts';

export const demo = (hash = '#/'): string => `${import.meta.env.BASE_URL}${hash}`;
export const orderHref = (order: number): string => demo(`#/ordre/${order}`);

export const $ = <T extends Element = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;

/** Pil til et link; skærmlæseren læser kun teksten. */
export const arrow = (sign: '›' | '→' = '›'): HTMLElement => h('span', { 'aria-hidden': 'true' }, ` ${sign}`);

export const toneClass = (tone: number): string => (tone > 0 ? 'gain' : tone < 0 ? 'loss' : '');

/** Posterne bag et periodebeløb, ned til ordrerne, i det samme ark som i demoen. */
export function openAmounts(title: string, key: AmountKey, found: readonly Found[], rows: { label: string; value: string; total?: boolean }[] = []): void {
  showBreakdown({
    title, meaning: 'Posterne, tallet er summen af, ned til den enkelte ordre. Alle tal er opdigtede demodata.', rows,
    parts: found.map((f) => {
      const parts = amountParts(key, sourceOf(f.report, f.data));
      return { ...parts, title: `${parts.title}, ${rangeText(f.report)}` };
    }),
  }, orderHref);
}

/** Kalder `seen` første gang mindst `share` af elementet er på skærmen. Uden bevægelse kaldes den straks. */
export function onVisible(element: Element, seen: () => void, share = 0.25): void {
  const watch = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting && e.intersectionRatio >= share)) return;
    watch.disconnect();
    seen();
  }, { threshold: share });
  watch.observe(element);
}
