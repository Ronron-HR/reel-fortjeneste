/** Hvilken kostpris en ordrelinje regnes med. Er der tvivl om, at den er faktisk, er den et skøn. */
import { costOn, type CostPeriod, type IsoDate, type Known, type Ore } from "@reel/engine";

export interface LineCost {
  /** Shopifys aktuelle kostpris. */
  current: Ore | null;
  /** Hvornår varens lagerpost sidst blev ændret i Shopify. */
  updatedAt: string | null;
}

export interface CostContext {
  /** Gemt fra en tidligere hentning, hvor prisen kunne regnes for faktisk. */
  saved: Ore | null;
  /** Brugerens CSV-import for varen. */
  imported: readonly CostPeriod[];
  orderDate: IsoDate;
  processedAt: string;
  installedAt: Date;
}

/**
 * 1. Gemt faktisk pris. 2. Faktisk nu: ordren kom efter installationen, og lagerposten er ikke ændret
 * siden ordren. 3. Importeret pris med fra-dato. 4. Skøn: nuværende kostpris. 5. Mangler.
 */
export function resolveCost(line: LineCost, context: CostContext): { value: Known; save: Ore | null } {
  if (context.saved !== null) return { value: { ore: context.saved, source: "Shopify" }, save: null };
  const ordered = Date.parse(context.processedAt);
  const unchanged = line.updatedAt !== null && Date.parse(line.updatedAt) <= ordered;
  if (line.current !== null && unchanged && ordered >= context.installedAt.getTime()) {
    return { value: { ore: line.current, source: "Shopify" }, save: line.current };
  }
  const imported = costOn(context.imported, context.orderDate);
  if (imported !== null) return { value: { ore: imported, source: "Import (CSV)" }, save: null };
  return {
    value: line.current === null
      ? { ore: null, source: "Shopify" }
      : { ore: line.current, source: "Skøn: nuværende kostpris" },
    save: null,
  };
}

/** CSV-nøglen for en vare: SKU eller produktnavn, uafhængigt af store og små bogstaver. */
export const productKey = (name: string): string => name.trim().toLocaleLowerCase("da");
