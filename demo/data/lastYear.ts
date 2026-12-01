/**
 * Opdigtede data for samme butik året før: 24. okt. 2025 til 31. jan. 2026, med Black Friday, julehandel og
 * januarudsalg. Eget fast frø. Holdes adskilt fra 2026-data, så ingen eksisterende totaler flytter sig.
 */
import { costOn, emptyDataset, mergeImport, type CostPeriod, type Dataset, type Order, type OrderLine, type Refund } from '@reel/engine';
import { days, PRODUCTS, random, randomOrder } from './generate.ts';
import { LAST_YEAR_RANGE } from './periods.ts';

const SEED = 20251024;
/** Dagene fra mandag før Black Friday til Cyber Monday 2025. */
const BLACK_WEEK = { from: '2025-11-24', to: '2025-12-01' };
const BLACK_FRIDAY = '2025-11-28';
const SALE = { from: '2025-12-27', to: '2026-01-31' };
const FIRST_NUMBER_END = 800;

/** Kostprisen i 2025, før 1. jan. 2026, hvor 2026-priserne gælder. */
export const COSTS_2025: Record<string, number> = {
  't-shirt': 9000, hoodie: 6900, stroemper: 2800, kasket: 3800, sweatshirt: 15200, mulepose: 2000,
};
const history = (productId: string): CostPeriod[] =>
  [{ from: '2025-01-01', ore: COSTS_2025[productId]! }, ...PRODUCTS.find((p) => p.id === productId)!.costs];

const between = (date: string, range: { from: string; to: string }) => date >= range.from && date <= range.to;

/** [mindst, spredning] ordrer og annoncekroner pr. dag. */
function pace(date: string): { orders: [number, number]; ads: number } {
  if (date === BLACK_FRIDAY) return { orders: [12, 4], ads: 3 };
  if (between(date, BLACK_WEEK)) return { orders: [5, 4], ads: 2 };
  if (between(date, { from: '2025-12-24', to: '2025-12-26' })) return { orders: [0, 2], ads: 1 };
  if (between(date, { from: '2025-12-01', to: '2025-12-23' })) return { orders: [3, 4], ads: 1 };
  if (between(date, SALE)) return { orders: [3, 3], ads: 1 };
  return { orders: [2, 3], ads: 1 };
}

/** Kampagnerabat i procent af listeprisen; den store af den og ordrens egen rabat gælder. */
const campaign = (date: string): number => (between(date, BLACK_WEEK) ? 25 : between(date, SALE) ? 30 : 0);

export function buildLastYearBatch(): Dataset {
  const next = random(SEED);
  const drafts = days(LAST_YEAR_RANGE.from, LAST_YEAR_RANGE.to).flatMap((date) => {
    const [least, spread] = pace(date).orders;
    const count = least + next(spread);
    return Array.from({ length: count }, () => {
      const draft = randomOrder(date, next);
      const lines = draft.lines.map((line): Omit<OrderLine, 'id'> => {
        const percent = campaign(date);
        const discount = Math.max(line.discountGross, (line.listGross - (line.listGross % 100)) / 100 * percent);
        return { ...line, discountGross: discount, unitCost: { ore: costOn(history(line.productId), date), source: 'Demodata' } };
      });
      const goods = lines.reduce((a, l) => a + l.listGross - l.discountGross, 0);
      return {
        ...draft, lines,
        shippingCharge: goods >= 37500 ? { status: 'free' as const } : { status: 'charged' as const, gross: 3750 },
      };
    });
  });

  const first = FIRST_NUMBER_END - drafts.length + 1;
  const returns = random(SEED + 1);
  const orders: Order[] = drafts.map((draft, i) => {
    const number = first + i;
    const lines = draft.lines.map((l, n) => ({ ...l, id: `${number}-${n + 1}` }));
    // Julegaver kommer oftere retur end andre køb. Varen kommer retur på lager, og pengene betales tilbage.
    const percent = between(draft.date, { from: '2025-12-01', to: '2025-12-23' }) ? 12 : 6;
    const refunds: Refund[] = [];
    if (returns(100) < percent) {
      const line = lines[0]!;
      const later = new Date(`${draft.date}T00:00:00Z`);
      later.setUTCDate(later.getUTCDate() + 6 + returns(19));
      refunds.push({
        id: `refusion-${number}`, date: later.toISOString().slice(0, 10),
        returnShipping: { ore: 3900, source: 'Demodata' },
        items: [{ lineId: line.id, amountGross: line.listGross - line.discountGross, restockedQuantity: line.quantity, note: 'Returvare på salgbart lager' }],
      });
    }
    return { ...draft, id: `ordre-${number}`, number, lines, refunds };
  });

  const ads = random(SEED + 2);
  const adSpend: Dataset['adSpend'] = [];
  for (const date of days(LAST_YEAR_RANGE.from, LAST_YEAR_RANGE.to)) {
    const factor = pace(date).ads;
    adSpend.push({ date, channel: 'Meta', ore: (70 + ads(90)) * 100 * factor, source: 'Demodata' });
    if (ads(100) < 40) adSpend.push({ date, channel: 'Google', ore: (30 + ads(50)) * 100 * factor, source: 'Demodata' });
  }
  // 80 kr. hver mandag, som i 2026.
  const fixedCosts: Dataset['fixedCosts'] = days(LAST_YEAR_RANGE.from, LAST_YEAR_RANGE.to)
    .filter((date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1)
    .map((date) => ({ id: `fast-${date}`, date, label: 'Abonnement og apps', ore: 8000, source: 'Demodata' }));
  return { orders, adSpend, fixedCosts };
}

export const buildLastYearDataset = (): Dataset => mergeImport(emptyDataset(), buildLastYearBatch());
