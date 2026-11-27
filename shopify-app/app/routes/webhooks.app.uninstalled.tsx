import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { verifiedWebhook } from "../server/webhooks.server";

/** Adgangsnøglerne slettes straks. Resten slettes ved shop/redact (webhooks.compliance.tsx). */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await verifiedWebhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // Webhooks kan komme flere gange; deleteMany tåler det.
  await db.session.deleteMany({ where: { shop } });
  // En ny installation starter forfra: ordrer fra mellemtiden må ikke få "faktisk" kostpris.
  await db.shop.deleteMany({ where: { shop } });

  return new Response();
};
