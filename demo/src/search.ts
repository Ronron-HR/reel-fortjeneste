/** Søg overalt (Ctrl/Cmd+K): sider, nøgletal, produkter og ordrer. */
import { DATA_RANGE } from '../data/periods.ts';
import { breakEvenOrder, monthForecast, monthToDate } from './analysis.ts';
import { h } from './dom.ts';
import {
  explainAds, explainFees, explainForecast, explainKpi, explainMetric, explainMinimum, explainQuality, showExplanation, type Explanation,
} from './explain.ts';
import { icon, type IconName } from './icons.ts';
import { feesByMethod } from './model.ts';
import { CONCEPT, EXTRA, MAIN, MORE } from './nav.ts';
import { goal } from './state.ts';
import { day, type Context } from './ui.ts';
import { KPI_NAMES } from './views/kpiCatalog.ts';

export interface Hit {
  group: 'Sider' | 'Visninger' | 'Koncept' | 'Nøgletal' | 'Produkter' | 'Ordrer';
  label: string;
  detail?: string;
  /** Ekstra ord, der også må ramme. */
  words?: string;
  icon: IconName;
  run: () => void;
}

const LIMIT = 8;
const go = (path: string) => () => { location.hash = path; };

export function searchIndex(context: Context): Hit[] {
  const report = context.report(DATA_RANGE);
  const figure = (label: string, words: string, build: () => Explanation): Hit =>
    ({ group: 'Nøgletal', label, words, detail: 'De seneste 30 dage', icon: 'info', run: () => showExplanation(build()) });
  const minimum = breakEvenOrder(report);
  return [
    ...[...MAIN, ...MORE].map((p): Hit => ({ group: 'Sider', label: p.label, icon: p.icon, run: go(p.path) })),
    ...EXTRA.map((p): Hit => ({ group: 'Visninger', label: p.label, icon: p.icon, run: go(p.path) })),
    ...CONCEPT.map((p): Hit => ({
      group: 'Koncept', label: p.label, detail: p.path === '/vision' ? 'Hvad der virker, og hvad der er planlagt' : 'Koncept', icon: p.icon, run: go(p.path),
    })),
    figure('Reel fortjeneste', 'overskud tilbage', () => explainKpi('profit', report)),
    figure('Profitmargin', 'dækning procent', () => explainKpi('margin', report)),
    figure('Salg uden moms', 'omsætning', () => explainKpi('sales', report)),
    figure('Udgifter i alt', 'omkostninger', () => explainKpi('expenses', report)),
    ...(minimum ? [figure('Mindste ordre med overskud', 'break-even nulpunkt', () => explainMinimum(minimum))] : []),
    figure('Hvad annoncerne giver', 'mer roas annoncekrone', () => explainAds(report)),
    figure('Gebyr pr. betalingsmetode', 'mobilepay kort klarna', () => explainFees(feesByMethod(report))),
    figure('Datagrundlag', 'skøn mangler faktisk', () => explainQuality(report)),
    ...(['mer', 'breakeven', 'cm1', 'cm2', 'cm3', 'aov', 'perorder'] as const).map((key) => {
      const { label, term } = KPI_NAMES[key];
      return figure(term ? `${label} (${term})` : label, '', () => explainMetric(key, report));
    }),
    { group: 'Nøgletal', label: 'Tilpas nøgletal', words: 'vælg kort overblik tilføj fjern flyt', icon: 'settings', run: go('/noegletal?tilpas=1') } satisfies Hit,
    figure('Månedsmål og prognose', 'mål november', () => explainForecast(monthForecast(context.report(monthToDate(DATA_RANGE.to))), goal.read())),
    ...report.products.map((p): Hit => ({ group: 'Produkter', label: p.title, icon: 'products', run: go(`/produkt/${p.productId}`) })),
    ...[...context.computed.orders].reverse().map((o): Hit => ({
      group: 'Ordrer', label: `Ordre #${o.order.number}`, icon: 'orders', run: go(`/ordre/${o.order.number}`),
      detail: `${day(o.order.date)} · ${o.order.lines.map((l) => l.title).join(', ')}`,
    })),
  ];
}

/** Alle ord skal findes. Uden søgetekst vises siderne. Højst LIMIT pr. gruppe. */
export function search(index: readonly Hit[], query: string): Hit[] {
  const words = query.toLocaleLowerCase('da').replace(/#/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return index.filter((hit) => hit.group === 'Sider');
  const count = new Map<string, number>();
  return index.filter((hit) => {
    const text = `${hit.label} ${hit.detail ?? ''} ${hit.words ?? ''}`.toLocaleLowerCase('da');
    if (!words.every((word) => text.includes(word))) return false;
    const found = (count.get(hit.group) ?? 0) + 1;
    count.set(hit.group, found);
    return found <= LIMIT;
  });
}

export function openSearch(context: Context): void {
  if (document.querySelector('dialog.search')) return;
  document.querySelector<HTMLDialogElement>('dialog.explain-dialog')?.close();
  const index = searchIndex(context);
  const results = h('div', { class: 'hits' });
  const status = h('p', { class: 'muted', role: 'status' });
  const input = h('input', { type: 'search', 'aria-label': 'Søg', placeholder: 'Søg ordrer, produkter, sider og nøgletal', autocomplete: 'off' });
  const dialog = h('dialog', { class: 'sheet search', 'aria-label': 'Søg' },
    h('div', { class: 'sheet-head' }, input,
      h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Luk søgning', onclick: () => dialog.close() }, icon('close'))),
    status, results);

  const draw = () => {
    const hits = search(index, input.value);
    status.textContent = hits.length ? `${hits.length} ${hits.length === 1 ? 'resultat' : 'resultater'}` : `Intet matcher "${input.value.trim()}"`;
    let group = '';
    results.replaceChildren(...hits.flatMap((hit) => {
      const heading = hit.group === group ? [] : [h('h3', {}, (group = hit.group))];
      return [...heading, h('button', {
        type: 'button', class: 'hit',
        onclick: () => { dialog.close(); hit.run(); },
      }, icon(hit.icon), h('span', {}, hit.label, hit.detail && h('small', {}, hit.detail)))];
    }));
  };
  input.addEventListener('input', draw);
  dialog.addEventListener('keydown', (event) => {
    const buttons = [...results.querySelectorAll<HTMLButtonElement>('.hit')];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      // Et søgefelt bruger ellers første tryk til at tømme teksten.
      event.preventDefault();
      dialog.close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = at + (event.key === 'ArrowDown' ? 1 : -1);
      (next < 0 ? input : buttons[Math.min(next, buttons.length - 1)])?.focus();
    } else if (event.key === 'Enter' && document.activeElement === input) {
      event.preventDefault();
      buttons[0]?.click();
    }
  });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  draw();
  dialog.showModal();
  input.focus();
}
