import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { parseCsv } from "../lib/csv";
import { importCounts, saveAds, saveShipping } from "../server/imports.server";
import { authenticate } from "../shopify.server";

const MAX_BYTES = 1_000_000;

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  return importCounts(session.shop);
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const text = String((await request.formData()).get("csv") ?? "");
  if (text.length > MAX_BYTES) return { errors: ["Filen er større end 1 MB."], message: null };
  const parsed = parseCsv(text);
  if (!parsed.ok) return { errors: parsed.errors, message: null };
  if (parsed.kind === "shipping") await saveShipping(session.shop, parsed.rows);
  else await saveAds(session.shop, parsed.rows);
  const what = parsed.kind === "shipping" ? "ordrer med fragtomkostninger" : "annonceposter";
  return { errors: [], message: `${parsed.rows.length} ${what} importeret.` };
};

export default function Import() {
  const counts = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();

  const upload = async (files: ArrayLike<File> | undefined) => {
    const file = files?.[0];
    if (!file) return;
    // Filen læses i browseren; serveren validerer indholdet.
    const csv = file.size > MAX_BYTES ? "x".repeat(MAX_BYTES + 1) : await file.text();
    fetcher.submit({ csv }, { method: "POST" });
  };

  return (
    <s-page heading="Import af omkostninger">
      {fetcher.data?.message && <s-banner tone="success" heading={fetcher.data.message} />}
      {fetcher.data && fetcher.data.errors.length > 0 && (
        <s-banner tone="critical" heading="Intet blev importeret">
          <s-unordered-list>
            {fetcher.data.errors.map((error) => <s-list-item key={error}>{error}</s-list-item>)}
          </s-unordered-list>
        </s-banner>
      )}
      <s-section heading="Upload CSV">
        <s-paragraph>
          To filtyper, begge ekskl. moms og med semikolon: butiksfragt (ordre;fragt;emballage;pluk_pak) og
          annonceudgifter (dato;kilde;beloeb). Samme ordre eller samme dag og kilde tæller kun én gang.
        </s-paragraph>
        <s-drop-zone
          label="Vælg en CSV-fil"
          accept=".csv,text/csv"
          onChange={(event) => void upload((event.currentTarget as unknown as { files: File[] }).files)}
        />
        {fetcher.state !== "idle" && <s-spinner accessibilityLabel="Importerer" size="base" />}
      </s-section>
      <s-section heading="Importeret indtil nu">
        {counts.shipping + counts.ads === 0 ? (
          <s-paragraph>Intet endnu. Indtil da vises fragtomkostning, emballage, pluk/pak og annoncer som &quot;Mangler&quot;.</s-paragraph>
        ) : (
          <s-paragraph>{counts.shipping} ordrer med omkostninger og {counts.ads} annonceposter.</s-paragraph>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
