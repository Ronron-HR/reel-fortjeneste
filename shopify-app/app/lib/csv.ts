/** CSV-import af butiksfragt og annonceudgifter. Semikolon, dansk eller engelsk decimaltegn, ekskl. moms. */
import { isIsoDate, parseKr, type Ore } from "@reel/engine";

export interface ShippingRow {
  orderName: string;
  shippingOre: Ore;
  packagingOre: Ore | null;
  pickPackOre: Ore | null;
}
export interface AdRow {
  date: string;
  channel: string;
  ore: Ore;
}

export type ParsedCsv =
  | { ok: true; kind: "shipping"; rows: ShippingRow[] }
  | { ok: true; kind: "ads"; rows: AdRow[] }
  | { ok: false; errors: string[] };

const HEADERS = { shipping: "ordre;fragt;emballage;pluk_pak", ads: "dato;kilde;beloeb" } as const;
const MAX_ROWS = 10_000;

export const normalizeOrderName = (name: string): string => name.trim().replace(/^#/, "");

/** Hele filen afvises ved første fejl i en række, så intet importeres halvt. */
export function parseCsv(text: string): ParsedCsv {
  const [header = "", ...body] = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const kind = header.trim().toLowerCase() === HEADERS.shipping ? "shipping"
    : header.trim().toLowerCase() === HEADERS.ads ? "ads" : null;
  if (!kind) {
    return { ok: false, errors: [`Første linje skal være "${HEADERS.shipping}" eller "${HEADERS.ads}".`] };
  }
  const lines = body.map((line, i) => ({ number: i + 2, line })).filter(({ line }) => line.trim() !== "");
  if (lines.length === 0) return { ok: false, errors: ["Filen har ingen rækker."] };
  if (lines.length > MAX_ROWS) return { ok: false, errors: [`Filen har over ${MAX_ROWS} rækker.`] };

  const errors: string[] = [];
  const shipping = new Map<string, ShippingRow>();
  const ads = new Map<string, AdRow>();
  /** Samme nøgle tæller én gang. To forskellige værdier for samme nøgle er en fejl. */
  const add = <T>(map: Map<string, T>, key: string, row: T, number: number) => {
    const previous = map.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(row)) {
      errors.push(`Linje ${number}: "${key.replace("|", " / ")}" står to gange med forskellige beløb.`);
    }
    map.set(key, row);
  };

  for (const { number, line } of lines) {
    const cells = line.split(";").map((c) => c.trim().replace(/^"(.*)"$/, "$1").trim());
    const expected = kind === "shipping" ? 4 : 3;
    if (cells.length !== expected) {
      errors.push(`Linje ${number}: forventede ${expected} felter adskilt af semikolon.`);
      continue;
    }
    if (kind === "shipping") {
      const orderName = normalizeOrderName(cells[0]!);
      const shippingOre = parseKr(cells[1]!);
      const [packagingOre, pickPackOre] = [cells[2]!, cells[3]!].map((c) => (c === "" ? null : parseKr(c)));
      const badOptional = [2, 3].some((i) => cells[i] !== "" && parseKr(cells[i]!) === null);
      if (!orderName || shippingOre === null || badOptional) {
        errors.push(`Linje ${number}: ordrenummer og fragt skal udfyldes med gyldige beløb.`);
        continue;
      }
      add(shipping, orderName, { orderName, shippingOre, packagingOre: packagingOre!, pickPackOre: pickPackOre! }, number);
    } else {
      const [date, channel] = [cells[0]!, cells[1]!];
      const ore = parseKr(cells[2]!);
      if (!isIsoDate(date) || !channel || ore === null) {
        errors.push(`Linje ${number}: brug datoformatet ÅÅÅÅ-MM-DD, en kilde og et gyldigt beløb.`);
        continue;
      }
      add(ads, `${date}|${channel.toLowerCase()}`, { date, channel: channel.toLowerCase(), ore }, number);
    }
  }
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 10) };
  return kind === "shipping"
    ? { ok: true, kind, rows: [...shipping.values()] }
    : { ok: true, kind, rows: [...ads.values()] };
}
