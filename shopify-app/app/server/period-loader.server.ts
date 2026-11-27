import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { errorMessage } from "./errors.server";
import { loadOverview } from "./shopify-orders.server";

/** Fælles loader for Overblik, Ordrer og Produkter. */
export const periodLoader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  try {
    return { overview: await loadOverview(admin, session.shop), error: null };
  } catch (error) {
    return { overview: null, error: errorMessage(error) };
  }
};
