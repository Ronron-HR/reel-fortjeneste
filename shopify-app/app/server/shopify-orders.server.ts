/** Serverbaseret adapter til Shopify. Access token bliver på serveren; klienten får kun færdige tal. */
import {
  applyToOrder, buildReport, computeDataset, emptyDataset, fixedFromRules, mergeImport,
  type Dataset, type IsoDate, type Order, type OrderResult, type Ore, type PeriodReport, type Range,
} from "@reel/engine";
import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { normalizeOrderName } from "../lib/csv";
import { copenhagenDate, mapOrder, type Mapped, type ShopifyOrder, type ShopifyRefund } from "../lib/map-order";
import { ORDER_QUERY, PERIOD_ORDERS_QUERY, REFUNDS_QUERY } from "../lib/shopify-queries";
import { adsOn, withCosts } from "./imports.server";
import { rulesFor } from "./rules.server";

type Admin = AdminApiContext;

/** Så mange sider á 5 ordrer hentes højst. Er der flere, forkortes perioden. */
export const MAX_PAGES = 100;
/** Appens oversigt dækker det, read_orders giver adgang til. */
export const PERIOD_DAYS = 60;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function query<T>(admin: Admin, document: string, variables?: Record<string, unknown>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await admin.graphql(document, { variables, tries: 3 });
      const body = (await response.json()) as { data?: T };
      if (!body.data) throw new Error("Shopify svarede uden data.");
      return body.data;
    } catch (error) {
      // Over Shopifys kvote pr. sekund: vent og prøv igen.
      if (attempt >= 6 || !(error instanceof Error) || !/throttled/i.test(error.message)) throw error;
      await pause(attempt * 1000);
    }
  }
}

type ListedOrder = ShopifyOrder & { refunds: { id: string }[] };
/** Samme grænse som i periodeforespørgslen. */
const LISTED_TRANSACTIONS = 10;

const shiftDays = (date: IsoDate, days: number): IsoDate => {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

export const lastDays = (now = new Date(), days = PERIOD_DAYS): Range => {
  const to = copenhagenDate(now.toISOString());
  return { from: shiftDays(to, 1 - days), to };
};

async function listOrders(admin: Admin, range: Range) {
  // En dags margen på hver side; datoen afgøres i dansk tid bagefter.
  const search = `processed_at:>='${shiftDays(range.from, -1)}T00:00:00Z' processed_at:<'${shiftDays(range.to, 2)}T00:00:00Z'`;
  const orders: ListedOrder[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data: { orders: { nodes: ListedOrder[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
      await query(admin, PERIOD_ORDERS_QUERY, { query: search, after });
    orders.push(...data.orders.nodes);
    if (!data.orders.pageInfo.hasNextPage) return { orders, cut: null };
    after = data.orders.pageInfo.endCursor;
  }
  // Nyeste først: den ældste hentede dag er måske ikke komplet.
  return { orders, cut: copenhagenDate(orders.at(-1)!.processedAt) };
}

/** Hele ordren, når listen ikke har plads til alle linjer, betalinger eller refusioner. */
async function complete(admin: Admin, listed: ListedOrder): Promise<{ source: ShopifyOrder; refunds: ShopifyRefund[] }> {
  const { id } = listed;
  const truncated = listed.lineItems.pageInfo.hasNextPage || listed.shippingLines.pageInfo.hasNextPage
    || listed.transactions.length >= LISTED_TRANSACTIONS;
  const source = truncated ? (await query<{ order: ShopifyOrder }>(admin, ORDER_QUERY, { id })).order : listed;
  const refunds = listed.refunds.length === 0 ? []
    : (await query<{ order: { refunds: ShopifyRefund[] } }>(admin, REFUNDS_QUERY, { id })).order.refunds;
  return { source, refunds };
}

export interface Excluded {
  id: string;
  name: string;
  date: IsoDate;
  reason: string;
}

export interface Period {
  range: Range;
  data: Dataset;
  /** Ordrer, der ikke kan regnes rigtigt, og derfor ikke er med. */
  excluded: Excluded[];
  /** Ordrenavn i Shopify, pr. ordre-id. */
  names: Record<string, string>;
  /** Moms registreret i Shopify og beregnet af appen, pr. ordre-id. */
  tax: Record<string, { shopify: Ore | null; computed: Ore }>;
  testOnly: boolean;
  hiddenTests: number;
  /** Sat, når der var flere ordrer, end oversigten henter. */
  shortened: boolean;
}

/**
 * Perioden som motorens datasæt: Shopify-ordrer, importerede omkostninger, kostprisregler og skøn.
 * Rigtige ordrer og testordrer blandes ikke. `test` vælger slagsen; ellers vinder de rigtige.
 */
export async function loadPeriod(admin: Admin, shop: string, wanted: Range, test?: boolean): Promise<Period> {
  const listed = await listOrders(admin, wanted);
  const range = listed.cut && listed.cut >= wanted.from ? { from: shiftDays(listed.cut, 1), to: wanted.to } : wanted;
  const inside = listed.orders.filter((o) => {
    const date = copenhagenDate(o.processedAt);
    return date >= range.from && date <= range.to;
  });
  const testOnly = test ?? !inside.some((o) => !o.test);
  const chosen = inside.filter((o) => o.test === testOnly);

  const [rules, shipping, ads] = await Promise.all([
    rulesFor(shop),
    db.shippingCost.findMany({ where: { shop } }),
    db.adSpend.findMany({ where: { shop, date: { gte: range.from, lte: range.to } } }),
  ]);
  const imported = new Map(shipping.map((row) => [row.orderName, row]));

  const orders: Order[] = [];
  const excluded: Excluded[] = [];
  const names: Period["names"] = {};
  const tax: Period["tax"] = {};
  for (const item of chosen) {
    const { source, refunds } = await complete(admin, item);
    const mapped: Mapped = mapOrder(source, refunds, imported.get(normalizeOrderName(source.name)) ?? null);
    if (!mapped.ok) {
      excluded.push({ id: source.id, name: source.name, date: copenhagenDate(source.processedAt), reason: mapped.reason });
      continue;
    }
    const costed = await withCosts(shop, mapped.order, mapped.items, source.processedAt);
    orders.push(applyToOrder(costed, rules, mapped.facts));
    names[source.id] = source.name;
    tax[source.id] = { shopify: mapped.shopifyTax, computed: mapped.computedTax };
  }

  const data = mergeImport(emptyDataset(), {
    orders,
    adSpend: ads.map(({ date, channel, ore }) => ({ date, channel, ore, source: "Import (CSV)" as const })),
    fixedCosts: fixedFromRules(rules, range),
  });
  return {
    range, data, excluded, names, tax, testOnly: testOnly && chosen.length > 0,
    hiddenTests: inside.length - chosen.length, shortened: range.from !== wanted.from,
  };
}

export interface Overview {
  period: Omit<Period, "data">;
  report: PeriodReport;
  days: number;
  /** Dage i perioden uden importerede annoncedata. Det er ikke det samme som 0 kr. */
  daysWithoutAds: number;
}

export async function loadOverview(admin: Admin, shop: string, wanted = lastDays()): Promise<Overview> {
  const { data, ...period } = await loadPeriod(admin, shop, wanted);
  const report = buildReport(computeDataset(data), period.range, data);
  const days = Math.round((Date.parse(period.range.to) - Date.parse(period.range.from)) / 86_400_000) + 1;
  return { period, report, days, daysWithoutAds: days - new Set(data.adSpend.map((a) => a.date)).size };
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

/** Én ordre, beregnet sammen med dagens øvrige ordrer, så annonceandelen er den samme som i oversigten. */
export async function loadSettlement(admin: Admin, shop: string, legacyId: string): Promise<Settlement> {
  const id = `gid://shopify/Order/${legacyId}`;
  const { order: source } = await query<{ order: ShopifyOrder | null }>(admin, ORDER_QUERY, { id });
  if (!source) return { found: false };
  const date = copenhagenDate(source.processedAt);
  const period = await loadPeriod(admin, shop, { from: date, to: date }, source.test);
  const result = computeDataset(period.data).orders.find((o) => o.order.id === id);
  if (!result) {
    const reason = period.excluded.find((o) => o.id === id)?.reason ?? "Ordren er ikke blandt dagens hentede ordrer.";
    return { found: true, name: source.name, ok: false, reason };
  }
  return {
    found: true, name: source.name, ok: true, test: source.test, result,
    adsDay: await adsOn(shop, date),
    shopifyTax: period.tax[id]!.shopify, computedTax: period.tax[id]!.computed,
  };
}
