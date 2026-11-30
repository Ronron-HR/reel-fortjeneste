/**
 * Eksempeldata til Datasundhed: et opdigtet udtræk fra butikken og en opdigtet log over sendte køb. Med
 * vilje findes der få fejl, så kontrollerne har noget at vise: en ordre, der kun står i udtrækket, et køb,
 * der ikke er sendt, og et køb, der er talt to gange. Demoen henter intet fra Shopify eller Meta.
 */
import type { Dataset, Order } from '@reel/engine';
import type { CheckData, PurchaseRecord, ShopRecord } from '@reel/screens';
import { FACIT } from './facit.ts';
import { random } from './generate.ts';

const SEED = 20261130;
export const UNSENT_DATE = '2026-11-17';
export const DOUBLED_DATE = '2026-11-20';
/** Ordren, der findes i udtrækket, men ikke i demoens data: lagt sidst på den sidste datadag. */
export const MISSING_ORDER = { date: '2026-11-22', paidGross: 35000 };

const facit = new Set(FACIT.orders.map((o) => o.id));

const record = (order: Order): ShopRecord => ({
  number: order.number,
  date: order.date,
  paidGross: order.lines.reduce((a, l) => a + l.listGross - l.discountGross, 0)
    + (order.shippingCharge.status === 'charged' ? order.shippingCharge.gross : 0),
  refunds: order.refunds.map((r) => ({ date: r.date, amountGross: r.items.reduce((a, i) => a + i.amountGross, 0) })),
});

export function buildChecks(data: Dataset): CheckData {
  const shop = data.orders.map(record);
  const last = Math.max(...data.orders.map((o) => o.number));
  shop.push({ number: last + 1, ...MISSING_ORDER, refunds: [] });

  const next = random(SEED);
  let unsent = false;
  let doubled = false;
  const purchases = data.orders.map((order): PurchaseRecord => {
    const clean = facit.has(order.id);
    const [consentDraw, browserDraw, matchDraw] = [next(100), next(100), next(100)];
    let consent = clean || consentDraw < 74;
    const failUnsent = !unsent && order.date === UNSENT_DATE;
    const failDoubled = !doubled && order.date === DOUBLED_DATE;
    if (failUnsent || failDoubled) consent = true;
    const id = `kob-${order.number}`;
    let events: PurchaseRecord['events'] = [];
    if (consent && !failUnsent) {
      const browser = clean || failDoubled || browserDraw < 85;
      events = [
        ...(browser ? [{ via: 'browser' as const, id }] : []),
        { via: 'server' as const, id: failDoubled ? `${id}-server` : id },
      ];
    }
    unsent ||= failUnsent;
    doubled ||= failDoubled;
    return { number: order.number, date: order.date, consent, events, matched: events.length > 0 && (clean || matchDraw < 86) };
  });
  return { shop, purchases };
}
