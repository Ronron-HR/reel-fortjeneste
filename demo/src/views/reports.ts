/** "Rapporter": forhåndsvisning af en ugentlig mail. Intet sendes. */
import { formatKr, formatTenths } from '@reel/engine';
import { LAST_7_DAYS } from '../../data/periods.ts';
import { CAUSE_LABEL, weekSummary } from '../analysis.ts';
import { h, type Child } from '../dom.ts';
import { explained, explainKpi } from '../explain.ts';
import { icon } from '../icons.ts';
import { previousRange } from '../model.ts';
import { link } from '../state.ts';
import { contribution, periodProfit } from '@reel/screens';
import { delta } from '../pilot/dashboard.ts';
import { resolve, short } from '../pilot/shared.ts';
import { empty, marginValue, plural, rangeText, result, tag, type Context } from '../ui.ts';

export function reports(context: Context): Child {
  const title = h('h1', {}, 'Rapporter');
  const week = context.report(LAST_7_DAYS);
  if (week.orders.length === 0) return [title, empty('Ingen ordrer i ugen', 'Rapporten laves, når der er ordrer.')];
  const found = weekSummary(week, context.report(previousRange(LAST_7_DAYS, '2026-01-01')!));
  const query = new URLSearchParams({ periode: '7' });
  const direction = (value: number | null, unit: string) =>
    value === null ? 'intet at sammenligne med' : value === 0 ? 'uændret' : `${value > 0 ? 'op' : 'ned'} ${formatTenths(Math.abs(value)).replace(' %', unit)}`;
  const line = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
  const product = (p: NonNullable<typeof found.best>) =>
    [h('a', { href: link(`/produkt/${p.productId}`, query) }, p.title), ' ', result(p.after)];

  return [
    title,
    h('p', { class: 'muted' }, tag('Eksempel'), ' Sådan ser den ugentlige mail ud. Tallene er demobutikkens seneste syv dage.'),
    h('article', { class: 'card mail', 'aria-label': 'Forhåndsvisning af ugerapporten', 'data-tour': 'rapport' },
      h('header', {},
        h('p', { class: 'muted' }, 'Fra: Reel fortjeneste'),
        h('h2', { 'data-answer': true }, `Din uge, ${rangeText(LAST_7_DAYS)}: ${formatKr(found.profit)} tilbage`)),
      h('dl', { class: 'facts mail-facts' },
        line('Ugens reelle fortjeneste', explained(result(found.profit), 'ugens fortjeneste', () => explainKpi('profit', week))),
        line('Profitmargin', explained(marginValue(found.margin), 'ugens margin', () => explainKpi('margin', week))),
        line('Ændring mod ugen før', `Fortjeneste ${direction(found.change, ' %')}, margin ${direction(found.marginChange, ' procentpoint')}`),
        found.best && line('Bedste produkt', product(found.best)),
        found.worst && line('Dårligste produkt', product(found.worst)),
        line('Største tab', found.worstOrder
          ? [h('a', { href: link(`/ordre/${found.worstOrder.result.order.number}`, query) }, `Ordre #${found.worstOrder.result.order.number}`), ' ',
            result(found.worstOrder.totals.after), h('small', {}, `Årsag: ${CAUSE_LABEL[found.worstCause!].toLowerCase()}`)]
          : 'Ingen ordrer gav tab')),
      h('div', { class: 'recommendation' }, h('h3', {}, 'Ugens anbefaling'), h('p', { 'data-test': 'advice' }, found.advice)),
      week.incomplete && h('p', { class: 'muted' },
        `Ufuldstændigt: ${plural(week.coverage.missing, 'varelinje', 'varelinjer')} mangler kostpris, og salget tæller ikke som fortjeneste.`)),
    monthlyMail(context),
    h('div', { class: 'send' },
      h('button', { type: 'button', class: 'button', disabled: true, 'aria-describedby': 'send-note' }, icon('mail'), 'Send til mig'),
      h('p', { class: 'muted', id: 'send-note' }, 'Kommer, når appen er i drift')),
  ];
}

/** Månedsrapporten: samme mail, men for måneden til nu mod forrige måned og samme måned sidste år. Intet sendes. */
function monthlyMail(context: Context): HTMLElement {
  const [mom, yoy] = [resolve(context, 'maaned'), resolve(context, 'samme-maaned')];
  const now = mom.a!.found!.report;
  const line = (label: string, value: (r: typeof now) => number) => h('div', {}, h('dt', {}, label),
    h('dd', {}, formatKr(value(now)), ' ', ...[mom, yoy].flatMap((x) => (x.b?.found ? [h('small', {}, delta(value(now), value(x.b.found.report), true), ` mod ${x.names[1]}`), ' '] : []))));
  return h('article', { class: 'card mail', 'aria-label': 'Forhåndsvisning af månedsrapporten', 'data-test': 'monthly-mail' },
    h('header', {}, h('p', { class: 'muted' }, 'Fra: OviaMetric'), h('h2', {}, `Din måned til nu, ${short(mom.a!.range)}`)),
    h('dl', { class: 'facts mail-facts' },
      line('Salg uden moms', (r) => r.totals.net), line('Dækningsbidrag', contribution), line('Resultat før skat', periodProfit)),
    h('p', { class: 'muted' }, tag('Eksempel'), ' Månedsrapporten sammenligner med forrige måned og samme måned sidste år. Den sendes ikke i demoen.'));
}
