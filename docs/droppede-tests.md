# Tests, der er fjernet eller erstattet (2026-12-02)

Hver fjernelse skyldes, at funktionen er afløst (det gamle tilpasselige nøgletalspanel og dets grafer), ikke at en test var ubelejlig. Erstatningstests står i `e2e/pilot.spec.ts` afsnit 6–10 og `tests/app.test.ts`.

| Fil | Test | Begrundelse |
|---|---|---|
| e2e/kpi.spec.ts | knappen står ved rundturen; kortene får greb | Det gamle tilpasselige KPI-panel er fjernet; erstattet af tilsvarende tests på det nye Overblik (pilot.spec afsnit 7, 8 og 10) |
| e2e/kpi.spec.ts | træk med mus flytter et kort | Det gamle tilpasselige KPI-panel er fjernet; erstattet af tilsvarende tests på det nye Overblik (pilot.spec afsnit 7, 8 og 10) |
| e2e/kpi.spec.ts | med fingeren ruller en strygning siden | Det gamle tilpasselige KPI-panel er fjernet; erstattet af tilsvarende tests på det nye Overblik (pilot.spec afsnit 7, 8 og 10) |
| e2e/kpi.spec.ts | træk med tastaturet: mellemrum | Det gamle tilpasselige KPI-panel er fjernet; erstattet af tilsvarende tests på det nye Overblik (pilot.spec afsnit 7, 8 og 10) |
| e2e/kpi.spec.ts | panelet viser alle nøgletal i grupper | Det gamle tilpasselige KPI-panel er fjernet; erstattet af tilsvarende tests på det nye Overblik (pilot.spec afsnit 7, 8 og 10) |
| e2e/kpi.spec.ts | færdige forslag sætter et helt sæt | Det gamle tilpasselige KPI-panel er fjernet; erstattet af tilsvarende tests på det nye Overblik (pilot.spec afsnit 7, 8 og 10) |
| e2e/kpi.spec.ts | fortryd: "Kort fjernet" | Det gamle tilpasselige KPI-panel er fjernet; erstattet af tilsvarende tests på det nye Overblik (pilot.spec afsnit 7, 8 og 10) |
| e2e/kpi.spec.ts | gemte valg fra den forrige version | Det gamle tilpasselige KPI-panel er fjernet; erstattet af tilsvarende tests på det nye Overblik (pilot.spec afsnit 7, 8 og 10) |
| e2e/kpi.spec.ts | redigeringen overlever, at skærmen skifter bredde | Det gamle tilpasselige KPI-panel er fjernet; erstattet af tilsvarende tests på det nye Overblik (pilot.spec afsnit 7, 8 og 10) |
| e2e/demo.spec.ts | graf pr. dag: søjler, tabsdage | Den gamle dagsgraf (lærred) er fjernet; erstattet af det nye linjediagram med aflæsning og tastatur |
| e2e/demo.spec.ts | linjen kan skiftes til profitmargin | Den gamle dagsgraf er fjernet; margin vælges nu i det nye diagram |
| e2e/phase2.spec.ts | to niveauer: Enkel viser få tal | Niveauvalget (Enkel/Avanceret) er fjernet sammen med det gamle overblik |
| e2e/oviametric.spec.ts | overblik: periode B kan skiftes til sidste år | Det gamle sammenligningsvalg (Perioden før / Samme dage sidste år) er afløst af den globale vælger; testet i pilot.spec afsnit 7 |
| e2e/sums.spec.ts | overblik: dagene i grafen summerer | Dagsgrafen er fjernet; invarianten (dage og uger summerer til periodens tal) er flyttet til enhedstest i tests/app.test.ts |
| e2e/demo.spec.ts | søgning følger de valgte nøgletal | Valgte nøgletal findes nu i det nye Overblik; søgning til Tilpas nøgletal testes i pilot.spec |

## Ændrede præsentationstests (konkurrencedesign, 2/12; ingen slettet, ingen låst tal ændret)
| Fil | Test | Ændring og begrundelse |
|---|---|---|
| e2e/pilot.spec.ts | 2. ejer med manglende kostpriser; 7. appen (vandfaldet …) | Tillidslinjen ligger nu i kortet "Datagrundlag" under diagrammet (niveau 2) og et mærke "Foreløbige tal" i værktøjslinjen. Selektoren `[data-test="q-earn"] [data-test="trust"]` er flyttet til `[data-test="trust"]`; samme `data-level`. |
| e2e/pilot.spec.ts | 5. tilbagevendende ejer på mobil | `.pd-verdict` skulle ses i første skærm. Svaret på Overblik er nu kortet "Resultat før skat" (`data-answer`); testen kræver det kort i første skærm. |
| e2e/demo.spec.ts | navigation (desktop) | Menuspalten har nu gruppen "Opsætning" (Omkostninger, Integrationer, Indstillinger) i `.menu-extra`; forventningen er ændret fra 0 til de tre links. Tandhjulet har dem stadig. |

## Ændrede præsentationstests (Triple Whale-diagrammer, 2/12 runde 8; ingen slettet, ingen låst tal ændret)
| Fil | Test | Ændring og begrundelse |
|---|---|---|
| e2e/campaign.spec.ts | de tre trin; forsiden og kampagnen: trådenes etiketter | Trådene er fjernet fra appen (Ronnys direktiv 2/12); forsiden (`/`) er uændret og beholder dem. Kampagnens forskel vises som tabel/vandfald; posten i tabellen åbner samme regnestykke. Forventning om `.s-bridge` er vendt til "findes ikke" i appen. |
| e2e/pilot.spec.ts | 7. vandfaldet er det almindelige svar | `[data-test="threads"]` findes ikke længere; testen kræver nu 0 elementer (vandfaldet stadig til stede). |
| e2e/pilot.spec.ts | 8. forholdstal tegnes som glidende tal | Notens ordlyd er "7 dages glidende tal ..." (kortere); testens krav om "7 dages glidende" er opfyldt uændret. |
| e2e/pilot.spec.ts, e2e/demo.spec.ts | 9. hel forhandlerrejse; 5. mobil; navigation | Økonomi har sidetitlen "Økonomi" og fanen i fanelinjen (`aria-current`), ikke en h1 pr. fane. Kontrollerne tjekker nu den aktive fane. Sæsonen/aflæsningen på Udvikling styres med tastatur (Home + pil) på diagrammet i stedet for et skyderfelt, og aflæsningen "april" kontrolleres. |
| e2e/pilot.spec.ts | 10. intervallet kan skiftes | Intervalvalget har nu Dag, Uge og Måned (Dag er deaktiveret, når perioden er for lang), som Triple Whale. |
| e2e/demo.spec.ts | Forbindelser viser ærlig status uden logoer | `main svg` rammer nu de små menu-ikoner i sidehovedet; kontrollen er `main svg:not(.icon)`. Der er stadig ingen logoer. |
| e2e/pilot.spec.ts | 2. ejer med manglende kostpriser | Tillidslinjen ligger i det lukkede kort "Datagrundlag"; `innerText` af lukket indhold er tomt, så beløbet læses med `textContent`. Samme beløb og krav. |
| e2e/pilot.spec.ts | 5. tilbagevendende ejer på mobil | Likviditets titel er sidetitlen (h1 "Likviditet"); den gamle h2 "Hvad står på kontoen?" er skjult tekst. Testen kræver h1 synlig. |
| e2e/demo.spec.ts | bundmenuen har højst fem punkter | Perioden ligger nu i sidehovedet under titlen på alle bredder, ikke i topbaren; "toppen fylder én række" måles på mærke, butik og værktøjer. |
