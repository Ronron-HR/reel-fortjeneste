/**
 * Kostpriser med gyldighedsdato: redigering af en varens prishistorik og indsættelse fra regneark/CSV med dato pr. række.
 * Rene funktioner; skærmen gemmer resultatet. Historiske ordrer regnes med prisen, der gjaldt dengang (se costbook.ts).
 * Ukendt historik bliver aldrig tavst erstattet med dagens pris: kun en eksplicit "godkend som skøn" gør det.
 */
import type { IsoDate, Ore } from '@reel/engine';
import { changeOn, type CostEntry, type PriceChange } from './costbook.ts';
import { parseCostSheet, type ImportRow, type SheetProduct } from './costimport.ts';

const sortChanges = (list: readonly PriceChange[]): PriceChange[] => [...list].sort((a, b) => a.from.localeCompare(b.from));

export const isDate = (text: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(text) && new Date(`${text}T00:00:00Z`).toISOString().slice(0, 10) === text;

/** "2026-06-01", "1.6.2026", "01-06-2026" eller "1/6/2026" → ÅÅÅÅ-MM-DD; ellers null. */
export function parseDate(text: string): IsoDate | null {
  const t = text.trim();
  if (isDate(t)) return t;
  const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(t);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return isDate(iso) ? iso : null;
}

/** Prishistorikken, ældst først. */
export const changesOf = (entry: CostEntry | undefined): PriceChange[] => sortChanges(entry?.history ?? []);

/** Tilføjer en ændring. Har datoen allerede en, erstattes den. */
export function upsertChange(history: readonly PriceChange[] | undefined, change: PriceChange): PriceChange[] {
  return sortChanges([...(history ?? []).filter((c) => c.from !== change.from), change]);
}

export const removeChange = (history: readonly PriceChange[] | undefined, from: IsoDate): PriceChange[] =>
  sortChanges((history ?? []).filter((c) => c.from !== from));

/** Prisen på en dato ud fra historikken alene; null = historikken siger intet (ukendt, ikke 0). */
export const historyPriceOn = (entry: CostEntry | undefined, date: IsoDate): Ore | null => changeOn(entry?.history, date)?.ore ?? null;

/** Det, der sker med ordrer før den første ændring: de beholder det, de havde. Til en kort forklaring ved varen. */
export function earliestChange(entry: CostEntry | undefined): PriceChange | null {
  return changesOf(entry)[0] ?? null;
}

export interface DatedRow extends ImportRow {
  /** Datoen, prisen gælder fra: rækkens egen, ellers standarddatoen. */
  from: IsoDate | null;
  /** Rækkens dato kom fra standardværdien (ingen dato i rækken). */
  defaulted: boolean;
}

const TAIL_DATE = /[\t;]\s*([\d./-]{8,10})\s*$/;

/**
 * Som parseCostSheet, men en række kan slutte med en gyldig-fra-dato (varenummer;kostpris;dato). Rækker uden dato får standarddatoen.
 * En række med en dato, der ikke kan læses, afvises. Samme vare på samme dato to gange: kun den første bruges.
 */
export function parseDatedSheet(text: string, products: readonly SheetProduct[], defaultFrom: IsoDate | null): { rows: DatedRow[]; accepted: DatedRow[] } {
  const rows: DatedRow[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === '') return;
    const tail = TAIL_DATE.exec(raw);
    const date = tail ? parseDate(tail[1]!) : null;
    const hasDateColumn = !!tail;
    const body = tail && date ? raw.slice(0, tail.index) : raw;
    const [parsed] = parseCostSheet(body, products).rows;
    // En overskriftslinje springes over, som i parseCostSheet.
    if (!parsed) return;
    const own: DatedRow = { ...parsed, line: index + 1, text: raw.trim(), from: date ?? defaultFrom, defaulted: !date };
    if (hasDateColumn && !date && parsed.status === 'ok') {
      rows.push({ ...own, status: 'ugyldigt-beloeb', from: null, message: 'Datoen kan ikke læses. Skriv den som 01-06-2026 eller 2026-06-01.' });
      return;
    }
    if (own.status === 'ok' && own.from === null) {
      rows.push({ ...own, status: 'ugyldigt-beloeb', message: 'Vælg en dato, prisen gælder fra.' });
      return;
    }
    if (own.status === 'ok') {
      const key = `${own.productId}|${own.from}`;
      if (seen.has(key)) { rows.push({ ...own, status: 'dublet', message: 'Varen står flere gange på samme dato. Kun den første bruges.' }); return; }
      seen.add(key);
    }
    rows.push(own);
  });
  return { rows, accepted: rows.filter((r) => r.status === 'ok') };
}

export interface PriceEdit {
  productId: string;
  from: IsoDate;
  ore: Ore;
  estimate?: boolean;
}

/** Anvender en række rettelser på en kopi af bogen. Returnerer de ændrede varer, så skærmen kan fortryde med et øjebliksbillede. */
export function applyEdits(entries: Readonly<Record<string, CostEntry>>, edits: readonly PriceEdit[]): Record<string, CostEntry> {
  const next: Record<string, CostEntry> = structuredClone(entries);
  for (const edit of edits) {
    const entry = (next[edit.productId] ??= {});
    entry.history = upsertChange(entry.history, { from: edit.from, ore: edit.ore, ...(edit.estimate ? { estimate: true } : {}) });
  }
  return next;
}
