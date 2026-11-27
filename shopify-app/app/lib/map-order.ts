/** Oversætter Shopifys ordresvar til regnemotorens ordre. Ren funktion uden netværk. */
import {
  allocate, emptyDataset, formatKr, mergeImport, saleRevenue, vatOnSale,
  type Carrier, type Known, type Order, type OrderFacts, type Ore, type PaymentMethod, type RefundItem,
} from "@reel/engine";

export interface Money {
  amount: string;
  currencyCode: string;
}
export interface MoneyBag {
  shopMoney: Money;
}

export interface ShopifyOrder {
  id: string;
  name: string;
  processedAt: string;
  test: boolean;
  displayFinancialStatus: string | null;
  taxesIncluded: boolean;
  totalPriceSet: MoneyBag;
  totalTaxSet: MoneyBag | null;
  lineItems: {
    pageInfo: { hasNextPage: boolean };
    nodes: {
      id: string;
      name: string;
      title: string;
      sku: string | null;
      quantity: number;
      currentQuantity: number;
      originalTotalSet: MoneyBag;
      discountAllocations: { allocatedAmountSet: MoneyBag }[];
      taxLines: { priceSet: MoneyBag }[];
      product: { id: string } | null;
      variant: { inventoryItem: { updatedAt: string; unitCost: Money | null } } | null;
    }[];
  };
  shippingLines: {
    pageInfo: { hasNextPage: boolean };
    nodes: { title: string; isRemoved: boolean; discountedPriceSet: MoneyBag; taxLines: { priceSet: MoneyBag }[] }[];
  };
  transactions: {
    kind: string;
    status: string;
    gateway: string | null;
    fees: { amount: Money; taxAmount: Money | null }[];
  }[];
}

export interface ShopifyRefund {
  id: string;
  createdAt: string;
  totalRefundedSet: MoneyBag;
  refundLineItems: {
    pageInfo: { hasNextPage: boolean };
    nodes: {
      quantity: number;
      restockType: string;
      subtotalSet: MoneyBag;
      totalTaxSet: MoneyBag;
      lineItem: { id: string };
    }[];
  };
}

/** Importerede omkostninger for ordren (ekskl. moms). null = ikke i importfilen. */
export interface ImportedCosts {
  shippingOre: Ore | null;
  packagingOre: Ore | null;
  pickPackOre: Ore | null;
}

export type Mapped =
  | { ok: false; reason: string }
  | {
      ok: true; order: Order; items: Record<string, LineItemInfo>; facts: OrderFacts;
      shopifyTax: Ore | null; computedTax: Ore;
    };

/** Det, kostprisreglen skal vide om varen, pr. linje-id. */
export interface LineItemInfo {
  title: string;
  sku: string | null;
  costUpdatedAt: string | null;
}

export const PAID_STATUSES = new Set(["PAID", "PARTIALLY_REFUNDED", "REFUNDED"]);
const RESTOCKED = new Set(["RETURN", "CANCEL"]);

class Unsupported extends Error {}

/** "375.5" → 37550. Kun DKK; ingen flydende tal. */
export function toOre(money: Money): Ore {
  if (money.currencyCode !== "DKK") {
    throw new Unsupported(`Appen regner kun i DKK. Beløbet er i ${money.currencyCode}.`);
  }
  const match = /^(\d+)(?:\.(\d{1,2})0*)?$/.exec(money.amount);
  if (!match) throw new Unsupported(`Uventet beløb fra Shopify: "${money.amount}".`);
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

const bag = (value: MoneyBag) => toOre(value.shopMoney);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

const dateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit",
});
export const copenhagenDate = (timestamp: string): string => dateFormat.format(new Date(timestamp));

const shopifyCost = (ore: Ore | null): Known => ({ ore, source: "Shopify" });
const importCost = (ore: Ore | null): Known => ({ ore, source: "Import (CSV)" });

const successful = (transactions: ShopifyOrder["transactions"]) =>
  transactions.filter((t) => t.status === "SUCCESS" && (t.kind === "SALE" || t.kind === "CAPTURE"));

const method = (gateway: string): PaymentMethod =>
  /mobilepay/i.test(gateway) ? "MobilePay" : /klarna/i.test(gateway) ? "Klarna"
    : gateway === "shopify_payments" ? "Kort" : "Andet";

/** Metoden til gebyrreglen. null, når den er ukendt, eller ordren er betalt på flere måder. */
export function paymentMethod(transactions: ShopifyOrder["transactions"]): PaymentMethod | null {
  const used = new Set(successful(transactions).map((t) => (t.gateway ? method(t.gateway) : null)));
  return used.size === 1 ? [...used][0]! : null;
}

const CARRIER_NAMES: [Carrier, RegExp][] = [["GLS", /\bgls\b/i], ["PostNord", /post ?nord/i], ["DAO", /\bdao\b/i]];

/** Fragtfirmaet ud fra fragtlinjens navn. null, når intet eller flere passer. */
export function carrierOf(titles: readonly string[]): Carrier | null {
  const found = CARRIER_NAMES.filter(([, pattern]) => titles.some((title) => pattern.test(title)));
  return found.length === 1 ? found[0]![0] : null;
}

/** Faktiske gebyrer findes kun for Shopify Payments. Ellers "Mangler" (eller et skøn fra reglerne). */
export function paymentFee(transactions: ShopifyOrder["transactions"]): Ore | null {
  const payments = successful(transactions);
  if (payments.length === 0) return null;
  if (payments.some((t) => t.gateway !== "shopify_payments" || t.fees.length === 0)) return null;
  if (payments.some((t) => t.fees.some((f) => f.amount.currencyCode !== "DKK"))) return null;
  return sum(payments.flatMap((t) => t.fees.map((f) => toOre(f.amount) + (f.taxAmount ? toOre(f.taxAmount) : 0))));
}

function refundItems(refund: ShopifyRefund, taxesIncluded: boolean): RefundItem[] {
  const total = bag(refund.totalRefundedSet);
  const items = refund.refundLineItems.nodes.map((item) => ({
    lineId: item.lineItem.id as string | null,
    amountGross: bag(item.subtotalSet) + (taxesIncluded ? 0 : bag(item.totalTaxSet)),
    restockedQuantity: RESTOCKED.has(item.restockType) ? item.quantity : 0,
    note: RESTOCKED.has(item.restockType) ? "Vare tilbage på lager" : "Vare ikke tilbage på lager",
  }));
  const listed = sum(items.map((i) => i.amountGross));
  // Det udbetalte beløb er afgørende. Er det mindre end varelinjerne, skaleres de ned.
  if (total < listed) {
    const scaled = allocate(total, items.map((i) => i.amountGross));
    return items.map((item, i) => ({ ...item, amountGross: scaled[i]! }));
  }
  if (total > listed) {
    items.push({ lineId: null, amountGross: total - listed, restockedQuantity: 0, note: "Øvrigt refunderet beløb (fx fragt eller kompensation)" });
  }
  return items;
}

function convert(source: ShopifyOrder, refunds: ShopifyRefund[], imported: ImportedCosts | null): Mapped {
  if (!PAID_STATUSES.has(source.displayFinancialStatus ?? "")) {
    throw new Unsupported(`Ordren er ikke betalt (status ${source.displayFinancialStatus ?? "ukendt"}), så der regnes ikke på den.`);
  }
  if (source.lineItems.pageInfo.hasNextPage || source.shippingLines.pageInfo.hasNextPage) {
    throw new Unsupported("Ordren har flere linjer, end denne version kan hente.");
  }
  if (refunds.length >= 10 || refunds.some((r) => r.refundLineItems.pageInfo.hasNextPage)) {
    throw new Unsupported("Ordren har flere refusioner, end denne version kan hente.");
  }
  const refunded = new Map<string, number>();
  for (const item of refunds.flatMap((r) => r.refundLineItems.nodes)) {
    refunded.set(item.lineItem.id, (refunded.get(item.lineItem.id) ?? 0) + item.quantity);
  }
  const { taxesIncluded } = source;
  const lines = source.lineItems.nodes.map((line) => {
    if (line.quantity - line.currentQuantity > (refunded.get(line.id) ?? 0)) {
      throw new Unsupported("Ordren er redigeret efter købet. Redigerede ordrer regnes ikke i denne version.");
    }
    const tax = taxesIncluded ? 0 : sum(line.taxLines.map((t) => bag(t.priceSet)));
    const cost = line.variant?.inventoryItem.unitCost;
    return {
      id: line.id,
      productId: line.product?.id ?? line.name,
      title: line.name,
      quantity: line.quantity,
      listGross: bag(line.originalTotalSet) + tax,
      discountGross: sum(line.discountAllocations.map((d) => bag(d.allocatedAmountSet))),
      unitCost: shopifyCost(cost && cost.currencyCode === "DKK" ? toOre(cost) : null),
    };
  });

  const shippingLines = source.shippingLines.nodes.filter((s) => !s.isRemoved);
  const shippingGross = sum(shippingLines.map((s) =>
    bag(s.discountedPriceSet) + (taxesIncluded ? 0 : sum(s.taxLines.map((t) => bag(t.priceSet))))));

  const order: Order = {
    id: source.id,
    number: Number(source.name.replace(/\D/g, "")),
    date: copenhagenDate(source.processedAt),
    source: "Shopify",
    lines,
    shippingCharge: shippingLines.length === 0 ? { status: "missing" }
      : shippingGross === 0 ? { status: "free" } : { status: "charged", gross: shippingGross },
    costs: {
      shipping: importCost(imported?.shippingOre ?? null),
      paymentFee: shopifyCost(paymentFee(source.transactions)),
      packaging: importCost(imported?.packagingOre ?? null),
      pickPack: importCost(imported?.pickPackOre ?? null),
    },
    refunds: refunds
      .filter((r) => bag(r.totalRefundedSet) > 0 || r.refundLineItems.nodes.some((i) => RESTOCKED.has(i.restockType)))
      .map((r) => ({ id: r.id, date: copenhagenDate(r.createdAt), items: refundItems(r, taxesIncluded) })),
  };
  mergeImport(emptyDataset(), { orders: [order] });

  const paid = saleRevenue(order).paidGross;
  const total = bag(source.totalPriceSet);
  if (paid !== total) {
    throw new Unsupported(
      `Varer, rabat og fragt giver ${formatKr(paid)}, men Shopifys ordretotal er ${formatKr(total)}. ` +
      "Ordren indeholder noget, denne version ikke regner med (fx drikkepenge eller told).");
  }
  return {
    ok: true,
    order,
    items: Object.fromEntries(source.lineItems.nodes.map((line) => [line.id, {
      title: line.title, sku: line.sku, costUpdatedAt: line.variant?.inventoryItem.updatedAt ?? null,
    }])),
    facts: { method: paymentMethod(source.transactions), carrier: carrierOf(shippingLines.map((s) => s.title)) },
    shopifyTax: source.totalTaxSet ? bag(source.totalTaxSet) : null,
    computedTax: vatOnSale(paid),
  };
}

export function mapOrder(source: ShopifyOrder, refunds: ShopifyRefund[], imported: ImportedCosts | null): Mapped {
  try {
    return convert(source, refunds, imported);
  } catch (error) {
    // Motorens validering og vores egne afvisninger vises som forklaring i stedet for forkerte tal.
    if (error instanceof Error) return { ok: false, reason: error.message };
    throw error;
  }
}
