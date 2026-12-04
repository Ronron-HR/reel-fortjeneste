/** Koncept "Annoncer": fortjeneste efter annoncer pr. kanal og kampagne, og salg pr. annoncekrone over tid. */
import { formatRatio } from '../app/format.ts';
import { adEfficiency, formatKr, type PeriodReport, type Range } from '@reel/engine';
import { FULL_RANGE } from '../../data/periods.ts';
import { ratioChart } from '../charts.ts';
import { campaignRows, channelProfit, merSeries, MER_WINDOW, type AdRow } from '../concept.ts';
import { h, type Child } from '../dom.ts';
import {
  answer, conceptBanner, dataTable, day, empty, invalidPeriod, money, plural, rangeText, result, tag, type Context,
} from '../ui.ts';

const ratio = formatRatio;
const pair = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));

export function ads(context: Context): Child {
  const title = h('h1', {}, 'Annoncer');
  const banner = conceptBanner('Kanaler, kampagner og hvilke ordrer de gav, er opdigtede. Ordrer og beløb er de samme som i resten af demoen.');
  if (!context.period.range) return [title, banner, invalidPeriod()];
  const range = context.period.range;
  const report = context.report(range);
  if (report.orders.length === 0 && report.adsTotal === 0) {
    return [title, banner, empty('Ingen annoncer eller ordrer i perioden', 'Vælg en anden periode i toppen.')];
  }
  return [title, banner, ...channels(context, report), overTime(context, range), campaigns(context, report)];
}

function channels(context: Context, report: PeriodReport): Child[] {
  const found = channelProfit(report, context.data);
  const all = adEfficiency(report);
  const stat = (label: string, value: string, note: string) => h('div', { class: 'card stat' },
    h('dt', {}, label), h('dd', {}, h('span', { class: 'amount' }, value)), h('dd', { class: 'note' }, note));
  const channelCard = (name: string, row: AdRow, note: string) =>
    h('section', { class: 'card channel-card', 'data-channel': name },
      h('h2', {}, name),
      h('p', { class: 'muted' }, 'Fortjeneste efter annoncer'),
      h('p', { class: 'figure' }, result(row.profit)),
      h('dl', {},
        pair('Før annoncer', money(row.contribution)),
        pair('Annoncer', money(row.spend)),
        pair('Omsætning (ekskl. moms)', money(row.sales)),
        pair('Salg pr. annoncekrone', ratio(row.roas))),
      h('p', { class: 'muted' }, note));
  const rows = [
    ...found.rows.map((r) => ({ name: r.channel, row: r as AdRow, kind: '' })),
    { name: 'Uden annoncekanal', row: found.none, kind: '' },
    { name: 'I alt', row: found.all, kind: 'sum' },
  ];

  return [
    h('div', { 'data-tour': 'annoncer' }, answer(
      [`Efter ${formatKr(report.adsTotal)} i annoncer er der `, h('span', { 'data-test': 'after-ads' }, result(report.result)), ' tilbage'],
      `${rangeText(report)}. Før faste udgifter.`)),
    h('div', { class: 'channel-cards' },
      found.rows.map((r) => channelCard(r.channel, r, plural(r.orders, 'tilskrevet ordre', 'tilskrevne ordrer'))),
      h('section', { class: 'card channel-card unconnected', 'data-channel': 'TikTok' },
        h('h2', {}, 'TikTok'),
        h('p', {}, tag('Ikke koblet på · planlagt', 'tag-planned')))),
    h('dl', { class: 'metrics' },
      stat('Annonceudgift', formatKr(report.adsTotal), 'Alle kanaler i perioden'),
      stat('Salg pr. annoncekrone (MER)', ratio(all.mer), 'Hele omsætningen ekskl. moms delt med alle annoncekroner'),
      stat('Grænsen', ratio(all.breakEven), 'Under dette salg pr. krone taber annoncerne penge'),
      stat('Efter annoncer', formatKr(report.result), 'Før faste udgifter')),
    h('section', { class: 'card block', 'data-test': 'channel-table' },
      h('h2', {}, 'Fortjeneste efter annoncer pr. kanal'),
      dataTable('channel-profit', ['Kanal', 'Ordrer', 'Før annoncer', 'Annoncer', 'Efter annoncer'],
        rows.map(({ name, row, kind }) => ({
          head: name, kind,
          cells: [String(row.orders), money(row.contribution), money(0 - row.spend), result(row.profit)],
        }))),
      h('p', { class: 'muted' }, `"Før annoncer" er omsætning ekskl. moms minus varekøb, fragt, gebyrer, pakning og refusioner. "I alt" er det samme som "Tilbage efter annoncer" på overblikket. Trækkes faste udgifter på ${formatKr(report.fixed)} fra, får man den reelle fortjeneste: ${formatKr(report.afterFixed)}`),
      report.totals.heldOut > 0 && h('p', { class: 'muted' },
        `Salg for ${formatKr(report.totals.heldOut)} mangler omkostninger og er ikke regnet med.`)),
  ];
}

function overTime(context: Context, range: Range): Child {
  const rows = merSeries(context.report, range, FULL_RANGE.from);
  const known = rows.filter((r) => r.mer !== null);
  return h('section', { class: 'card block', 'data-test': 'mer' },
    h('h2', {}, 'Salg pr. annoncekrone over tid'),
    h('p', { class: 'muted' }, `Kaldes MER. Hver dag viser de seneste ${MER_WINDOW} dage. Ligger den blå linje over den stiplede grænse, tjente annoncerne sig hjem.`),
    known.length < 2
      ? h('p', {}, 'Perioden er for kort til en kurve. Vælg flere dage i toppen.')
      : [
        ratioChart(rows, `Salg pr. annoncekrone og grænsen, ${rangeText(range)}`),
        h('ul', { class: 'legend' },
          h('li', {}, h('span', { class: 'key ratio', 'aria-hidden': 'true' }), 'Salg pr. annoncekrone'),
          h('li', {}, h('span', { class: 'key limit', 'aria-hidden': 'true' }), 'Grænsen')),
        h('details', { class: 'more' }, h('summary', {}, 'Se tallene dag for dag'),
          dataTable('mer-days', ['Dag', 'Salg pr. annoncekrone', 'Grænsen'],
            known.map((r) => ({ head: day(r.date), cells: [ratio(r.mer), ratio(r.breakEven)] })))),
      ]);
}

function campaigns(context: Context, report: PeriodReport): Child {
  const rows = campaignRows(report, context.data);
  if (rows.length === 0) return null;
  const mark = (i: number) => rows.length < 2 ? null
    : i === 0 ? tag('Bedst', 'tag-active') : i === rows.length - 1 ? tag('Dårligst', 'tag-missing') : null;
  const [best, worst] = [rows[0]!, rows.at(-1)!];
  const name = (r: (typeof rows)[number]) => `${r.campaign.channel} · ${r.campaign.name}`;
  return h('section', { class: 'card block', 'data-test': 'campaigns' },
    h('h2', {}, 'Bedste og dårligste kampagner'),
    h('p', {}, `Bedst: ${name(best)} med ${formatKr(best.profit)} efter annoncer.${rows.length > 1 ? ` Dårligst: ${name(worst)} med ${formatKr(worst.profit)}` : ''}`),
    worst.profit < 0 && h('p', { class: 'advice', 'data-test': 'campaign-advice' }, tag('Forslag', 'tag-advice'), ' ',
      `Se på ${name(worst)} først: dens ordrer gav ikke nok til at betale annoncerne i perioden.`),
    dataTable('campaign-table', ['Kampagne', 'Omsætning (ekskl. moms)', 'Salg pr. annoncekrone', 'Før annoncer', 'Annoncer', 'Efter annoncer'],
      rows.map((r, i) => ({
        head: [name(r), mark(i)],
        cells: [money(r.sales), ratio(r.roas), money(r.contribution), money(r.spend), result(r.profit)],
      }))),
    h('p', { class: 'muted' }, 'Salg pr. annoncekrone er butikkens omsætning ekskl. moms på kampagnen (efter vores egen kobling) delt med kampagnens annoncer. Det er ikke Metas ROAS, som er den værdi, Meta selv tilskriver (se Annoncer). Kampagnerne og deres andel af kanalens udgift er opdigtede; de summerer til kanalens beløb.'));
}
