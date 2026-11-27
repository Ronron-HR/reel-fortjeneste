/** Fælles side for de tre periodevisninger: hentning, fejl og knappen "Hent ordrer". */
import { useLoaderData, useRevalidator } from "react-router";
import type { ReactNode } from "react";
import type { periodLoader } from "../server/period-loader.server";
import type { Overview } from "../server/shopify-orders.server";

export function PeriodPage({ heading, view }: { heading: string; view: (overview: Overview) => ReactNode }) {
  const { overview, error } = useLoaderData<typeof periodLoader>();
  const revalidator = useRevalidator();
  return (
    <s-page heading={heading}>
      <s-button
        slot="primary-action"
        variant="primary"
        onClick={() => revalidator.revalidate()}
        {...(revalidator.state === "loading" ? { loading: true } : {})}
      >
        Hent ordrer
      </s-button>
      {error && (
        <s-banner tone="critical" heading="Ordrer kunne ikke hentes">
          <s-paragraph>{error}</s-paragraph>
        </s-banner>
      )}
      {overview && view(overview)}
    </s-page>
  );
}
