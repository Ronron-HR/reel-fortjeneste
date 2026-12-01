/** Et nøgletal: navn, tal man kan trykke på, og ændringen mod en anden periode. */
import { figureButton } from './breakdown.ts';
import { h, type Child } from './h.ts';

export function tile(options: {
  label: string;
  value: string;
  /** Åbner regnestykket. Udeladt = tallet kan ikke åbnes. */
  open?: () => void;
  /** Ændringen, fx fra `delta`. */
  change?: Child;
  kind?: 'primary' | '';
  tone?: 'gain' | 'loss' | '';
  name?: string;
}): HTMLElement {
  const shown = h('span', { class: options.tone ?? '' }, options.value);
  return h('div', { class: `card tile ${options.kind ?? ''}`.trim(), 'data-test': options.name },
    h('dt', {}, options.label),
    h('dd', { class: 'tile-value' }, options.open ? figureButton(shown, options.label.toLowerCase(), options.open) : shown),
    options.change ? h('dd', { class: 'tile-change' }, options.change) : null);
}
