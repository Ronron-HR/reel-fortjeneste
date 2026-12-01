/**
 * Kostpriser indsat fra et regneark eller en CSV-fil: hver linje bliver til en række med en dom, før noget
 * gemmes. Ukendte varer, ugyldige beløb og priser over salgsprisen afvises og tæller aldrig som 0 kr.
 */
import { parseKr, type Ore } from '@reel/engine';

export interface SheetProduct {
  productId: string;
  title: string;
  sku: string;
  /** Højeste kostpris, der accepteres (typisk 80 % af salgsprisen uden moms). */
  maxCost: Ore;
}

export type ImportStatus = 'ok' | 'ukendt-vare' | 'ugyldigt-beloeb' | 'over-salgspris' | 'dublet';

export interface ImportRow {
  line: number;
  text: string;
  productId: string | null;
  title: string;
  ore: Ore | null;
  status: ImportStatus;
  message: string;
}

const SPLIT = /^(.*?)[,\s]\s*(-?[\d.,]+)\s*(?:kr\.?)?\s*$/i;

function cells(line: string): [string, string] {
  for (const sep of ['\t', ';']) {
    if (line.includes(sep)) {
      const parts = line.split(sep).map((c) => c.trim());
      return [parts[0] ?? '', parts.slice(1).find((c) => c !== '') ?? ''];
    }
  }
  const match = SPLIT.exec(line.trim());
  return match ? [match[1]!.trim(), match[2]!.trim()] : [line.trim(), ''];
}

export function parseCostSheet(text: string, products: readonly SheetProduct[]): { rows: ImportRow[]; accepted: ImportRow[] } {
  const rows: ImportRow[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === '') return;
    const [name, price] = cells(raw);
    const found = products.find((p) => p.sku.toLowerCase() === name.toLowerCase())
      ?? products.find((p) => p.title.toLowerCase() === name.toLowerCase());
    const ore = parseKr(price.replace(/^"|"$/g, ''));
    const row = (status: ImportStatus, message: string): ImportRow => ({ line: index + 1, text: raw.trim(), productId: found?.productId ?? null, title: found?.title ?? name, ore, status, message });
    // En overskriftslinje ("Varenummer;Kostpris") springes stille over.
    if (rows.length === 0 && !found && ore === null && /sku|vare|pris|kost|produkt/i.test(raw)) return;
    if (!found) { rows.push(row('ukendt-vare', 'Varen findes ikke i butikken. Brug varenummer eller varens navn.')); return; }
    if (ore === null || ore === 0) { rows.push(row('ugyldigt-beloeb', 'Skriv et beløb som 72,50. Tomt og 0 tæller ikke som en kostpris.')); return; }
    if (ore >= found.maxCost) { rows.push(row('over-salgspris', 'Kostprisen er for høj i forhold til salgsprisen uden moms. Tjek, at beløbet er pr. stk. uden moms.')); return; }
    if (seen.has(found.productId)) { rows.push(row('dublet', 'Varen står flere gange. Kun den første bruges.')); return; }
    seen.add(found.productId);
    rows.push(row('ok', 'Klar til at blive brugt.'));
  });
  return { rows, accepted: rows.filter((r) => r.status === 'ok') };
}
