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

## Design: definitioner, valg og afvigelser

21. **Definitioner.** Salg uden moms = nettoomsætning efter rabat og refusion. Udgifter i alt = varekøb, fragt, gebyrer, emballage, pluk/pak, annoncer og faste udgifter. Ikke regnet med = salg med manglende omkostning. Reel fortjeneste = salg uden moms − udgifter i alt − ikke regnet med.
22. **Profitmargin** = reel fortjeneste / salg uden moms. Ordrer og produkter bruger fortjeneste på ordren / salg uden moms. Margin-kortet viser desuden margin før faste udgifter (facitugen: 15,3 % og 25,5 %).
23. **Sammenligning.** Facitperioden viser ingen ændring mod forrige periode. Ellers er forrige periode lige så mange dage umiddelbart før. Dækker historikken ikke hele den periode, vises ingen ændring. Beløb ændres relativt til forrige tals størrelse; margin i procentpoint (pp). Pilen viser retningen, farven om den er god: faldende udgifter er grønne.
24. **Historik.** Demoen har 30 ekstra dage (24. sep. til 23. okt., ordrenumre op til #1000, egne frø, ingen refusioner). Data fra 24. okt. er bitvis uændrede, hvilket en test kontrollerer.
25. **Graf pr. dag.** Periodens faste udgifter fordeles jævnt på periodens dage med største-rest-metoden i øre (også i kurverne i nøgletallene), så ingen dag bærer et helt abonnement. Dagene summerer præcist til periodens tal. En dags tal i grafen afhænger derfor af den valgte periode. I margin-visningen har margin og salg hver deres felt, så to skalaer aldrig deler akse. Dage uden salg har ingen margin.
26. Dage med margin under −100 % tegnes ved bunden af margin-feltet (tooltippet viser det rigtige tal). Margin-kurven i nøgletallet stopper ved −50 % og samler dage uden salg.
27. **Vandfald.** Moms vises ikke i periodens vandfald, kun i fodnoten. Ordresidens lille vandfald går fra betalt over refusion, moms og udgifter til fortjeneste.
28. **Fodnoten** nævner kun refusion, når der er en: "Heraf er … senere refunderet. Momsen af resten er …". Vedrører refusionen et salg fra før perioden, siger noten det og kalder beløbet "Momsen efter refusion". Den foreslåede ordlyd med momsen i hele betalingen blev ikke brugt, fordi 5.415,50 kr. er momsen efter refusionen (momsen af 27.527,50 kr. er 5.505,50 kr.).
29. **Farver.** Udgiftsgrupper: varekøb lilla, fragt gul, gebyrer/emballage/pluk grå, annoncer orange, faste udgifter petrol (femte farve, fordi der er fem grupper). Grøn og rød bruges kun til fortjeneste, tab og ændringer. Små tal og badges bruger mørkere grøn og rød for læsbarheden.
30. **Opmærksomhedslinjen om kostpris** siger "1 ordre har salg, der ikke er regnet med …", fordi motoren kun udelader det salg, hvor kostprisen mangler.
31. **"Tilføj kostpris"** er en simulering i browseren, mærket "Simuleret" som fragten, og den bliver stående som en række under "Kræver din opmærksomhed". Det rigtige sted at rette en kostpris er produktet i Shopify.
32. **"Salg med manglende omkostning"** står kun i "Se hele regnestykket". Andre steder hedder det "Ikke regnet med".
33. **"Ufuldstændigt: X linjer uden kostpris"** står på fortjeneste-kortet (krav i regnereglerne).
34. "Ordrer der trak ned" er erstattet af "X ordrer gav tab" (10 i de seneste 30 dage). Kortene over ordrelisten tæller de viste ordrer; ufuldstændige ordrer trækker gennemsnittet ned med deres forsigtige tal.
35. Kilder vises kun som "Mangler" eller "Simuleret" (og "Import" i en rigtig butik). Fodnoten nederst forklarer demodata.

## Startside, rundtur, forbindelser og fragtfirmaer

36. Startsiden vises kun, når adressen er uden "#". Alle direkte links (fx `#/ordre/1042`) går uden om den. Dens tal regnes af motoren for de seneste 30 dage.
37. "Kunderne betalte" på startsiden er inkl. moms og før refusion; det står under tallene.
38. "Lokale betalinger og fragt" og "Data i EU" er mærket "Planlagt": betalinger er ikke koblet på, fragtfirmaer er demodata, demoen ligger på GitHub Pages, og appen er ikke sat i drift.
39. Rundturen vises altid på de seneste 30 dage. Trin 4 og 5 bruger ordren med det største kendte tab. Går man selv et andet sted hen, lukkes den.
40. "Forbindelser": "Aktiv" er kun Shopify, som er bygget i appen, men ikke verificeret i en butik. Meta og Google er "Demodata". Resten er "Planlagt".
41. **Fragtfirmaer** (GLS, PostNord, DAO) er demodata afledt af ordren: pakke S = én vare, M = flere. Priserne er opdigtede (GLS 39/45, PostNord 45/45, DAO 39/39 kr. ekskl. moms), og hver ordre får et firma, hvis pris svarer til den fragtomkostning, ordren allerede havde. Ingen beløb er ændret.
42. Filtreres der på fragtfirma, beholder hver ordre sin andel af annoncerne. Annoncer på dage uden salg hører ikke til et firma.
43. **Betalingsmetoder** (Kort, MobilePay, Klarna) er demodata: facitordrerne er "Kort", resten fordeles efter ordrenummerets sidste ciffer. Gebyrerne er uændrede og afhænger ikke af metoden. Overblikket summerer dem pr. metode.
44. **Ikke bygget:** gebyrsatser, der varierer med betalingsmetoden, og returfragt ved refusionen. Begge flytter de låste 30-dagestal.
45. **Topbaren:** "Reel fortjeneste" er appnavnet. Butiksvælgeren viser den ene demobutik, Fjordlin, og at flere butikker er planlagt.

## Shopify-appen

Shopify-installation er ikke verificeret. Antagelserne bygger på dokumentationen og efterlignede svar.

A1. Butikkens valuta er DKK. Andre valutaer afvises.
A2. Appen regner med 25 % moms og viser en besked, hvis Shopifys registrerede moms afviger. Er priserne uden moms, lægges ordrens momslinjer til én gang.
A3. Ordrens dato er `processedAt` i dansk tid. En refusions dato er `createdAt` i dansk tid.
A4. Kun betalte ordrer (også delvist eller helt refunderede) beregnes. Ubetalte, delvist betalte og redigerede ordrer afvises med en forklaring.
A5. Stemmer varer, rabat og fragt ikke med Shopifys ordretotal (fx drikkepenge eller told), vises der ingen tal.
A6. Ordrer med over 40 varelinjer, 10 eller flere refusioner eller over 15 linjer i en refusion afvises i denne version.
A7. Et faktisk betalingsgebyr findes kun, når alle gennemførte betalinger er Shopify Payments med gebyrdata. Ellers bruges butikkens regel for metoden (Skøn), og uden regel "Mangler". Tilbageførte gebyrer ved refusion tælles ikke med.
A8. Shopify gemmer kun den aktuelle kostpris. En kostpris er kun "Faktisk", når ordren er lagt efter installationen (første brug af appen), og varens lagerpost ikke er ændret i Shopify siden ordren (`InventoryItem.updatedAt`); den gemmes og ændres ikke siden. Ellers gælder en importeret pris (SKU eller produktnavn, seneste fra-dato på eller før ordredatoen), og ellers vises den aktuelle pris som "Skøn: nuværende kostpris" (gemmes ikke, så den følger Shopify). Alt tvivlsomt er skøn: også hvis lagerposten er ændret af en anden grund end prisen. Om `updatedAt` ændres ved prisændringer i praksis, er ikke afprøvet i en butik. En ny installation efter afinstallation starter forfra. Tidligere gemte priser blev slettet ved migreringen.
A9. Det udbetalte refusionsbeløb afgør refusionen. Kostpris tilbageføres kun, når varen er markeret retur eller annulleret med genopfyldning af lager.
A10. Fragt, emballage og pluk/pak importeres pr. ordrenummer (Faktisk). Tomme felter udfyldes af reglen (Skøn); uden regel er de "Mangler".
A11. Uden importerede annoncedata for dagen vises annoncer som "Mangler", og resultatet efter annoncer beregnes ikke. 0 kr. skal importeres som 0.
A12. En dags annoncer fordeles af motoren på dagens beregnede ordrer efter salg uden moms. Ordrer, der ikke kan regnes (A4 til A6), får ingen andel; har en dag kun sådanne ordrer, er udgiften ufordelt. Rigtige ordrer og testordrer blandes ikke: er der rigtige ordrer, udelades testordrerne; ellers vises testordrerne med en besked.
A13. Overblik, Ordrer og Produkter dækker de seneste 60 dage (i dag og 59 dage tilbage, dansk tid) og henter højst 500 ordrer pr. visning; er der flere, forkortes perioden til hele dage, og det står på siden. En refusion af en ordre, der er ældre end perioden, kan appen ikke se. Siderne hentes forfra hver gang uden mellemlager. Forespørgslernes omkostning mod Shopifys kvote og svartiden er ikke målt i en butik.
A14. En ny import erstatter tidligere beløb for samme ordre eller samme dag og kilde. En fil med fejl afvises helt.
A15. Ved afinstallation slettes adgangsnøgler straks. Al øvrig butiksdata (importerede omkostninger, gemte kostpriser) slettes, når Shopify sender `shop/redact` 48 timer efter; fristen er 30 dage. `customers/data_request` og `customers/redact` besvares med 200 uden handling, fordi appen ingen kundeoplysninger gemmer (kun ordrenummer, linje-id og butikkens egne beløb). Ugyldig signatur afvises med 401. Butikken til sletning læses fra den signerede besked. Testet lokalt med egne signaturer, ikke leveret af Shopify. Juridisk vurdering er ikke foretaget.
A16. Omkostningsregler: faktisk (Shopify eller import) går forud for skøn (regel), og skøn forud for "Mangler". Appen har ingen forudfyldte satser. Gebyrreglen er procent af det, kunden betalte (inkl. moms og fragt), rundet til nærmeste øre, plus fast beløb; uden fragtlinje på ordren skønnes gebyret ikke. Pluk/pak er beløb pr. ordre plus beløb pr. vare; er kun det ene udfyldt, er det andet 0.
A17. Betalingsmetoden udledes af transaktionens gateway: navn med "mobilepay" er MobilePay, med "klarna" Klarna, "shopify_payments" Kort, alt andet Andet. Flere metoder på samme ordre giver ingen gebyrregel. Gateway-navnene er ikke afprøvet i en butik.
A18. Fragtfirmaet udledes af fragtlinjens navn (GLS, PostNord/Post Nord eller DAO som ord). Passer ingen eller flere, bruges ingen fragtregel. Pakke S er én vare, M to eller flere; appen kender ikke vægt eller mål.
A19. Faste udgifter findes i appen kun som regel: månedsbeløbet fordeles på månedens dage (største rest på de første dage) og mærkes Skøn.
A20. Dage i perioden uden importerede annoncedata regnes uden annoncer, og siden advarer om, at fortjeneste og annoncenøgletal så er for høje. Annoncer på 0 kr. skal importeres som 0. Mangler der data for alle dage, vises annoncenøgletallet som "Mangler".
