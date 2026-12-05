/**
 * Økonomi (resultat, udvikling, rapporter) og Likviditet (saldo og "Hvad har jeg råd til?") som faner, så menuen kun
 * har få, tydelige mål. Hver fane er den eksisterende side; periode og sammenligning vælges globalt og følger med.
 * Gamle adresser (/sammenlign, /udvikling, /rapporter, /planlaeg) virker stadig og hører under samme menupunkt.
 */
import { h, type Child } from '../dom.ts';
import type { Context } from '../ui.ts';
import { overview as detailsPage } from '../views/overview.ts';
import { accountingDetails } from '../app/detailsPage.ts';
import { reports } from '../views/reports.ts';
import { cashPage } from './cash.ts';
import { comparePage } from './compare.ts';
import { planPage } from './plan.ts';
import { trendsPage } from './trends.ts';

/** Sidens titel er menupunktet; fanens egen overskrift bliver en skjult h2, så fanen ikke står to gange. */
function withTitle(page: HTMLElement, title: string): HTMLElement {
  page.querySelectorAll('h1').forEach((old) => {
    const sub = h('h2', { class: 'hidden-text' });
    sub.append(...Array.from(old.childNodes));
    old.replaceWith(sub);
  });
  page.prepend(h('h1', {}, title));
  return page;
}

function tabs(label: string, base: string, items: [string, string][], current: string, extra?: HTMLElement): HTMLElement {
  return h('nav', { class: 'eco-tabs', 'aria-label': label },
    items.map(([id, text]) => h('a', { href: `#/${base}?fane=${id}`, 'aria-current': id === current ? 'page' : undefined }, text)), extra ?? null);
}

const ECONOMY: [string, string][] = [['resultat', 'Resultat'], ['udvikling', 'Udvikling'], ['detaljer', 'Regnskab i detaljer'], ['rapporter', 'Rapporter']];
const LIQUIDITY: [string, string][] = [['saldo', 'Saldo og prognose'], ['planlaeg', 'Hvad har jeg råd til?']];

export function economyPage(context: Context, redraw: () => void): Child {
  const asked = context.query.get('fane') ?? 'resultat';
  const tab = ECONOMY.some(([id]) => id === asked) ? asked : 'resultat';
  const body = tab === 'udvikling' ? trendsPage(context, redraw) : tab === 'rapporter' ? reports(context) : tab === 'detaljer' ? (context.query.get('periode') ? detailsPage(context, () => undefined, redraw) : accountingDetails(context, redraw)) : comparePage(context, redraw);
  const note: Record<string, string> = {
    udvikling: 'Udvikling viser hele historikken måned for måned og år for år. Den følger ikke periodevalget, men kan sammenlignes med samme måned sidste år.',
    rapporter: 'Rapporterne er faste uge- og månedsrapporter. De følger ikke periodevalget; vælg uge eller måned i selve rapporten.',
  };
  const eco = h('div', { class: 'eco', 'data-tab': tab }, tabs('Økonomi', 'okonomi', ECONOMY, tab),
    note[tab] ? h('p', { class: 'muted eco-note', 'data-test': 'eco-note' }, note[tab]) : null, body);
  return withTitle(eco, 'Økonomi');
}

export function liquidityPage(context: Context, redraw: () => void): Child {
  const asked = context.query.get('fane') ?? 'saldo';
  const tab = LIQUIDITY.some(([id]) => id === asked) ? asked : 'saldo';
  return withTitle(h('div', { class: 'eco', 'data-tab': tab }, tabs('Likviditet', 'likviditet', LIQUIDITY, tab), tab === 'planlaeg' ? planPage(context, redraw) : cashPage(context, redraw)), 'Likviditet');
}
