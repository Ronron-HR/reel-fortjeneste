/**
 * Annoncer (Meta): hvad Meta har brugt, og hvad Meta selv siger, annoncerne gav. Butikkens salg og Metas
 * tilskrevne værdi står hver for sig. Annonceudgiften trækkes kun fra én gang, i dækningsbidraget.
 */
import { formatRatio } from '../app/format.ts';
import { formatKr, type Ore } from '@reel/engine';
import { metaPeriod, signedKr, type MetaCampaign } from '@reel/screens';
import { META_SYNCED } from '../../data/pilot.ts';
import { h, type Child } from '../dom.ts';
import { day, dayYear, tag, type Context } from '../ui.ts';
import { metaConnect, statusTag } from './metaConnect.ts';
import { barRows, lineChart } from '../app/charts.ts';
import { wholeKr } from '../app/metrics.ts';
import { compareBar } from '../app/viewBar.ts';
import { resolve, short } from './shared.ts';
import { pilot } from './state.ts';

const ratio = formatRatio;

export function metaPage(context: Context, redraw: () => void): Child {
  const { status } = pilot().meta;
  const head = h('header', { class: 'pd-head' },
    h('h1', {}, 'Annoncer'),
    h('p', { class: 'muted' }, 'Meta Ads med fiktive tal. ', statusTag(status), status === 'connected' ? ` Sidst opdateret ${dayYear(META_SYNCED.date)} kl. ${META_SYNCED.time}. I dag er endnu ikke med.` : ''));
  if (status !== 'connected') {
    return h('div', { class: 'pd' }, head,
      h('section', { class: 'pd-q' }, h('h2', {}, 'Forbind Meta'), metaConnect(redraw)),
      h('p', { class: 'muted' }, 'Intet her forbinder til en rigtig konto. Den rigtige app åbnes i butikkens Shopify og beder om læseadgang til annoncekontoen.'));
  }
  const r = resolve(context);
  if (!r.a?.found || !r.b?.found) return h('div', { class: 'pd' }, head, compareBar(context, r, redraw), h('p', { class: 'state' }, r.cmp.note ?? 'Vælg en sammenligning.'));
  const w = r.w;
  const [a, b] = [r.a, r.b];
  const [pa, pb] = [metaPeriod(a.found!.report, w.data.adSpend, w.data.orders, w.attribution), metaPeriod(b.found!.report, w.data.adSpend, w.data.orders, w.attribution)];
  const better = (n: number, m: number) => (n === m ? '' : n > m ? 'gain' : 'loss');
  const pair = (title: string, now: string, before: string, cls = '') => h('div', { class: 'pd-figure' }, h('dt', {}, title), h('dd', { class: `pd-big ${cls}` }, now), h('dd', {}, `${r.names[1]}: ${before}`));
  const bySpend = new Map(pb.campaigns.map((c) => [c.id, c]));
  const row = (c: MetaCampaign) => {
    const before = bySpend.get(c.id);
    return h('tr', {},
      h('th', { scope: 'row' }, c.name),
      h('td', { 'data-label': 'Forbrug' }, formatKr(c.spend), before ? h('small', {}, `${signedKr(c.spend - before.spend)} mod ${r.names[1]}`) : null),
      h('td', { 'data-label': 'Køb hos Meta' }, String(c.purchases), before ? h('small', {}, `${before.purchases} i ${r.names[1]}`) : null),
      h('td', { 'data-label': 'Værdi hos Meta' }, formatKr(c.value)),
      h('td', { 'data-label': 'ROAS (Meta)' }, ratio(c.roas), before ? h('small', {}, `${ratio(before.roas)} i ${r.names[1]}`) : null),
      h('td', { 'data-label': 'Pris pr. køb' }, c.costPerPurchase === null ? '–' : formatKr(c.costPerPurchase)));
  };
  const total = (ore: Ore) => wholeKr(ore);
  return h('div', { class: 'pd' }, head, compareBar(context, r, redraw),
    h('section', { class: 'pd-q', 'data-test': 'meta-split' },
      h('div', { class: 'pc-two' },
        h('div', { 'data-test': 'meta-says' },
          h('h2', {}, 'Det Meta siger'),
          h('p', { class: 'muted' }, 'Metas egne tal. Køb og værdi er inkl. moms og uden refusioner. De er ikke ekstra salg.'),
          h('dl', { class: 'pd-figures' },
            pair('Forbrug hos Meta', total(pa.spend), total(pb.spend)),
            pair('Køb tilskrevet af Meta', String(pa.purchases), String(pb.purchases)),
            pair('Værdi tilskrevet af Meta', total(pa.value), total(pb.value)),
            pair('ROAS (Meta)', ratio(pa.roas), ratio(pb.roas), better(pa.roas ?? 0, pb.roas ?? 0)))),
        h('div', { 'data-test': 'store-sees' },
          h('h2', {}, 'Det butikken ser'),
          h('p', { class: 'muted' }, 'Shopifys ordrer uden moms og efter refusioner. Det er butikkens salg.'),
          h('dl', { class: 'pd-figures' },
            pair('Salg uden moms', total(pa.storeSales), total(pb.storeSales)),
            pair('Annoncer i alt (alle kanaler)', total(pa.allAds), total(pb.allAds)),
            pair('MER: salg pr. annoncekrone', ratio(pa.mer), ratio(pb.mer), better(pa.mer ?? 0, pb.mer ?? 0))))),
      h('p', { class: 'pc-rule' }, 'Annonceudgiften er trukket fra én gang, i dækningsbidraget. ROAS og MER trækker intet fra og er kun forholdstal. Metas værdi lægges aldrig oven i butikkens salg.')),
    h('section', { class: 'pd-q' },
      h('h2', {}, 'Forbrug over tid'),
      pa.daily.length ? lineChart({
        kind: 'bar', question: 'Hvor meget bruges på Meta hver dag?', label: `Meta-forbrug pr. dag, ${short(a.range)}`, format: wholeKr,
        series: [{ name: r.names[0] || 'Perioden', values: pa.daily.map((d) => d.ore), labels: pa.daily.map((d) => dayYear(d.date)) },
          ...(pb.daily.length === pa.daily.length ? [{ name: r.names[1] || 'Sammenligning', dashed: true, values: pb.daily.map((d) => d.ore), labels: pb.daily.map((d) => dayYear(d.date)) }] : [])],
        ticks: pa.daily.map((d) => day(d.date)),
      })
        : h('p', { class: 'state' }, 'Intet forbrug i perioden.')),
    h('section', { class: 'pd-q', 'data-test': 'meta-campaigns' },
      h('h2', {}, 'Kampagner'),
      pa.campaigns.length ? [barRows({ rows: pa.campaigns.map((c) => ({ label: c.name, now: c.spend, before: bySpend.get(c.id)?.spend ?? null })), nowName: r.names[0] || 'Perioden', beforeName: r.names[1] || 'Sammenligning', label: 'Forbrug pr. kampagne', format: wholeKr }), h('table', { class: 'pc-table cardable' },
        h('thead', {}, h('tr', {}, ['Kampagne', 'Forbrug', 'Køb hos Meta', 'Værdi hos Meta', 'ROAS (Meta)', 'Pris pr. køb'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, pa.campaigns.map(row)))] : h('p', { class: 'state' }, 'Ingen kampagner i perioden.'),
      h('p', { class: 'muted' }, 'Fordelingen af forbruget på kampagner og koblingen mellem køb og kampagne er opdigtet, ligesom på siden Annoncer og sporing. ',
        h('a', { href: '#/kanaler' }, 'Se fortjeneste pr. kanal og kampagne'))),
    h('section', { class: 'pd-q' },
      h('details', { class: 'pd-more' },
        h('summary', {}, 'Sådan tæller Meta'),
        h('p', {}, 'Attributionsvinduet afgør, hvor længe efter et klik eller en visning Meta tæller et køb med. Det er en indstilling i din Meta-konto, og demoen kan ikke se den. Demoen viser tal, som om den var 7 dage efter klik og 1 dag efter visning. Meta har ændret, hvilke vinduer der findes i 2026, så tjek indstillingen i din egen konto.'),
        h('p', {}, 'Meta og Google kan begge tælle det samme køb, og Meta tæller brutto. Derfor kan Metas værdi være højere end butikkens salg, og derfor bruger appen butikkens ordrer som facit.'))),
    h('section', { class: 'pd-q', 'data-test': 'meta-missing' },
      h('h2', {}, 'Det demoen ikke kan vise'),
      h('ul', { class: 'pc-plain' },
        h('li', {}, tag('Ikke tilgængeligt', 'tag-planned'), ' Visninger, klik, CTR og frekvens. Kræver Metas API.'),
        h('li', {}, tag('Ikke tilgængeligt', 'tag-planned'), ' Annoncer og kreativer pr. kampagne.'),
        h('li', {}, tag('Foreløbigt', 'tag-sim'), ` Dagens tal for ${dayYear(META_SYNCED.date)} er ikke endelige, før Meta har gjort dagen op.`),
        h('li', {}, tag('Skøn', 'tag-demo'), ' Koblingen mellem køb og kampagne er opdigtet.'))));
}
