# Antagelser

Ved tvivl er valget den tolkning, der viser mindst fortjeneste.

## Regnemotor

1. Moms af et salg rundes op til hele øre pr. ordre. Moms på en refusion rundes ned. Nettoomsætningen overvurderes derfor aldrig.
2. Ordrens nettoomsætning deles på varelinjer og kundebetalt fragt efter beløbene inkl. moms med største-rest-metoden.
3. Har alle linjer et varesalg på 0 kr. (100 % rabat), deles fragtindtægt, omkostninger og annoncer ligeligt.
4. En dag, hvor alle ordrers nettoomsætning er 0 kr., regnes som en dag uden salg: annonceudgiften er ufordelt.
5. Annoncefordelingen bruger salgets nettoomsætning. En senere refusion flytter ikke annonceudgifter.
6. Flere annoncekilder samme dag lægges sammen, før de fordeles.
7. Mangler kostprisen på en linje, regnes linjens omsætning ikke med som fortjeneste. Ordrens øvrige salg, kendte omkostninger og annoncer tæller stadig. Tallet mærkes "Ufuldstændigt".
8. Mangler butiksfragt, betalingsgebyr, emballage eller pluk/pak, gælder det samme for hele ordren. Manglende fragtdata fra kunden tæller som 0 kr. i indtægt og mærkes.
9. Ordrer med manglende tal tæller ikke som tabsordrer og står sidst ved sortering efter fortjeneste og margin.
10. En refusion trækkes altid fuldt fra på refusionsdatoen, også på en linje uden kostpris. Betalingsgebyr og fragt refunderes ikke.
11. Et refunderet beløb uden varelinje fordeles efter linjernes varesalg.
12. Kostprisen gemmes ved første import og overskrives ikke senere. En manglende kostpris kan udfyldes senere.
13. Datadækning rundes ned til hele procent, så 100 % kun vises, når intet mangler. Fortjeneste pr. stk. rundes ned.
14. Margin er "–", når nettoomsætningen er 0 kr. eller negativ.
15. "Antal solgt" tæller solgte varer i perioden. Returvarer vises separat.

## Demoen

16. "Seneste 30 dage" er 24. okt. til 22. nov. 2026, hvor demodata slutter. "7 dage" er 16. til 22. nov. Dermed ændrer demoen sig ikke med kalenderen.
17. En søgning på ordrenummer gælder alle datoer, så en ordre ikke skjules af den valgte periode.
18. Datoen for den ufordelte annonceudgift i facit er 7. november.
19. Faste udgifter er 80 kr. hver mandag (26. okt., 2., 9. og 16. nov.). Kun posten 2. nov. ligger i facitperioden.
20. Simuleringer (butiksfragt pr. ordre og en manglende kostpris pr. stk.) er beløb ekskl. moms, gemmes kun i brugerens browser og ændrer hverken data, facit eller motor. Skrives det samme beløb som i data, er der ingen simulering.

## Redesign: valg og afvigelser fra briefen

21. **Bjælken "Hvor pengene gik hen"** summerer præcist til det, kunderne betalte (inkl. moms, før refusioner). Ud over briefens segmenter vises "Refunderet til kunder" og "Ikke regnet med", når beløbet ikke er 0, for ellers kan segmenterne ikke summere. "Fragt" er butikkens fragtomkostning. Pluk/pak ligger sammen med gebyrer og emballage. Varekøb er kostpris minus returvarer.
22. **Underskud:** er udgifterne større end betalingen, viser bjælken udgifterne. Under den står "Udgifter i alt", "Underskud" og "Kunderne betalte", så udgifter minus underskud er lig betalingen.
23. **Negative poster** (fx en periode med kun refusioner) kan ikke tegnes. Så vises ingen bjælke, men linjerne summerer stadig til betalingen. Procenterne fordeles med største-rest-metoden og giver 100,0 %.
24. **"Du beholder X kr. af hver 100 kr."** er reel fortjeneste delt med "Kunderne betalte", rundet ned (tab rundes op).
25. **"Det tal Shopify viser som salg"** er briefens ordlyd. Shopifys "Total sales" trækker returneringer og andre tilbageførsler fra ([Shopify Help](https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/report-types/default-reports/sales-report)), så med refusioner kan Shopify vise et lavere tal. Derfor står "Heraf refunderet" under, når der er refusioner. Skal bekræftes.
26. **Opmærksomhedslinjen om kostpris** siger "1 ordre har salg, der ikke er regnet med …" i stedet for "1 ordre er ikke regnet med …", fordi motoren kun udelader det salg, hvor kostprisen mangler. Ordrens øvrige salg og alle kendte udgifter tæller. Beløbet er salget uden moms.
27. **"Tilføj kostpris"** er en simulering på ordresiden, så linket gør noget uden ændringer i motor eller data. Det rigtige sted at rette en kostpris er produktet i Shopify.
28. **"Salg med manglende omkostning"** står kun i "Se hele regnestykket". Ordresiden viser i stedet en note under "Salg uden moms, der regnes med", så afregningen stadig kan regnes efter. Bjælken kalder segmentet "Ikke regnet med".
29. **"Ufuldstændigt: X linjer uden kostpris"** står diskret under hovedtallet (krav i regnereglerne), ikke som banner.
30. **"Ordrer der trak ned"** er erstattet af linjen "X ordrer gav tab", der viser dem sorteret efter lavest fortjeneste. Antallet beregnes (10 i de seneste 30 dage).
31. **Kilder** vises kun som "Mangler" eller "Simuleret" (og "Import" i en rigtig butik). Fodnoten forklarer demodata og beregnede tal.
32. **Pilen** i "39,00 → 59,00 kr." og pilen i periodeknappen er tegnet med CSS, så de ikke vises som emoji på telefoner.
33. Bjælkens farver er gråtrin mellem tekst- og fladefarven. Grøn bruges fortsat kun til primær handling og fokus.

## Shopify-appen

Shopify-installation er ikke verificeret. Antagelserne bygger på dokumentationen og efterlignede svar.

A1. Butikkens valuta er DKK. Andre valutaer afvises.
A2. Appen regner med 25 % moms og viser en besked, hvis Shopifys registrerede moms afviger. Er priserne uden moms, lægges ordrens momslinjer til én gang.
A3. Ordrens dato er `processedAt` i dansk tid. En refusions dato er `createdAt` i dansk tid.
A4. Kun betalte ordrer (også delvist eller helt refunderede) beregnes. Ubetalte, delvist betalte og redigerede ordrer afvises med en forklaring.
A5. Stemmer varer, rabat og fragt ikke med Shopifys ordretotal (fx drikkepenge eller told), vises der ingen tal.
A6. Ordrer med over 40 varelinjer, 10 eller flere refusioner eller over 15 linjer i en refusion afvises i denne version.
A7. Betalingsgebyr kendes kun, når alle gennemførte betalinger er Shopify Payments med gebyrdata. Ellers "Mangler". Tilbageførte gebyrer ved refusion tælles ikke med.
A8. Shopify gemmer kun den aktuelle kostpris. Appen gemmer den, første gang ordrelinjen hentes, og ændrer den ikke siden. For en ældre ordre er det altså prisen ved første hentning.
A9. Det udbetalte refusionsbeløb afgør refusionen. Kostpris tilbageføres kun, når varen er markeret retur eller annulleret med genopfyldning af lager.
A10. Fragt, emballage og pluk/pak importeres pr. ordrenummer. Tomme felter er "Mangler".
A11. Uden importerede annoncedata for dagen vises annoncer som "Mangler", og resultatet efter annoncer beregnes ikke. 0 kr. skal importeres som 0.
A12. Dagens annoncer fordeles kun på betalte ordrer. Testordrer og rigtige ordrer får hver deres fordeling.
A13. Appen viser én ordre ad gangen. Periodeoversigt og ufordelte annoncer findes kun i demoen i denne version.
A14. En ny import erstatter tidligere beløb for samme ordre eller samme dag og kilde. En fil med fejl afvises helt.
A15. Importerede omkostninger bliver i databasen ved afinstallation; kun sessioner slettes.
