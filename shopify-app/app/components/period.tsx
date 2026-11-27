/** Overblik, ordrer og produkter i Polaris. Regner ikke selv; viser motorens rapport. */
import {
  adEfficiency, formatKr, formatTenths, isEstimate, marginTenths,
  type Ore, type PeriodOrder,
} from "@reel/engine";
import type { Overview } from "../server/shopify-orders.server";

const money = (ore: Ore) => formatKr(ore);
const minus = (ore: Ore) => formatKr(0 - ore);
const result = (ore: Ore) => `${formatKr(ore)}${ore < 0 ? " · tab" : ""}`;
const legacyId = (id: string) => id.split("/").pop()!;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const estimated = (order: PeriodOrder["result"]["order"]) =>
  order.lines.some((l) => isEstimate(l.unitCost)) || Object.values(order.costs).some(isEstimate);

/** Det, man skal vide, før tallene læses: periode, testordrer, udeladte ordrer og manglende annoncedata. */
export function Notices({ overview }: { overview: Overview }) {
  const { period, days, daysWithoutAds } = overview;
  return (
    <>
      <s-paragraph>
        <s-text color="subdued">{period.range.from} til {period.range.to}. Appen kan se ordrer fra de seneste 60 dage.</s-text>
      </s-paragraph>
      {period.testOnly && (
        <s-banner tone="info" heading="Viser testordrer">
          <s-paragraph>Der er ingen rigtige ordrer i perioden, så tallene bygger på testordrer.</s-paragraph>
        </s-banner>
      )}
      {!period.testOnly && period.hiddenTests > 0 && (
        <s-paragraph>{count(period.hiddenTests, "testordre er", "testordrer er")} ikke med.</s-paragraph>
      )}
      {period.shortened && (
        <s-banner tone="warning" heading="Perioden er forkortet">
          <s-paragraph>Der er flere ordrer, end oversigten henter. Tallene dækker fra {period.range.from}.</s-paragraph>
        </s-banner>
      )}
      {daysWithoutAds > 0 && (
        <s-banner
          tone="warning"
          heading={daysWithoutAds === days ? "Annonceudgifter mangler" : `Annoncedata mangler for ${daysWithoutAds} af ${days} dage`}
        >
          <s-paragraph>
            Fortjeneste og annoncenøgletal er regnet uden annoncer for de dage og bliver for høje, hvis der blev
            annonceret. Importér udgifterne, også 0 kr.
          </s-paragraph>
        </s-banner>
      )}
      {period.excluded.length > 0 && (
        <s-banner tone="warning" heading={`${count(period.excluded.length, "ordre", "ordrer")} er ikke med`}>
          <s-unordered-list>
            {period.excluded.slice(0, 10).map((order) => (
              <s-list-item key={order.id}>{order.name} ({order.date}): {order.reason}</s-list-item>
            ))}
          </s-unordered-list>
          {period.excluded.length > 10 && <s-paragraph>Og {period.excluded.length - 10} flere.</s-paragraph>}
        </s-banner>
      )}
    </>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <s-box padding="base" border="base" borderRadius="base">
      <s-stack gap="small-200">
        <s-text color="subdued">{label}</s-text>
        <s-heading>{value}</s-heading>
        {note && <s-text color="subdued">{note}</s-text>}
      </s-stack>
    </s-box>
  );
}

export function OverviewView({ overview }: { overview: Overview }) {
  const { report, daysWithoutAds, days } = overview;
  const t = report.totals;
  const expenses = t.variable + report.adsTotal + report.fixed;
  const ads = adEfficiency(report);
  const { actual, estimated: guesses, missing } = report.dataQuality;
  const incomplete = report.incomplete || daysWithoutAds > 0;
  const statement: [string, string][] = [
    ["Kunden betalte (inkl. moms)", money(t.paidGross)],
    ...(t.refundGross > 0 ? [["Refunderet", minus(t.refundGross)] as [string, string]] : []),
    ["Moms (25 %)", minus(t.vat)],
    ["Salg uden moms", money(t.net)],
    ...(t.heldOut > 0 ? [["Salg med manglende omkostning, ikke regnet med", minus(t.heldOut)] as [string, string]] : []),
    ["Kostpris (minus returvarer)", minus(t.cogs)],
    ["Butikkens fragtomkostning", minus(t.shipping)],
    ["Betalingsgebyrer", minus(t.paymentFee)],
    ["Emballage", minus(t.packaging)],
    ["Pluk/pak", minus(t.pickPack)],
    ["Bidrag før annoncer", result(t.before)],
    ["Annoncer", minus(report.adsTotal)],
    ["Faste udgifter", minus(report.fixed)],
    ["Reel fortjeneste", result(report.afterFixed)],
  ];

  return (
    <>
      <Notices overview={overview} />
      <s-section heading="Nøgletal">
        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(180px, 1fr))" gap="base">
          <Figure
            label="Reel fortjeneste" value={result(report.afterFixed)}
            note={[
              incomplete ? "Ufuldstændigt" : "",
              report.estimatedCosts > 0 ? `Skøn: ${money(report.estimatedCosts)} af udgifterne` : "",
            ].filter(Boolean).join(". ") || undefined}
          />
          <Figure label="Profitmargin" value={formatTenths(marginTenths(report.afterFixed, t.net))} />
          <Figure label="Salg uden moms" value={money(t.net)} note="Efter rabat og refusion" />
          <Figure label="Udgifter i alt" value={money(expenses)} note="Med annoncer og faste udgifter" />
        </s-grid>
      </s-section>
      <s-section heading="Annoncer">
        {daysWithoutAds === days ? (
          <s-paragraph>Mangler. Importér annonceudgifter for at se, hvad annoncerne giver.</s-paragraph>
        ) : (
          <>
            <s-paragraph>{ads.text}</s-paragraph>
            <s-paragraph>
              <s-text color="subdued">
                Alt salg uden moms tæller med, også salg uden om annoncerne. Før faste udgifter.
                {ads.breakEven !== null && t.heldOut > 0
                  ? ` Grænsen er sat forsigtigt: salg for ${money(t.heldOut)} uden kendte omkostninger giver intet bidrag.` : ""}
              </s-text>
            </s-paragraph>
          </>
        )}
      </s-section>
      <s-section heading="Datagrundlag">
        <s-paragraph>
          Omkostningsbeløb i periodens salg: {actual} faktiske, {guesses} skøn, {missing} mangler.
        </s-paragraph>
        <s-paragraph>
          <s-link href="/app/settings">Omkostningsregler</s-link>{" "}
          <s-link href="/app/import">Import af omkostninger</s-link>
        </s-paragraph>
      </s-section>
      <s-section heading="Regnestykket" padding="none">
        <s-table>
          <s-table-header-row>
            <s-table-header listSlot="primary">Post</s-table-header>
            <s-table-header format="currency">Beløb</s-table-header>
          </s-table-header-row>
          <s-table-body>
            {statement.map(([label, value]) => (
              <s-table-row key={label}>
                <s-table-cell>{label}</s-table-cell>
                <s-table-cell>{value}</s-table-cell>
              </s-table-row>
            ))}
          </s-table-body>
        </s-table>
      </s-section>
    </>
  );
}

export function OrdersView({ overview }: { overview: Overview }) {
  const { report, period } = overview;
  // Nyeste salg først.
  const orders = [...report.orders].reverse();
  return (
    <>
      <Notices overview={overview} />
      {orders.length === 0 ? (
        <s-section heading="Ingen ordrer endnu">
          <s-paragraph>Opret en testordre i Shopify Admin, og tryk &quot;Hent ordrer&quot;.</s-paragraph>
        </s-section>
      ) : (
        <s-section heading="Vælg en ordre" padding="none">
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">Ordre</s-table-header>
              <s-table-header>Dato</s-table-header>
              <s-table-header format="currency">Kunden betalte</s-table-header>
              <s-table-header format="currency">Efter annoncer</s-table-header>
              <s-table-header listSlot="secondary">Datagrundlag</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {orders.map(({ result: { order, missing }, totals, incomplete }) => (
                <s-table-row key={order.id}>
                  <s-table-cell>
                    <s-link href={`/app/orders/${legacyId(order.id)}`}>{period.names[order.id]}</s-link>
                  </s-table-cell>
                  <s-table-cell>{order.date}</s-table-cell>
                  <s-table-cell>{money(totals.paidGross)}</s-table-cell>
                  <s-table-cell>{result(totals.after)}</s-table-cell>
                  <s-table-cell>
                    {incomplete && missing.length > 0 ? <s-badge tone="warning">Mangler</s-badge>
                      : estimated(order) ? <s-badge tone="info">Skøn</s-badge> : "Faktisk"}
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        </s-section>
      )}
    </>
  );
}

export function ProductsView({ overview }: { overview: Overview }) {
  const { products } = overview.report;
  return (
    <>
      <Notices overview={overview} />
      {products.length === 0 ? (
        <s-section heading="Ingen salg endnu">
          <s-paragraph>Der er ingen ordrer at vise produkter for.</s-paragraph>
        </s-section>
      ) : (
        <s-section heading="Produkter efter bidrag" padding="none">
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">Produkt</s-table-header>
              <s-table-header format="numeric">Solgt</s-table-header>
              <s-table-header format="currency">Salg uden moms</s-table-header>
              <s-table-header format="currency">Efter annoncer</s-table-header>
              <s-table-header format="currency">Pr. stk.</s-table-header>
              <s-table-header listSlot="secondary">Datagrundlag</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {products.map((product) => (
                <s-table-row key={product.productId}>
                  <s-table-cell>{product.title}</s-table-cell>
                  <s-table-cell>{product.units}</s-table-cell>
                  <s-table-cell>{money(product.net)}</s-table-cell>
                  <s-table-cell>{result(product.after)}</s-table-cell>
                  <s-table-cell>{product.perUnit === null ? "–" : money(product.perUnit)}</s-table-cell>
                  <s-table-cell>
                    {product.incomplete ? <s-badge tone="warning">Mangler</s-badge>
                      : product.orders.some((o) => estimated(o.order.result.order)) ? <s-badge tone="info">Skøn</s-badge> : "Faktisk"}
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
          <s-box padding="base">
            <s-text color="subdued">Efter annoncer, før faste udgifter. Fælles beløb fordeles efter varens salg.</s-text>
          </s-box>
        </s-section>
      )}
    </>
  );
}
