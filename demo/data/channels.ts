/**
 * Opdigtet tilskrivning: hvilken annoncekanal et salg regnes til. Den deler kun salget op; ingen beløb
 * eller totaler ændres. Rigtig tilskrivning kræver data fra annonceplatformene.
 */
import type { Order } from '@reel/engine';

export const CHANNELS = ['Meta', 'Google'] as const;
export type Channel = (typeof CHANNELS)[number];

export function channelOf(order: Order): Channel | null {
  const last = order.number % 7;
  return last < 3 ? 'Meta' : last === 3 ? 'Google' : null;
}
