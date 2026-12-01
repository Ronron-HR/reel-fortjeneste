/**
 * AreaCompare: to kvadrater med fælles nederste højre hjørne, hvor arealet er beløbet. A er udfyldt, B er
 * en ramme. Manglende tal tegnes ikke som 0, men skrives. Billedet er til øjet; tallene står som tekst.
 */
import { h } from './h.ts';

export interface AreaSide {
  label: string;
  /** null = ingen data. */
  value: number | null;
  text: string;
}

export function areaCompare(): { element: HTMLElement; update: (a: AreaSide, b: AreaSide) => void } {
  const square = (kind: 'a' | 'b') => h('span', { class: `om-square ${kind}` });
  const [boxA, boxB] = [square('a'), square('b')];
  const row = (kind: 'a' | 'b') => {
    const label = h('dt', {});
    const value = h('dd', {});
    return { label, value, element: h('div', { class: kind }, label, value) };
  };
  const [rowA, rowB] = [row('a'), row('b')];
  const note = h('p', { class: 'om-square-note', hidden: true });
  const squares = h('div', { class: 'om-squares', 'aria-hidden': 'true' }, boxB, boxA);
  const element = h('figure', { class: 'om-area' },
    squares,
    h('dl', {}, rowA.element, rowB.element), note);
  return {
    element,
    update(a, b) {
      const most = Math.max(Math.abs(a.value ?? 0), Math.abs(b.value ?? 0));
      for (const [side, box, line] of [[a, boxA, rowA], [b, boxB, rowB]] as const) {
        // Siden i kvadratet er roden af andelen, så arealet svarer til beløbet.
        const share = side.value === null || most === 0 ? 0 : Math.sqrt(Math.abs(side.value) / most);
        box.style.width = box.style.height = `${(share * 100).toFixed(2)}%`;
        box.hidden = side.value === null;
        box.classList.toggle('negative', (side.value ?? 0) < 0);
        line.label.textContent = side.label;
        line.value.textContent = side.text;
      }
      const negative = (a.value ?? 0) < 0 || (b.value ?? 0) < 0;
      // Uden et eneste tal er der intet areal at vise.
      squares.hidden = a.value === null && b.value === null;
      note.hidden = !negative;
      note.textContent = negative ? 'Skraveret kvadrat = tab. Arealet viser tabets størrelse.' : '';
    },
  };
}
