/** Importerede omkostninger og gemte kostpriser. Alt er adskilt pr. butik. */
import type { Order } from "@reel/engine";
import db from "../db.server";
import type { AdRow, ShippingRow } from "../lib/csv";

/** Upsert på nøglen: gentagen import af samme fil tæller kun én gang. */
export async function saveShipping(shop: string, rows: ShippingRow[]) {
  await db.$transaction(rows.map(({ orderName, ...values }) => db.shippingCost.upsert({
    where: { shop_orderName: { shop, orderName } },
    create: { shop, orderName, ...values },
    update: values,
  })));
}

export async function saveAds(shop: string, rows: AdRow[]) {
  await db.$transaction(rows.map(({ date, channel, ore }) => db.adSpend.upsert({
    where: { shop_date_channel: { shop, date, channel } },
    create: { shop, date, channel, ore },
    update: { ore },
  })));
}

export const shippingFor = (shop: string, orderName: string) =>
  db.shippingCost.findUnique({ where: { shop_orderName: { shop, orderName } } });

/** null = ingen annoncedata for dagen, hvilket ikke er det samme som 0 kr. */
export async function adsOn(shop: string, date: string): Promise<number | null> {
  const rows = await db.adSpend.findMany({ where: { shop, date } });
  return rows.length === 0 ? null : rows.reduce((a, row) => a + row.ore, 0);
}

export async function importCounts(shop: string) {
  const [shipping, ads] = await Promise.all([
    db.shippingCost.count({ where: { shop } }),
    db.adSpend.count({ where: { shop } }),
  ]);
  return { shipping, ads };
}

/**
 * Shopify gemmer kun den aktuelle kostpris. Første gang en ordrelinje hentes, gemmes kostprisen,
 * og senere ændringer i Shopify påvirker den ikke.
 */
export async function withSavedCosts(shop: string, order: Order): Promise<Order> {
  const lines = await Promise.all(order.lines.map(async (line) => {
    const key = { shop_lineItemId: { shop, lineItemId: line.id } };
    const saved = line.unitCost.ore === null
      ? await db.costSnapshot.findUnique({ where: key })
      : await db.costSnapshot.upsert({
          where: key,
          create: { shop, lineItemId: line.id, unitCostOre: line.unitCost.ore },
          update: {},
        });
    return saved ? { ...line, unitCost: { ore: saved.unitCostOre, source: line.unitCost.source } } : line;
  }));
  return { ...order, lines };
}
