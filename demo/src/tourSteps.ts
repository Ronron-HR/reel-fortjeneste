/** Rundturens fem trin. Ordren i trin fire og fem findes i data: den med det største kendte tab. */
import { formatKr, lowestOrders, type PeriodReport } from '@reel/engine';
import type { TourStep } from './tour.ts';

export function tourSteps(report: PeriodReport): TourStep[] {
  const worst = lowestOrders(report, 1)[0]!;
  const number = worst.result.order.number;
  const path = `/ordre/${number}`;
  return [
    {
      path: '/', target: '.kpi:nth-of-type(-n+2)', title: 'Reel fortjeneste og margin',
      text: 'Det vigtigste først: hvad du har tilbage efter udgifterne, hvor stor en del af salget det er, og om det går op eller ned.',
    },
    {
      path: '/', target: '[data-tour="graf"]', title: 'Dag for dag',
      text: 'Søjlerne er salg uden moms, linjen er fortjeneste. Rødt er dage med tab. Tryk på en dag for tallene.',
    },
    {
      path: '/', target: '[data-tour="fald"]', title: 'Fra salg til fortjeneste',
      text: 'Hvert trin er en udgift, der trækkes fra salget. Det sidste er det, der er tilbage.',
    },
    {
      path, target: '[data-tour="svar"]', title: 'Ordren der gav tab',
      text: `Ordre #${number} gav et tab på ${formatKr(Math.abs(worst.totals.after))} Det lille vandfald viser, hvor pengene gik hen.`,
    },
    {
      path, target: '[data-tour="shipping"]', title: 'Prøv en anden fragtpris',
      text: 'Klik på beløbet, og skriv en ny pris. Svaret øverst ændrer sig med det samme, og kun din browser husker det.',
    },
  ];
}
