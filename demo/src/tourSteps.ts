/** Rundturens otte trin. Ordren i trin fire findes i data: den med det største kendte tab. */
import { formatKr, lowestOrders, type PeriodReport } from '@reel/engine';
import { CAUSE_LABEL, lossGroups, whyLoss } from './analysis.ts';
import { DEFAULT_KPIS, kpiChoice } from './state.ts';
import type { TourStep } from './tour.ts';

export function tourSteps(report: PeriodReport): TourStep[] {
  const worst = lowestOrders(report, 1)[0]!;
  const number = worst.result.order.number;
  const path = `/ordre/${number}`;
  const found = lossGroups(report);
  const largest = found.groups[0]!;
  // Har brugeren valgt sine egne nøgletal, vises de samlet i stedet for de to første.
  const own = !kpiChoice.read().join().startsWith(DEFAULT_KPIS.slice(0, 2).join());
  return [
    own ? {
      path: '/noegletal', target: '[data-tour="noegletal"]', title: 'Dine nøgletal',
      text: 'Her står de nøgletal, du har valgt. "Tilpas nøgletal" tilføjer, fjerner og flytter kort.',
    } : {
      path: '/noegletal', target: '.kpi:nth-of-type(-n+2)', title: 'Reel fortjeneste og margin',
      text: 'De vigtigste nøgletal først: hvad du har tilbage, hvor stor en del af salget det er, og om det går op eller ned. Med "Tilpas nøgletal" vælger du selv.',
    },
    {
      path: '/noegletal', target: '[data-tour="fald"]', title: 'Fra salg til fortjeneste',
      text: 'Salget er uden dansk moms. Hvert trin er en udgift, fx fragt eller gebyr til MobilePay og kort, og det sidste er det, der er tilbage.',
    },
    {
      path: '/tab', target: '[data-tour="tab"]', title: 'Hvorfor tab?',
      text: `${found.count} ordrer gav tab på ${formatKr(found.total)} i alt. Her står den største årsag, ${CAUSE_LABEL[largest.cause].toLowerCase()} (${largest.orders.length}), med et forslag til, hvad du kan gøre.`,
    },
    {
      path, target: '[data-tour="svar"]', title: 'Ordren der gav tab',
      text: `Ordre #${number} gav et tab på ${formatKr(Math.abs(worst.totals.after))} ${whyLoss(worst.result) ? 'Sætningen øverst siger hvorfor.' : 'Vandfaldet viser, hvor pengene gik hen.'} Længere nede kan du prøve en anden fragtpris.`,
    },
    {
      path: '/annoncer', target: '[data-tour="annoncer"]', title: 'Annoncer (koncept)',
      text: 'Annoncerne holdes op mod fortjenesten, ikke kun salget: hvad hver kanal og kampagne efterlader. Kanalerne er opdigtede i demoen.',
    },
    {
      path: '/kunder', target: '[data-tour="kunder"]', title: 'Kunder (koncept)',
      text: 'Nye mod tilbagevendende kunder, genkøb og hvad en kunde er værd over tid. Kundenumrene er opdigtede.',
    },
    {
      path: '/spoerg', target: '[data-tour="spoerg"]', title: 'Spørg dine tal (eksempel)',
      text: 'Vælg et spørgsmål, og få svaret regnet ud med links til tallene. Faste spørgsmål uden AI; en AI-assistent er planlagt.',
    },
    {
      path: '/vision', target: '[data-tour="vision"] h2', title: 'Visionen',
      text: 'Tre kolonner: det der virker i dag, det der er planlagt, og det der indtil videre er koncept.',
    },
  ];
}
