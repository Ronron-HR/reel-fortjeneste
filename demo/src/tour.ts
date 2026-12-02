/** "Vis rundtur": ét element fremhæves ad gangen. Kan lukkes når som helst. */
import { h } from './dom.ts';

export interface TourStep {
  /** Adressen uden "#", fx "/" eller "/ordre/1062". */
  path: string;
  /** Elementer, der fremhæves samlet. */
  target: string;
  title: string;
  text: string;
}

let close: (() => void) | null = null;

export const endTour = (): void => close?.();

export function startTour(steps: TourStep[]): void {
  endTour();
  let index = 0;
  let frame = 0;
  let scrolled = false;
  const spot = h('div', { class: 'tour-spot', 'aria-hidden': 'true', hidden: true });
  const card = h('div', { class: 'tour-card', role: 'dialog', 'aria-labelledby': 'tour-title' });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const pathNow = () => location.hash.slice(1).split('?')[0] || '';
  const fullNow = () => location.hash.slice(1) || '';
  const base = (path: string) => path.split('?')[0]!;

  /** Følger elementet, mens diagrammer tegnes og siden scrolles. */
  function follow() {
    const step = steps[index]!;
    const boxes = fullNow() === step.path || (pathNow() === base(step.path) && !step.path.includes('?'))
      ? [...document.querySelectorAll(step.target)].map((n) => n.getBoundingClientRect())
      : [];
    spot.hidden = boxes.length === 0;
    if (boxes.length > 0) {
      const top = Math.min(...boxes.map((b) => b.top));
      if (!scrolled) {
        scrolled = true;
        // Elementet lægges lige under topbaren, så kortet nederst ikke dækker det.
        const header = document.querySelector('.top')?.getBoundingClientRect().height ?? 0;
        window.scrollBy(0, top - header - 12);
      } else {
        const left = Math.min(...boxes.map((b) => b.left));
        spot.style.cssText = `top:${top - 6}px;left:${left - 6}px;`
          + `width:${Math.max(...boxes.map((b) => b.right)) - left + 12}px;`
          + `height:${Math.max(...boxes.map((b) => b.bottom)) - top + 12}px`;
      }
    }
    frame = requestAnimationFrame(follow);
  }

  function show(next: number) {
    index = next;
    scrolled = false;
    const step = steps[index]!;
    const last = index === steps.length - 1;
    const button = (label: string, onclick: () => void, kind = '') =>
      h('button', { type: 'button', class: `button ${kind}`.trim(), onclick }, label);
    const forward = button(last ? 'Afslut' : 'Næste', () => (last ? finish() : show(index + 1)), 'primary');
    card.replaceChildren(...[
      h('p', { class: 'muted' }, `Trin ${index + 1} af ${steps.length}`),
      h('h2', { id: 'tour-title' }, step.title),
      h('p', {}, step.text),
      h('div', { class: 'tour-actions' },
        button('Luk', finish),
        h('span', {}),
        index > 0 ? button('Tilbage', () => show(index - 1)) : h('span', {}),
        forward),
    ]);
    if (fullNow() !== step.path && !(pathNow() === base(step.path) && !step.path.includes('?'))) location.hash = step.path;
    forward.focus({ preventScroll: true });
  }

  const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') finish(); };
  // Går brugeren selv et andet sted hen, lukkes rundturen.
  const onNavigate = () => { if (pathNow() !== base(steps[index]!.path)) finish(); };

  function finish() {
    cancelAnimationFrame(frame);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', onNavigate);
    spot.remove();
    card.remove();
    close = null;
    opener?.isConnected && opener.focus({ preventScroll: true });
  }

  close = finish;
  document.body.append(spot, card);
  show(0);
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', onNavigate);
  frame = requestAnimationFrame(follow);
}
