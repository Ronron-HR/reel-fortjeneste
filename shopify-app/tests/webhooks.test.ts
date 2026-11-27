/**
 * Webhooks lokalt med egne signaturer og en rigtig database. Intet af dette er leveret af Shopify.
 * Kræver en migreret lokal database ("npm run setup").
 */
import { createHmac } from "node:crypto";
import { Prisma } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import db from "../app/db.server";
import { action as compliance } from "../app/routes/webhooks.compliance";
import { action as uninstalled } from "../app/routes/webhooks.app.uninstalled";

const secret = vi.hoisted(() => {
  process.env.SHOPIFY_API_KEY = "test-key";
  process.env.SHOPIFY_APP_URL = "https://app.example.test";
  return (process.env.SHOPIFY_API_SECRET = "test-secret");
});

const shop = `slet-${process.pid}.myshopify.com`;
const other = `behold-${process.pid}.myshopify.com`;

type Table = { count(args: object): Promise<number>; deleteMany(args: object): Promise<unknown> };
/** Alle tabeller i skemaet med feltet shop, så en ny tabel ikke kan glemmes. */
const shopTables = Prisma.dmmf.datamodel.models
  .filter((model) => model.fields.some((field) => field.name === "shop"))
  .map((model) => [model.name, (db as unknown as Record<string, Table>)[model.name[0]!.toLowerCase() + model.name.slice(1)]!] as const);

const counts = async (name: string) =>
  Object.fromEntries(await Promise.all(shopTables.map(async ([model, table]) => [model, await table.count({ where: { shop: name } })])));

async function seed(name: string) {
  await db.session.create({
    data: {
      id: `offline_${name}`, shop: name, state: "x", accessToken: "ikke-en-rigtig-nøgle",
      expires: new Date("2000-01-01T00:00:00Z"), refreshToken: "ikke-en-rigtig-nøgle",
    },
  });
  await db.shippingCost.create({ data: { shop: name, orderName: "1001", shippingOre: 4500 } });
  await db.adSpend.create({ data: { shop: name, date: "2026-11-03", channel: "meta", ore: 3000 } });
  await db.costSnapshot.create({ data: { shop: name, lineItemId: "1", unitCostOre: 9500 } });
  await db.productCost.create({ data: { shop: name, product: "t-shirt", fromDate: "2026-01-01", unitCostOre: 9500 } });
  await db.shop.create({ data: { shop: name } });
  await db.costRuleSet.create({ data: { shop: name, values: "{}" } });
}
const wipe = () => Promise.all(shopTables.map(([, table]) => table.deleteMany({ where: { shop: { in: [shop, other] } } })));

interface Delivery { topic: string; body: object; header?: string; hmac?: string | null; method?: string }

function request({ topic, body, header = shop, hmac, method = "POST" }: Delivery) {
  const raw = JSON.stringify(body);
  const signature = hmac === undefined ? createHmac("sha256", secret).update(raw).digest("base64") : hmac;
  return new Request("https://app.example.test/webhooks/compliance", {
    method,
    body: method === "POST" ? raw : undefined,
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Topic": topic,
      "X-Shopify-Shop-Domain": header,
      "X-Shopify-API-Version": "2026-10",
      "X-Shopify-Webhook-Id": "test-1",
      ...(signature === null ? {} : { "X-Shopify-Hmac-Sha256": signature }),
    },
  });
}

type Action = typeof compliance;
/** Statuskoden, uanset om handleren returnerer eller kaster svaret. */
async function status(action: Action, delivery: Delivery) {
  try {
    return (await action({ request: request(delivery) } as Parameters<Action>[0]) as Response).status;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }
}

const redact = { topic: "shop/redact", body: { shop_id: 954889, shop_domain: shop } };
const full = () => Object.fromEntries(shopTables.map(([model]) => [model, 1]));
const empty = () => Object.fromEntries(shopTables.map(([model]) => [model, 0]));

beforeEach(async () => {
  await wipe();
  await seed(shop);
  await seed(other);
});
afterAll(async () => {
  await wipe();
  await db.$disconnect();
});

describe("compliance-webhooks", () => {
  it("testen dækker alle tabeller med butiksdata", async () => {
    expect(shopTables.length).toBeGreaterThanOrEqual(7);
    expect(await counts(shop)).toEqual(full());
  });

  it.each([
    ["forkert signatur", { hmac: createHmac("sha256", "forkert").update("{}").digest("base64") }, 401],
    ["signatur til en anden krop", { hmac: createHmac("sha256", secret).update("{}").digest("base64") }, 401],
    ["ingen signatur", { hmac: null }, 400],
    ["GET", { method: "GET" }, 405],
  ])("afviser %s uden at slette noget", async (_name, change, expected) => {
    expect(await status(compliance, { ...redact, ...change })).toBe(expected);
    expect(await counts(shop)).toEqual(full());
  });

  it.each(["customers/data_request", "customers/redact"])("%s svarer 200 og rører ikke butikkens data", async (topic) => {
    const body = { shop_id: 954889, shop_domain: shop, orders_requested: [1], orders_to_redact: [1] };
    expect(await status(compliance, { topic, body })).toBe(200);
    expect(await counts(shop)).toEqual(full());
  });

  it("shop/redact sletter alt for butikken og intet for andre, også ved gentagelse", async () => {
    expect(await status(compliance, redact)).toBe(200);
    expect(await counts(shop)).toEqual(empty());
    expect(await counts(other)).toEqual(full());
    expect(await status(compliance, redact)).toBe(200);
  });

  it("butikken tages fra den signerede krop, ikke fra headeren", async () => {
    expect(await status(compliance, { ...redact, header: other })).toBe(200);
    expect(await counts(shop)).toEqual(empty());
    expect(await counts(other)).toEqual(full());
  });

  it("custom distribution: app/uninstalled sletter alt, og butikken tages fra den signerede krop", async () => {
    const body = { myshopify_domain: shop };
    expect(await status(uninstalled, { topic: "app/uninstalled", body, header: other })).toBe(200);
    expect(await counts(shop)).toEqual(empty());
    // Headeren alene kan højst fjerne adgangsnøgler, ikke andre data.
    expect(await counts(other)).toEqual({ ...full(), Session: 0, Shop: 0 });
  });

  it("App Store: app/uninstalled sletter sessioner uden netværk, også med udløbet token", async () => {
    vi.stubEnv("SHOPIFY_DISTRIBUTION", "appstore");
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("intet netværk"));
    expect(await status(uninstalled, { topic: "app/uninstalled", body: {} })).toBe(200);
    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
    expect(await counts(shop)).toEqual({ ...full(), Session: 0, Shop: 0 });
    expect(await status(uninstalled, { topic: "app/uninstalled", body: {}, hmac: "forkert" })).toBe(401);
    vi.unstubAllEnvs();
  });
});
