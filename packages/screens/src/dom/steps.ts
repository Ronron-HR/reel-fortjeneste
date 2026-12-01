/** Trinlisten ved en opsætning: nummer eller flueben, og det aktuelle trin fremhævet. */
import { h } from './h.ts';

export function stepList(labels: readonly string[], current: number, select: (step: number) => void): HTMLElement {
  return h('ol', { class: 'steps' }, labels.map((label, i) => h('li', {},
    h('button', { type: 'button', 'aria-current': i === current ? 'step' : undefined, class: i < current ? 'done' : '', onclick: () => select(i) },
      h('span', { class: 'step-mark', 'aria-hidden': 'true' }, i < current ? '' : String(i + 1)),
      h('span', {}, label),
      i < current ? h('span', { class: 'hidden-text' }, ' (set)') : null))));
}
