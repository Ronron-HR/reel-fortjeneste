# Kom i gang med Reel fortjeneste

Til dig, der ejer butikken. Appen viser i Shopify Admin, hvad dine ordrer og produkter giver, efter moms og omkostninger.

> **Status:** Appen er ikke prøvet i en rigtig butik endnu. Den er testet med efterlignede Shopify-svar. I er blandt de første, så kontrollér tallene, og sig til, når noget ser forkert ud. Server, databehandleraftale og kontaktoplysninger skal være på plads, før I installerer.

| Udfyldes, før dokumentet sendes | |
|---|---|
| Installationslink | _mangler_ |
| Hvor appen kører (land og udbyder) | _mangler_ |
| Databehandleraftale / privatlivstekst | _mangler_ |
| Kontakt | _mangler_ |

## Det kan appen

- **Overblik** for de seneste 60 dage: reel fortjeneste, margin, salg uden moms, udgifter, annoncer og regnestykket.
- **Ordrer** og **Produkter** for samme periode, og hele regnestykket for hver ordre.
- Hvert beløb er mærket **Faktisk**, **Skøn** eller **Mangler**. Mangler en omkostning helt, tæller salget ikke som fortjeneste.

## Det ser og gemmer appen

- Adgang: læse ordrer (`read_orders`) og læse produkter (`read_products`). Appen kan ikke ændre noget i butikken.
- Den henter ingen kundenavne, adresser, mailadresser eller telefonnumre.
- Den gemmer adgangsnøglen til butikken, ordrenumre og linje-id'er, kostpriser, jeres satser og det, I importerer.
- Ved afinstallation slettes butikkens data i appen. Sikkerhedskopier og slettefrist beskrives i databehandleraftalen.

## Før I installerer

- Butikkens valuta skal være **DKK**. Appen regner med 25 % dansk moms.
- Find jeres omkostninger frem (uden moms): emballage, pluk og pak, betalingsgebyr pr. metode, fragt pr. fragtfirma, faste udgifter pr. måned, annonceudgift pr. dag og, hvis I har dem, jeres rigtige fragtudgifter pr. ordre.
- Sæt gerne **omkostning pr. vare** ("Cost per item") på jeres produkter i Shopify.

## 1. Installér

1. Åbn installationslinket, mens I er logget ind i butikkens Shopify Admin.
2. Læs adgangene, og godkend.
3. Appen åbner i Shopify Admin med menupunkterne Overblik, Ordrer, Produkter, Import af omkostninger og Indstillinger.

## 2. Udfyld omkostningsreglerne

Gå til **Indstillinger**, udfyld det, I kender, og tryk **Gem regler**. Alle beløb er uden moms. Et tomt felt betyder, at der ikke er nogen regel.

| Felt | Sådan bruges det |
|---|---|
| Emballage pr. ordre | Lægges på hver ordre |
| Pluk/pak pr. ordre og pr. vare | Begge lægges sammen |
| Gebyr pr. metode (Kort, MobilePay, Klarna, Andet) | Procent af det, kunden betalte, plus fast beløb. Bruges kun, hvor Shopify ikke oplyser det rigtige gebyr |
| Fragt pr. fragtfirma og pakke | GLS, PostNord og DAO findes på fragtlinjens navn. Lille pakke er 1 vare, større er 2 eller flere |
| Faste udgifter pr. måned | Fordeles på månedens dage |

Et rigtigt tal fra Shopify eller en import går altid forud for reglen.

## 3. Importér det, Shopify ikke ved

Gå til **Import af omkostninger**, og upload en CSV-fil. Brug semikolon mellem felterne, beløb uden moms og højst 1 MB pr. fil. Er der en fejl i en linje, afvises hele filen. Samme fil to gange tæller kun én gang.

**Fragt, emballage og pluk/pak pr. ordre** (tomme felter er tilladt for emballage og pluk/pak):

```
ordre;fragt;emballage;pluk_pak
#1001;45,00;5,00;8,00
#1002;39,00;;
```

**Annonceudgifter pr. dag.** Importér også dage med 0 kr., ellers advarer appen om manglende data:

```
dato;kilde;beloeb
2026-11-03;Meta;300,00
2026-11-03;Google;0
```

**Kostpriser med startdato** (SKU eller produktets navn). Bruges, hvor kostprisen ellers er et skøn:

```
produkt;fra_dato;kostpris
T-shirt;2026-01-01;95,00
T-shirt;2026-11-10;105,00
```

Datoer skrives som ÅÅÅÅ-MM-DD.

## 4. Kontrollér tallene

1. Åbn **Overblik**, og læs beskederne øverst. De siger, hvad der mangler, og hvilke ordrer der ikke er med.
2. Åbn tre ordrer, og sammenlign varebeløb, rabat, fragt og refusion med ordren i Shopify.
3. Kig efter **Skøn** og **Mangler**, og ret satserne, eller importér de rigtige tal.

En kostpris står kun som Faktisk, når ordren er lagt efter installationen, og varen ikke er ændret i Shopify siden. Ellers står den som skøn, indtil I importerer prisen.

## Det kan appen ikke (endnu)

- Ordrer ældre end 60 dage vises ikke, og en visning henter højst 500 ordrer.
- Kun betalte ordrer i DKK regnes med. Redigerede ordrer og ordrer med fx drikkepenge eller told udelades og står på en liste.
- Hvordan MobilePay og Klarna genkendes på betalingen, er ikke afprøvet i en butik.
- Hastigheden med mange ordrer er ikke målt. Siderne henter ordrerne forfra hver gang.
- "Hvorfor tab", tab-analyse, månedsmål, advarsler og ugerapport findes kun i demoen.
- Appen er ikke bogføring og erstatter ikke jeres regnskab.

## Fjern appen

I Shopify Admin: **Indstillinger**, siden med apps (og salgskanaler), vælg Reel fortjeneste, og afinstallér. Sig også til os, så vi kan bekræfte, at data er slettet.

## Pilotniveauer for demoen (2/12 2026)

- **A, demo-klar:** forside og app med fiktive data (Fjordlin) kan vises uden forklaring. Intet er forbundet.
- **B, klar til brugbarhedstest med en mulig pilotkunde:** nøgletalskort, global periode og sammenligning, omkostninger med dato og fortryd, "Hvad har jeg råd til?" med laveste saldo. Test med rigtige personer er ikke gjort; simulerede gennemgange er ikke kundevalidering.
- **C, installation i en rigtig butik:** kræver backend, Shopify-login, synkronisering af rigtig historik, Meta-autorisation, sikker hosting, privatlivsdokumentation og test i en rigtig butik. Ikke målet nu. Demoen påstår ikke produktionsparathed, og pris er ikke besluttet.
