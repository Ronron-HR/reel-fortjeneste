/** Brandsymbolet (designets symbol.svg): et omridset kvadrat og et fyldt, forskudt ned mod højre. */
import { h, s } from './h.ts';

export const brandMark = (size = 20): SVGElement =>
  s('svg', { viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true', class: 'om-mark' },
    s('rect', { x: 0.75, y: 0.75, width: 11.5, height: 11.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 }),
    s('rect', { class: 'om-mark-fill', x: 9, y: 9, width: 11, height: 11, fill: 'currentColor' }));

/** Symbol og navn. Navnet er et arbejdsnavn. */
export const lockup = (note?: string): HTMLElement =>
  h('span', { class: 'om-lockup' }, brandMark(), h('span', { class: 'om-word' }, 'OviaMetric'), note ? h('span', { class: 'om-note' }, note) : null);
