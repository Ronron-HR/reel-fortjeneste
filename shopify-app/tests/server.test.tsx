/**
 * Den ene rejse uden Shopify: efterlignet Admin API → adapter → database → motor → visning.
 * Kræver en migreret lokal database ("npm run setup").
 */
import { writeFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SettlementView } from "../app/components/settlement";
import db from "../app/db.server";
import { parseCsv } from "../app/lib/csv";
import { DAY_ORDERS_QUERY, ORDER_QUERY, REFUNDS_QUERY } from "../app/lib/shopify-queries";
import { adsOn, saveAds, saveCosts, saveShipping } from "../app/server/imports.server";
import { deleteShopData } from "../app/server/shop-data.server";
import { loadSettlement } from "../app/server/shopify-orders.server";

const shop = `test-${process.pid}.myshopify.com`;
const bag = (amount: string) => ({ shopMoney: { amount, currencyCode: "DKK" } });

/** Facitordre #1043. */
function fakeAdmin(unitCost: string, transactionGateway = "shopify_payments", costUpdatedAt = "2026-11-01T00:00:00Z") {
  const order = {
    id: "gid://shopify/Order/1", name: "#1043", processedAt: "2026-11-06T10:00:00Z", test: true,
    displayFinancialStatus: "PAID", taxesIncluded: true, totalPriceSet: bag("350.0"), totalTaxSet: bag("70.0"),
    lineItems: {
      pageInfo: { hasNextPage: false },
      nodes: [{
        id: "gid://shopify/LineItem/1", name: "T-shirt", title: "T-shirt", sku: "TS-1", quantity: 1, currentQuantity: 1,
        originalTotalSet: bag("375.0"), discountAllocations: [{ allocatedAmountSet: bag("62.5") }],
        taxLines: [], product: { id: "gid://shopify/Product/1" },
        variant: { inventoryItem: { updatedAt: costUpdatedAt, unitCost: { amount: unitCost, currencyCode: "DKK" } } },
      }],
    },
    shippingLines: { pageInfo: { hasNextPage: false }, nodes: [{ isRemoved: false, discountedPriceSet: bag("37.5"), taxLines: [] }] },
    transactions: [{
      kind: "SALE", status: "SUCCESS", gateway: transactionGateway,
      fees: transactionGateway === "shopify_payments" ? [{ amount: { amount: "7.0", currencyCode: "DKK" }, taxAmount: null }] : [],
    }],
  };
  const answers = new Map<string, unknown>([
    [ORDER_QUERY, { order }],
    [REFUNDS_QUERY, { order: { refunds: [] } }],
    [DAY_ORDERS_QUERY, { orders: { nodes: [order], pageInfo: { hasNextPage: false, endCursor: null } } }],
  ]);
  return {
    graphql: async (query: string) => {
      if (!answers.has(query)) throw new Error("Ukendt forespørgsel");
      return new Response(JSON.stringify({ data: answers.get(query) }));
    },
  } as unknown as Parameters<typeof loadSettlement>[0];
}

async function settlement(unitCost = "95.0", gateway?: string, costUpdatedAt?: string) {
  const loaded = await loadSettlement(fakeAdmin(unitCost, gateway, costUpdatedAt), shop, "1");
  if (!loaded.found || !loaded.ok) throw new Error(JSON.stringify(loaded));
  return loaded;
}
const html = (props: Awaited<ReturnType<typeof settlement>>) => renderToStaticMarkup(<SettlementView {...props} />);

async function importCsv(csv: string) {
  const parsed = parseCsv(csv);
  if (!parsed.ok) throw new Error(parsed.errors.join());
  if (parsed.kind === "shipping") await saveShipping(shop, parsed.rows);
  else if (parsed.kind === "costs") await saveCosts(shop, parsed.rows);
  else await saveAds(shop, parsed.rows);
}

// Appen blev installeret, før ordren kom ind.
beforeAll(async () => {
  await db.shop.create({ data: { shop, installedAt: new Date("2026-11-01T00:00:00Z") } });
});
afterAll(async () => {
  await deleteShopData(shop);
  await db.$disconnect();
});

describe("rejsen i appen", () => {
  it("uden import vises omkostninger og annoncer som Mangler, ikke 0", async () => {
    const loaded = await settlement("95.0", "bogus");
    expect(loaded.adsDay).toBeNull();
    expect(loaded.result.missing).toEqual(["shipping", "paymentFee", "packaging", "pickPack"]);
    expect(html(loaded)).toContain("Ikke beregnet: annoncedata mangler");
    expect(html(loaded)).toContain("Mangler");
  });

  it("gentagen import tæller kun én gang", async () => {
    const shipping = "ordre;fragt;emballage;pluk_pak\n#1043;45,00;5,00;8,00";
    const ads = "dato;kilde;beloeb\n2026-11-06;Meta;50,00";
    for (let i = 0; i < 2; i++) {
      await importCsv(shipping);
      await importCsv(ads);
    }
    expect(await db.shippingCost.count({ where: { shop } })).toBe(1);
    expect(await db.adSpend.count({ where: { shop } })).toBe(1);
    expect(await adsOn(shop, "2026-11-06")).toBe(5000);
  });

  it("rammer facit med kilde ud for hvert beløb", async () => {
    const loaded = await settlement();
    expect(loaded.result.events[0]!.totals).toMatchObject({ net: 28000, variable: 16000, ads: 5000, after: 7000 });
    const markup = html(loaded);
    for (const text of ["375,00 kr.", "−62,50 kr.", "37,50 kr.", "−70,00 kr.", "70,00 kr.", "Kilde: import", "Shopify", "Margin 25,0 %"]) {
      expect(markup).toContain(text);
    }
    expect(markup).not.toContain("Mangler");
    if (process.env.PREVIEW_FILE) {
      writeFileSync(process.env.PREVIEW_FILE,
        `<!doctype html><meta charset="utf-8"><script src="https://cdn.shopify.com/shopifycloud/polaris.js"></script><s-page heading="Ordre #1043">${markup}</s-page>`);
    }
  });

  it("en senere kostpris i Shopify ændrer ikke den gemte", async () => {
    const loaded = await settlement("120.0", undefined, "2026-11-20T00:00:00Z");
    expect(loaded.result.order.lines[0]!.unitCost).toEqual({ ore: 9500, source: "Shopify" });
    expect(html(loaded)).toContain("Faktisk: Shopify");
  });

  it("en ordre fra før installationen vises som skøn, indtil kostprisen importeres", async () => {
    await db.costSnapshot.deleteMany({ where: { shop } });
    await db.shop.update({ where: { shop }, data: { installedAt: new Date("2026-11-07T00:00:00Z") } });
    const estimated = await settlement("120.0");
    expect(estimated.result.order.lines[0]!.unitCost).toEqual({ ore: 12000, source: "Skøn: nuværende kostpris" });
    expect(html(estimated)).toContain("Skøn: nuværende kostpris");
    expect(await db.costSnapshot.count({ where: { shop } })).toBe(0);

    await saveCosts(shop, [
      { product: "t-shirt", fromDate: "2026-01-01", unitCostOre: 7000 },
      { product: "ts-1", fromDate: "2026-11-01", unitCostOre: 9100 },
    ]);
    const imported = await settlement("120.0");
    expect(imported.result.order.lines[0]!.unitCost).toEqual({ ore: 9100, source: "Import (CSV)" });
    expect(html(imported)).toContain("Faktisk: import");
  });
});
