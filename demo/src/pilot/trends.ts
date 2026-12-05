/**
 * Udvikling: måned for måned og år for år. Det, der er sket, står adskilt fra det, der er skønnet. Prognosen
 * er et skøn med et spænd og siger, hvad den bygger på.
 */
import { formatKr, formatTenths, type Ore } from '@reel/engine';
import { FORECAST_SPREAD, forecast, monthly, seasons, years, type Figures, type Month } from '@reel/screens';
import { segmented } from '@reel/screens/dom';
import { h, type Child } from '../dom.ts';
import { keepInAddress, tag, type Context } from '../ui.ts';
import { lineChart, miniColumns } from '../app/charts.ts';
import { definition } from '../app/dictionary.ts';
import { delta } from './delta.ts';
import { short } from './shared.ts';

const SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const LONG = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];

const METRICS = [
  ['dækningsbidrag', definition('contribution').name, (f: Figures) => f.contribution],
  ['resultat', definition('profit').name, (f: Figures) => f.profit],
  ['salg', definition('sales').name, (f: Figures) => f.sales],
  ['annoncer', definition('ads').name, (f: Figures) => f.ads],
  ['ordrer', definition('orders').name, (f: Figures) => f.orders],
] as const;
type Key = (typeof METRICS)[number][0];

const quantity = (key: Key) => key === 'ordrer';

/** Månedsindeks (0-11) for de travleste måneder, også når perioden går over nytår. */
export const peakMonths = (peak: { from: number; to: number }): Set<number> => new Set(Array.from({ length: 12 }, (_, i) => i)
  .filter((i) => (peak.from <= peak.to ? i + 1 >= peak.from && i + 1 <= peak.to : i + 1 >= peak.from || i + 1 <= peak.to)));

export function trendsPage(context: Context, redraw: () => void): Child {
  const w = context.world();
  const key: Key = METRICS.find(([k]) => k === context.query.get('maal'))?.[0] ?? 'dækningsbidrag';
  const [, name, value] = METRICS.find(([k]) => k === key)!;
  const months = monthly(w.report, w.range);
  const y = years(w.report, w.today);
  const at = (year: number) => Array.from({ length: 12 }, (_, i) => months.find((m) => m.year === year && m.month === i + 1));
  const series = (year: number) => at(year).map((m) => (m ? value(m) : null));
  const fmt = (n: number) => (quantity(key) ? `${n.toLocaleString('da-DK')} ordrer` : formatKr(n));
  const picker = segmented('Mål', METRICS.map(([k, label]) => [k, label] as const), key, (next) => {
    keepInAddress('/udvikling', context.query, { maal: next === 'dækningsbidrag' ? '' : next });
    redraw();
  });

  const summary = (label: string, a: { range: { from: string; to: string }; figures: Figures }, b?: { range: { from: string; to: string }; figures: Figures }) => h('tr', {},
    h('th', { scope: 'row' }, label, h('small', {}, short(a.range))),
    ...METRICS.map(([k, , f]) => h('td', { 'data-label': METRICS.find(([x]) => x === k)![1] }, quantity(k) ? f(a.figures).toLocaleString('da-DK') : formatKr(f(a.figures)),
      b ? h('small', {}, delta(f(a.figures), f(b.figures), true, quantity(k))) : null)));
  const found = forecast(months, w.today);
  const seen = seasons(months, 2025);
  const season = seen.map((s) => {
    const title = context.world().data.orders.find((o) => o.lines.some((l) => l.productId === s.productId))?.lines.find((l) => l.productId === s.productId)?.title ?? s.productId;
    return h('li', { class: 'pc-season-row', 'data-product': s.productId },
      h('div', {}, h('h3', {}, h('a', { href: `#/produkt/${s.productId}` }, title)),
        h('p', {}, `${s.peak.share} % af 2025-salget faldt i ${LONG[s.peak.from - 1]}–${LONG[s.peak.to - 1]}.`,
          s.thisYear !== null ? ` 2026: ${s.thisYear} stk. mod ${s.thatWindow} i 2025.` : ' 2026 er ikke slut endnu.')),
      miniColumns({ values: s.units, labels: SHORT, marks: peakMonths(s.peak), label: `${title}: stk. solgt pr. måned i 2025`, format: (n) => `${n} stk.` }));
  });
  const row = (m: Month) => h('tr', {},
    h('th', { scope: 'row' }, `${LONG[m.month - 1]} ${m.year}`, m.partial ? tag('Til den ' + Number(m.range.to.slice(8)) + '.', 'tag-planned') : null),
    ...METRICS.map(([k, label, f]) => h('td', { 'data-label': label }, quantity(k) ? f(m).toLocaleString('da-DK') : formatKr(f(m)))));

  return h('div', { class: 'pd' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Udvikling'),
      h('p', { class: 'muted' }, 'Måned for måned og år for år. November er til og med den 22.')),
    h('section', { class: 'pd-q', 'data-test': 'trend' },
      picker,
      lineChart({
        question: `Hvordan udvikler ${name.toLowerCase()} sig måned for måned?`, label: `${name} pr. måned, 2026 mod 2025`,
        series: [{ name: '2026', values: series(2026), labels: LONG, partial: months.filter((m) => m.year === 2026 && m.partial).map((m) => m.month - 1) },
          { name: '2025', values: series(2025), labels: LONG, dashed: true }],
        ticks: SHORT, format: fmt, ...(quantity(key) ? { axis: (n: number) => String(n) } : {}),
      }),
      months.some((m) => m.year === 2026 && m.partial) ? h('p', { class: 'muted ac-hint' }, 'Seneste måned i 2026 er ikke slut endnu ("hidtil").') : null),
    h('section', { class: 'pd-q', 'aria-labelledby': 'yr' },
      h('h2', { id: 'yr' }, 'År for år'),
      h('table', { class: 'pc-table pc-years cardable', 'data-test': 'years' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Periode'), METRICS.map(([, label]) => h('th', { scope: 'col' }, label)))),
        h('tbody', {}, summary('År til dato 2026', y.now, y.same), summary('Samme datoer 2025', y.same), summary('Hele 2025', y.last))),
      h('p', { class: 'muted' }, 'Hele 2024 findes ikke i data, så 2025 kan ikke sammenlignes med et helt år før. Se ', h('a', { href: '#/sammenlign' }, 'Sammenlign'), ' for måned mod måned.'),
      h('p', { class: 'muted' }, `${definition('contribution').name}: ${definition('contribution').short} ${definition('profit').name}: ${definition('profit').short} MER ${y.now.figures.mer === null ? '–' : (y.now.figures.mer / 100).toLocaleString('da-DK', { minimumFractionDigits: 2 })} i år, ${y.same.figures.mer === null ? '–' : (y.same.figures.mer / 100).toLocaleString('da-DK', { minimumFractionDigits: 2 })} samme datoer i 2025 (omsætning ekskl. moms pr. annoncekrone).`)),
    h('details', { class: 'pd-more' },
      h('summary', {}, 'Alle måneder i tal'),
      h('table', { class: 'pc-table cardable' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Måned'), METRICS.map(([, label]) => h('th', { scope: 'col' }, label)))),
        h('tbody', {}, months.map(row)))),
    h('section', { class: 'pd-q', 'aria-labelledby': 'se', 'data-test': 'season' },
      h('h2', { id: 'se' }, 'Sæson: hvad der er sket'),
      h('p', { class: 'muted' }, 'Stk. solgt pr. måned i 2025; de tre travleste måneder er markeret. Siger ikke, at det gentager sig.'),
      h('ul', { class: 'pc-seasons' }, season)),
    h('section', { class: 'pd-q', 'aria-labelledby': 'fo', 'data-test': 'forecast' },
      h('h2', { id: 'fo' }, 'Prognose ', tag('Koncept', 'tag-concept')),
      found ? h('div', {},
        h('p', { class: 'pd-verdict', 'data-test': 'forecast-range' }, `Omsætning (ekskl. moms) i ${LONG[found.month - 1]} ${found.year}: ${formatKr(found.low)} til ${formatKr(found.high)}`),
        h('p', {}, `Skønnet er ${LONG[found.month - 1]} ${found.year - 1} (${formatKr(found.lastYear)}) gange årets vækst indtil nu (${found.growth > 0 ? '+' : ''}${formatTenths(found.growth)}), med ${Math.round(FORECAST_SPREAD * 100)} % spænd hver vej.`),
        h('p', { class: 'muted' }, 'Det er et skøn, ikke et løfte. Det kender ikke dine kampagner, lager eller priser, og demoens data er opdigtede. En rigtig prognose kræver mindst to års ordrer og din egen vurdering.'))
        : h('p', { class: 'state' }, 'Der er ikke historik nok til et skøn.'),
      h('p', { class: 'muted' }, 'Lagerplanlægning: demoen har ingen lagerdata, så der vises ingen anbefalinger om, hvad der skal købes ind. Sæsonen ovenfor er kun et udgangspunkt for samtalen med leverandøren.')),
    h('section', { class: 'pd-q' },
      h('h2', {}, 'Konverteringsrate'),
      h('p', { class: 'state' }, 'Kræver besøgstal fra Shopify. Demoen har dem ikke, så der vises intet tal i stedet for et gæt.')));
}

export type { Ore };
