/**
 * Annoncer og sporing: hvad annoncerne gav i fortjeneste, og hvor mange køb platformene fik at vide om.
 * Sporingen findes ikke endnu: tallene regnes af en eksempellog i datafilen og er mærket sådan.
 */
import { formatKr, formatTenths, marginTenths, type PeriodReport } from '@reel/engine';
import {
  campaignRows, channelBreakdown, channelRows, eventIds, perKroneText, plural, rangeText, tracking,
  type ChannelFigure, type ChannelRow, type PurchaseRecord, type Tracking,
} from '@reel/screens';
import { figureButton, logoSlot, segmented, showBreakdown, tile } from '@reel/screens/dom';
import { h, type Child } from '../dom.ts';
import { dataTable, day, empty, invalidPeriod, orderLink, result, simTag, tag, type Context } from '../ui.ts';

const PLATFORMS = ['Meta', 'Google Ads', 'TikTok', 'Snapchat'];

type Mode = 'perKrone' | 'roas';

export function channelsPage(context: Context): Child {
  const title = h('h1', {}, 'Annoncer og sporing');
  const range = context.period.range;
  if (!range) return [title, invalidPeriod()];
  const report = context.report(range);
  if (report.orders.length === 0 && report.adsTotal === 0) {
    return [title, empty('Ingen annoncer eller ordrer i perioden', `Der er data ${rangeText(context.file.covered.current)}.`)];
  }
  const found = tracking(context.file.checks, range);
  return [
    title,
    h('p', { class: 'muted' }, rangeText(range)),
    statusCard(),
    h('div', { 'data-answer': true }, figures(context, found)),
    reach(found),
    channelTable(context, report),
    campaigns(context, report),
    sending(),
    h('p', { class: 'muted' }, 'Opdigtede data. Sporingstal og koblingen mellem ordre og kampagne er eksempler. ',
      h('a', { href: '#/annoncer' }, 'Se konceptsiden med annoncer over tid'), '.'),
  ];
}

function statusCard(): HTMLElement {
  return h('section', { class: 'card tracking-status', 'data-test': 'tracking-status', 'aria-label': 'Status for sporingen' },
    h('div', {},
      h('p', { class: 'status-line' }, h('span', { class: 'idle-mark', 'aria-hidden': 'true' }), h('strong', {}, 'Sporingen er ikke koblet på')),
      h('p', { class: 'muted' }, tag('Planlagt integration', 'tag-planned'), ' Demoen sender og henter ingenting.')),
    h('ul', { class: 'platforms' }, PLATFORMS.map((name) => h('li', {}, logoSlot(name), h('span', { class: 'muted' }, 'Planlagt')))));
}

function listing(context: Context, title: string, meaning: string, groups: [string, readonly PurchaseRecord[], (p: PurchaseRecord) => string][]) {
  return () => showBreakdown({
    title, meaning, rows: [],
    parts: groups.map(([name, purchases, value]) => ({
      title: name,
      items: purchases.map((p) => ({ label: `#${p.number} · ${day(p.date)}`, order: p.number, value: value(p) })),
      total: { label: name, value: plural(purchases.length, 'køb', 'køb'), total: true },
    })),
    note: 'Eksempeldata. Planlagt integration.',
  }, orderLink(context));
}

const share = (part: number, whole: number) => (whole === 0 ? '–' : formatTenths(marginTenths(part, whole)));

function figures(context: Context, t: Tracking): HTMLElement {
  const note = (text: string) => h('p', { class: 'muted' }, text);
  return h('section', { 'aria-label': 'Sporingstal', 'data-test': 'tracking-figures' },
    h('dl', { class: 'tiles four' },
      tile({
        label: 'Køb, kun serveren fangede', value: String(t.extra.length), name: 'trk-extra', change: note('som browserens pixel ikke så'),
        open: listing(context, 'Køb, kun serveren fangede', 'Sendt fra serveren, men aldrig set i browseren.', [['Kun serveren', t.extra, () => 'Kun server']]),
      }),
      tile({
        label: 'Køb koblet til en bruger', value: share(t.matched.length, t.sent.length), name: 'trk-matched',
        change: note(`${t.matched.length} af ${t.sent.length} sendte køb`),
        open: listing(context, 'Køb koblet til en bruger', 'Andelen af sendte køb, platformen kunne koble til en bruger (matchkvalitet).',
          [['Koblet', t.matched, () => 'Koblet'], ['Ikke koblet', t.sent.filter((p) => !p.matched), () => 'Ikke koblet']]),
      }),
      tile({
        label: 'Dobbelttælling undgået', value: String(t.deduplicated.length), name: 'trk-dedupe',
        change: note(t.doubled.length ? `${plural(t.doubled.length, 'køb', 'køb')} er alligevel talt to gange` : 'ingen køb er talt to gange'),
        open: listing(context, 'Dobbelttælling undgået', 'Samme køb sendt fra både browser og server med samme id og derfor talt én gang (dedupe).',
          [['Talt én gang', t.deduplicated, () => 'Samme id'], ['Talt to gange', t.doubled, (p) => `${eventIds(p)} forskellige id'er`]]),
      }),
      tile({
        label: 'Samtykke til marketing', value: share(t.consented.length, t.orders.length), name: 'trk-consent',
        change: note(`${t.consented.length} af ${t.orders.length} køb`),
        open: listing(context, 'Samtykke til marketing', 'Uden samtykke sendes købet ikke. Det tæller stadig i fortjenesten.',
          [['Med samtykke', t.consented, () => 'Samtykke'], ['Uden samtykke', t.declined, () => 'Ikke sendt']]),
      })),
    h('p', { class: 'muted' }, tag('Eksempel', 'tag-demo'), ' Tallene bygger på en opdigtet log over sendte køb.'));
}

function reach(t: Tracking): HTMLElement {
  const most = Math.max(t.shop, 1);
  const bar = (label: string, count: number, kind: string) => h('li', {},
    h('span', {}, label),
    h('span', { class: 'reach-track', 'aria-hidden': 'true' }, h('span', { class: `reach-fill ${kind}`, style: `width:${(count * 100) / most}%` })),
    h('strong', {}, String(count)));
  return h('section', { class: 'card reach', 'data-test': 'reach' },
    h('h2', {}, 'Hvem så købene?'),
    h('p', { class: 'muted' }, `${plural(t.shop, 'køb', 'køb')} i butikkens udtræk. Så mange fik annoncerne at vide om.`),
    h('ul', {}, bar('Butikken (alle køb)', t.shop, 'all'), bar('Sendt fra serveren', t.server.length, 'server'), bar('Set af pixlen i browseren', t.browser.length, 'browser')),
    h('p', { class: 'muted' }, [
      `${plural(t.declined.length, 'køb er', 'køb er')} uden samtykke og sendes ikke.`,
      t.unsent.length ? ` ${plural(t.unsent.length, 'køb', 'køb')} med samtykke blev ikke sendt.` : '',
      t.shop > t.orders.length ? ` ${plural(t.shop - t.orders.length, 'ordre findes', 'ordrer findes')} kun i udtrækket (se Datasundhed).` : '',
    ].join('')));
}

const NAMES: Record<ChannelFigure, string> = {
  spend: 'annoncer', sales: 'omsætning ekskl. moms', profit: 'fortjeneste efter annoncer', perKrone: 'fortjeneste pr. annoncekrone', roas: 'salg pr. annoncekrone',
};

const sold = (row: ChannelRow) => row.orders.filter((o) => o.hasSale).length;
const money = (context: Context, row: ChannelRow, key: 'spend' | 'sales' | 'profit', campaign = false) =>
  figureButton(key === 'profit' ? result(row.profit) : formatKr(row[key]), `${NAMES[key]}, ${row.label}`,
    () => showBreakdown(channelBreakdown(row, key, campaign), orderLink(context)));
const ratio = (context: Context, row: ChannelRow, key: Mode, campaign = false): Child => (row[key] === null ? '–'
  : figureButton(perKroneText(row[key]), `${NAMES[key]}, ${row.label}`, () => showBreakdown(channelBreakdown(row, key, campaign), orderLink(context))));

function channelTable(context: Context, report: PeriodReport): HTMLElement {
  const { rows, none, total } = channelRows(report, context.data.adSpend, context.file.attribution);
  const body = h('div', {});
  const draw = (mode: Mode) => {
    const column = mode === 'perKrone' ? 'Fortj. pr. annoncekr.' : 'Salg pr. annoncekr.';
    body.replaceChildren(
      dataTable('channel-full', ['Kanal', 'Annoncer', 'Køb', 'Omsætning (ekskl. moms)', column, 'Fortjeneste efter annoncer'],
        [...rows, none, total].map((row) => ({
          head: row.label, kind: row === total ? 'sum' : '',
          cells: [money(context, row, 'spend'), String(sold(row)), money(context, row, 'sales'),
            row === total ? '–' : ratio(context, row, mode), money(context, row, 'profit')],
        }))),
      h('p', { class: 'muted' }, mode === 'perKrone'
        ? 'Fortjeneste før annoncer delt med annonceudgiften. Under 1,00 taber kanalen penge.'
        : 'Omsætning (ekskl. moms) pr. annoncekrone, efter vores egen fordeling på kanalen. Ikke Metas ROAS. Siger intet om fortjenesten.'),
      h('p', { class: 'muted' }, `"I alt" er det samme som "Tilbage efter annoncer" på overblikket. Faste udgifter på ${formatKr(report.fixed)} er ikke trukket fra.`));
  };
  draw('perKrone');
  return h('section', { class: 'card channel-table', 'data-test': 'channels-full' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Kanaler', report.simulated && [' ', simTag()]),
      segmented('Vis værdi', [['perKrone', 'Fortjeneste pr. annoncekrone'], ['roas', 'Salg pr. annoncekrone']] as const, 'perKrone', draw)),
    body);
}

function campaigns(context: Context, report: PeriodReport): HTMLElement {
  const rows = campaignRows(report, context.data.adSpend, context.file.attribution);
  return h('section', { class: 'card campaign-list', 'data-test': 'campaigns-full' },
    h('h2', {}, 'Kampagner'),
    h('p', { class: 'muted' }, tag('Eksempel', 'tag-demo'), ' Sorteret efter fortjeneste. "Tab" betyder, at kampagnens ordrer ikke betalte dens annoncer.'),
    dataTable('campaign-full', ['Kampagne', 'Annoncer', 'Køb', 'Salg pr. annoncekr.', 'Fortj. pr. annoncekr.', 'Fortjeneste efter annoncer'],
      rows.map((row) => ({
        head: row.label,
        cells: [figureButton(formatKr(row.spend), `annoncer, ${row.label}`, () => showBreakdown(channelBreakdown(row, 'spend', true), orderLink(context))),
          String(sold(row)), ratio(context, row, 'roas', true), ratio(context, row, 'perKrone', true), money(context, row, 'profit', true)],
      }))));
}

function sending(): HTMLElement {
  return h('section', { class: 'card sending', 'data-test': 'sending' },
    h('div', {},
      h('h2', {}, 'Hvad skal annoncerne have at vide?'),
      h('p', { class: 'muted' }, 'Sendes fortjenesten i stedet for omsætningen, kan annonceplatformen styre efter de køb, der tjener penge. Virkningen er ikke målt.')),
    h('p', { class: 'muted' }, 'Værdi pr. køb: fortjeneste før annoncer ', tag('Planlagt', 'tag-planned'), ' Der er ikke noget at vælge endnu.'));
}
