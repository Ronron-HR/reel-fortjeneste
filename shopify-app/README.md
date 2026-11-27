# Reel fortjeneste · Shopify-app

Embedded app, der henter en ordre i Shopify Admin og viser varebeløb, rabat, moms, kundebetalt fragt, de øvrige omkostninger og kilden til hvert beløb. Regnestykket laves af samme motor som demoen (`../packages/engine`).

> **Shopify-installation ikke verificeret.** Der var ingen udviklingsbutik. Appen er typetjekket, bygget og testet med efterlignede Shopify-svar og en lokal database, og forespørgslerne er valideret mod det officielle API-skema. Installation, ordreindlæsning og refusion i en rigtig butik er ikke prøvet.

## Versioner

| Del | Version |
|---|---|
| Skabelon | [Shopify/shopify-app-template-react-router](https://github.com/Shopify/shopify-app-template-react-router), commit `81eb98b` (30. okt. 2026), MIT |
| `@shopify/shopify-app-react-router` | 3.0.2 |
| GraphQL Admin API og webhooks | `2026-10` (nyeste stabile pr. 27. nov. 2026) |
| UI | Polaris web components og App Bridge |

## Adgang, verificeret i dokumentationen 27. nov. 2026

**Scopes: `read_orders,read_products`.**

| Bruges til | Felt | Scope |
|---|---|---|
| Ordrer, linjer, rabatter, fragt, refusioner | `Order`, `LineItem`, `ShippingLine`, `Refund` | [`read_orders`](https://shopify.dev/docs/api/usage/access-scopes) |
| Betalingsgebyr (kun Shopify Payments) | [`OrderTransaction.fees`](https://shopify.dev/docs/api/admin-graphql/latest/objects/OrderTransaction) | `read_orders` |
| Kostpris | [`InventoryItem.unitCost`](https://shopify.dev/docs/api/admin-graphql/latest/objects/InventoryItem) via varianten | `read_products` |

Der bedes ikke om noget Shopify Payments-scope. Når butikken bruger granulære produktrettigheder, kræver `unitCost` også brugerrettigheden "View product costs".

**Beskyttede kundedata:** ja. Ordrer, transaktioner og refusioner er [beskyttede kundedata](https://shopify.dev/docs/apps/launch/protected-customer-data) på niveau 1 (uden navn, adresse, mail og telefon). Appen henter ingen af de fire felter og ingen kundeobjekter.

**Ordrehistorik:** kun ordrer fra de seneste 60 dage. Ældre ordrer kræver `read_all_orders` med godkendelse. Appen beder ikke om det.

## Start med en udviklingsbutik

Kræver Node 22.18 eller nyere, en Shopify-udviklerkonto og en udviklingsbutik.

1. Installer nyeste CLI: `npm install -g @shopify/cli@latest`.
2. Opret en udviklingsbutik i [Dev Dashboard](https://dev.shopify.com/dashboard/). Sæt butikkens valuta til **DKK**, moms for Danmark til 25 % og priser **inkl. moms**.
3. I denne mappe:
   ```bash
   npm ci
   npm run setup
   shopify app config link      # opret appen "Reel fortjeneste" og kobl den til mappen
   ```
4. Giv adgang til beskyttede kundedata, før ordrer kan læses:
   1. Dev Dashboard, **Apps**, din app: vælg en distributionsmetode (kan ikke ændres senere).
   2. **Settings**, **Access requests**, **Protected customer data**, **Manage**.
   3. Vælg **Customer data**, angiv begrundelsen ("Beregne fortjeneste pr. ordre"), og udfyld databeskyttelsesoplysningerne. Vælg ingen af felterne navn, adresse, mail eller telefon.
   4. **Save**. For apps, der kun installeres i udviklingsbutikker, kræves ingen review.
5. `shopify app dev --store din-butik.myshopify.com`, tryk `p`, og installer appen.

`shopify app dev` sætter miljøvariablerne selv. Ved egen hosting udfyldes `.env` efter `.env.example`. `.env` må aldrig committes.

## Den ene rejse

1. Sæt "Pris pr. vare" (cost per item) på et produkt. Opret en testordre med fragt: enten gennem kassen med [Bogus Gateway](https://help.shopify.com/en/manual/checkout-settings/test-orders) eller som kladdeordre, der markeres som betalt.
2. Ret ordrenumre og datoer i `examples/fragt.csv` og `examples/annoncer.csv`, så de passer til testordren.
3. Åbn appen, **Import af omkostninger**, og upload begge filer.
4. **Ordrer**, tryk **Hent ordrer**, og vælg testordren. Kontrollér varebeløb, rabat, moms og kundebetalt fragt mod ordren i Admin.
5. Betalingsgebyret findes kun ved Shopify Payments (testtilstand). Ellers står der "Mangler".
6. Refunder en vare med **Restock** i Admin, hent ordren igen, og kontrollér refusionsdatoen og tilbageført kostpris.

## Kontrol uden butik

```bash
npm ci && npm run setup
npm test               # adapter, CSV, database og visning med efterlignede svar
npm run typecheck
npm run lint
npm run build
npm run graphql-codegen   # validerer forespørgslerne mod det officielle skema
```

## Opbygning

| Fil | Ansvar |
|---|---|
| `app/lib/shopify-queries.ts` | De fire GraphQL-forespørgsler |
| `app/lib/map-order.ts` | Shopify-svar til motorens ordre; afviser det, der ikke kan regnes rigtigt |
| `app/lib/csv.ts` | CSV-import |
| `app/server/` | Serveradapter og database. Access tokens og sessioner bliver på serveren |
| `app/components/settlement.tsx` | Afregningen med kilder |

Databasen er SQLite (`prisma/dev.sqlite`) som i skabelonen. Det rækker til én instans. Produktionshosting er ikke sat op.
