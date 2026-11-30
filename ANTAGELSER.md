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
12. I motoren overskriver en senere import ikke en kostpris, der allerede er registreret. En manglende kostpris kan udfyldes senere. Appens regler for, hvornår en kostpris er faktisk, står i A8.
13. Datagrundlaget tæller beløb: en kostpris pr. varelinje og de fire ordreomkostninger i periodens salg, delt i faktisk, skøn og mangler. Dækningen i procent af ordrelinjer med kostpris rundes ned. Fortjeneste pr. stk. rundes ned.
14. Margin er "–", når nettoomsætningen er 0 kr. eller negativ.
15. "Antal solgt" tæller solgte varer i perioden. Returvarer vises separat.

## Demoen

16. "Seneste 30 dage" er 24. okt. til 22. nov. 2026, hvor demodata slutter. "7 dage" er 16. til 22. nov. Dermed ændrer demoen sig ikke med kalenderen.
17. En søgning på ordrenummer gælder alle datoer, så en ordre ikke skjules af den valgte periode.
18. Datoen for den ufordelte annonceudgift i facit er 7. november.
19. Faste udgifter er 80 kr. hver mandag (26. okt., 2., 9. og 16. nov.). Kun posten 2. nov. ligger i facitperioden.
20. Simuleringer (butiksfragt pr. ordre og en manglende kostpris pr. stk.) og egne omkostningsregler er beløb ekskl. moms, gemmes kun i brugerens browser og ændrer hverken data eller facit. Skrives det samme beløb som i data, er der ingen simulering. Egne regler vises med en bjælke øverst og kan nulstilles.

## Design: definitioner, valg og afvigelser

21. **Definitioner.** Salg uden moms = nettoomsætning efter rabat og refusion. Udgifter i alt = varekøb, fragt (også returfragt), gebyrer, emballage, pluk/pak, annoncer og faste udgifter. Ikke regnet med = salg med manglende omkostning. Reel fortjeneste = salg uden moms − udgifter i alt − ikke regnet med.
22. **Profitmargin** = reel fortjeneste / salg uden moms. Ordrer og produkter bruger fortjeneste på ordren / salg uden moms. Margin-kortet viser desuden margin før faste udgifter (facitugen: 15,3 % og 25,5 %).
23. **Sammenligning.** Facitperioden viser ingen ændring mod forrige periode. Ellers er forrige periode lige så mange dage umiddelbart før. Dækker historikken ikke hele den periode, vises ingen ændring. Beløb ændres relativt til forrige tals størrelse; margin i procentpoint (pp). Pilen viser retningen, farven om den er god: faldende udgifter er grønne.
24. **Historik.** Demoen har 30 ekstra dage (24. sep. til 23. okt., ordrenumre op til #1000, egne frø, ingen refusioner). Fra 24. okt. er data uændrede bortset fra betalingsgebyrer og returfragt (punkt 48 og 49), hvilket en test kontrollerer.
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
35. Kilder vises kun som "Skøn", "Mangler" eller "Simuleret" (i appen står kilden ud for hvert beløb). Fodnoten nederst forklarer demodata.

## Startside, rundtur, forbindelser og fragtfirmaer

36. Startsiden vises kun, når adressen er uden "#". Alle direkte links (fx `#/ordre/1042`) går uden om den. Dens tal regnes af motoren for de seneste 30 dage.
37. "Kunderne betalte" på startsiden er inkl. moms og før refusion; det står under tallene.
38. Startsidens tre grunde er kun ting, der findes i dag. MobilePay, Klarna, Shipmondo, e-conomic og drift i EU står under "På vej" og er ikke opfyldt: intet af det er koblet på, demoen ligger på GitHub Pages, og appen er ikke sat i drift.
39. Rundturen har otte trin og vises altid på de seneste 30 dage. Trin 4 bruger ordren med det største kendte tab. Går man selv et andet sted hen, lukkes den.
40. "Forbindelser": Shopify står som "Bygget · afventer test", indtil installation, ordreindlæsning, refusion og afinstallation er prøvet i en butik; så bliver den "Aktiv". Meta og Google er "Demodata". Resten er "Planlagt".
41. **Fragtfirmaer** (GLS, PostNord, DAO) er demodata afledt af ordren: pakke S = én vare, M = flere. Priserne er opdigtede (GLS 39/45, PostNord 45/45, DAO 39/39 kr. ekskl. moms), og hver ordre får et firma, hvis pris svarer til den fragtomkostning, ordren allerede havde. Ingen beløb er ændret.
42. Filtreres der på fragtfirma, beholder hver ordre sin andel af annoncerne. Annoncer på dage uden salg hører ikke til et firma.
43. **Betalingsmetoder** (Kort, MobilePay, Klarna) er demodata: facitordrerne er "Kort", resten fordeles efter ordrenummerets sidste ciffer. "Se hele regnestykket" viser gebyret pr. metode.
44. Udgået: gebyrsatser pr. metode og returfragt er nu bygget (punkt 48 og 49).
45. **Topbaren:** "Reel fortjeneste" er appnavnet. Butiksvælgeren viser den ene demobutik, Fjordlin, og at flere butikker er planlagt.

## Omkostningsregler, skøn og nye nøgletal

46. **Rækkefølge pr. beløb:** faktisk (API eller import), ellers skøn (regel), ellers "Mangler". En regel overskriver aldrig en værdi. Skøn tæller med i fortjenesten; kun "Mangler" holder salg ude. Regneeksemplet har faktiske værdier og påvirkes ikke.
47. **Regler:** emballage pr. ordre; pluk/pak pr. ordre plus pr. vare; gebyr pr. metode som procent af det, kunden betalte (inkl. moms og fragt, nærmeste øre) plus fast beløb, uanset senere refusion; fragt pr. fragtfirma og pakke (1 vare eller flere); faste udgifter pr. måned fordelt på månedens dage, kun i måneder uden en faktisk fast udgift. Tomt felt = ingen regel.
48. **Demoens satser er opdigtede:** Kort 1,40 % + 1,80 kr., MobilePay 1,90 % + 2,50 kr., Klarna 3,00 % + 3,00 kr. (ekskl. moms); de er ikke udbydernes priser. Alle ordrer uden for regneeksemplet har intet faktisk gebyr i demodata og får metodens sats som skøn. Kortsatsen svarer til den gamle, men rundes nu til nærmeste øre (før nedad). Demoens øvrige regler har ingen virkning, fordi data har faktiske værdier.
49. **Returfragt:** refusionen 19. nov. (ordre #1056) har 39,00 kr. i returfragt (demodata, faktisk). Den bogføres på refusionsdagen under fragt og lægges på den returnerede vare.
50. **Gebyrsætningen** sammenligner det gennemsnitlige gebyr pr. salgsordre i perioden for MobilePay og kort, blandt ordrer med kendt gebyr (faktisk eller skøn), afrundet én gang til øre. Forskellen afhænger også af ordrernes størrelse. Mangler en af metoderne, siges det. Kortet vises kun, når perioden har skønnede gebyrer.
51. **MER** = salg uden moms / al annonceudgift i perioden (også dage uden salg). Alt salg tæller, også salg der ikke kom fra annoncer. **Break-even MER** = salg uden moms / bidrag før annoncer. Begge er før faste udgifter. Facitugen: 780 / 150 = 5,20 og 780 / 349 = 2,23.
52. **Salg uden kostpris** (eller anden manglende omkostning) tæller i salget, men giver intet bidrag; ordrens kendte omkostninger trækkes stadig. Grænsen bliver derfor sat højt, og kortet siger det. Kan det udeladte salg alene vende konklusionen (bidrag ≤ annoncer < bidrag + udeladt salg), vises ingen grænse: "Hvor grænsen går, kan ikke afgøres".
53. Uden annonceudgift påstås ingen effekt; kun grænsen vises. Er bidraget 0 eller negativt, vises ingen grænse. Er salget 0 eller negativt, vises intet nøgletal. Afrundes til to decimaler.
54. **Menuen** står nederst under ca. 1.080 px, fordi fem menupunkter ikke kan stå på én linje.

55. **Hvorfor tab:** på en ordre med kendt tab sammenlignes tre poster: det refusionerne trak fra resultatet (inkl. returfragt og tilbageført kostpris), annonceudgiften på ordren og ordrens egne omkostninger (fragt, gebyr, emballage, pluk/pak). Den største nævnes (ved lighed i den rækkefølge). Varens kostpris og rabat er ikke selvstændige årsager. Er de egne omkostninger størst, hedder det "for lille ordre". Ordrer med manglende data får ingen årsag.
56. **Mindste ordre med overskud** (skøn) = (gennemsnitlig fragt, gebyr, emballage og pluk/pak pr. komplet salg + al annonceudgift delt på alle salg) / andelen af salget efter varekøb (komplette salg). Rundet op til øre; med moms × 1,25. Refusioner, returfragt og faste udgifter er ikke med. Vises ikke ved under 5 komplette salg, eller når varekøbet er mindst lige så stort som salget. 30 dage: 175,45 kr.
57. **Tab-analyse:** periodens tabsordrer (kendt tab af det, der er bogført i perioden) står hver i netop én gruppe efter punkt 55 anvendt på periodens poster. Grupperne summerer til tabet; andelene fordeles med største rest, så de giver 100 %. Ordrer med manglende data er ikke tabsordrer (punkt 9) og vises for sig uden for summen. En refusionsordre kan derfor have et andet tab i en periode end på ordresiden, der viser hele ordren.
58. **Forslag:** "Små ordrer" nævner mindste ordre med overskud, hvis de komplette ordrer under beløbet i gennemsnit gav tab; ellers gruppens gennemsnitlige salg. Annoncedage er dage, hvor al annonceudgift var større end salget efter vare, fragt, gebyr og pakning; dage med manglende omkostninger tælles ikke.
59. **Månedsmål og prognose:** "nu" er demoens seneste datadag (22. nov.). Fremdrift = reel fortjeneste fra den 1. til i dag. Prognose (skøn) = fremdrift / dage gået × dage i måneden, rundet til øre; ingen sæson, ingen kendte kommende udgifter. Kortet følger ikke den valgte periode. Målet gemmes kun i browseren.
60. **Advarsler** vurderes på den valgte periodes tal og vises kun i demoen; intet sendes. Margin: periodens profitmargin under grænsen. Tab: ordrer, hvis tab i perioden er større end grænsen. Annoncer: kun når perioden ligger under grænsen i punkt 51-53 (grænsen beregnes og kan ikke sættes). Kostpris: mindst så mange varelinjer uden kostpris. Datoen er den seneste datadag bag advarslen (margin og annoncer: periodens seneste dag med data). Alle er slået fra fra start.
61. **Ugerapport:** de seneste 7 datadage (16.-22. nov.) mod de 7 før. Bedste og dårligste produkt er højeste og laveste fortjeneste efter returer i ugen. Anbefalingen er forslaget til ugens største tabsgruppe; uden tab: manglende data, ellers en neutral besked. Intet sendes.
62. **Returandel** = varer retur på salgbart lager (uanset dato) delt med solgte varer i periodens salg. Kompensationer og returer, der ikke lægges på lager, tæller ikke. Sætningen om høj returandel vises først ved mindst 10 solgte, mindst 2 returer og mindst 10 %. "Fortjeneste efter returer" er produktets fortjeneste med periodens refusioner trukket fra.
63. **Kom i gang:** reglerne krydses af, når afsnittet åbnes fra listen, eller reglerne gemmes; målet, når der er et mål; tab, når tab-analysen er set; advarsler, når mindst én er slået til. Alt gemmes kun i browseren.
64. **Én version.** Overblikket viser fire nøgletal; i "Tilpas nøgletal" kan kort trækkes (langt tryk på mobil), flyttes med tastaturet, fjernes (med "Fortryd" i 5 sekunder) og tilføjes fra et panel med tre forslag. Valget gemmes kun i browseren. Alle kort har en kurve med periodens dagstal; en dag, hvor tallet ikke findes, er et hul og ikke 0. De valgfrie: CM1 = salg uden moms med kendte omkostninger − varekøb; CM2 = CM1 − fragt, gebyrer, emballage og pluk/pak; CM3 = CM2 − al annonceudgift. Gennemsnitlig ordre = salg uden moms ved salget / ordrer, før refusioner. Fortjeneste pr. ordre = CM3 / ordrer, rundet ned, før faste udgifter. Fagudtrykket står småt ved det almindelige navn.
65. **ROAS pr. kanal** er demodata: annonceudgiften pr. kanal findes i data, men hvilke ordrer der hører til Meta eller Google, er opdigtet efter ordrenummeret. Totaler ændres ikke.
66. **Sammenligning** vises kun, når data dækker hele sammenligningsperioden; ellers "Ingen data" (fx sidste år).
67. **Filtre, kolonnevalg og CSV** er altid til rådighed over tabellerne; kolonnevalget gemmes kun i browseren, og uden tilvalg vises standardkolonnerne. **Filtre** virker på periodens ordrer. På produktsiden beregnes tallene af de filtrerede ordrer; hver ordre beholder sin annonceandel, og annoncer på dage uden salg er ikke med. **Eksport** er CSV med semikolon og dansk decimalkomma, dannet i browseren.

## Konceptsider, vision og medvirkende årsager

68. **Koncept** betyder, at siden kan vises med demodata, men ikke virker på rigtige data. Konceptsiderne og Vision ligger samlet under "Koncept": en fane i topmenuen på computer og et punkt under "Mere" på mobil. Siderne Annoncer, Kunder, Spørg dine tal og Daglig opsummering er mærket "Koncept · demodata". De ændrer ingen eksisterende tal.
69. **Annoncer:** annonceudgiften pr. kanal står i data; hvilke ordrer en kanal gav, er opdigtet efter ordrenummeret (punkt 65). Fortjeneste efter annoncer pr. kanal = de tilskrevne ordrers bidrag før annoncer − kanalens udgift. Kanalerne og "uden annoncekanal" summerer til "Tilbage efter annoncer". **Kampagner** er opdigtede: en ordre hører til kanalens kampagne efter sin første vare, og kanalens udgift fordeles efter faste vægte (største rest i øre). **TikTok** findes ikke i data og vises uden tal som "Ikke koblet på · planlagt".
70. **Salg pr. annoncekrone over tid** vises hver dag for de seneste 7 dage og kun, når data dækker alle 7.
71. **Kunder:** kundenumre er opdigtede med fast frø (28 % chance for en tidligere kunde efter de første 12; højst ét køb pr. dag). "Ny" = første køb i demoens historik ligger i perioden. Genkøbsrate = andelen af periodens købere med mindst to køb til og med periodens sidste dag. Fortjeneste pr. kunde er efter annoncer og før faste udgifter. Kundeværdi pr. startmåned lægger hver gruppes resultat sammen måned for måned og deler med antal kunder; historikken er kun to måneder.
72. **Spørg dine tal** har otte faste spørgsmål. Svarene beregnes for den valgte periode (målet altid for den aktuelle måned). Ingen AI og ingen fri tekst. "Hvorfor faldt fortjenesten?" fordeler ændringen på poster, der summerer præcist, og siger, at den ikke faldt, når den ikke gjorde. Produktsvar bygger på, at annoncer er fordelt efter salg.
73. **Daglig opsummering** viser én dag i den valgte periode med samme regel som overblikkets graf (punkt 49): periodens faste udgifter fordeles jævnt på dagene. Sammenligninger vises kun for dage i perioden. Vælges én enkelt dag som periode, bærer den sine egne daterede faste udgifter. Intet sendes.
74. **Rabat og høj kostpris** nævnes ved siden af den største årsag og ændrer ikke tab-analysens grupper. Rabat nævnes, når rabatten uden moms er mindst halvt så stor som tabet. Kostprisen kaldes høj, når varekøbets andel af listeprisen uden moms er mindst 10 procentpoint over gennemsnittet for alle komplette ordrer. "Havde givet overskud" siges kun uden refusion, og når merkostprisen er større end tabet.
75. **Vision:** placeringen i "Næste 3 måneder" og "Senere" er en plan, ikke et løfte. "I dag" rummer kun det, der virker i demoen.
76. **Tal, der skal summere,** vises med alle poster: salg, der holdes ude, står som egen linje på ordren og som kolonnen "Ikke regnet med" i de brede tabeller; en delvist kendt kostpris vises med beløbet og mærket "mangler". Kontrolleres af `e2e/sums.spec.ts` og `tests/sums.test.ts`.

## Ændrede 30-dagestal (punkt 48 og 49)

Kun gebyrsatserne og returfragten flytter tal. Salg uden moms, moms, kundebetaling, varekøb, annoncer, faste udgifter og facitugen er uændrede. Tallene er efterregnet uafhængigt af motoren fra de gamle rådata.

| Periode | Total | Før | Efter |
|---|---|---|---|
| 30 dage | Reel fortjeneste | 5.902,58 kr. | 5.696,41 kr. |
| 30 dage | Profitmargin | 27,2 % | 26,3 % |
| 30 dage | Udgifter i alt | 15.409,42 kr. | 15.615,59 kr. |
| 30 dage | Betalingsgebyrer | 511,42 kr. | 678,59 kr. |
| 30 dage | Butikkens fragt inkl. returfragt | 2.919,00 kr. | 2.958,00 kr. |
| 30 dage | Bidrag før annoncer | 9.636,58 kr. | 9.430,41 kr. |
| 30 dage | Efter annoncer | 6.222,58 kr. | 6.016,41 kr. |
| 30 dage | Margin før faste udgifter | 28,7 % | 27,8 % |
| 30 dage | Produkt Hoodie, efter annoncer | 3.261,61 kr. | 3.149,91 kr. |
| 30 dage | Produkt T-shirt, efter annoncer | 2.863,89 kr. | 2.810,08 kr. |
| 30 dage | Produkt Sweatshirt, efter annoncer | 117,70 kr. | 103,00 kr. |
| 30 dage | Produkt Strømper, efter annoncer | 96,04 kr. | 89,16 kr. |
| 30 dage | Produkt Kasket, efter annoncer | 98,34 kr. | 87,08 kr. |
| 30 dage | Produkt Mulepose, efter annoncer | −12,00 kr. | −19,82 kr. |
| Forrige 30 dage | Reel fortjeneste | 6.552,64 kr. | 6.373,92 kr. |
| Forrige 30 dage | Profitmargin | 26,0 % | 25,3 % |
| Forrige 30 dage | Udgifter i alt | 18.619,36 kr. | 18.798,08 kr. |
| Forrige 30 dage | Betalingsgebyrer | 602,36 kr. | 781,08 kr. |
| Forrige 30 dage | Bidrag før annoncer | 11.150,64 kr. | 10.971,92 kr. |
| Forrige 30 dage | Efter annoncer | 6.872,64 kr. | 6.693,92 kr. |
| Forrige 30 dage | Margin før faste udgifter | 27,3 % | 26,6 % |
| Forrige 30 dage | Ordrer med tab | 14 | 15 |
| Forrige 30 dage | Produkt Hoodie, efter annoncer | 3.652,49 kr. | 3.596,31 kr. |
| Forrige 30 dage | Produkt T-shirt, efter annoncer | 3.022,94 kr. | 2.952,19 kr. |
| Forrige 30 dage | Produkt Sweatshirt, efter annoncer | 270,18 kr. | 256,41 kr. |
| Forrige 30 dage | Produkt Strømper, efter annoncer | 45,91 kr. | 27,57 kr. |
| Forrige 30 dage | Produkt Mulepose, efter annoncer | 12,45 kr. | 7,20 kr. |
| Forrige 30 dage | Produkt Kasket, efter annoncer | −131,33 kr. | −145,76 kr. |
| 7 dage | Reel fortjeneste | 1.230,03 kr. | 1.139,12 kr. |
| 7 dage | Profitmargin | 20,4 % | 18,9 % |
| 7 dage | Udgifter i alt | 4.459,97 kr. | 4.550,88 kr. |
| 7 dage | Betalingsgebyrer | 147,97 kr. | 199,88 kr. |
| 7 dage | Butikkens fragt inkl. returfragt | 876,00 kr. | 915,00 kr. |
| 7 dage | Bidrag før annoncer | 2.227,03 kr. | 2.136,12 kr. |
| 7 dage | Efter annoncer | 1.310,03 kr. | 1.219,12 kr. |
| 7 dage | Margin før faste udgifter | 21,7 % | 20,2 % |
| 7 dage | Produkt Hoodie, efter annoncer | 716,56 kr. | 649,24 kr. |
| 7 dage | Produkt T-shirt, efter annoncer | 562,70 kr. | 548,10 kr. |
| 7 dage | Produkt Kasket, efter annoncer | 32,62 kr. | 25,58 kr. |
| 7 dage | Produkt Strømper, efter annoncer | 23,43 kr. | 23,41 kr. |
| 7 dage | Produkt Mulepose, efter annoncer | 7,68 kr. | 5,76 kr. |
| 7 dage | Produkt Sweatshirt, efter annoncer | −32,96 kr. | −32,97 kr. |
| Forrige 7 dage | Reel fortjeneste | 1.142,61 kr. | 1.100,13 kr. |
| Forrige 7 dage | Profitmargin | 23,0 % | 22,1 % |
| Forrige 7 dage | Udgifter i alt | 3.830,39 kr. | 3.872,87 kr. |
| Forrige 7 dage | Betalingsgebyrer | 119,39 kr. | 161,87 kr. |
| Forrige 7 dage | Bidrag før annoncer | 2.272,61 kr. | 2.230,13 kr. |
| Forrige 7 dage | Efter annoncer | 1.222,61 kr. | 1.180,13 kr. |
| Forrige 7 dage | Margin før faste udgifter | 24,6 % | 23,7 % |
| Forrige 7 dage | Produkt Hoodie, efter annoncer | 728,59 kr. | 702,62 kr. |
| Forrige 7 dage | Produkt T-shirt, efter annoncer | 655,05 kr. | 645,78 kr. |
| Forrige 7 dage | Produkt Kasket, efter annoncer | 27,62 kr. | 23,41 kr. |
| Forrige 7 dage | Produkt Strømper, efter annoncer | −8,05 kr. | −8,07 kr. |
| Forrige 7 dage | Produkt Mulepose, efter annoncer | −7,60 kr. | −10,61 kr. |
| Facitugen | alle totaler | uændret | uændret |
| 30 dage | Ændring i fortjeneste | −9,9 % | −10,6 % |
| 30 dage | Ændring i udgifter | −17,2 % | −16,9 % |
| 30 dage | Ændring i margin (pp) | 1,2 pp | 1,0 pp |
| 7 dage | Ændring i fortjeneste | 7,7 % | 3,5 % |
| 7 dage | Ændring i udgifter | 16,4 % | 17,5 % |
| 7 dage | Ændring i margin (pp) | −2,6 pp | −3,2 pp |
| Ordre #1056 | Fortjeneste på ordren | −12,14 kr. | −55,59 kr. |
| Ordre #1071 | Fortjeneste på ordren | −70,51 kr. | −70,52 kr. |
| 30 dage | Datagrundlag (faktisk / skøn / mangler) | 361 / 0 / 1 | 295 / 66 / 1 |

## Året før, Datasundhed og sammenligning

77. **Én datafil.** `data.json` indeholder 2026-data (uændrede), året før (`lastYear`) og eksempeldata til Datasundhed (`checks`). Året før holdes adskilt, så ingen 2026-total flytter sig. Totalerne i testene er regnet af et særskilt script direkte fra filen, uden regnemotoren.
78. **Året før** er opdigtet: 24. okt. 2025 til 31. jan. 2026, eget frø, ordrenumre #425 til #800. Kostpriser i 2025 er lidt lavere end i 2026. Mandag før Black Friday til Cyber Monday er der 25 % kampagnerabat, fra 27. dec. til 31. jan. 30 % (den største af kampagne- og ordrerabat). Ca. 6 % af ordrerne (12 % af julekøbene 1.-23. dec.) har én retur efter 6 til 24 dage med 39 kr. returfragt. Faste udgifter er 80 kr. hver mandag.
79. **Datasundhed, eksempeldata.** Udtrækket fra Shopify er de samme ordrer plus én ordre (#1082, 22. nov., 350 kr.), som ikke findes i demoens data. Loggen over køb sendt til Meta: ca. 74 % har samtykke (regneeksemplet altid); ét køb 17. nov. er ikke sendt, og ét 20. nov. er sendt med to forskellige id'er. Intet hentes fra Shopify eller Meta.
80. **Datasundhed, regler.** Ordrer og refunderinger: "Passer ikke" ved enhver afvigelse (nummer, dato eller beløb inkl. moms), "Mangler" uden udtræk for perioden. Kostpris: "Tjek", når en solgt varelinje mangler den. Køb: "Tjek", når et køb med samtykke ikke er sendt præcis én gang, og "Passer ikke", når det gælder mere end hvert tiende. Samtykke: "Passer ikke", hvis noget er sendt uden. Uden grundlag er svaret "Mangler", aldrig "I orden". Kontrollerne følger den valgte periode.
81. **Hvorfor** står på hver ordre: ved tab sætningen fra punkt 55; ved overskud salget uden moms holdt mod vare, fragt/gebyr/pakning og annoncer; ved manglende data siges det, at resultatet ikke kan afgøres.
82. **Sammenligning mellem år.** Black Friday er dagen efter den fjerde torsdag i november (28. nov. 2025, 27. nov. 2026). Dage sammenlignes efter afstanden til dagen: optakten er dag −11 til −5, Black Week dag −4 til +3 (Cyber Monday). Jul er 1.-24. december, januarudsalg 1.-31. januar. En periode, der begynder efter den seneste datadag (22. nov. 2026), er "Ikke begyndt"; en, der slutter efter den, "Ikke afsluttet".
83. **Refunderinger færdige (skøn):** en ordre regnes for at kunne blive refunderet i 30 dage efter købet. Butikkens egen returfrist afgør det. Året før er alle ordrer ældre end det; i 2026 er de seneste 30 dages ordrer ikke færdige.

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
A15. Appen er som standard sat til custom distribution. Dér slettes al butikkens data straks ved afinstallation, fordi det ikke er dokumenteret, at Shopify sender `shop/redact` til custom apps; butikken tages fra den signerede besked. Med `SHOPIFY_DISTRIBUTION=appstore` slettes adgangsnøgler straks og resten ved `shop/redact` 48 timer efter. `customers/data_request` og `customers/redact` besvares med 200 uden handling, fordi appen ingen kundeoplysninger gemmer. Ugyldig signatur afvises med 401. Testet lokalt med egne signaturer, ikke leveret af Shopify. Juridisk vurdering er ikke foretaget.
A16. Omkostningsregler: faktisk (Shopify eller import) går forud for skøn (regel), og skøn forud for "Mangler". Appen har ingen forudfyldte satser. Gebyrreglen er procent af det, kunden betalte (inkl. moms og fragt), rundet til nærmeste øre, plus fast beløb; uden fragtlinje på ordren skønnes gebyret ikke. Pluk/pak er beløb pr. ordre plus beløb pr. vare; er kun det ene udfyldt, er det andet 0.
A17. Betalingsmetoden udledes af transaktionens gateway: navn med "mobilepay" er MobilePay, med "klarna" Klarna, "shopify_payments" Kort, alt andet Andet. Flere metoder på samme ordre giver ingen gebyrregel. Gateway-navnene er ikke afprøvet i en butik.
A18. Fragtfirmaet udledes af fragtlinjens navn (GLS, PostNord/Post Nord eller DAO som ord). Passer ingen eller flere, bruges ingen fragtregel. Pakke S er én vare, M to eller flere; appen kender ikke vægt eller mål.
A19. Faste udgifter findes i appen kun som regel: månedsbeløbet fordeles på månedens dage (største rest på de første dage) og mærkes Skøn.
A20. Dage i perioden uden importerede annoncedata regnes uden annoncer, og siden advarer om, at fortjeneste og annoncenøgletal så er for høje. Annoncer på 0 kr. skal importeres som 0. Mangler der data for alle dage, vises annoncenøgletallet som "Mangler".
