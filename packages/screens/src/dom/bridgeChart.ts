/**
 * Profit Bridge: fra den forrige periodes fortjeneste til denne, ét trin pr. årsag. Trinene er knapper.
 * Lodret trappe på brede skærme og vandret liste på smalle; udseendet vælger i screens.css.
 */
import { formatKr, type Ore } from '@reel/engine';
import { signedKr, type BridgeKey, type BridgeStep } from '../bridge.ts';
import { h } from './h.ts';

export interface BridgeEnd {
  label: string;
  ore: Ore;
}

export function bridgeChart(options: {
  start: BridgeEnd;
  end: BridgeEnd;
  steps: readonly BridgeStep[];
  selected?: BridgeKey | null;
  /** Knappens navn for skærmlæsere begynder med dette. */
  action: string;
  onSelect: (key: BridgeKey) => void;
}): HTMLElement {
  const { start, end, steps } = options;
  let running = start.ore;
  const spans = steps.map((step) => {
    const span = { step, from: running, to: running + step.effect };
    running = span.to;
    return span;
  });
  const values = [0, start.ore, end.ore, ...spans.flatMap((s) => [s.from, s.to])];
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const share = (ore: number) => ((ore - low) * 100) / (high - low || 1);
  const place = (from: number, to: number) =>
    `--lo:${share(Math.min(from, to)).toFixed(2)};--size:${Math.max(0.6, share(Math.max(from, to)) - share(Math.min(from, to))).toFixed(2)};--zero:${share(0).toFixed(2)}`;
  const bar = (from: number, to: number) => h('span', { class: 'om-track', 'aria-hidden': 'true' }, h('span', { class: 'om-bar', style: place(from, to) }));
  const total = (point: BridgeEnd, kind: 'from' | 'to') => h('li', { class: `om-step is-${kind}${point.ore < 0 ? ' down' : ''}` },
    h('div', {}, h('span', { class: 'om-name' }, point.label), h('span', { class: 'om-value' }, formatKr(point.ore)), bar(0, point.ore)));

  const list = h('ol', { class: options.selected === undefined ? 'om-bridge' : 'om-bridge picking', style: `--columns:${steps.length + 2}` },
    total(start, 'from'),
    spans.map(({ step, from, to }, i) => h('li', { class: `om-step ${step.effect > 0 ? 'up' : 'down'}`, style: `--i:${i + 1}` },
      h('button', {
        type: 'button', 'data-key': step.key, 'aria-pressed': options.selected === undefined ? undefined : String(options.selected === step.key),
        'aria-label': `${options.action}: ${step.label}, ${signedKr(step.effect)}`,
        onclick: () => {
          if (options.selected !== undefined) {
            for (const other of list.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other.dataset['key'] === step.key));
          }
          options.onSelect(step.key);
        },
      }, h('span', { class: 'om-name' }, step.label), h('span', { class: 'om-value' }, signedKr(step.effect)), bar(from, to)))),
    total(end, 'to'));
  return list;
}
