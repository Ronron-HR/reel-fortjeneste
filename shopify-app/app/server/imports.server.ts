/** Importerede omkostninger og gemte kostpriser. Alt er adskilt pr. butik. */
import type { Order } from "@reel/engine";
import db from "../db.server";
import { productKey, resolveCost } from "../lib/costs";
import type { AdRow, CostRow, ShippingRow } from "../lib/csv";
import type { LineItemInfo } from "../lib/map-order";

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

export async function saveCosts(shop: string, rows: CostRow[]) {
  await db.$transaction(rows.map(({ product, fromDate, unitCostOre }) => db.productCost.upsert({
    where: { shop_product_fromDate: { shop, product, fromDate } },
    create: { shop, product, fromDate, unitCostOre },
    update: { unitCostOre },
  })));
}

export async function importCounts(shop: string) {
  const [shipping, ads, costs] = await Promise.all([
    db.shippingCost.count({ where: { shop } }),
    db.adSpend.count({ where: { shop } }),
    db.productCost.count({ where: { shop } }),
  ]);
  return { shipping, ads, costs };
}

/** Oprettes første gang appen bruges i butikken og slettes ved afinstallation. */
export const installedAt = async (shop: string): Promise<Date> =>
  (await db.shop.upsert({ where: { shop }, create: { shop }, update: {} })).installedAt;

/**
 * Shopify gemmer kun den aktuelle kostpris. resolveCost afgør, om den er faktisk, importeret eller
 * et skøn, og kun faktiske priser gemmes, så senere ændringer i Shopify ikke påvirker dem.
 */
export async function withCosts(
  shop: string, order: Order, items: Record<string, LineItemInfo>, processedAt: string,
): Promise<Order> {
  const installed = await installedAt(shop);
  const lines = await Promise.all(order.lines.map(async (line) => {
    const info = items[line.id]!;
    const key = { shop_lineItemId: { shop, lineItemId: line.id } };
    const [saved, history] = await Promise.all([
      db.costSnapshot.findUnique({ where: key }),
      db.productCost.findMany({
        where: { shop, product: { in: [productKey(info.sku ?? ""), productKey(info.title)].filter(Boolean) } },
      }),
    ]);
    // SKU er mest præcis og vinder over produktnavnet.
    const bySku = history.filter((h) => h.product === productKey(info.sku ?? ""));
    const imported = (bySku.length > 0 ? bySku : history).map((h) => ({ from: h.fromDate, ore: h.unitCostOre }));
    const { value, save } = resolveCost(
      { current: line.unitCost.ore, updatedAt: info.costUpdatedAt },
      { saved: saved?.unitCostOre ?? null, imported, orderDate: order.date, processedAt, installedAt: installed },
    );
    if (save !== null) {
      await db.costSnapshot.upsert({ where: key, create: { shop, lineItemId: line.id, unitCostOre: save }, update: {} });
    }
    return { ...line, unitCost: value };
  }));
  return { ...order, lines };
}
