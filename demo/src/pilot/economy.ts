/**
 * Økonomi (resultat, udvikling, rapporter) og Likviditet (saldo og "Hvad har jeg råd til?") som faner, så menuen kun
 * har få, tydelige mål. Hver fane er den eksisterende side; periode og sammenligning vælges globalt og følger med.
 * Gamle adresser (/sammenlign, /udvikling, /rapporter, /planlaeg) virker stadig og hører under samme menupunkt.
 */
import { h, type Child } from '../dom.ts';
import type { Context } from '../ui.ts';
import { reports } from '../views/reports.ts';
import { cashPage } from './cash.ts';
import { comparePage } from './compare.ts';
import { planPage } from './plan.ts';
import { trendsPage } from './trends.ts';

function tabs(label: string, base: string, items: [string, string][], current: string, extra?: HTMLElement): HTMLElement {
  return h('nav', { class: 'eco-tabs', 'aria-label': label },
    items.map(([id, text]) => h('a', { href: `#/${base}?fane=${id}`, 'aria-current': id === current ? 'page' : undefined }, text)), extra ?? null);
}

const ECONOMY: [string, string][] = [['resultat', 'Resultat'], ['udvikling', 'Udvikling'], ['rapporter', 'Rapporter']];
const LIQUIDITY: [string, string][] = [['saldo', 'Saldo og prognose'], ['planlaeg', 'Hvad har jeg råd til?']];

export function economyPage(context: Context, redraw: () => void): Child {
  const asked = context.query.get('fane') ?? 'resultat';
  const tab = ECONOMY.some(([id]) => id === asked) ? asked : 'resultat';
  const body = tab === 'udvikling' ? trendsPage(context, redraw) : tab === 'rapporter' ? reports(context) : comparePage(context, redraw);
  return h('div', { class: 'eco', 'data-tab': tab }, tabs('Økonomi', 'okonomi', ECONOMY, tab), body);
}

export function liquidityPage(context: Context, redraw: () => void): Child {
  const asked = context.query.get('fane') ?? 'saldo';
  const tab = LIQUIDITY.some(([id]) => id === asked) ? asked : 'saldo';
  return h('div', { class: 'eco', 'data-tab': tab }, tabs('Likviditet', 'likviditet', LIQUIDITY, tab), tab === 'planlaeg' ? planPage(context, redraw) : cashPage(context, redraw));
}
