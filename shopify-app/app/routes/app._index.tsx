import { formatKr } from "@reel/engine";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useRevalidator } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { copenhagenDate, toOre } from "../lib/map-order";
import { listOrders } from "../server/shopify-orders.server";
import { errorMessage } from "../server/errors.server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  try {
    const orders = (await listOrders(admin)).map((order) => ({
      id: order.id.split("/").pop()!,
      name: order.name,
      date: copenhagenDate(order.processedAt),
      status: order.displayFinancialStatus ?? "Ukendt",
      test: order.test,
      total: order.totalPriceSet.shopMoney.currencyCode === "DKK"
        ? formatKr(toOre(order.totalPriceSet.shopMoney))
        : `${order.totalPriceSet.shopMoney.amount} ${order.totalPriceSet.shopMoney.currencyCode}`,
    }));
    return { orders, error: null };
  } catch (error) {
    return { orders: [], error: errorMessage(error) };
  }
};

export default function Orders() {
  const { orders, error } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();

  return (
    <s-page heading="Reel fortjeneste">
      <s-button
        slot="primary-action"
        variant="primary"
        onClick={() => revalidator.revalidate()}
        {...(revalidator.state === "loading" ? { loading: true } : {})}
      >
        Hent ordrer
      </s-button>
      {error ? (
        <s-banner tone="critical" heading="Ordrer kunne ikke hentes">
          <s-paragraph>{error}</s-paragraph>
        </s-banner>
      ) : orders.length === 0 ? (
        <s-section heading="Ingen ordrer endnu">
          <s-paragraph>
            Opret en testordre i Shopify Admin, og tryk &quot;Hent ordrer&quot;. Appen kan se ordrer fra de seneste 60 dage.
          </s-paragraph>
        </s-section>
      ) : (
        <s-section heading="Vælg en ordre" padding="none">
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">Ordre</s-table-header>
              <s-table-header>Dato</s-table-header>
              <s-table-header listSlot="secondary">Status</s-table-header>
              <s-table-header format="currency">Kunden betalte</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {orders.map((order) => (
                <s-table-row key={order.id}>
                  <s-table-cell>
                    <s-link href={`/app/orders/${order.id}`}>{order.name}</s-link>{" "}
                    {order.test && <s-badge>Testordre</s-badge>}
                  </s-table-cell>
                  <s-table-cell>{order.date}</s-table-cell>
                  <s-table-cell>{order.status}</s-table-cell>
                  <s-table-cell>{order.total}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        </s-section>
      )}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
