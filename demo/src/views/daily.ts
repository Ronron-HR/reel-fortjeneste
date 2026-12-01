/** Koncept "Daglig opsummering": forhåndsvisning af en notifikation på mobilen og en dagsrapport. Intet sendes. */
import { formatKr } from '@reel/engine';
import { daySummary } from '../concept.ts';
import { h, type Child } from '../dom.ts';
import { graphSeries, type Day } from '../model.ts';
import { link } from '../state.ts';
import {
  conceptBanner, day, dayYear, empty, icon, invalidPeriod, keepInAddress, marginValue, rangeText, result, tag, tone, type Context,
} from '../ui.ts';

const weekday = new Intl.DateTimeFormat('da-DK', { weekday: 'long', timeZone: 'UTC' });
const dayName = (date: string) => `${weekday.format(new Date(`${date}T00:00:00Z`))} ${day(date)}`;

export function daily(context: Context, redraw: () => void): Child {
  const { query, period } = context;
  const title = h('h1', {}, 'Daglig opsummering');
  const banner = conceptBanner('Sådan kan en daglig besked og dagsrapport se ud. Intet sendes, og appen har ingen mobil-notifikationer endnu.');
  if (!period.range) return [title, banner, invalidPeriod()];
  const range = period.range;
  const whole = context.report(range);
  if (whole.orders.length === 0 && whole.adsTotal === 0 && whole.fixed === 0) {
    return [title, banner, empty('Ingen ordrer i perioden', 'Vælg en anden periode i toppen.')];
  }
  // Samme dagstal som grafen på overblikket: periodens faste udgifter er fordelt jævnt på dagene.
  const series = graphSeries(context.report, range);
  const chosen = Math.max(0, series.findIndex((d) => d.date === (query.get('dag') ?? range.to)));
  const entry = series[chosen]!;
  const date = entry.date;
  const found = daySummary(context.report({ from: date, to: date }), entry);
  const to = (path: string) => {
    const [page, search = ''] = path.split('?');
    const base = link(page!, query);
    return search ? `${base}${base.includes('?') ? '&' : '?'}${search}` : base;
  };
  // Forskellen står i kroner: en procent af et tab eller af næsten nul siger ingenting.
  const against = (label: string, name: string, other: Day | undefined) => h('div', {}, h('dt', {}, label),
    h('dd', {}, other ? [
      h('span', { class: `amount${tone(found.profit - other.profit)}` }, `${found.profit > other.profit ? '+' : ''}${formatKr(found.profit - other.profit)}`),
      h('small', {}, `${name}: ${formatKr(other.profit)}`),
    ] : 'Uden for perioden'));
  const line = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
  const amount = (name: string, ore: number) => h('span', { class: 'amount', 'data-test': `day-${name}` }, formatKr(ore));

  const select = h('select', {
    id: 'day', onchange: () => { keepInAddress('/dagsrapport', query, { dag: select.value }); redraw(); },
  }, [...series].reverse().map((d) => h('option', { value: d.date, selected: d.date === date }, dayName(d.date))));

  return [
    title,
    banner,
    h('label', { class: 'day-pick', for: 'day' }, 'Vis dagen', select),
    h('div', { class: 'day-grid', 'data-tour': 'dag' },
      h('section', { class: 'phone', 'aria-label': 'Forhåndsvisning af notifikation' },
        h('div', { class: 'screen' },
          h('p', { class: 'phone-date' }, dayName(date)),
          h('div', { class: 'notification', 'data-test': 'notification' },
            h('p', { class: 'app' }, h('span', { class: 'app-icon', 'aria-hidden': 'true' }), 'OviaMetric', h('span', {}, 'Eksempel')),
            h('p', {}, h('strong', { 'data-answer': true }, found.headline)),
            found.status && h('p', {}, found.status)))),
      h('article', { class: 'card mail', 'aria-label': 'Dagsrapport' },
        h('header', {},
          h('p', { class: 'muted' }, tag('Eksempel'), ' Dagsrapport'),
          h('h2', {}, `${dayYear(date)}: ${formatKr(found.profit)} tilbage`)),
        h('dl', { class: 'facts mail-facts' },
          line('Salg uden moms', amount('sales', found.sales)),
          line('Udgifter i alt', amount('expenses', found.expenses)),
          found.excluded !== 0 && line('Ikke regnet med', amount('excluded', found.excluded)),
          line('Reel fortjeneste', h('span', { 'data-test': 'day-profit' }, result(found.profit))),
          line('Profitmargin', marginValue(found.margin)),
          line('Ordrer', String(found.orders)),
          line('Ordrer med tab', String(found.losses)),
          found.worst && line('Største tab', [h('a', { href: to(`/ordre/${found.worst.result.order.number}`) }, `Ordre #${found.worst.result.order.number}`), ' ', result(found.worst.totals.after)]),
          against('Mod dagen før', 'Dagen før', series[chosen - 1]),
          against('Mod samme ugedag ugen før', 'Dengang', series[chosen - 7])),
        h('div', { class: 'recommendation' }, h('h3', {}, 'Dagens anbefaling'),
          h('p', {}, found.advice.text, found.advice.path && [' ', h('a', { href: to(found.advice.path) }, 'Se mere')])),
        found.unknown > 0 && h('p', { class: 'muted' }, 'Ufuldstændigt: salg uden kendte omkostninger tæller ikke som fortjeneste.'),
        h('p', { class: 'muted' }, `Periodens faste udgifter er fordelt jævnt på dagene, som i grafen på overblikket (${rangeText(range)}). `,
          h('a', { href: to('/noegletal') }, 'Se perioden i overblikket')))),
    h('div', { class: 'send' },
      h('button', { type: 'button', class: 'button', disabled: true, 'aria-describedby': 'push-note' }, icon('phone'), 'Send til min telefon'),
      h('p', { class: 'muted', id: 'push-note' }, 'Planlagt. Kommer tidligst, når appen er i drift.')),
  ];
}
