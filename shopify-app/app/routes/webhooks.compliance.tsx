/** Shopifys obligatoriske compliance-webhooks. Appen gemmer ingen kundeoplysninger. */
import type { ActionFunctionArgs } from "react-router";
import { deleteShopData } from "../server/shop-data.server";
import { verifiedWebhook } from "../server/webhooks.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, payload } = await verifiedWebhook(request);
  console.log(`Received ${topic} webhook`);
  // customers/data_request og customers/redact: der er intet kundedata at udlevere eller slette.
  if (topic === "SHOP_REDACT") {
    // Butikken læses fra den signerede krop; headeren er ikke dækket af HMAC.
    const shop = payload.shop_domain;
    if (typeof shop !== "string" || shop === "") return new Response(undefined, { status: 400 });
    await deleteShopData(shop);
  }
  return new Response();
};
