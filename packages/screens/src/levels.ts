/** To niveauer i samme skærme: "Enkel" viser få tal og en forklaring, "Avanceret" viser alle tal og eksport. */
export const LEVELS = ['enkel', 'avanceret'] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_NAMES: Record<Level, string> = { enkel: 'Enkel', avanceret: 'Avanceret' };

/** Så mange nøgletal viser det enkle niveau højst. */
export const SIMPLE_MAX = 5;

/** Brugerens valg i egen rækkefølge: kun kendte nøgletal, ingen gentagelser, og højst fem i det enkle niveau. */
export function visibleKpis<K extends string>(level: Level, saved: readonly string[], known: readonly K[]): K[] {
  const found = [...new Set(saved)].filter((k): k is K => (known as readonly string[]).includes(k));
  return level === 'enkel' ? found.slice(0, SIMPLE_MAX) : found;
}
