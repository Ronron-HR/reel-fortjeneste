# Faste arbejdsregler

ARBEJDSGANG: Plan → Design → Byg → Test → Udgiv → Vedligehold. Skriv kort plan før større ændringer.

PRINCIPPER
- Bevis at det virker: tests med uafhængige facit, live-test efter udgivelse, skærmbilleder ved 1440 og 390 px. Aldrig "færdig" på et grønt build alene.
- Angrib præmissen: Sig fra, hvis en opgave eller et tal er forkert, i stedet for at bygge det.
- Låst: facit, regnemotor og totaler ændres kun med eksplicit ok.
- Ærlighed: alt der ikke virker, mærkes "Koncept", "Eksempel", "Skøn" eller "Planlagt".
- Fjern AI-præg: ingen tomme ord, ingen generisk skabelon-design, ingen overdrevne påstande.

SIKKERHED OG OVERDRAGELSE
- Push og opdatér HANDOVER.md efter hvert punkt. Secret-scan før push.

KOMMUNIKATION
- Skriv først når noget er færdigt og udgivet, eller ved blokering. Kort, på dansk, med svagheder til sidst.

PRODUKT OG DESIGN (2026-12-01)
- Produktet er hele den økonomiske forståelse (sammenligninger, udvikling, Meta, datakvalitet og likviditet som koncept), ikke kun kampagneanalyse. Indsnævr det ikke igen.
- Før du foreslår nye funktioner eller redesigner: læs i hjernen også noterne om positionering, mødet med Mads, finansielle definitioner og studio-system, og skim designfejl. Skriv ny lærdom dér.
- Frontendens kontrakter og opdigtede adaptere er adskilt fra visningen (se BACKEND-overdragelse i hjernen). Rigtige data og nøgler hører ikke hjemme i det offentlige repo.

HJERNEN
Placeringen står i de private instrukser.
1. Før hver opgave: læs `00 Hjem.md`, `Kan-lide.md`, `Kan-ikke-lide.md` og `Beslutninger.md`.
2. Når Ronny giver feedback ("det her kan jeg ikke lide"): tilføj det til den rigtige note med dato, og sig det i én linje.
3. Når en beslutning tages: skriv den i `Beslutninger.md`.
4. Strider en opgave mod hjernen: sig det, før du bygger.

FORTSÆT (2026-12-01)
- Starter en ny session, eller skriver Ronny "Fortsæt": læs `HANDOVER.md` (ligger i projektets private overdragelsesmappe, ikke i dette repo), kør `git status` og `git log -5` her, læs kun den relevante viden i hjernen, og fortsæt ved "Næste handlinger". Start aldrig forfra, og gentag ikke afsluttet research uden konkret grund.
- Enkelhed først: tilføj ikke nye felter, sider eller kort uden at kunne sige, hvilken beslutning de hjælper med. Kompleksitet skal ligge under overfladen (progressiv visning).

FÆRDIG BETYDER FÆRDIG (2026-12-02, Ronny)
- En forbedring er ikke færdig blot fordi den er udgivet. Kendte handlingsbare frontendproblemer skal løses selvstændigt, før produktet erklæres færdigt. Spørg ikke, om du skal fortsætte; rapportér kun det, der reelt er blokeret. Kør `npm run typecheck` efter sidste redigering, før push.
