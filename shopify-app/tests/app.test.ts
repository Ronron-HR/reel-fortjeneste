/** Adapter og CSV-import med syntetiske Shopify-svar. Ingen netværk. */
import { readFileSync } from "node:fs";
import { computeOrder } from "@reel/engine";
import { describe, expect, it } from "vitest";
import { resolveCost } from "../app/lib/costs";
import { parseCsv } from "../app/lib/csv";
import {
  carrierOf, copenhagenDate, mapOrder, paymentFee, paymentMethod, toOre, type ShopifyOrder, type ShopifyRefund,
} from "../app/lib/map-order";

const money = (amount: string, currencyCode = "DKK") => ({ amount, currencyCode });
const bag = (amount: string) => ({ shopMoney: money(amount) });

/** Facitordre #1043 som Shopify-svar: 375 kr. T-shirt, 62,50 kr. rabat, 37,50 kr. fragt. */
function shopifyOrder(overrides: Partial<ShopifyOrder> = {}): ShopifyOrder {
  return {
    id: "gid://shopify/Order/1", name: "#1043", processedAt: "2026-11-06T10:00:00Z", test: true,
    displayFinancialStatus: "PAID", taxesIncluded: true, totalPriceSet: bag("350.0"), totalTaxSet: bag("70.0"),
    lineItems: {
      pageInfo: { hasNextPage: false },
      nodes: [{
        id: "gid://shopify/LineItem/1", name: "T-shirt", title: "T-shirt", sku: null, quantity: 1, currentQuantity: 1,
        originalTotalSet: bag("375.0"), discountAllocations: [{ allocatedAmountSet: bag("62.5") }],
        taxLines: [{ priceSet: bag("62.5") }], product: { id: "gid://shopify/Product/1" },
        variant: { inventoryItem: { updatedAt: "2026-11-01T00:00:00Z", unitCost: money("95.0") } },
      }],
    },
    shippingLines: {
      pageInfo: { hasNextPage: false },
      nodes: [{ title: "PostNord", isRemoved: false, discountedPriceSet: bag("37.5"), taxLines: [{ priceSet: bag("7.5") }] }],
    },
    transactions: [{
      kind: "SALE", status: "SUCCESS", gateway: "shopify_payments",
      fees: [{ amount: money("7.0"), taxAmount: money("0.0") }],
    }],
    ...overrides,
  };
}
const imported = { shippingOre: 4500, packagingOre: 500, pickPackOre: 800 };

function mapped(...args: Parameters<typeof mapOrder>) {
  const result = mapOrder(...args);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

describe("adapter", () => {
  it("rammer facit for #1043 gennem regnemotoren", () => {
    const { order, computedTax, shopifyTax } = mapped(shopifyOrder(), [], imported);
    expect([computedTax, shopifyTax]).toEqual([7000, 7000]);
    expect(computeOrder(order, 5000).events[0]!.totals).toMatchObject({
      paidGross: 35000, net: 28000, variable: 16000, before: 12000, after: 7000,
    });
    expect(order.costs.shipping).toEqual({ ore: 4500, source: "Import (CSV)" });
    expect(order.costs.paymentFee).toEqual({ ore: 700, source: "Shopify" });
  });

  it("priser uden moms lægger momsen til én gang og trækker rabatten én gang", () => {
    const source = shopifyOrder({ taxesIncluded: false });
    const line = source.lineItems.nodes[0]!;
    line.originalTotalSet = bag("300.0");
    line.discountAllocations = [{ allocatedAmountSet: bag("50.0") }];
    source.shippingLines.nodes[0]!.discountedPriceSet = bag("30.0");
    expect(computeOrder(mapped(source, [], imported).order, 0).events[0]!.totals).toMatchObject({ paidGross: 35000, net: 28000 });
  });

  it("manglende værdier bliver aldrig 0", () => {
    const source = shopifyOrder({ transactions: [{ kind: "SALE", status: "SUCCESS", gateway: "bogus", fees: [] }] });
    source.lineItems.nodes[0]!.variant = null;
    const { order } = mapped(source, [], null);
    expect(order.lines[0]!.unitCost.ore).toBeNull();
    expect(Object.values(order.costs).map((c) => c.ore)).toEqual([null, null, null, null]);
    expect(computeOrder(order, 0).missing).toEqual(["unitCost", "shipping", "paymentFee", "packaging", "pickPack"]);
  });

  it("gebyr kendes kun, når alle betalinger er Shopify Payments med gebyr", () => {
    const [sale] = shopifyOrder().transactions;
    expect(paymentFee([sale!, { ...sale!, gateway: "gift_card", fees: [] }])).toBeNull();
    expect(paymentFee([{ ...sale!, fees: [] }])).toBeNull();
    expect(paymentFee([{ ...sale!, status: "FAILURE" }])).toBeNull();
    expect(paymentFee([sale!, { ...sale!, status: "FAILURE", gateway: "bogus" }])).toBe(700);
  });

  it("gratis fragt og manglende fragtlinje er to forskellige ting", () => {
    const free = shopifyOrder({ totalPriceSet: bag("312.5") });
    free.shippingLines.nodes[0]!.discountedPriceSet = bag("0.0");
    expect(mapped(free, [], null).order.shippingCharge).toEqual({ status: "free" });
    const none = shopifyOrder({ totalPriceSet: bag("312.5"), shippingLines: { pageInfo: { hasNextPage: false }, nodes: [] } });
    expect(mapped(none, [], null).order.shippingCharge).toEqual({ status: "missing" });
  });

  const refund = (total: string, restockType: string, subtotal = "312.5"): ShopifyRefund => ({
    id: "gid://shopify/Refund/1", createdAt: "2026-11-19T09:00:00Z", totalRefundedSet: bag(total),
    refundLineItems: {
      pageInfo: { hasNextPage: false },
      nodes: [{
        quantity: 1, restockType, subtotalSet: bag(subtotal), totalTaxSet: bag("62.5"),
        lineItem: { id: "gid://shopify/LineItem/1" },
      }],
    },
  });
  const after = (r: ShopifyRefund) => {
    const source = shopifyOrder({ displayFinancialStatus: "PARTIALLY_REFUNDED" });
    source.lineItems.nodes[0]!.currentQuantity = 0;
    return computeOrder(mapped(source, [r], imported).order, 0).events[1]!;
  };

  it("refusion med returvare tilbagefører kostprisen på refusionsdatoen", () => {
    expect(after(refund("312.5", "RETURN"))).toMatchObject({ date: "2026-11-19", totals: { net: -25000, cogs: -9500 } });
  });
  it("refusion uden retur på lager tilbagefører ikke kostprisen", () => {
    expect(after(refund("312.5", "NO_RESTOCK")).totals.cogs).toBe(0);
  });
  it("det udbetalte beløb afgør refusionen, både over og under varelinjerne", () => {
    expect(after(refund("100.0", "NO_RESTOCK")).totals.refundGross).toBe(10000);
    const more = after(refund("350.0", "RETURN"));
    expect(more.totals.refundGross).toBe(35000);
    expect(more.refund!.items.map((i) => i.amountGross)).toEqual([31250, 3750]);
  });

  it.each([
    ["anden valuta", { totalPriceSet: { shopMoney: money("350.0", "EUR") } }, /DKK/],
    ["ubetalt ordre", { displayFinancialStatus: "PENDING" }, /ikke betalt/],
    ["ordretotal der ikke stemmer", { totalPriceSet: bag("360.0") }, /ordretotal/],
  ])("regner ikke på %s", (_name, overrides, reason) => {
    expect(mapOrder(shopifyOrder(overrides), [], imported)).toMatchObject({ ok: false, reason: expect.stringMatching(reason) });
  });

  it("regner ikke på redigerede ordrer", () => {
    const source = shopifyOrder();
    source.lineItems.nodes[0]!.currentQuantity = 0;
    expect(mapOrder(source, [], imported)).toMatchObject({ ok: false, reason: expect.stringMatching(/redigeret/) });
  });

  it("læser beløb uden decimaltal", () => {
    expect(toOre(money("375.5"))).toBe(37550);
    expect(toOre(money("0.05"))).toBe(5);
    expect(toOre(money("12.5000"))).toBe(1250);
    expect(() => toOre(money("1.005"))).toThrow();
  });

  it("datoer er danske, også omkring midnat", () => {
    expect(copenhagenDate("2026-11-03T23:30:00Z")).toBe("2026-11-04");
    expect(copenhagenDate("2026-07-03T22:30:00Z")).toBe("2026-07-04");
  });

  it("betalingsmetode og fragtfirma findes kun, når de er entydige", () => {
    const [sale] = shopifyOrder().transactions;
    expect(paymentMethod([sale!])).toBe("Kort");
    expect(paymentMethod([{ ...sale!, gateway: "mobilepay_online" }])).toBe("MobilePay");
    expect(paymentMethod([{ ...sale!, gateway: "Klarna" }])).toBe("Klarna");
    expect(paymentMethod([{ ...sale!, gateway: "gift_card" }])).toBe("Andet");
    expect(paymentMethod([sale!, { ...sale!, gateway: "gift_card" }])).toBeNull();
    expect(paymentMethod([{ ...sale!, status: "FAILURE" }])).toBeNull();
    expect(carrierOf(["GLS pakkeshop"])).toBe("GLS");
    expect(carrierOf(["Post Nord hjemmelevering"])).toBe("PostNord");
    expect(carrierOf(["DAO"])).toBe("DAO");
    expect(carrierOf(["Standardfragt"])).toBeNull();
    expect(carrierOf(["GLS eller DAO"])).toBeNull();
    expect(carrierOf(["Daoist levering"])).toBeNull();
  });
});

describe("CSV-import", () => {
  const example = (name: string) => parseCsv(readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8"));

  it("læser eksempelfilerne", () => {
    expect(example("fragt.csv")).toMatchObject({ ok: true, kind: "shipping" });
    expect(example("annoncer.csv")).toMatchObject({ ok: true, kind: "ads" });
  });
  it("tomme valgfrie felter er mangler, ikke 0", () => {
    expect(parseCsv("ordre;fragt;emballage;pluk_pak\n#1001;45;;0")).toEqual({
      ok: true, kind: "shipping", rows: [{ orderName: "1001", shippingOre: 4500, packagingOre: null, pickPackOre: 0 }],
    });
  });
  it("samme dag og kilde tæller én gang; modstridende beløb afvises", () => {
    expect(parseCsv("dato;kilde;beloeb\n2026-11-03;Meta;30\n2026-11-03;meta;30,00")).toMatchObject({ ok: true, rows: [{ ore: 3000 }] });
    expect(parseCsv("dato;kilde;beloeb\n2026-11-03;Meta;30\n2026-11-03;Meta;31")).toMatchObject({ ok: false });
  });
  it.each([
    "forkert;overskrift\n1;2",
    "ordre;fragt;emballage;pluk_pak\n#1001;;5;8",
    "ordre;fragt;emballage;pluk_pak\n#1001;45;x;8",
    "dato;kilde;beloeb\n03-11-2026;Meta;30",
    "dato;kilde;beloeb\n2026-11-03;Meta;-30",
    "dato;kilde;beloeb\n2026-11-03;Meta;30\nødelagt",
    "dato;kilde;beloeb\n",
  ])("afviser hele filen: %j", (csv) => expect(parseCsv(csv).ok).toBe(false));
});

describe("CSV fra Excel", () => {
  it("tåler byte order mark og Windows-linjeskift", () => {
    expect(parseCsv("\uFEFFdato;kilde;beloeb\r\n2026-11-03;Meta;30\r\n")).toMatchObject({ ok: true, rows: [{ ore: 3000 }] });
  });
});

describe("kostpris: faktisk, import, skøn eller mangler", () => {
  const line = { current: 9500, updatedAt: "2026-11-01T00:00:00Z" };
  const context = {
    saved: null, imported: [], orderDate: "2026-11-06", processedAt: "2026-11-06T10:00:00Z",
    installedAt: new Date("2026-11-02T00:00:00Z"),
  };
  const history = [{ from: "2026-01-01", ore: 8000 }, { from: "2026-11-05", ore: 8800 }, { from: "2026-11-07", ore: 9900 }];

  it("ordre efter installationen med uændret lagerpost er faktisk og gemmes", () => {
    expect(resolveCost(line, context)).toEqual({ value: { ore: 9500, source: "Shopify" }, save: 9500 });
  });

  it.each([
    ["ordren er ældre end installationen", {}, { installedAt: new Date("2026-11-07T00:00:00Z") }],
    ["varen er ændret efter ordren", { updatedAt: "2026-11-06T10:00:01Z" }, {}],
    ["ændringstidspunktet er ukendt", { updatedAt: null }, {}],
  ])("er et skøn, når %s", (_name, lineChange, contextChange) => {
    expect(resolveCost({ ...line, ...lineChange }, { ...context, ...contextChange }))
      .toEqual({ value: { ore: 9500, source: "Skøn: nuværende kostpris" }, save: null });
  });

  it("importeret pris med seneste fra-dato erstatter skønnet", () => {
    const older = { ...context, installedAt: new Date("2026-12-01T00:00:00Z"), imported: history };
    expect(resolveCost(line, older).value).toEqual({ ore: 8800, source: "Import (CSV)" });
    expect(resolveCost({ current: null, updatedAt: null }, older).value).toEqual({ ore: 8800, source: "Import (CSV)" });
    expect(resolveCost(line, { ...older, orderDate: "2025-12-31" }).value.source).toBe("Skøn: nuværende kostpris");
  });

  it("import ændrer ikke en faktisk pris, og en gemt pris vinder", () => {
    expect(resolveCost(line, { ...context, imported: history }).value).toEqual({ ore: 9500, source: "Shopify" });
    expect(resolveCost({ ...line, current: 12000 }, { ...context, saved: 9500, imported: history }))
      .toEqual({ value: { ore: 9500, source: "Shopify" }, save: null });
  });

  it("uden nogen pris mangler den", () => {
    expect(resolveCost({ current: null, updatedAt: null }, context).value.ore).toBeNull();
  });

  it("læser kostpriser fra CSV og afviser modstridende rækker", () => {
    expect(parseCsv("produkt;fra_dato;kostpris\nT-Shirt ;2026-01-01;95\nt-shirt;2026-11-10;105,00")).toEqual({
      ok: true, kind: "costs", rows: [
        { product: "t-shirt", fromDate: "2026-01-01", unitCostOre: 9500 },
        { product: "t-shirt", fromDate: "2026-11-10", unitCostOre: 10500 },
      ],
    });
    expect(parseCsv("produkt;fra_dato;kostpris\nA;2026-01-01;1\na;2026-01-01;2").ok).toBe(false);
    expect(parseCsv("produkt;fra_dato;kostpris\nA;1/1-2026;1").ok).toBe(false);
    expect(parseCsv(readFileSync(new URL("../examples/kostpriser.csv", import.meta.url), "utf8")))
      .toMatchObject({ ok: true, kind: "costs" });
  });
});
