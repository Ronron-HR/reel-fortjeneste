/** Nøgletalsfliser til sider uden sammenligningsperiode (Likviditet m.fl.): samme kort som på Overblik, uden kurve. */
import { h } from '../dom.ts';

export interface Tile { name: string; value: string; note?: string; tone?: 'gain' | 'loss' | ''; test?: string }

export const tile = (o: Tile): HTMLElement =>
  h('li', { class: 'kc', 'data-test': o.test },
    h('div', { class: 'kc-main' },
      h('span', { class: 'kc-name' }, o.name),
      h('strong', { class: `kc-value${o.tone === 'loss' ? ' loss' : ''}` }, o.value),
      o.note ? h('span', { class: 'kc-note' }, o.note) : null));

export const tileGrid = (label: string, tiles: Tile[]): HTMLElement =>
  h('ul', { class: 'kc-grid tiles', 'aria-label': label }, tiles.map(tile));
