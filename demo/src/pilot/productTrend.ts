/** Varens udvikling: denne måned mod forrige måned og samme måned sidste år, og dens sæson i 2025. */
import { formatKr, type PeriodReport } from '@reel/engine';
import { monthly, seasons, signedKr } from '@reel/screens';
import { h } from '../dom.ts';
import type { Context } from '../ui.ts';
import { miniColumns } from '../app/charts.ts';
import { peakMonths } from './trends.ts';
import { resolve, short } from './shared.ts';

const SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const LONG = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];

export function productTrend(context: Context, productId: string, title: string): HTMLElement {
  const w = context.world();
  const rows = [resolve(context, 'maaned'), resolve(context, 'samme-maaned')].map((r) => {
    return { r, now: find(r.a?.found?.report, productId), before: find(r.b?.found?.report, productId) };
  });
  const months = monthly(w.report, w.range);
  const season = seasons(months, 2025).find((s) => s.productId === productId);
  return h('section', { class: 'pd-q', 'data-test': 'product-trend' },
    h('h2', {}, 'Udvikling og sæson'),
    h('dl', { class: 'pd-pairs' }, rows.map(({ r, now, before }) => h('div', {},
      h('dt', {}, `${r.names[0]} mod ${r.names[1]}`),
      h('dd', {}, now && before ? `${signedKr(now.after - before.after)}` : 'Ingen sammenligning',
        h('small', {}, now && before ? `${formatKr(now.after)} mod ${formatKr(before.after)} efter annoncer · ${now.units} mod ${before.units} stk. · ${short(r.a!.range)} mod ${short(r.b!.range)}` : ''))))),
    season ? h('div', { class: 'pc-season-row' },
      h('div', {}, h('p', {}, `${season.peak.share} % af salget i 2025 faldt i ${LONG[season.peak.from - 1]}–${LONG[season.peak.to - 1]}. Det er en iagttagelse af fortiden, ikke en prognose.`)),
      miniColumns({ values: season.units, labels: SHORT, marks: peakMonths(season.peak), label: `${title}: stk. solgt pr. måned i 2025`, format: (n) => `${n} stk.` })) : null);
}

function find(rep: PeriodReport | undefined, id: string) {
  return rep?.products.find((p) => p.productId === id);
}
