/** Alle beløb er hele øre. Motoren bruger kun heltalsregning. */
export type Ore = number;

const divFloor = (a: number, b: number): number => (a - (((a % b) + b) % b)) / b;

export function assertOre(value: unknown, label: string): asserts value is Ore {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new Error(`${label} skal være et helt antal øre (0 eller mere), fik ${String(value)}`);
  }
}

/** 25 % moms = en femtedel af beløbet inkl. moms. Rundet op, så nettoomsætningen aldrig overvurderes. */
export const vatOnSale = (gross: Ore): Ore => divFloor(gross + 4, 5);

/** Ved refusion rundes momsen ned, så refusionen aldrig undervurderes. */
export const vatOnRefund = (gross: Ore): Ore => divFloor(gross, 5);

/**
 * Største-rest-metoden: alle får det nedrundede beløb, og de resterende øre gives én ad gangen
 * til de største brøkdele. Ved lighed vinder den, der står først. Er alle vægte 0, deles ligeligt.
 */
export function allocate(total: Ore, weights: readonly number[]): Ore[] {
  assertOre(total, 'Beløb til fordeling');
  weights.forEach((w) => assertOre(w, 'Fordelingsvægt'));
  if (weights.length === 0) {
    if (total !== 0) throw new Error('Kan ikke fordele et beløb på ingen linjer');
    return [];
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  const used = sum === 0 ? weights.map(() => 1) : weights;
  const divisor = BigInt(sum === 0 ? weights.length : sum);
  const parts = used.map((weight, index) => {
    const product = BigInt(total) * BigInt(weight);
    return { index, share: Number(product / divisor), rest: product % divisor };
  });
  const left = total - parts.reduce((a, p) => a + p.share, 0);
  [...parts]
    .sort((a, b) => (a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1))
    .slice(0, left)
    .forEach((p) => (p.share += 1));
  return parts.map((p) => p.share);
}

/** Margin i tiendedele af en procent (255 = 25,5 %). null, når der ikke er positiv omsætning. */
export function marginTenths(result: Ore, net: Ore): number | null {
  if (net <= 0) return null;
  const rounded = divFloor(Math.abs(result) * 2000 + net, net * 2);
  return result < 0 ? 0 - rounded : rounded;
}

/** Gennemsnit pr. enhed, altid rundet ned (viser aldrig for meget). */
export const perUnit = (total: Ore, units: number): Ore | null => (units > 0 ? divFloor(total, units) : null);

/** Andel i hele procent, rundet ned, så 100 % kun vises, når intet mangler. */
export const wholePercent = (part: number, whole: number): number | null =>
  whole > 0 ? divFloor(part * 100, whole) : null;

/**
 * Beløb pr. krone brugt, i hundrededele (368 = 3,68): ROAS (tilskrevet ÷ forbrug), MER (omsætning ÷ alle annoncer) og fortjeneste pr. annoncekrone.
 * Den ene funktion bag alle forholdstal af den slags; null, når intet er brugt (ukendt, aldrig 0).
 */
export const perAdKrone = (amount: Ore, spend: Ore): number | null => (spend > 0 ? Math.round((amount * 100) / spend) : null);

/** Dansk format: 1.234,50 kr. */
export function formatKr(ore: Ore): string {
  const abs = Math.abs(ore);
  const rest = abs % 100;
  const kroner = String((abs - rest) / 100).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${ore < 0 ? '−' : ''}${kroner},${String(rest).padStart(2, '0')} kr.`;
}

export function formatTenths(tenths: number | null): string {
  if (tenths === null) return '–';
  const abs = Math.abs(tenths);
  return `${tenths < 0 ? '−' : ''}${divFloor(abs, 10)},${abs % 10} %`;
}

/** Læser et dansk beløb ("59", "59,50", "1.234,50 kr.") til øre. null ved ugyldig tekst. */
export function parseKr(text: string): Ore | null {
  const match = /^\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?\s*(?:kr\.?)?\s*$/.exec(text);
  if (!match) return null;
  const ore = Number(match[1]!.replaceAll('.', '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return ore <= 100_000_000 ? ore : null;
}
