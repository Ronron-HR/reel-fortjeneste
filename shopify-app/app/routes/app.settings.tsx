import { RULE_FIELDS, rulesFromValues, rulesToValues } from "@reel/engine";
import { useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { rulesFor, saveRules } from "../server/rules.server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  return { values: rulesToValues(await rulesFor(session.shop)) };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const parsed = rulesFromValues(Object.fromEntries(RULE_FIELDS.map((f) => [f.key, String(form.get(f.key) ?? "")])));
  if (!parsed.ok) return { errors: parsed.errors, saved: false };
  await saveRules(session.shop, parsed.rules);
  return { errors: [], saved: true };
};

export default function Settings() {
  const [values, setValues] = useState(useLoaderData<typeof loader>().values);
  const fetcher = useFetcher<typeof action>();
  const groups = [...new Set(RULE_FIELDS.map((f) => f.group))];

  return (
    <s-page heading="Indstillinger">
      <s-button
        slot="primary-action"
        variant="primary"
        onClick={() => fetcher.submit(values, { method: "POST" })}
        {...(fetcher.state !== "idle" ? { loading: true } : {})}
      >
        Gem regler
      </s-button>
      {fetcher.data?.saved && <s-banner tone="success" heading="Reglerne er gemt" />}
      {fetcher.data && fetcher.data.errors.length > 0 && (
        <s-banner tone="critical" heading="Reglerne er ikke gemt">
          <s-unordered-list>
            {fetcher.data.errors.map((error) => <s-list-item key={error}>{error}</s-list-item>)}
          </s-unordered-list>
        </s-banner>
      )}
      <s-section heading="Omkostningsregler">
        <s-paragraph>
          For hvert beløb bruges den faktiske værdi (Shopify eller import). Findes den ikke, bruges reglen og
          mærkes &quot;Skøn&quot;. Uden regel står der &quot;Mangler&quot;, og salget regnes ikke som fortjeneste.
          Alle beløb ekskl. moms. Et tomt felt betyder ingen regel.
        </s-paragraph>
      </s-section>
      {groups.map((group) => (
        <s-section key={group} heading={group}>
          <s-grid gridTemplateColumns="repeat(auto-fit, minmax(220px, 1fr))" gap="base">
            {RULE_FIELDS.filter((f) => f.group === group).map((field) => (
              <s-text-field
                key={field.key}
                name={field.key}
                label={field.label}
                suffix={field.unit}
                value={values[field.key] ?? ""}
                onInput={(event) => {
                  const { value } = event.currentTarget as unknown as { value: string };
                  setValues((current) => ({ ...current, [field.key]: value }));
                }}
              />
            ))}
          </s-grid>
        </s-section>
      ))}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
