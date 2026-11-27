/** Serverbaseret adapter til Shopify. Access token bliver på serveren; klienten får kun færdige tal. */
import { computeOrder, type OrderResult, type Ore } from "@reel/engine";
import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { normalizeOrderName } from "../lib/csv";
import { adShare, mapOrder, type DayOrder, type ShopifyOrder, type ShopifyRefund } from "../lib/map-order";
import { DAY_ORDERS_QUERY, ORDER_LIST_QUERY, ORDER_QUERY, REFUNDS_QUERY } from "../lib/shopify-queries";
import { adsOn, shippingFor, withCosts } from "./imports.server";

type Admin = AdminApiContext;

export interface OrderListItem extends DayOrder {
  name: string;
}

async function query<T>(admin: Admin, document: string, variables?: Record<string, unknown>): Promise<T> {
  const response = await admin.graphql(document, { variables });
  const body = (await response.json()) as { data?: T };
  if (!body.data) throw new Error("Shopify svarede uden data.");
  return body.data;
}

export async function listOrders(admin: Admin): Promise<OrderListItem[]> {
  return (await query<{ orders: { nodes: OrderListItem[] } }>(admin, ORDER_LIST_QUERY)).orders.nodes;
}

/** Alle ordrer omkring datoen; adShare vælger dem, der ligger på dagen i dansk tid. */
async function ordersAround(admin: Admin, date: string): Promise<DayOrder[]> {
  const shift = (days: number) => {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + days);
    return day.toISOString();
  };
  const search = `processed_at:>='${shift(-1)}' processed_at:<'${shift(2)}'`;
  const orders: DayOrder[] = [];
  let after: string | null = null;
  for (let page = 0; page < 20; page++) {
    const data: { orders: { nodes: DayOrder[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
      await query(admin, DAY_ORDERS_QUERY, { query: search, after });
    orders.push(...data.orders.nodes);
    if (!data.orders.pageInfo.hasNextPage) return orders;
    after = data.orders.pageInfo.endCursor;
  }
  throw new Error("Der er for mange ordrer på dagen til at fordele annonceudgiften.");
}

export type Settlement =
  | { found: false }
  | { found: true; name: string; ok: false; reason: string }
  | {
      found: true; name: string; ok: true; test: boolean; result: OrderResult;
      /** null = ingen annoncedata importeret for dagen. */
      adsDay: Ore | null;
      shopifyTax: Ore | null; computedTax: Ore;
    };

export async function loadSettlement(admin: Admin, shop: string, legacyId: string): Promise<Settlement> {
  const id = `gid://shopify/Order/${legacyId}`;
  const { order: source } = await query<{ order: ShopifyOrder | null }>(admin, ORDER_QUERY, { id });
  if (!source) return { found: false };
  const refunds = (await query<{ order: { refunds: ShopifyRefund[] } }>(admin, REFUNDS_QUERY, { id })).order.refunds;
  const imported = await shippingFor(shop, normalizeOrderName(source.name));
  const mapped = mapOrder(source, refunds, imported);
  if (!mapped.ok) return { found: true, name: source.name, ok: false, reason: mapped.reason };

  const order = await withCosts(shop, mapped.order, mapped.items, source.processedAt);
  const adsDay = await adsOn(shop, order.date);
  const share = adsDay === null || adsDay === 0
    ? 0
    : adShare(adsDay, order.date, order.id, source.test, await ordersAround(admin, order.date));
  return {
    found: true, name: source.name, ok: true, test: source.test,
    result: computeOrder(order, share), adsDay,
    shopifyTax: mapped.shopifyTax, computedTax: mapped.computedTax,
  };
}
