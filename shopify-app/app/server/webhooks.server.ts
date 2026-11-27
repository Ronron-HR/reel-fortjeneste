/**
 * HMAC-tjek med Shopifys bibliotek uden at indlæse en session. authenticate.webhook forsøger først at
 * forny et udløbet token, og det kan fejle efter en afinstallation, så der aldrig bliver slettet noget.
 */
import "@shopify/shopify-api/adapters/web-api";
import { ApiVersion, shopifyApi, WebhookValidationErrorReason } from "@shopify/shopify-api";

export async function verifiedWebhook(request: Request) {
  if (request.method !== "POST") throw new Response(undefined, { status: 405 });
  const rawBody = await request.text();
  const api = shopifyApi({
    apiKey: process.env.SHOPIFY_API_KEY || "",
    apiSecretKey: process.env.SHOPIFY_API_SECRET || "",
    hostName: new URL(process.env.SHOPIFY_APP_URL || "http://localhost").host,
    apiVersion: ApiVersion.October26,
    isEmbeddedApp: true,
  });
  const check = await api.webhooks.validate({ rawBody, rawRequest: request });
  if (!check.valid) {
    throw new Response(undefined, { status: check.reason === WebhookValidationErrorReason.InvalidHmac ? 401 : 400 });
  }
  return { shop: check.domain, topic: check.topic, payload: JSON.parse(rawBody) as Record<string, unknown> };
}
