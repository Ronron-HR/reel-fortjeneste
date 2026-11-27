import type { HeadersFunction } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { OverviewView } from "../components/period";
import { PeriodPage } from "../components/period-page";
import { periodLoader } from "../server/period-loader.server";

export const loader = periodLoader;

export default function Page() {
  return <PeriodPage heading="Reel fortjeneste" view={(overview) => <OverviewView overview={overview} />} />;
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
