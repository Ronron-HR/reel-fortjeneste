# Kravafstemning: Krav-tracker Nicklas-pilot og Nicklas' feedback mod frontenden, 4/12 2026

Kun frontend. Alle tal er eksempeldata (syntetiske); intet er prøvet mod Nicklas' rigtige butik. Kontrolleret i det lokale build (Chromium, 1440 og 390) og med Playwright (`e2e/`, 2 projekter), typecheck, `npm test`, axe (0 fund) og screenshots i `docs/design/bevis/efter-2026-12-04/`. Skel: VER = kontrolleret i praksis med navngivet test/skærmbillede · IMP = bygget og set virke, men ikke fuldt dækket · NS = ikke bygget · BLK = kræver noget, vi ikke har. Ingen uafhængig reviewer har set de nyeste ændringer (kun REVIEW-2026-12-04.md, hvis fund er rettet).

Nicklas' egne ord (`Nicklas.md`): sammenligning med sidste år, Black Friday og jul; han beholder Triple Whale. Triple Whale-skærmene (Summary, Attribution med Klaviyo/Meta, kort med pin og %-ændring) er brugt som reference, ikke åbnet i login.

| Krav | Status | Bevis / hvad der mangler |
|---|---|---|
| K1 overblik, tydelige tal, enkle grafer | VER | Overblik: perioden, 6+5 nøgletal, hovedgraf, kanaltabel; `round2.spec` «kortet har navn…», skærmbillede `runde3-overblik-kpi-1440/390` |
| K2 reel bundlinje | VER | «Resultat før skat» + opstilling; `tests/round2.test.ts` «bundlinjen stemmer med motoren»; e2e «Resultat før skat åbner en opstilling» |
| K3 ændre omkostninger/kostpriser selv | VER | Omkostninger-siden; `round3.spec` rejse 4, 5, 9 og «fortryd» |
| K4 kostpris fra kvitteringer | DEF | Udsat (B13); ingen halve knapper tilbage i UI |
| K5 ændre betalingsgebyrer, MobilePay 1,6 % | IMP | Gebyrregler med gyldig-fra, gamle ordrer uændrede (rejse 4, `tests/fee-rules-versioned`). Grundlag (moms/fragt) er stadig ikke bekræftet af Nicklas |
| K6 Meta: ROAS, kampagner, annoncer | IMP | Annoncer-siden: ÉN tabel kampagne → annoncesæt → annonce, sortering/filtre/kolonnevalg (`round3.spec` «Annoncer: kampagnetabel»). Visninger/klik/CTR/kreativer kræver Metas API (BLK) |
| K7 omsætning pr. kanal + bidrag | IMP | Kanaltabel på Overblik (`round2.spec` «omsætning og ROAS pr. kanal»); organisk/direkte ligger samlet i «Ikke tilskrevet», fordi de ikke kan skilles uden kildedata |
| K8 e-mail-performance | IMP | E-mailrække med omsætning/ordrer, flows/nyhedsbreve (eksempeldata, ROAS «ikke relevant»). Sendte, klik og konverteringer pr. mail findes ikke (kræver platform; Klaviyo ubekræftet) |
| K9 kvartaler Q1–Q4 + tidligere perioder | VER | `tests/quarters.test.ts`, `period.spec` «kvartalsoverblik», samme-dage-rettelsen i «Samme kvartal, to år» |
| K10 forklaringer der kan åbnes | VER | ⓘ pr. kort, Forklar tallet, kolonnehints; `pilot.spec` «et kort forklarer sig ved ⓘ…» |
| K11, K13 pris, Triple Whale ved siden af | n/a | Ikke frontend; B5/B11 |
| K12 fragt | IMP | Fragtregler pr. fragtfirma/pakke + emballage + faste; Nicklas' faktiske fragtmodel er UKENDT (ikke opfundet) |
| P1 periodevælger, P2 sammenligning, P3 delår | VER | `tests/period.test.ts`, `period.spec`; «Data til og med 22. nov.» står nu ved knappen (data slutter før dags dato) |
| P4 samme datologik overalt | IMP | Alle sider bruger samme `resolveView`; sider uden periode (Omkostninger) siger det. Kun e2e-gennemgåede sider er bevist |
| P5 kvartalsoverblik | IMP | Tabel + «Samme kvartal, to år» (nu samme dage som hovedværdi). Link til ændringer/kanaler pr. kvartal mangler |
| U1 hierarki | IMP | Periode → kort → graf → kanaler → opdeling. Ingen ny uafhængig vurdering |
| U2–U4 KPI-kort, ordbog, opstilling | VER | `round2.test.ts` (semantik, ordbog, opstilling), e2e; status siger nu kort «Foreløbigt»/«Indeholder skøn», detaljen står i tooltip og ⓘ |
| U5 tilpas dashboard | IMP | Skjul/flyt/fastgør/bredde/gendan, pr. butik, mus+tastatur+touch (`round3.spec`, rejse 7; mobil: kompakt værktøjsrække, svævende «Færdig»). **Gem pr. brugerkonto mangler** (kun browseren; kræver login/backend) |
| U6 hovedgraf | IMP | Valglister, linje/søjle, dag/uge/måned/kvartal, tooltip med begge perioders datoer (`round2.spec`); boble kun ved hover/fokus. Ikke prøvet med et helt års dagsdata på mobil |
| U7 audit af kontroller | IMP | Falske kontroller fjernet/forklaret; native `select` er erstattet i graf og Annoncer. Ingen samlet liste over hver kontrol |
| U8 alle sider | IMP | 11 ruter x 2 bredder: ét h1, ingen overflow/konsolfejl/navnløse knapper, tastaturfokus synligt; ikke skærmlæser-testet |
| U9 tabeller til store mængder | IMP | 5.000 ordrer: sider, søgning, sortering (`round3.spec` «lange tabeller»); eksport som CSV under Værktøjer; kolonnevalg kun på Annoncer. Server-side findes kun i API'et, ikke koblet til skærmene |
| U10 mobil 320–1440 | IMP | `round3.spec` 320/430/768/1024 + 390: ingen vandret overflow, touch-mål ≥ 44 px (`round3.spec` «knapper kan røres»), axe 0. Emulering, ikke en rigtig telefon |
| U11 uperfekt data | IMP | Ukendt = «–» med grund, Meta/e-mail ikke forbundet, ufuldstændigt kvartal, manglende kostpris (`round2/3.spec`). «Fejlet sync» og «mistet adgang» vises kun for Meta-demoen; ingen visning af API-dækning |
| U12 14 brugerrejser | IMP | 12 målte rejser i `round3.spec` (find resultat, kvartal mod sidste år, Q1 mod Q2, undersøg fald (ny), MobilePay, kostpris, Meta-ROAS, omarranger, ordre, mangler, mobil retur, anden butik) + e-mail (`round3.spec`) + genforbind (`pilot.spec` 3). Ikke samlet VER: ingen nybegynder-test med rigtige personer |
| U13 uafhængig reviewer | IMP | `REVIEW-2026-12-04.md` (12 fund, alle rettet); ny gennemgang af de seneste ændringer er ikke gjort |
| C1 omkostningsstyring | IMP | Oversigtstabel (findes/mangler/skønnet/kan rettes/påvirker), faner, forhåndsvisning, fortryd. Annoncer rettes ikke her (kommer fra kanalerne) |
| C2 betalingsgebyrer | IMP | UI til regler pr. metode, ny sats fra dato, fortryd; tracker-linjen «ingen brugerflade» var forældet |
| C3 kostpriser | IMP | Pr. vare, gyldig-fra, masseændring pr. gruppe, indsæt fra regneark/CSV med forhåndsvisning, historik, fortryd. Varianter/SKU vises ikke særskilt; godkendelse af skøn for gammel historik findes |
| C4 fragt | IMP | Satser pr. fragtfirma/pakke, emballage, faste udgifter, versioner. Pr. destination ikke modelleret (adresser gemmes ikke) |
| Q1–Q2 kanaler, ROAS | IMP | Meta/Google/E-mail/Ikke tilskrevet, fold ud til annoncer; platformens ROAS (inkl. moms) adskilt fra Blended ROAS (MER, ekskl. moms) i egen række; summer pr. niveau testet (`tests/attribution.test.ts`) |
| Q3 Meta | IMP | Se K6; `tests/meta-table.test.ts`; CSV-fallback og API er backend (ikke frontend) |
| Q4 e-mail | IMP | Se K8 |
| H3 onboarding | IMP | Onboardingsflow findes (`pilot.spec`); viser faktiske demostatusser, ikke Nicklas' |
| A1, A2, A5, A7, J, K (hosting, jura) | n/a | Ikke frontend |

## Brugerrejserne, set som en ny bruger (ekstra kritisk)
- Målt i `round3.spec` (AUDIT, tabel «Brugerrejser»): resultat før skat 0 klik; dette kvartal mod sidste år 4 klik; ret MobilePay-regel 2 klik (gamle ordrer uændrede); ret kostpris fra dato 2 klik; find Meta-ROAS 1 klik, og ét klik pr. niveau for kampagne → annoncesæt → annonce. Klik tæller ikke tastning; tiderne er scriptede, ikke brugertest.
- Fundet og rettet i dag: MER-rækken (nu en ren række), gentagne «Foreløbigt: 1 mangler» på fem kort (nu kort mærke), to adskilte annonceoversigter (nu én tabel), gentaget «Det demoen ikke kan vise» (nu én linje), og «Salg uden moms» overalt (nu «Omsætning (ekskl. moms)»; CSV-eksportens kolonnenavne og motorens tekster i `packages/engine` er uændrede).
- Stadig svagt: Omkostninger-siden har to indledende afsnit, der siger næsten det samme; kvartalstabellen «Alle tal pr. kvartal» er bred på 390 px; «Ikke tilskrevet» kan ikke foldes ud.

## Ikke muligt uden mere end frontend
Gem pr. brugerkonto (U5), rigtige Meta-/e-mail-data (K6, K8), rigtig butik og historik, Nicklas' fragt- og gebyrgrundlag, skærmlæsertest på rigtige enheder.
