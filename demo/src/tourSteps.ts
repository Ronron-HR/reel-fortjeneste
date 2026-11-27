/** Rundturens seks trin. Ordren i trin fem og seks findes i data: den med det største kendte tab. */
import { formatKr, lowestOrders, type PeriodReport } from '@reel/engine';
import { CAUSE_LABEL, lossGroups, whyLoss } from './analysis.ts';
import type { TourStep } from './tour.ts';

export function tourSteps(report: PeriodReport): TourStep[] {
  const worst = lowestOrders(report, 1)[0]!;
  const number = worst.result.order.number;
  const path = `/ordre/${number}`;
  const found = lossGroups(report);
  const largest = found.groups[0]!;
  return [
    {
      path: '/', target: '.kpi:nth-of-type(-n+2)', title: 'Reel fortjeneste og margin',
      text: 'De vigtigste nøgletal først: hvad du har tilbage, hvor stor en del af salget det er, og om det går op eller ned.',
    },
    {
      path: '/', target: '[data-tour="graf"]', title: 'Dag for dag',
      text: 'Søjlerne er salg uden moms, linjen er fortjeneste. Rødt er dage med tab. Tryk på en dag for tallene.',
    },
    {
      path: '/', target: '[data-tour="fald"]', title: 'Fra salg til fortjeneste',
      text: 'Salget er uden dansk moms. Hvert trin er en udgift, fx fragt eller gebyr til MobilePay og kort, og det sidste er det, der er tilbage.',
    },
    {
      path: '/tab', target: '[data-tour="tab"]', title: 'Hvorfor tab?',
      text: `${found.count} ordrer gav tab på ${formatKr(found.total)} i alt. Her står den største årsag, ${CAUSE_LABEL[largest.cause].toLowerCase()} (${largest.orders.length}), med et forslag til, hvad du kan gøre.`,
    },
    {
      path, target: '[data-tour="svar"]', title: 'Ordren der gav tab',
      text: `Ordre #${number} gav et tab på ${formatKr(Math.abs(worst.totals.after))} ${whyLoss(worst.result) ? 'Sætningen øverst siger hvorfor, og' : 'Det lille'} vandfaldet viser, hvor pengene gik hen.`,
    },
    {
      path, target: '[data-tour="shipping"]', title: 'Prøv en anden fragtpris',
      text: 'Klik på beløbet, og skriv en ny pris. Svaret øverst ændrer sig med det samme, og kun din browser husker det.',
    },
  ];
}
