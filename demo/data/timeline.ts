/**
 * Længere, opdigtet historik til udvikling og sæson: 1. jan. 2025 til 23. okt. 2025 og 1. feb. 2026 til
 * 23. sep. 2026. Sammen med de eksisterende data giver det én sammenhængende tidslinje fra 1. jan. 2025 til
 * sidste datadag. De eksisterende data og deres totaler ændres ikke: ingen post her dateres ind i deres
 * perioder, heller ikke refusioner. Eget fast frø, så tallene er ens ved hver visning.
 */
import { costOn, emptyDataset, mergeImport, type CostPeriod, type Dataset, type Order, type OrderLine, type Range, type Refund } from '@reel/engine';
import { days, PRODUCTS, random } from './generate.ts';
import { COSTS_2025 } from './lastYear.ts';
import { DATA_RANGE } from './periods.ts';

export const TIMELINE: Range = { from: '2025-01-01', to: DATA_RANGE.to };
export const SEGMENTS: (Range & { seed: number; firstNumber: number })[] = [
  { from: '2025-01-01', to: '2025-10-23', seed: 20250101, firstNumber: 20001 },
  { from: '2026-02-01', to: '2026-09-23', seed: 20260201, firstNumber: 30001 },
];

/** Sæsonvægt pr. vare og måned (januar først). Opdigtet, så sæson kan vises. */
const SEASON: Record<string, number[]> = {
  't-shirt': [0.7, 0.7, 0.9, 1.1, 1.35, 1.5, 1.5, 1.3, 1, 0.8, 0.7, 0.7],
  hoodie: [1.5, 1.4, 1.1, 0.8, 0.6, 0.45, 0.4, 0.55, 1, 1.35, 1.5, 1.5],
  stroemper: [1.2, 1.1, 1, 0.9, 0.8, 0.8, 0.8, 0.9, 1, 1.1, 1.25, 1.5],
  kasket: [0.5, 0.5, 0.8, 1.2, 1.7, 2, 2, 1.6, 0.9, 0.6, 0.5, 0.5],
  sweatshirt: [1.3, 1.3, 1.1, 0.9, 0.7, 0.6, 0.55, 0.7, 1.1, 1.35, 1.4, 1.3],
  mulepose: [0.8, 0.8, 0.9, 1.1, 1.3, 1.4, 1.4, 1.2, 1, 0.9, 0.9, 1],
};

const history = (id: string): CostPeriod[] =>
  [{ from: '2025-01-01', ore: COSTS_2025[id]! }, ...PRODUCTS.find((p) => p.id === id)!.costs];

function batch({ from, to, seed, firstNumber }: (typeof SEGMENTS)[number]): Dataset {
  const next = random(seed);
  const orders: Order[] = [];
  let number = firstNumber;
  for (const date of days(from, to)) {
    const year = date.slice(0, 4);
    const month = Number(date.slice(5, 7)) - 1;
    // Butikken vokser: færre ordrer i starten af 2025 end i 2026. Januar har udsalg, juli er stille.
    const count = year === '2025' ? (month < 8 ? 1 + next(3) : 2 + next(2)) : month === 5 || month === 6 ? 1 + next(4) : 2 + next(3);
    const sale = month === 0 ? 30 : month === 6 ? 20 : 0;
    for (let i = 0; i < count; i++) {
      const weights = PRODUCTS.map((p) => Math.round(p.weight * SEASON[p.id]![month]! * 100));
      const total = weights.reduce((a, b) => a + b, 0);
      const pick = () => {
        let ticket = next(total);
        return PRODUCTS[weights.findIndex((w) => (ticket -= w) < 0)]!;
      };
      const chosen = [pick()];
      if (next(100) < 22) {
        const second = pick();
        if (second.id !== chosen[0]!.id) chosen.push(second);
      }
      const lines = chosen.map((p, n): OrderLine => {
        const quantity = (p.id === 't-shirt' && next(100) < 30) || (p.id === 'stroemper' && next(100) < 25) ? 2 : 1;
        const list = p.price * quantity;
        const percent = Math.max(sale, p.id === 't-shirt' && next(100) < 45 ? 25 : next(100) < 8 ? 10 : 0);
        return {
          id: `${number}-${n + 1}`, productId: p.id, title: p.title, quantity, listGross: list,
          discountGross: ((list - (list % 100)) / 100) * percent,
          unitCost: { ore: costOn(history(p.id), date), source: 'Demodata' },
        };
      });
      const goods = lines.reduce((a, l) => a + l.listGross - l.discountGross, 0);
      const units = lines.reduce((a, l) => a + l.quantity, 0);
      const refunds: Refund[] = [];
      if (next(100) < 6) {
        const later = new Date(`${date}T00:00:00Z`);
        later.setUTCDate(later.getUTCDate() + 6 + next(19));
        const when = later.toISOString().slice(0, 10);
        // En refusion må aldrig lande i en periode, som de eksisterende data dækker.
        if (when <= to) {
          const line = lines[0]!;
          refunds.push({
            id: `refusion-${number}`, date: when, returnShipping: { ore: 3900, source: 'Demodata' },
            items: [{ lineId: line.id, amountGross: line.listGross - line.discountGross, restockedQuantity: line.quantity, note: 'Returvare på salgbart lager' }],
          });
        }
      }
      orders.push({
        id: `ordre-${number}`, number, date, source: 'Demodata', lines, refunds,
        shippingCharge: goods >= 37500 ? { status: 'free' } : { status: 'charged', gross: 3750 },
        costs: {
          shipping: { ore: next(2) ? 4500 : 3900, source: 'Demodata' },
          paymentFee: { ore: null, source: 'Demodata' },
          packaging: { ore: units > 1 ? 600 : 500, source: 'Demodata' },
          pickPack: { ore: units > 1 ? 1200 : 800, source: 'Demodata' },
        },
      });
      number += 1;
    }
  }
  const ads = random(seed + 1);
  const adSpend: Dataset['adSpend'] = [];
  for (const date of days(from, to)) {
    const scale = date < '2026-01-01' ? 80 : 100;
    adSpend.push({ date, channel: 'Meta', ore: (70 + ads(90)) * scale, source: 'Demodata' });
    if (ads(100) < 40) adSpend.push({ date, channel: 'Google', ore: (30 + ads(50)) * scale, source: 'Demodata' });
  }
  const fixedCosts: Dataset['fixedCosts'] = days(from, to)
    .filter((date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1)
    .map((date) => ({ id: `fast-${date}`, date, label: 'Abonnement og apps', ore: 8000, source: 'Demodata' }));
  return { orders, adSpend, fixedCosts };
}

/** Kun den ekstra historik. Lægges sammen med datafilens to år i appen. */
export const buildEarlierHistory = (): Dataset =>
  SEGMENTS.reduce((data, segment) => mergeImport(data, batch(segment)), emptyDataset());
