/**
 * Standard er custom distribution: ét installationslink til én butik, uden App Store. Sæt
 * SHOPIFY_DISTRIBUTION=appstore for en app, der udgives i App Store.
 */
export const isAppStore = (env: Record<string, string | undefined> = process.env): boolean =>
  env.SHOPIFY_DISTRIBUTION === "appstore";
