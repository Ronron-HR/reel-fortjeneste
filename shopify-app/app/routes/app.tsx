import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Outlet, useLoaderData, useNavigation, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";

import { installedAt } from "../server/imports.server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  await installedAt(session.shop);

  // eslint-disable-next-line no-undef
  return { apiKey: process.env.SHOPIFY_API_KEY || "" };
};

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();
  const loading = useNavigation().state === "loading";

  return (
    <AppProvider apiKey={apiKey}>
      <s-app-nav>
        <s-link href="/app">Overblik</s-link>
        <s-link href="/app/orders">Ordrer</s-link>
        <s-link href="/app/products">Produkter</s-link>
        <s-link href="/app/import">Import af omkostninger</s-link>
        <s-link href="/app/settings">Indstillinger</s-link>
      </s-app-nav>
      {loading && (
        <s-box padding="base">
          <s-spinner accessibilityLabel="Henter" size="base" />
        </s-box>
      )}
      <Outlet />
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
