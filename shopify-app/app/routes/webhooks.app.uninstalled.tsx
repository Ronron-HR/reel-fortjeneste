import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { isAppStore } from "../lib/distribution";
import { deleteShopData } from "../server/shop-data.server";
import { verifiedWebhook } from "../server/webhooks.server";

/**
 * Custom distribution: al butikkens data slettes straks, for det er ikke dokumenteret, at Shopify sender
 * shop/redact til custom apps. App Store: adgangsnøglerne slettes straks, resten ved shop/redact.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await verifiedWebhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // Sletning af alt kræver butikken fra den signerede krop; headeren er ikke dækket af HMAC.
  const signed = payload.myshopify_domain;
  if (!isAppStore() && typeof signed === "string" && signed !== "") await deleteShopData(signed);

  // Webhooks kan komme flere gange; deleteMany tåler det.
  await db.session.deleteMany({ where: { shop } });
  // En ny installation starter forfra: ordrer fra mellemtiden må ikke få "faktisk" kostpris.
  await db.shop.deleteMany({ where: { shop } });

  return new Response();
};
