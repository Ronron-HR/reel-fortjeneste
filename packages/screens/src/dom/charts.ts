/** Små diagrammer og valg uden rammeværk. Alle tal kommer fra kalderen. */
import { h, type Child } from './h.ts';

export interface BarPair {
  label: string;
  /** null = ingen data; søjlen udelades. */
  a: number | null;
  b: number | null;
  /** Tekst ved musen over søjleparret. */
  title: string;
  open?: () => void;
}

/**
 * To søjler pr. punkt på en fælles nullinje; negative værdier går nedad. Billedet er til øjet:
 * kalderen viser de samme tal i en tabel til tastatur og skærmlæser.
 */
export function pairBars(rows: readonly BarPair[]): HTMLElement {
  const values = rows.flatMap((r) => [r.a ?? 0, r.b ?? 0]);
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const span = high - low || 1;
  const bar = (value: number | null, side: 'a' | 'b') => {
    if (value === null) return h('span', { class: `pair-bar ${side}` });
    const top = ((high - Math.max(value, 0)) / span) * 100;
    const height = (Math.abs(value) / span) * 100;
    return h('span', { class: `pair-bar ${side}` },
      h('span', { class: value < 0 ? 'fill below' : 'fill', style: `top:${top}%;height:${height}%` }));
  };
  // Op til tolv navne skrives alle; ellers hver n'te, så de ikke løber sammen.
  const every = rows.length <= 12 ? 1 : Math.ceil(rows.length / 5);
  return h('div', { class: 'pairs-chart', 'aria-hidden': 'true' },
    h('div', { class: 'pair-plot' },
      h('span', { class: 'zero', style: `top:${(high / span) * 100}%` }),
      rows.map((r) => h('div', { class: r.open ? 'pair open' : 'pair', title: r.title, onclick: r.open }, bar(r.b, 'b'), bar(r.a, 'a')))),
    h('div', { class: 'pair-labels' }, rows.map((r, i) => h('span', {}, h('span', {}, i % every === 0 ? r.label : '')))));
}

/** Valg mellem få muligheder: knapper, hvor den valgte er mørk. */
export function segmented<K extends string>(
  label: string, options: readonly (readonly [K, string])[], selected: K, onChange: (key: K) => void,
): HTMLElement {
  const group = h('div', { class: 'segmented', role: 'group', 'aria-label': label });
  const draw = (current: K) => group.replaceChildren(...options.map(([key, text]) => h('button', {
    type: 'button', 'data-value': key, 'aria-pressed': String(key === current),
    onclick: () => { draw(key); onChange(key); (group.querySelector(`[data-value="${key}"]`) as HTMLButtonElement | null)?.focus(); },
  }, text)));
  draw(selected);
  return group;
}

/** Ændring i ord og tegn: farven viser, om den er god. */
export function delta(change: { text: string; direction: -1 | 0 | 1; good: boolean } | null, from: Child): HTMLElement {
  if (!change) return h('p', { class: 'delta' }, from);
  const kind = change.direction === 0 ? 'flat' : change.good ? 'good' : 'bad';
  return h('p', { class: 'delta' },
    h('strong', { class: kind },
      change.direction !== 0 && h('span', { class: change.direction > 0 ? 'tri up' : 'tri down', 'aria-hidden': 'true' }),
      h('span', { class: 'hidden-text' }, change.direction > 0 ? 'op ' : change.direction < 0 ? 'ned ' : 'uændret '),
      change.text),
    ' ', from);
}
