/** Koncept "Daglig opsummering": forhåndsvisning af en notifikation på mobilen og en dagsrapport. Intet sendes. */
import { formatKr } from '@reel/engine';
import { DATA_RANGE, LAST_7_DAYS } from '../../data/periods.ts';
import { daySummary } from '../concept.ts';
import { h, type Child } from '../dom.ts';
import { datesIn, kpis } from '../model.ts';
import { link } from '../state.ts';
import { conceptBanner, day, dayYear, icon, keepInAddress, marginValue, result, tag, tone, type Context } from '../ui.ts';

const weekday = new Intl.DateTimeFormat('da-DK', { weekday: 'long', timeZone: 'UTC' });
const dayName = (date: string) => `${weekday.format(new Date(`${date}T00:00:00Z`))} ${day(date)}`;
const earlier = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

export function daily(context: Context, redraw: () => void): Child {
  const { query } = context;
  const days = datesIn(LAST_7_DAYS);
  const date = days.find((d) => d === query.get('dag')) ?? DATA_RANGE.to;
  const on = (d: string) => context.report({ from: d, to: d });
  const report = on(date);
  const found = daySummary(report);
  const dayQuery = new URLSearchParams({ periode: 'egen', fra: date, til: date });
  const to = (path: string) => {
    const [page, search = ''] = path.split('?');
    const base = link(page!, dayQuery);
    return search ? `${base}&${search}` : base;
  };
  const [before, week] = [kpis(on(earlier(date, 1))), kpis(on(earlier(date, 7)))];
  // Forskellen står i kroner: en procent af et tab eller af næsten nul siger ingenting.
  const against = (label: string, name: string, then: number) => h('div', {}, h('dt', {}, label),
    h('dd', {}, h('span', { class: `amount${tone(found.profit - then)}` }, `${found.profit > then ? '+' : ''}${formatKr(found.profit - then)}`),
      h('small', {}, `${name}: ${formatKr(then)}`)));
  const line = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));

  const select = h('select', {
    id: 'day', onchange: () => { keepInAddress('/dagsrapport', query, { dag: select.value }); redraw(); },
  }, days.map((d) => h('option', { value: d, selected: d === date }, dayName(d))));

  return [
    h('h1', {}, 'Daglig opsummering'),
    conceptBanner('Sådan kan en daglig besked og dagsrapport se ud. Intet sendes, og appen har ingen mobil-notifikationer endnu.'),
    h('label', { class: 'day-pick', for: 'day' }, 'Vis dagen', select),
    h('div', { class: 'day-grid', 'data-tour': 'dag' },
      h('section', { class: 'phone', 'aria-label': 'Forhåndsvisning af notifikation' },
        h('div', { class: 'screen' },
          h('p', { class: 'phone-date' }, dayName(date)),
          h('div', { class: 'notification', 'data-test': 'notification' },
            h('p', { class: 'app' }, h('span', { class: 'app-icon', 'aria-hidden': 'true' }), 'Reel fortjeneste', h('span', {}, 'Eksempel')),
            h('p', {}, h('strong', { 'data-answer': true }, found.headline)),
            found.status && h('p', {}, found.status)))),
      h('article', { class: 'card mail', 'aria-label': 'Dagsrapport' },
        h('header', {},
          h('p', { class: 'muted' }, tag('Eksempel'), ' Dagsrapport'),
          h('h2', {}, `${dayYear(date)}: ${formatKr(found.profit)} tilbage`)),
        h('dl', { class: 'facts mail-facts' },
          line('Reel fortjeneste', h('span', { 'data-test': 'day-profit' }, result(found.profit))),
          line('Profitmargin', marginValue(found.margin)),
          line('Salg uden moms', formatKr(found.sales)),
          line('Udgifter i alt', formatKr(found.expenses)),
          line('Ordrer', String(found.orders)),
          line('Ordrer med tab', String(found.losses)),
          found.worst && line('Største tab', [h('a', { href: to(`/ordre/${found.worst.result.order.number}`) }, `Ordre #${found.worst.result.order.number}`), ' ', result(found.worst.totals.after)]),
          against('Mod dagen før', 'Dagen før', before.profit),
          against('Mod samme ugedag ugen før', 'Dengang', week.profit)),
        h('div', { class: 'recommendation' }, h('h3', {}, 'Dagens anbefaling'),
          h('p', {}, found.advice.text, found.advice.path && [' ', h('a', { href: to(found.advice.path) }, 'Se mere')])),
        found.unknown > 0 && h('p', { class: 'muted' }, 'Ufuldstændigt: salg uden kendte omkostninger tæller ikke som fortjeneste.'),
        h('p', { class: 'muted' }, 'Faste udgifter tælles på den dag, de er dateret. ',
          h('a', { href: to('/') }, 'Se dagen i overblikket')))),
    h('div', { class: 'send' },
      h('button', { type: 'button', class: 'button', disabled: true, 'aria-describedby': 'push-note' }, icon('phone'), 'Send til min telefon'),
      h('p', { class: 'muted', id: 'push-note' }, 'Planlagt. Kommer tidligst, når appen er i drift.')),
  ];
}
