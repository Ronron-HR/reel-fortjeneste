# Reel fortjeneste

Se, hvad en webshop reelt tjener på hver ordre og hvert produkt: moms, kostpris, fragt, betalingsgebyrer, emballage, pluk/pak og annoncer trukket fra.

**Demo:** https://ronron-hr.github.io/reel-fortjeneste/ (uden login, fiktiv butik "Fjordlin", kun syntetiske data)

## Prøv regnestykket

1. Åbn demoen, og tryk **Se demoen** (eller **Vis rundtur**).
2. Gå til **Ordrer**, og tryk på **#1042**.
3. Klik på **−39,00 kr.** ved butikkens fragtomkostning, og skriv **59**. Fortjenesten går fra 129,00 til 109,00 kr. **Nulstil** går tilbage.
4. Under **Indstillinger** kan de opdigtede omkostningsregler ændres. De udfylder kun det, data mangler, og mærkes "Skøn".
5. Siderne under **Koncept** (Annoncer, Kunder, Spørg dine tal, Daglig opsummering) viser retningen på demodata; **Vision** siger, hvad der virker i dag, og hvad der er planlagt.

## Indhold

| Mappe | Indhold |
|---|---|
| `packages/engine` | Regnemotor i TypeScript uden afhængigheder. Alle beløb er hele øre. |
| `demo` | Statisk demo (Vite, hash-routing, Chart.js). `demo/data/facit.ts` er facitdata, `generate.ts` laver de 30 dage og `history.ts` 30 dage mere til sammenligning, alle med faste frø. Farverne er tokens øverst i `demo/src/style.css`. |
| `shopify-app` | Embedded Shopify-app med samme regnemotor. Se [startvejledningen](shopify-app/README.md). **Shopify-installation ikke verificeret.** |
| `tests` | Enhedstests: facit, regneregler, omkostningsregler og demobutikkens særlige tilfælde. |
| `e2e` | Playwright-brugerrejser, lokalt og mod den udgivne side. |

Antagelser og tolkninger står i [ANTAGELSER.md](ANTAGELSER.md).

## Kør lokalt

Kræver Node 22.18 eller nyere.

```bash
npm ci
npm run dev          # demoen på http://localhost:5173/reel-fortjeneste/
npm test             # enhedstests
npm run typecheck
npm run build
npx playwright install chromium
npm run e2e          # brugerrejser mod det lokale build
BASE_URL=https://ronron-hr.github.io/reel-fortjeneste/ npm run e2e   # mod den udgivne side
npm run secret-scan  # secretlint på filer og git-historik
```

`npm run screenshots` gemmer billeder af alle visninger i `screenshots/` (kræver `npm run preview` i en anden terminal).

Hver push til `main` kører secret-scan, typecheck, tests og brugerrejser og udgiver derefter demoen på GitHub Pages.
