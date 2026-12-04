/**
 * Finansbroen som vandfald: forrige periodes Resultat før skat, hvert trin som en flydende søjle fra det løbende beløb, og
 * den nuværende periodes Resultat før skat som bundlinjen. Hvert trin er en række med navn, tal og søjle på en fælles skala med
 * en nullinje. Tallene er hele øre fra bridge.ts, og søjlerne er kun tegningen af dem.
 */
import type { Ore } from '@reel/engine';
import { h } from '../dom.ts';
import type { BridgeKind, FinanceBridge } from './bridge.ts';
import { wholeKr } from './metrics.ts';

export interface BridgeChartOptions {
  bridge: FinanceBridge;
  /** Navnene på de to perioder, fx "de 30 dage før" og "seneste 30 dage". */
  names: readonly [now: string, before: string];
  /** Datoerne under navnene. */
  dates: readonly [now: string, before: string];
  /** Åbner ordrerne bag et trin, når der findes en visning for det. */
  onOpen?: (kind: BridgeKind) => void;
  /** Resultatet er foreløbigt (omkostninger mangler). */
  preliminary: boolean;
}

const sign = (ore: Ore): string => (ore === 0 ? '±0 kr.' : `${ore > 0 ? '+' : '−'}${wholeKr(Math.abs(ore))}`);

export function bridgeChart(options: BridgeChartOptions): HTMLElement {
  const { bridge, names, dates } = options;
  const totals: Ore[] = [bridge.before];
  for (const row of bridge.rows) totals.push(totals.at(-1)! + row.effect);
  const all = [...totals, bridge.after, 0];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = (hi - lo || 1) * 0.04;
  const span = hi - lo + 2 * pad || 1;
  const at = (n: Ore): number => ((n - lo + pad) / span) * 100;
  const pct = (n: number): string => `${n.toFixed(2)}%`;
  const zero = at(0);
  const bar = (from: Ore, to: Ore, cls: string): HTMLElement => h('span', { class: `fb-bar ${cls}`, style: `left:${pct(at(Math.min(from, to)))};width:${pct(Math.max(0.6, (Math.abs(to - from) / span) * 100))}` });
  const track = (...children: HTMLElement[]): HTMLElement => h('span', { class: 'fb-track', 'aria-hidden': 'true' }, h('span', { class: 'fb-zero', style: `left:${pct(zero)}` }), ...children);

  const total = (kind: 'start' | 'end', label: string, note: string, value: Ore): HTMLElement => h('li', { class: `fb-row fb-total fb-${kind}`, 'data-key': kind, 'data-ore': String(value) },
    h('span', { class: 'fb-label' }, h('strong', {}, label), h('small', {}, note)),
    track(bar(0, value, value < 0 ? 'neg' : 'sum')),
    h('strong', { class: 'fb-value' }, wholeKr(value)));

  const steps = bridge.rows.map((row, i) => {
    const [from, to] = [totals[i]!, totals[i + 1]!];
    const tone = row.effect > 0 ? 'up' : row.effect < 0 ? 'down' : 'flat';
    const detail = `nu ${wholeKr(row.after)}, før ${wholeKr(row.before)}`;
    const body = [
      h('span', { class: 'fb-label' }, row.label, h('small', {}, detail)),
      track(h('span', { class: 'fb-conn', style: `left:${pct(at(from))}` }), row.effect === 0 ? h('span', { class: 'fb-tick', style: `left:${pct(at(from))}` }) : bar(from, to, tone)),
      h('strong', { class: `fb-value ${tone === 'up' ? 'gain' : tone === 'down' ? 'loss' : ''}` }, sign(row.effect)),
    ];
    const clickable = options.onOpen && row.effect !== 0 && row.kind !== 'fees' && row.kind !== 'other';
    return h('li', { class: `fb-row fb-step ${tone}`, 'data-key': row.kind, 'data-ore': String(row.effect) },
      clickable ? h('button', { type: 'button', class: 'fb-open', onclick: () => options.onOpen!(row.kind) }, ...body, h('span', { class: 'hidden-text' }, ' Vis ordrerne bag')) : h('div', { class: 'fb-open' }, ...body));
  });
  const change = bridge.after - bridge.before;
  return h('div', { class: 'fb', 'data-test': 'finance-bridge' },
    h('ol', { class: 'fb-list', 'aria-label': `Fra Resultat før skat i ${names[1]} til ${names[0]}`, 'data-change': String(change) },
      total('start', `Resultat før skat, ${names[1]}`, dates[1], bridge.before),
      ...steps,
      total('end', `Resultat før skat, ${names[0]}${options.preliminary ? ' (foreløbigt)' : ''}`, dates[0], bridge.after)),
    h('p', { class: 'fb-note muted', 'data-test': 'bridge-note' },
      `Broen viser Resultat før skat, altså efter faste udgifter. Dækningsbidraget (før faste udgifter) var ${wholeKr(bridge.contribution.before)} og er ${wholeKr(bridge.contribution.after)} En sammenhæng i tallene er ikke en årsag.`));
}
