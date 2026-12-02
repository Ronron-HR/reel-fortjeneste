/** Rundturens otte trin gennem det nye produkt: overblik, sammenligning, forklaring, handling, råd, kostpriser, annoncer og likviditet. */
import type { TourStep } from './tour.ts';

export function tourSteps(): TourStep[] {
  return [
    {
      path: '/', target: '[data-test="kpi-grid"]', title: 'Hvor meget tjener jeg?',
      text: 'Dækningsbidraget er det, salget efterlader efter varekøb, fragt, gebyrer og annoncer. Resultat før skat tager de faste udgifter med. Tryk på et tal for at se regnestykket.',
    },
    {
      path: '/', target: '[data-test="compare-bar"]', title: 'Sammenligning og datoer',
      text: 'Datoerne for begge perioder står altid her. Skift mellem måned mod måned, samme måned sidste år, Black Friday og egne datoer.',
    },
    {
      path: '/', target: '[data-test="q-why"] [data-test="waterfall"]', title: 'Hvorfor har det ændret sig?',
      text: 'Vandfaldet viser, hvilke poster der flyttede dækningsbidraget. Tryk på en post for at se ordrerne bag; trådene kan vælges som en ekstra forklaring. Det er sammenhænge i tallene, ikke forklaringer på, hvorfor kunderne handlede.',
    },
    {
      path: '/', target: '[data-test="q-check"]', title: 'Hvad bør jeg undersøge?',
      text: 'Højst tre ting, tallene peger på, den vigtigste først. Mangler en kostpris, står den øverst.',
    },
    {
      path: '/likviditet?fane=planlaeg', target: '[data-test="afford-now"]', title: 'Hvad har jeg råd til? (koncept)',
      text: 'Prøv et varekøb og et annoncebudget, og se, hvad der er tilbage på kontoen om fire uger. Penge på kontoen og resultatet er to forskellige ting. Tallene er opdigtede.',
    },
    {
      path: '/omkostninger', target: '[data-test="cost-status"]', title: 'Kostpriser og tillid',
      text: 'Det, der mangler, og hvad det koster i præcision. Skriv priser i rækken, indsæt fra et regneark eller en CSV-fil, og fortryd, hvis det blev forkert. Ukendt tæller aldrig som 0 kr.',
    },
    {
      path: '/meta', target: '[data-test="meta-says"]', title: 'Annoncer (Meta)',
      text: 'Metas egne tal for køb og værdi er adskilt fra butikkens salg. Meta-salg er ikke ekstra salg, og annoncer trækkes kun én gang. Kampagnerne er opdigtede.',
    },
    {
      path: '/likviditet', target: '[data-test="cash-now"]', title: 'Likviditet (koncept)',
      text: 'Penge på kontoen er ikke det samme som fortjeneste: penge er bundet i varer, ikke udbetalt endnu eller skal til momsen. Banksaldoen er opdigtet i demoen.',
    },
  ];
}
