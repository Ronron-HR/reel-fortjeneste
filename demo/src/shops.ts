/**
 * Butikker i demoen. Alle butikker bruger de samme opdigtede ordrer; det, der er forskelligt, er indstillingerne:
 * kostpriser, gebyrregler, øvrige regler, dashboardets nøgletal og opsætningen. Hver butik har sin egen lagring, så en anden
 * butik aldrig ser den første butiks indstillinger. En rigtig kilde giver butikkerne fra sin konto (se API v1, GET shops).
 */
export interface ShopInfo {
  id: string;
  name: string;
  /** Kort forklaring, så ingen tror, at det er en rigtig butik. */
  note: string;
}

export const SHOPS: readonly ShopInfo[] = [
  { id: 'fjordlin', name: 'Fjordlin', note: 'Eksempelbutik' },
  { id: 'nordlys', name: 'Nordlys Kaffe', note: 'Eksempelbutik 2: nyoprettet, kun få indstillinger' },
];

/** Den første butik bruger de nøgler, demoen altid har brugt, så intet gemt går tabt. */
const FIRST = SHOPS[0]!.id;
const KEY = 'reel-fortjeneste:aktiv-butik';

const readActive = (): string => {
  try {
    const id = localStorage.getItem(KEY);
    if (id !== null && SHOPS.some((s) => s.id === id)) return id;
  } catch {
    // Blokeret lagring: den første butik.
  }
  return FIRST;
};

let active: string | null = null;

export const activeShop = (): ShopInfo => {
  active ??= readActive();
  return SHOPS.find((s) => s.id === active) ?? SHOPS[0]!;
};

export function selectShop(id: string): void {
  if (!SHOPS.some((s) => s.id === id)) return;
  active = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Uden lagring gælder valget, til siden lukkes.
  }
}

/** Forstavelse til lagringsnøgler: tom for første butik (uændrede nøgler), ellers butikkens id. */
export const keyPrefix = (id = activeShop().id): string => (id === FIRST ? '' : `${id}:`);
