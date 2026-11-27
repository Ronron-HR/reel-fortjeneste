# Reel fortjeneste · Shopify-app

Embedded app, der i Shopify Admin viser overblik, ordrer og produkter for de seneste 60 dage, og for hver ordre varebeløb, rabat, moms, kundebetalt fragt, de øvrige omkostninger og kilden til hvert beløb (Faktisk, Skøn eller Mangler). Regnestykket laves af samme motor som demoen (`../packages/engine`).

> **Shopify-installation ikke verificeret.** Der var ingen udviklingsbutik. Appen er typetjekket, bygget og testet med efterlignede Shopify-svar, egne webhook-signaturer og en lokal database, og forespørgslerne er valideret mod det officielle API-skema. Installation, ordreindlæsning, refusion, afinstallation og webhooks fra Shopify er ikke prøvet.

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

## Webhooks

| Emne | Rute | Handling |
|---|---|---|
| `app/uninstalled` | `/webhooks/app/uninstalled` | Custom distribution: sletter al data om butikken straks. App Store: sletter sessioner og installationsdato |
| `customers/data_request`, `customers/redact` | `/webhooks/compliance` | Svarer 200; appen gemmer ingen kundeoplysninger |
| `shop/redact` (48 timer efter afinstallation) | `/webhooks/compliance` | Sletter al data om butikken |

HMAC kontrolleres med Shopifys bibliotek; ugyldig signatur giver 401. Shopifys krav: svar 200 og udfør sletningen inden 30 dage ([privacy law compliance](https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance), læst 27. nov. 2026).

## Installation i en butik uden App Store

Læst i dokumentationen 27. nov. 2026. **Ikke prøvet i en butik.**

- **Custom distribution** er til én butik (eller flere butikker i samme Plus-organisation) og kræver ikke review. Metoden kan ikke ændres bagefter. Appen er sat til `SingleMerchant`, medmindre `SHOPIFY_DISTRIBUTION=appstore`. Én butik = én app med egne nøgler = én kørende instans med egen database. ([Distribution](https://shopify.dev/docs/apps/launch/distribution))
- Linket kræver en app i en **partnerorganisation**. Partneraftalen kræver, at en person som partner er myndig og mindst 18 år. ([Vælg metode](https://shopify.dev/docs/apps/launch/distribution/select-distribution-method), [partneraftalen](https://www.shopify.com/partners/terms))
- **IP-allowlist** er et krav fra 20. nov. 2026 for custom apps i butikker uden for egen organisation. Serveren skal derfor have faste udgående adresser (eller udbyderens ASN skal tillades). ([IP allowlist](https://shopify.dev/docs/apps/build/dev-dashboard/ip-allowlist))
- **Beskyttede kundedata:** appen bruger kun niveau 1 (ordrer uden navn, adresse, mail og telefon). Dokumentationen angiver niveau 1 som altid tilgængeligt for custom apps. Kravene gælder stadig: dataminimering, information til butikken, databehandleraftale eller privatlivspolitik, slettefrister og kryptering i hvile og under transport. ([Beskyttede kundedata](https://shopify.dev/docs/apps/launch/protected-customer-data))

Trin pr. butik

1. `shopify app config link` (ny app til butikken; giver en egen `shopify.app.<navn>.toml`). Sæt `application_url` til instansens adresse, og kør `shopify app deploy`, så scopes og webhooks udgives.
2. Dev Dashboard, appen: **Distribution** → **Custom distribution** → butikkens `.myshopify.com`-domæne → **Generate link**.
3. Appen, **Settings** → **IP allowlist**: serverens udgående adresse. Test mod nylig trafik, og slå håndhævelse til.
4. Start instansen med appens `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SHOPIFY_APP_URL` og `SCOPES` (se `.env.example`).
5. Send installationslinket til ejeren sammen med [PILOT.md](../PILOT.md).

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
3. Åbn appen, **Import af omkostninger**, og upload filerne (fragt, annoncer og evt. `examples/kostpriser.csv`). Udfyld **Indstillinger** med butikkens satser.
4. **Overblik**: kontrollér perioden og beskederne øverst. **Ordrer**: vælg testordren, og kontrollér varebeløb, rabat, moms og kundebetalt fragt mod ordren i Admin.
5. Betalingsgebyret er kun faktisk ved Shopify Payments (testtilstand). Ellers bruges reglen (Skøn), eller der står "Mangler".
6. Opret en testordre efter installationen, og kontrollér, at kostprisen står som Faktisk. Ret derefter prisen på produktet: ordren skal beholde den gamle.
7. Refunder en vare med **Restock** i Admin, hent ordren igen, og kontrollér refusionsdatoen og tilbageført kostpris.
8. Afinstallér appen. Sessionerne slettes straks; `shop/redact` kommer efter 48 timer (kan fremprovokeres lokalt med `shopify app webhook trigger`, hvilket ikke tester abonnementet).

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
| `app/lib/shopify-queries.ts` | De tre GraphQL-forespørgsler |
| `app/lib/map-order.ts` | Shopify-svar til motorens ordre; afviser det, der ikke kan regnes rigtigt |
| `app/lib/costs.ts` | Reglen for faktisk, importeret og skønnet kostpris |
| `app/lib/csv.ts` | CSV-import |
| `app/server/` | Serveradapter, database, webhooks og sletning. Access tokens og sessioner bliver på serveren |
| `app/components/` | Overblik, ordrer, produkter og afregningen med kilder |

Databasen er SQLite (`data/app.sqlite`). Det rækker til én instans pr. butik.

## Container (til drift)

Produktionshosting er ikke sat op. Containeren bygges fra repoets rod og afprøves i CI med opdigtede nøgler (starter, `GET /healthz` svarer `ok`, forkert webhook-signatur giver 401, kører ikke som root):

```bash
docker build -f shopify-app/Dockerfile -t reel-fortjeneste .
docker run -d -p 3000:3000 --env-file butik.env -v /krypteret/drev/butik:/srv/shopify-app/data reel-fortjeneste
```

Mappen på værten skal kunne skrives af brugeren `node` (uid 1000). HTTPS, kryptering af drevet, backup og IP-allowlist hører til serveren og er ikke sat op.
