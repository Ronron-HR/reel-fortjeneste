import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { SettlementView } from "../components/settlement";
import { errorMessage } from "../server/errors.server";
import { loadSettlement } from "../server/shopify-orders.server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  if (!/^\d{1,20}$/.test(params.id ?? "")) return { settlement: { found: false as const }, error: null };
  try {
    return { settlement: await loadSettlement(admin, session.shop, params.id!), error: null };
  } catch (error) {
    return { settlement: null, error: errorMessage(error) };
  }
};

export default function OrderSettlement() {
  const { settlement, error } = useLoaderData<typeof loader>();
  const heading = settlement?.found ? `Ordre ${settlement.name}` : "Ordre";

  return (
    <s-page heading={heading}>
      <s-link slot="breadcrumb-actions" href="/app/orders">Ordrer</s-link>
      {error && (
        <s-banner tone="critical" heading="Ordren kunne ikke hentes">
          <s-paragraph>{error}</s-paragraph>
        </s-banner>
      )}
      {settlement && !settlement.found && (
        <s-section heading="Ordren findes ikke">
          <s-paragraph>Den kan være ældre end 60 dage. Vælg en ordre fra listen.</s-paragraph>
        </s-section>
      )}
      {settlement?.found && !settlement.ok && (
        <s-banner tone="warning" heading="Der regnes ikke på denne ordre">
          <s-paragraph>{settlement.reason}</s-paragraph>
        </s-banner>
      )}
      {settlement?.found && settlement.ok && (
        <>
          {settlement.test && <s-badge>Testordre</s-badge>}
          <SettlementView {...settlement} />
        </>
      )}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
