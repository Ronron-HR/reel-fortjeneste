/**
 * Annoncesæt og annoncer under hver Meta-kampagne, foldbare. Tallene kommer fra samme attributionstræ som kanaltabellen på Overblik
 * (kanal -> kampagne -> annoncesæt -> annonce), så hvert niveau summerer til niveauet over. Alt er eksempeldata; platformens tilskrevne
 * omsætning er Metas påstand og lægges aldrig oven i butikkens salg.
 */
import { formatKr } from '@reel/engine';
import { type AttributionRow } from '@reel/screens';
import { formatRatio } from '../app/format.ts';
import { h } from '../dom.ts';
import { tag } from '../ui.ts';

const figures = (row: AttributionRow): [string, string][] => [
  ['Forbrug', row.spend === null ? '–' : formatKr(row.spend)],
  ['Tilskrevet omsætning', row.claimed === null ? '–' : formatKr(row.claimed)],
  ['ROAS', formatRatio(row.roas)],
  ['Køb', row.orders === null ? '–' : String(row.orders)],
  ['CPA', row.cpa === null ? '–' : formatKr(row.cpa)],
];

const summary = (row: AttributionRow) => h('span', { class: 'cx-fig' }, ...figures(row).map(([k, v]) => h('span', {}, h('small', {}, `${k} `), v)));

export function adSetBlock(campaigns: readonly AttributionRow[]): HTMLElement {
  const withSets = campaigns.filter((c) => c.children.length > 0);
  return h('section', { class: 'pd-q', 'data-test': 'meta-adsets' },
    h('h2', {}, 'Annoncesæt og annoncer'),
    h('p', { class: 'muted' }, tag('Eksempeldata', 'tag-demo'), ' Fold en kampagne ud til dens annoncesæt og annoncer. Forbruget er fordelt på sæt og annoncer, så hvert niveau summerer til kampagnen. Tilskrevet omsætning er Metas egen påstand (platformsattribution) og lægges ikke sammen med butikkens salg.'),
    withSets.length === 0 ? h('p', { class: 'state' }, 'Ingen annoncesæt i perioden.')
      : h('div', { class: 'cx-adtree' }, withSets.map((campaign) => h('details', { class: 'pd-more', 'data-test': 'adset-campaign', 'data-campaign': campaign.key },
        h('summary', {}, h('strong', {}, campaign.label), ' ', summary(campaign)),
        h('div', { class: 'cx-adsets' }, campaign.children.map((set) => h('details', { class: 'pd-more', 'data-test': 'adset', 'data-adset': set.key },
          h('summary', {}, h('span', {}, `Annoncesæt: ${set.label}`), ' ', summary(set)),
          h('table', { class: 'pc-table cardable cx-table', 'data-test': 'ad-table' },
            h('caption', { class: 'hidden-text' }, `Annoncer i ${set.label}`),
            h('thead', {}, h('tr', {}, ['Annonce', ...figures(set).map(([k]) => k)].map((t) => h('th', { scope: 'col' }, t)))),
            h('tbody', {}, set.children.map((ad) => h('tr', { 'data-ad': ad.key },
              h('th', { scope: 'row' }, ad.label),
              ...figures(ad).map(([k, v]) => h('td', { 'data-label': k }, v)))))))))))),
    h('p', { class: 'muted' }, tag('Ikke tilgængeligt', 'tag-planned'), ' Visninger, klik, CTR, frekvens og kreativer (billede/video) pr. annonce kræver Metas API.'));
}
