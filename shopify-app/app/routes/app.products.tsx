import type { HeadersFunction } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { ProductsView } from "../components/period";
import { PeriodPage } from "../components/period-page";
import { periodLoader } from "../server/period-loader.server";

export const loader = periodLoader;

export default function Page() {
  return <PeriodPage heading="Produkter" view={(overview) => <ProductsView overview={overview} />} />;
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
