/**
 * Den ene rejse uden Shopify: efterlignet Admin API → adapter → database → motor → visning.
 * Kræver en migreret lokal database ("npm run setup").
 */
import { writeFileSync } from "node:fs";
import { rulesFromValues } from "@reel/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OrdersView, OverviewView, ProductsView } from "../app/components/period";
import { SettlementView } from "../app/components/settlement";
import db from "../app/db.server";
import { parseCsv } from "../app/lib/csv";
import { loader as healthz } from "../app/routes/healthz";
import { ORDER_QUERY, PERIOD_ORDERS_QUERY, REFUNDS_QUERY } from "../app/lib/shopify-queries";
import { adsOn, saveAds, saveCosts, saveShipping } from "../app/server/imports.server";
import { deleteShopData } from "../app/server/shop-data.server";
import { saveRules } from "../app/server/rules.server";
import { lastDays, loadOverview, loadSettlement } from "../app/server/shopify-orders.server";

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
    shippingLines: {
      pageInfo: { hasNextPage: false },
      nodes: [{ title: "PostNord", isRemoved: false, discountedPriceSet: bag("37.5"), taxLines: [] }],
    },
    transactions: [{
      kind: "SALE", status: "SUCCESS", gateway: transactionGateway,
      fees: transactionGateway === "shopify_payments" ? [{ amount: { amount: "7.0", currencyCode: "DKK" }, taxAmount: null }] : [],
    }],
  };
  return adminWith([{ ...order, refunds: [] }]);
}

type FakeOrder = { id: string; refunds: unknown[] } & Record<string, unknown>;

/** Svarer som Shopify på de tre forespørgsler, med én ordre pr. side. */
function adminWith(orders: FakeOrder[]) {
  return {
    graphql: async (query: string, options?: { variables?: { id?: string; after?: string | null } }) => {
      const variables = options?.variables ?? {};
      const found = orders.find((o) => o.id === variables.id);
      let data: unknown;
      if (query === ORDER_QUERY) data = { order: found ?? null };
      else if (query === REFUNDS_QUERY) data = { order: { refunds: found!.refunds } };
      else if (query === PERIOD_ORDERS_QUERY) {
        const index = Number(variables.after ?? 0);
        data = {
          orders: {
            nodes: orders.slice(index, index + 1).map((o) => ({ ...o, refunds: o.refunds.map((_r, i) => ({ id: String(i) })) })),
            pageInfo: { hasNextPage: index + 1 < orders.length, endCursor: String(index + 1) },
          },
        };
      } else throw new Error("Ukendt forespørgsel");
      return new Response(JSON.stringify({ data }));
    },
  } as unknown as Parameters<typeof loadSettlement>[0];
}

/** En betalt T-shirtordre uden rabat og fragtbetaling. */
function plainOrder(n: number, kr: string, processedAt: string, extra: Record<string, unknown> = {}): FakeOrder {
  return {
    id: `gid://shopify/Order/${n}`, name: `#${n}`, processedAt, test: true, displayFinancialStatus: "PAID",
    taxesIncluded: true, totalPriceSet: bag(kr), totalTaxSet: null,
    lineItems: {
      pageInfo: { hasNextPage: false },
      nodes: [{
        id: `gid://shopify/LineItem/${n}`, name: "T-shirt", title: "T-shirt", sku: "TS-1", quantity: 1, currentQuantity: 1,
        originalTotalSet: bag(kr), discountAllocations: [], taxLines: [], product: { id: "gid://shopify/Product/1" },
        variant: { inventoryItem: { updatedAt: "2026-11-01T00:00:00Z", unitCost: { amount: "50.0", currencyCode: "DKK" } } },
      }],
    },
    shippingLines: {
      pageInfo: { hasNextPage: false },
      nodes: [{ title: "Gratis fragt", isRemoved: false, discountedPriceSet: bag("0.0"), taxLines: [] }],
    },
    transactions: [{ kind: "SALE", status: "SUCCESS", gateway: "mobilepay", fees: [] }],
    refunds: [],
    ...extra,
  };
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

describe("driftstjek", () => {
  it("healthz svarer ok, når databasen kan nås", async () => {
    const response = await healthz();
    expect([response.status, await response.text()]).toEqual([200, "ok"]);
  });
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

describe("oversigt for perioden", () => {
  const range = { from: "2026-11-01", to: "2026-11-10" };
  const orders = [
    plainOrder(11, "250.0", "2026-11-03T10:00:00Z"),
    plainOrder(12, "750.0", "2026-11-03T12:00:00Z"),
    plainOrder(13, "100.0", "2026-11-04T10:00:00Z", { displayFinancialStatus: "PENDING" }),
    plainOrder(14, "500.0", "2026-10-20T10:00:00Z"),
  ];
  const view = async (all = orders) => loadOverview(adminWith(all), shop, range);

  beforeAll(async () => {
    await deleteShopData(shop);
    await db.shop.create({ data: { shop, installedAt: new Date("2026-11-01T00:00:00Z") } });
    await saveAds(shop, [{ date: "2026-11-03", channel: "meta", ore: 4000 }, { date: "2026-11-05", channel: "meta", ore: 1000 }]);
  });

  it("uden regler mangler gebyr, fragt og emballage, og salget holdes ude", async () => {
    const { report, period, daysWithoutAds, days } = await view();
    expect(period.excluded.map((o) => o.name)).toEqual(["#13"]);
    expect([days, daysWithoutAds]).toEqual([10, 8]);
    expect(report.totals).toMatchObject({ paidGross: 100000, net: 80000, heldOut: 80000, ads: 4000 });
    expect([report.adsUnallocated, report.adsTotal]).toEqual([1000, 5000]);
    expect(report.dataQuality).toEqual({ actual: 2, estimated: 0, missing: 8 });
  });

  it("regler udfylder det manglende som skøn, og annoncerne fordeles efter salg", async () => {
    const parsed = rulesFromValues({
      packaging: "5", pickPackOrder: "6", pickPackItem: "2", fixedMonthly: "300",
      "fee.MobilePay.percent": "2", "fee.MobilePay.fixed": "1",
    });
    if (!parsed.ok) throw new Error(parsed.errors.join());
    await saveRules(shop, parsed.rules);
    // Fragten kan ikke skønnes uden fragtfirma; den importeres.
    await saveShipping(shop, [11, 12].map((n) => ({ orderName: String(n), shippingOre: 4000, packagingOre: null, pickPackOre: null })));
    const overview = await view();
    const { report } = overview;
    // Salg uden moms 200 + 600; kostpris 100; fragt 80; gebyrer 6 + 16; emballage 10; pluk/pak 16; annoncer 50.
    // Faste udgifter: 10 dage af 300 kr. i november = 100 kr.
    expect(report.totals).toMatchObject({
      net: 80000, heldOut: 0, cogs: 10000, shipping: 8000, paymentFee: 2200, packaging: 1000, pickPack: 1600,
    });
    expect([report.fixed, report.afterFixed]).toEqual([10000, 80000 - 22800 - 5000 - 10000]);
    expect(report.dataQuality).toEqual({ actual: 4, estimated: 6, missing: 0 });
    expect(report.estimatedCosts).toBe(2200 + 1000 + 1600 + 10000);
    expect(report.orders.map((o) => o.totals.ads)).toEqual([1000, 3000]);

    const page = renderToStaticMarkup(<OverviewView overview={overview} />);
    for (const text of [
      "422,00 kr.", "Skøn: 148,00 kr. af udgifterne", "Viser testordrer", "Annoncedata mangler for 8 af 10 dage",
      "1 ordre er ikke med", "Dine annoncer giver 16,00 kr. i salg pr. krone.", "4 faktiske, 6 skøn, 0 mangler",
    ]) expect(page).toContain(text);
    expect(renderToStaticMarkup(<OrdersView overview={overview} />)).toContain("/app/orders/12");
    expect(renderToStaticMarkup(<ProductsView overview={overview} />)).toContain("T-shirt");

    const single = await loadSettlement(adminWith(orders), shop, "12");
    if (!single.found || !single.ok) throw new Error(JSON.stringify(single));
    expect(single.result.events[0]!.totals).toMatchObject({ ads: 3000, paymentFee: 1600 });
    expect(html(single)).toContain("Skøn: regel");
  });

  it("rigtige ordrer og testordrer blandes ikke", async () => {
    const { report, period } = await view([plainOrder(21, "125.0", "2026-11-03T10:00:00Z", { test: false }), ...orders]);
    expect(report.totals.paidGross).toBe(12500);
    expect([period.testOnly, period.hiddenTests]).toEqual([false, 3]);
    expect(report.orders[0]!.totals.ads).toBe(4000);
  });

  it("de seneste 60 dage regnes i dansk tid", () => {
    expect(lastDays(new Date("2026-11-27T23:30:00Z"))).toEqual({ from: "2026-09-30", to: "2026-11-28" });
  });
});
