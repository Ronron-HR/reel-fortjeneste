/**
 * Egne demodata til konceptsiderne, med fast seed. De lægger kun opdigtede navne og grupper oven på
 * de eksisterende ordrer og annoncebeløb: intet beløb tilføjes, fjernes eller flyttes.
 */
import type { Order } from '@reel/engine';
import type { Channel } from './channels.ts';
import { random } from './generate.ts';

const CUSTOMER_SEED = 20261128;
/** Så mange kunder skal findes, før nogen kan komme igen. */
const FIRST_CUSTOMERS = 12;
const RETURNING_PERCENT = 28;

/** Opdigtet kundenummer pr. ordre-id. En kunde køber højst én gang pr. dag. Ingen navne eller adresser. */
export function assignCustomers(orders: readonly Order[]): Map<string, number> {
  const next = random(CUSTOMER_SEED);
  const found = new Map<string, number>();
  /** Seneste købsdag pr. kunde; kunde n står på plads n − 1. */
  const latest: string[] = [];
  for (const order of [...orders].sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number)) {
    const returns = latest.length >= FIRST_CUSTOMERS && next(100) < RETURNING_PERCENT;
    let index = returns ? next(latest.length) : latest.length;
    if (latest[index] === order.date) index = latest.length;
    latest[index] = order.date;
    found.set(order.id, index + 1);
  }
  return found;
}

export interface Campaign {
  id: string;
  channel: Channel;
  name: string;
  /** Ordrer, hvis første vare er en af disse, regnes til kampagnen. Kanalens sidste kampagne tager resten. */
  products: string[];
  /** Kampagnens andel af kanalens annoncebeløb. */
  weight: number;
}

export const CAMPAIGNS: Campaign[] = [
  { id: 'meta-tshirt', channel: 'Meta', name: 'T-shirt-tilbud', products: ['t-shirt'], weight: 42 },
  { id: 'meta-overdele', channel: 'Meta', name: 'Hoodie og sweatshirt', products: ['hoodie', 'sweatshirt'], weight: 30 },
  { id: 'meta-tilbehoer', channel: 'Meta', name: 'Tilbehør', products: [], weight: 28 },
  { id: 'google-overdele', channel: 'Google', name: 'Søgning: overdele', products: ['hoodie', 'sweatshirt'], weight: 35 },
  { id: 'google-basis', channel: 'Google', name: 'Shopping: basisvarer', products: [], weight: 65 },
];

/** Eksempeltal for en kanal, der ikke findes i butikkens tal. De tælles aldrig med. */
export function tiktokExample() {
  const next = random(CUSTOMER_SEED + 1);
  const spend = (600 + next(300)) * 100;
  const sales = spend * 2 + next(400) * 100;
  const contribution = Math.round(sales * 0.45);
  return { spend, sales, contribution, profit: contribution - spend };
}
