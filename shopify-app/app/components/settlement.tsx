/** Afregningen i Polaris: post, beløb og kilde. Regner ikke selv; viser motorens resultat. */
import {
  formatKr, formatTenths, isEstimate, marginTenths, sumTotals,
  type CostKey, type Known, type Ore, type OrderResult,
} from "@reel/engine";
import type { ReactNode } from "react";

const COSTS: Record<CostKey, string> = {
  shipping: "Butikkens fragtomkostning", paymentFee: "Betalingsgebyr", packaging: "Emballage", pickPack: "Pluk/pak",
};
const MISSING: Record<string, string> = {
  unitCost: "kostpris", shippingCharge: "fragtdata fra ordren", shipping: "butiksfragt", paymentFee: "betalingsgebyr",
  packaging: "emballage", pickPack: "pluk/pak",
};

const amount = (ore: Ore) => formatKr(ore);
const minus = (ore: Ore) => formatKr(0 - ore);
const result = (ore: Ore) => `${formatKr(ore)}${ore < 0 ? " · tab" : ""}`;
const missing = <s-badge tone="warning">Mangler</s-badge>;
const estimated = <s-badge tone="info">Skøn</s-badge>;
const knownRow = (value: Known, ore: (v: Ore) => string): [ReactNode, string] =>
  value.ore === null ? [missing, "Mangler"]
    : [isEstimate(value) ? <>{ore(value.ore)} {estimated}</> : ore(value.ore), value.source];

interface Row {
  label: string;
  value: ReactNode;
  source: string;
  strong?: boolean;
}

function Table({ rows }: { rows: Row[] }) {
  return (
    <s-table>
      <s-table-header-row>
        <s-table-header listSlot="primary">Post</s-table-header>
        <s-table-header format="currency">Beløb</s-table-header>
        <s-table-header listSlot="secondary">Kilde</s-table-header>
      </s-table-header-row>
      <s-table-body>
        {rows.map((row) => (
          <s-table-row key={row.label}>
            <s-table-cell>{row.strong ? <s-text type="strong">{row.label}</s-text> : row.label}</s-table-cell>
            <s-table-cell>{row.strong ? <s-text type="strong">{row.value}</s-text> : row.value}</s-table-cell>
            <s-table-cell><s-text color="subdued">{row.source}</s-text></s-table-cell>
          </s-table-row>
        ))}
      </s-table-body>
    </s-table>
  );
}

export function SettlementView(props: {
  result: OrderResult; adsDay: Ore | null; shopifyTax: Ore | null; computedTax: Ore;
}) {
  const { order, events, missing: gaps } = props.result;
  const sale = events[0]!;
  const totals = sumTotals(events.map((e) => e.totals));
  const refundNet = events.slice(1).reduce((a, e) => a - e.totals.net, 0);
  const returned = events.slice(1).reduce((a, e) => a - e.totals.cogs, 0);
  const noAds = props.adsDay === null;
  const charge = order.shippingCharge;

  const fromShopify: Row[] = [
    ...order.lines.flatMap((line, i) => [
      { label: `${i + 1}. ${line.title} × ${line.quantity}, før rabat`, value: amount(line.listGross), source: "Shopify" },
      ...(line.discountGross > 0 ? [{ label: `${i + 1}. Rabat`, value: minus(line.discountGross), source: "Shopify" }] : []),
    ]),
    {
      label: "Kundebetalt fragt",
      value: charge.status === "charged" ? amount(charge.gross) : charge.status === "free" ? `${amount(0)} (bekræftet gratis)` : missing,
      source: charge.status === "missing" ? "Mangler" : "Shopify",
    },
    { label: "Kunden betalte", value: amount(sale.totals.paidGross), source: "Shopify, inkl. moms efter rabat", strong: true },
    { label: "Moms (25 %)", value: minus(sale.totals.vat), source: "Beregnet" },
    ...(refundNet > 0 ? [{ label: "Refunderet ekskl. moms", value: minus(refundNet), source: "Shopify" }] : []),
    { label: "Nettoomsætning", value: amount(totals.net), source: "Beregnet", strong: true },
  ];

  const costs: Row[] = [
    ...(totals.heldOut > 0 ? [{ label: "Salg med manglende omkostning, ikke regnet med", value: minus(totals.heldOut), source: "Beregnet" }] : []),
    ...order.lines.map((line, i) => {
      const [value, source] = knownRow(line.unitCost, (ore) => minus(ore * line.quantity));
      const shown = { Shopify: "Faktisk: Shopify", "Import (CSV)": "Faktisk: import" }[source as "Shopify"] ?? source;
      return { label: `${i + 1}. Kostpris, ${line.title}`, value, source: shown };
    }),
    ...(returned > 0 ? [{ label: "Kostpris tilbageført (retur på lager)", value: amount(returned), source: "Beregnet" }] : []),
    ...(Object.keys(COSTS) as CostKey[]).map((key) => {
      const [value, source] = knownRow(order.costs[key], minus);
      return { label: COSTS[key], value, source: source === "Import (CSV)" ? "Kilde: import" : source };
    }),
    { label: "Bidrag før annoncer", value: result(totals.before), source: "Beregnet", strong: true },
    {
      label: "Annonceudgift, fordelt", value: noAds ? missing : minus(totals.ads),
      source: noAds ? "Mangler" : `Kilde: import. Dagens udgift ${amount(props.adsDay!)}`,
    },
    {
      label: "Tilbage efter annoncer",
      value: noAds ? "Ikke beregnet: annoncedata mangler" : result(totals.after),
      source: noAds ? "Mangler" : `Beregnet. Margin ${formatTenths(marginTenths(totals.after, totals.net))}`,
      strong: true,
    },
  ];

  return (
    <>
      {(gaps.length > 0 || noAds) && (
        <s-banner tone="warning" heading="Ufuldstændigt">
          <s-paragraph>
            Mangler: {[...gaps.map((g) => MISSING[g]), ...(noAds ? ["annoncedata for dagen"] : [])].join(", ")}.
            Salg med manglende omkostninger er ikke regnet med som fortjeneste.
          </s-paragraph>
        </s-banner>
      )}
      {props.shopifyTax !== props.computedTax && (
        <s-banner tone="info" heading="Moms afviger">
          <s-paragraph>
            Shopify har registreret {props.shopifyTax === null ? "ingen moms" : amount(props.shopifyTax)}.
            Appen regner med 25 % dansk moms, {amount(props.computedTax)}.
          </s-paragraph>
        </s-banner>
      )}
      <s-section heading="Fra ordren" padding="none"><Table rows={fromShopify} /></s-section>
      <s-section heading="Omkostninger og resultat" padding="none"><Table rows={costs} /></s-section>
      {order.refunds.length > 0 && (
        <s-section heading="Refusioner">
          <s-unordered-list>
            {events.slice(1).map((event) => (
              <s-list-item key={event.refund!.id}>
                {event.date}: {amount(event.totals.refundGross)} inkl. moms. Ændring i bidrag {result(event.totals.after)}.{" "}
                {event.refund!.items.map((item) => item.note).join(". ")}.
              </s-list-item>
            ))}
          </s-unordered-list>
        </s-section>
      )}
      {order.lines.length > 1 && (
        <s-section heading="Fordeling på varer (salget)" padding="none">
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">Vare</s-table-header>
              <s-table-header format="currency">Fragtindtægt</s-table-header>
              <s-table-header format="currency">Omk.-pulje</s-table-header>
              <s-table-header format="currency">Annoncer</s-table-header>
              <s-table-header format="currency">Netto</s-table-header>
              <s-table-header format="currency">Efter annoncer</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {sale.lines.map((line) => (
                <s-table-row key={line.lineId}>
                  <s-table-cell>{line.title}</s-table-cell>
                  <s-table-cell>{amount(line.shippingIncome)}</s-table-cell>
                  <s-table-cell>{amount(line.pool)}</s-table-cell>
                  <s-table-cell>{noAds ? "Mangler" : amount(line.ads)}</s-table-cell>
                  <s-table-cell>{amount(line.net)}</s-table-cell>
                  <s-table-cell>{noAds ? "Mangler" : result(line.after)}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
          <s-box padding="base">
            <s-text color="subdued">Fælles beløb fordeles hver for sig efter varens salg ekskl. moms; overskydende øre går til største brøkdel.</s-text>
          </s-box>
        </s-section>
      )}
    </>
  );
}
