/**
 * Kostpriser og ekstra udgifter, butiksejeren selv har skrevet. De lægges oven på data uden at røre dem.
 * Ukendt er aldrig 0: en vare uden pris holdes ude af fortjenesten. En pris fra i dag gælder kun året før,
 * når butiksejeren har sagt det, og så er den et skøn.
 */
import { allocate, type Dataset, type IsoDate, type Known, type OrderLine, type Ore, type Range } from '@reel/engine';
import { addDays } from './format.ts';

export interface CostEntry {
  /** Kostpris i år, ekskl. moms pr. stk. */
  now?: Ore;
  /** Kostpris året før: et beløb, eller "same" = butiksejeren har bekræftet, at dagens pris også gjaldt. */
  before?: Ore | 'same';
  /** Datoen, prisen gælder fra, som butiksejeren har skrevet. Vises ved varen; ændrer ikke, hvilke ordrer prisen rammer. */
  since?: string;
  /**
   * Prishistorik: hver ændring gælder fra sin dato, til den næste tager over. Ordrer før den første ændring regnes uændret
   * (aldrig med en senere pris). En ændring markeret som skøn er et godkendt estimat for ukendt historik.
   */
  history?: PriceChange[];
}

export interface PriceChange {
  /** Første dag, prisen gælder. */
  from: IsoDate;
  /** Kostpris ekskl. moms pr. stk. */
  ore: Ore;
  /** Godkendt estimat: butiksejeren har sagt, at prisen også gjaldt før (mærkes som skøn). */
  estimate?: boolean;
}

/** Prisændringen, der gælder på datoen: den seneste med from <= datoen. */
export function changeOn(history: readonly PriceChange[] | undefined, date: IsoDate): PriceChange | null {
  let found: PriceChange | null = null;
  for (const c of history ?? []) if (c.from <= date && (!found || c.from > found.from)) found = c;
  return found;
}

export interface CostBook {
  /** Varer, butikken ikke har kostpris på, før den bliver skrevet. */
  missing: string[];
  entries: Record<string, CostEntry>;
}

export const emptyBook = (): CostBook => ({ missing: [], entries: {} });

/** Fra denne dato gælder årets priser; før den gælder året før. */
export const COST_YEAR_START: IsoDate = '2026-01-01';

function costFor(line: OrderLine, date: IsoDate, book: CostBook): Known {
  const entry = book.entries[line.productId];
  const lacking = book.missing.includes(line.productId);
  const dated = changeOn(entry?.history, date);
  if (dated) {
    if (dated.estimate) return { ore: dated.ore, source: 'Skøn: nuværende kostpris' };
    return dated.ore === line.unitCost.ore ? line.unitCost : { ore: dated.ore, source: 'Simuleret' };
  }
  // Prisen gælder fra "since" (som standard fra årets start). Ordrer før den dato beholder den tidligere pris og
  // omskrives aldrig tavst: den, butiksejeren selv har skrevet som tidligere pris, ellers datafilens egen, ellers ukendt.
  const since = entry?.now !== undefined && entry.since && entry.since > COST_YEAR_START ? entry.since : COST_YEAR_START;
  if (date >= since) {
    if (entry?.now !== undefined) {
      return entry.now === line.unitCost.ore ? line.unitCost : { ore: entry.now, source: 'Simuleret' };
    }
    return lacking ? { ore: null, source: line.unitCost.source } : line.unitCost;
  }
  if (date >= COST_YEAR_START) {
    if (typeof entry?.before === 'number') return entry.before === line.unitCost.ore ? line.unitCost : { ore: entry.before, source: 'Simuleret' };
    return lacking ? { ore: null, source: line.unitCost.source } : line.unitCost;
  }
  if (entry?.before === 'same') {
    return entry.now !== undefined ? { ore: entry.now, source: 'Skøn: nuværende kostpris' } : { ore: null, source: line.unitCost.source };
  }
  if (entry?.before !== undefined) {
    return entry.before === line.unitCost.ore ? line.unitCost : { ore: entry.before, source: 'Simuleret' };
  }
  return lacking ? { ore: null, source: line.unitCost.source } : line.unitCost;
}

export function applyCostBook(data: Dataset, book: CostBook): Dataset {
  if (book.missing.length === 0 && Object.keys(book.entries).length === 0) return data;
  return {
    ...data,
    orders: data.orders.map((order) => ({
      ...order, lines: order.lines.map((line) => ({ ...line, unitCost: costFor(line, order.date, book) })),
    })),
  };
}

export interface MissingProduct {
  productId: string;
  title: string;
  /** Omsætning (ekskl. moms) på linjer uden kostpris i hver periode. */
  now: Ore;
  before: Ore;
  units: number;
}

/** Salg inkl. moms på linjen gjort til omsætning ekskl. moms, rundet ned. Kun til rangering. */
const netOf = (line: OrderLine) => Math.floor((line.listGross - line.discountGross) * 0.8);

/** Varer uden kostpris, størst påvirket salg først. */
export function missingProducts(sets: readonly Dataset[], now: Range, before: Range): MissingProduct[] {
  const found = new Map<string, MissingProduct>();
  for (const data of sets) {
    for (const order of data.orders) {
      const side = order.date >= now.from && order.date <= now.to ? 'now' : order.date >= before.from && order.date <= before.to ? 'before' : null;
      if (!side) continue;
      for (const line of order.lines) {
        if (line.unitCost.ore !== null) continue;
        const row = found.get(line.productId) ?? { productId: line.productId, title: line.title, now: 0, before: 0, units: 0 };
        row[side] += netOf(line);
        row.units += line.quantity;
        found.set(line.productId, row);
      }
    }
  }
  return [...found.values()].sort((a, b) => b.now + b.before - (a.now + a.before) || a.title.localeCompare(b.title, 'da'));
}

export interface ExtraExpenses {
  /** Andre faste udgifter pr. måned, fx husleje eller programmer. null = ikke oplyst. */
  fixedMonthly: Ore | null;
  /** Anden annoncering pr. måned ud over Meta og Google. */
  adsMonthly: Ore | null;
}

const daysInMonth = (date: IsoDate) => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();

/** Månedsbeløbet fordelt jævnt på dagene (største rest), så hele måneder summerer præcist. */
function spread(monthly: Ore, range: Range): { date: IsoDate; ore: Ore }[] {
  const rows: { date: IsoDate; ore: Ore }[] = [];
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    const length = daysInMonth(date);
    rows.push({ date, ore: allocate(monthly, Array<number>(length).fill(1))[Number(date.slice(8)) - 1]! });
  }
  return rows;
}

/** Butiksejerens egne tal lægges til som skøn på hver dag i perioden. */
export function applyExtras(data: Dataset, extras: ExtraExpenses, range: Range): Dataset {
  if (!extras.fixedMonthly && !extras.adsMonthly) return data;
  return {
    ...data,
    fixedCosts: [...data.fixedCosts, ...(extras.fixedMonthly ? spread(extras.fixedMonthly, range) : []).map((r) => ({
      id: `egen-${r.date}`, date: r.date, label: 'Andre faste udgifter (dit skøn)', ore: r.ore, source: 'Skøn: regel' as const,
    }))].sort((a, b) => a.date.localeCompare(b.date)),
    adSpend: [...data.adSpend, ...(extras.adsMonthly ? spread(extras.adsMonthly, range) : []).map((r) => ({
      date: r.date, channel: 'Andet', ore: r.ore, source: 'Skøn: regel' as const,
    }))],
  };
}
