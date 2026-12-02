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
