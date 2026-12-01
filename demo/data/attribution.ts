/** Opdigtet kobling mellem ordre og kampagne. Den deler kun salget op; ingen beløb eller totaler ændres. */
import type { Order } from '@reel/engine';
import type { Attribution } from '@reel/screens';
import { channelOf } from './channels.ts';
import { CAMPAIGNS, type Campaign } from './concept.ts';

/** Den kampagne, ordren regnes til: efter kanal og første vare. */
export function campaignOf(order: Order): Campaign | null {
  const channel = channelOf(order);
  if (!channel) return null;
  const own = CAMPAIGNS.filter((c) => c.channel === channel);
  return own.find((c) => c.products.includes(order.lines[0]?.productId ?? '')) ?? own.at(-1)!;
}

export const buildAttribution = (orders: readonly Order[]): Attribution => ({
  campaigns: CAMPAIGNS.map(({ id, channel, name, weight }) => ({ id, channel, name, weight })),
  orders: Object.fromEntries(orders.map((o) => [o.id, campaignOf(o)?.id ?? null])),
});
