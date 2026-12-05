/**
 * Annoncer (Meta): hvad Meta har brugt, og hvad Meta selv siger, annoncerne gav. Butikkens salg og Metas
 * tilskrevne værdi står hver for sig. Annonceudgiften trækkes kun fra én gang, i dækningsbidraget.
 */
import { formatRatio } from '../app/format.ts';
import { type Ore } from '@reel/engine';
import { metaPeriod } from '@reel/screens';
import { META_SYNCED } from '../../data/pilot.ts';
import { h, type Child } from '../dom.ts';
import { day, dayYear, tag, type Context } from '../ui.ts';
import { metaConnect, statusTag } from './metaConnect.ts';
import { attributionCard } from '../app/attributionCard.ts';
import { lineChart } from '../app/charts.ts';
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
  if (r.a?.found && !r.cmp.b) {
    // Ingen sammenligning valgt: Metas og butikkens tal for perioden alene.
    const only = metaPeriod(r.a.found.report, r.w.data.adSpend, r.w.data.orders, r.w.attribution);
    const one = (title: string, value: string) => h('div', { class: 'pd-figure' }, h('dt', {}, title), h('dd', { class: 'pd-big' }, value));
    return h('div', { class: 'pd' }, head, compareBar(context, r, redraw),
      h('section', { class: 'pd-q', 'data-test': 'period-only' },
        h('p', { class: 'muted' }, 'Ingen sammenligning er valgt, så der vises kun perioden.'),
        h('div', { class: 'pc-two' },
          h('div', { 'data-test': 'meta-says' }, h('h2', {}, 'Det Meta siger'), h('dl', { class: 'pd-figures' }, one('Forbrug hos Meta', wholeKr(only.spend)), one('Køb tilskrevet af Meta', String(only.purchases)), one('Værdi tilskrevet af Meta', wholeKr(only.value)), one('ROAS (Meta)', ratio(only.roas)))),
          h('div', { 'data-test': 'store-sees' }, h('h2', {}, 'Det butikken ser'), h('dl', { class: 'pd-figures' }, one('Omsætning (ekskl. moms)', wholeKr(only.storeSales)), one('Annoncer i alt (alle kanaler)', wholeKr(only.allAds)), one('MER: salg pr. annoncekrone', ratio(only.mer)))))));
  }
  if (!r.a?.found || !r.b?.found) return h('div', { class: 'pd' }, head, compareBar(context, r, redraw), h('p', { class: 'state' }, r.cmp.note ?? 'Vælg en sammenligning.'));
  const w = r.w;
  const [a, b] = [r.a, r.b];
  const [pa, pb] = [metaPeriod(a.found!.report, w.data.adSpend, w.data.orders, w.attribution), metaPeriod(b.found!.report, w.data.adSpend, w.data.orders, w.attribution)];
  const better = (n: number, m: number) => (n === m ? '' : n > m ? 'gain' : 'loss');
  const pair = (title: string, now: string, before: string, cls = '') => h('div', { class: 'pd-figure' }, h('dt', {}, title), h('dd', { class: `pd-big ${cls}` }, now), h('dd', {}, `${r.names[1]}: ${before}`));
  const total = (ore: Ore) => wholeKr(ore);
  const explain = h('div', { class: 'meta-explain', 'data-test': 'meta-explain' },
        h('p', {}, h('strong', {}, 'ROAS er Metas eget tal (platformsattribution), ikke butikkens salg. '), 'Meta tæller et køb med, hvis kunden har set eller klikket på en annonce inden for attributionsvinduet, også når Google eller andre kanaler tæller det samme køb. Derfor kan tilskrevet omsætning ikke lægges sammen, og den må ikke lægges oven i butikkens salg. Butikkens facit er ordrerne.'),
        h('p', {}, 'Vinduet er en indstilling i din Meta-konto, som demoen ikke kan se. Demoen viser tal, som om det var 7 dage efter klik og 1 dag efter visning.'),
        h('p', { 'data-test': 'meta-source' }, tag('Eksempeldata', 'tag-demo'), ' Kilde: opdigtede Meta-tal og en opdigtet kobling mellem køb og kampagne. Annoncesæt og annoncer er også opdigtede; forbruget er fordelt på dem, så hvert niveau summerer til kampagnen.'));
  return h('div', { class: 'pd meta-page' }, head, compareBar(context, r, redraw),
    h('section', { class: 'card meta-band', 'data-test': 'meta-split' },
      h('div', { class: 'meta-band-head' }, h('p', { class: 'pc-rule' }, 'Annonceudgiften er trukket fra én gang, i dækningsbidraget. ROAS og MER er kun forholdstal, og Metas værdi lægges aldrig oven i butikkens salg.')),
      h('div', { class: 'meta-groups' },
        h('div', { 'data-test': 'meta-says' },
          h('h2', {}, 'Det Meta siger'),
          h('dl', { class: 'pd-figures' },
            pair('Forbrug hos Meta', total(pa.spend), total(pb.spend)),
            pair('Køb tilskrevet af Meta', String(pa.purchases), String(pb.purchases)),
            pair('Værdi tilskrevet af Meta', total(pa.value), total(pb.value)),
            pair('ROAS (Meta)', ratio(pa.roas), ratio(pb.roas), better(pa.roas ?? 0, pb.roas ?? 0)))),
        h('div', { 'data-test': 'store-sees' },
          h('h2', {}, 'Det butikken ser'),
          h('dl', { class: 'pd-figures' },
            pair('Omsætning (ekskl. moms)', total(pa.storeSales), total(pb.storeSales)),
            pair('Annoncer i alt (alle kanaler)', total(pa.allAds), total(pb.allAds)),
            pair('MER: salg pr. annoncekrone', ratio(pa.mer), ratio(pb.mer), better(pa.mer ?? 0, pb.mer ?? 0)))))),
    h('section', { class: 'card meta-graph' },
      h('h2', {}, 'Forbrug over tid'),
      pa.daily.length ? lineChart({
        kind: 'bar', compact: true, question: 'Hvor meget bruges på Meta hver dag?', label: `Meta-forbrug pr. dag, ${short(a.range)}`, format: wholeKr,
        series: [{ name: r.names[0] || 'Perioden', values: pa.daily.map((d) => d.ore), labels: pa.daily.map((d) => dayYear(d.date)) },
          ...(pb.daily.length === pa.daily.length ? [{ name: r.names[1] || 'Sammenligning', dashed: true, values: pb.daily.map((d) => d.ore), labels: pb.daily.map((d) => dayYear(d.date)) }] : [])],
        ticks: pa.daily.map((d) => day(d.date)),
      })
        : h('p', { class: 'state' }, 'Intet forbrug i perioden.')),
    attributionCard({ r, metaConnected: true, redraw, only: 'Meta', explain }),
    h('p', { class: 'muted' }, h('a', { href: '#/kanaler' }, 'Se fortjeneste pr. kanal og kampagne →')),
    h('p', { class: 'muted', 'data-test': 'meta-missing' }, tag('Ikke tilgængeligt', 'tag-planned'), ` Visninger, klik, CTR, frekvens og kreativer pr. annonce kræver Metas API. Dagens tal for ${dayYear(META_SYNCED.date)} er foreløbige, til Meta har gjort dagen op.`));
}
