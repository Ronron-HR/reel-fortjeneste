/**
 * Metrik-ordbogen: ÉN autoritativ definition af hvert nøgletal, brugt af kort, forklaringer (ⓘ), grafer, tabeller og
 * rapporter. Her står kun ord og regler; tallene regnes af motoren (se metrics.ts og packages/engine). Definitionerne
 * følger "Finansielle definitioner": Resultat før skat er IKKE nettoresultat efter skat, og resultat er ikke likviditet.
 * Ændres en definition, ændres den her og kun her.
 */

/** Hvad en stigning betyder: godt, dårligt eller ingen vurdering (fx annoncer og andet, der følger salgets størrelse). */
export type Semantics = 'higher-better' | 'higher-worse' | 'neutral';
/** Hvordan et nøgletal lægges sammen over tid: summer, forholdstal af tæller og nævner, eller en stand på en dag. */
export type Aggregation = 'sum' | 'ratio' | 'stock';
export type Unit = 'kr' | 'pct' | 'ratio' | 'num';
export type ChartKind = 'line' | 'bar';

export const METRIC_IDS = [
  'profit', 'sales', 'contribution', 'margin', 'cogs', 'shipping', 'paymentFee', 'fees', 'refunds', 'orders', 'aov', 'fixed', 'costs',
  'ads', 'roas', 'mer', 'cpo', 'cac', 'ncac', 'conv', 'liquidity',
] as const;
export type MetricId = (typeof METRIC_IDS)[number];

export interface MetricDefinition {
  id: MetricId;
  /** Kort navn på kortet og i grafens valg. */
  name: string;
  /** Én kort sætning under tallet. */
  short: string;
  /** Hvad tallet betyder. */
  meaning: string;
  /** Hvordan det regnes. */
  calculation: string;
  /** Om omkostninger er med, og om beløbet er inkl. eller ekskl. moms. */
  costs: string;
  /** Hvor data kommer fra. */
  source: string;
  /** Hvilken periode tallet gælder. */
  period: string;
  /** Hvad der typisk mangler eller gør tallet foreløbigt. */
  missing: string;
  unit: Unit;
  semantics: Semantics;
  aggregation: Aggregation;
  /** Om tallet afhænger af omkostninger, der kan mangle (så kortet kan blive "foreløbigt"). */
  needsCosts: boolean;
  /** De diagramtyper, der giver mening. Forholdstal og stand er ikke summer, så de tegnes som linje. */
  kinds: readonly ChartKind[];
  /** Forholdstal: hvad der står i tælleren og nævneren (regnes af de samlede tal i hvert interval, aldrig som gennemsnit af dagsprocenter). */
  ratio?: { numerator: string; denominator: string };
}

const PERIOD = 'Den valgte periode. En igangværende måned, et kvartal eller år sammenlignes over lige så mange forløbne dage.';
const ORDERS = 'Ordrer og refusioner fra Shopify (i demoen: demodata).';
const COSTS_KNOWN = 'Kostpriser, fragt og gebyrer fra dine omkostninger; en regel eller dit skøn er mærket som skøn.';
const FLOW = ['line', 'bar'] as const;
const LINE = ['line'] as const;

export const DEFINITIONS: Record<MetricId, MetricDefinition> = {
  sales: {
    id: 'sales', name: 'Omsætning',
    short: 'Det kunderne har betalt, uden moms og efter refusioner.',
    meaning: 'Butikkens omsætning ekskl. moms i perioden, efter rabat og refusioner.',
    calculation: 'Kunderne betalte − refunderet − moms. Metas tilskrevne værdi er ikke med.',
    costs: 'Ingen omkostninger trækkes fra. Ekskl. moms.',
    source: ORDERS, period: PERIOD,
    missing: 'Mangler intet, men er salg uden kendt omkostning, tæller det ikke med i resultatet (se Resultat før skat).',
    unit: 'kr', semantics: 'higher-better', aggregation: 'sum', needsCosts: false, kinds: FLOW,
  },
  profit: {
    id: 'profit', name: 'Resultat før skat',
    short: 'Det, salget efterlader efter alle registrerede udgifter. Før skat, ikke penge på kontoen.',
    meaning: 'Det, du har tilbage af omsætningen efter alle registrerede udgifter, før skat. Det er ikke nettoresultat efter skat, og det er ikke likviditet.',
    calculation: 'Omsætning − varekøb − fragt − gebyrer, emballage og pluk/pak − annoncer − faste udgifter − salg holdt ude.',
    costs: 'Alle registrerede omkostninger er med. Ekskl. moms. Skat og udgifter, der ikke er registreret, er ikke med.',
    source: `${ORDERS} ${COSTS_KNOWN}`, period: PERIOD,
    missing: 'Varer uden kostpris og manglende gebyrer eller fragt. Salg uden kendt omkostning holdes ude, og tallet er så foreløbigt.',
    unit: 'kr', semantics: 'higher-better', aggregation: 'sum', needsCosts: true, kinds: FLOW,
  },
  contribution: {
    id: 'contribution', name: 'Dækningsbidrag',
    short: 'Det, salget efterlader før faste udgifter.',
    meaning: 'Det, salget efterlader efter de udgifter, der følger hver ordre og annoncerne. Før faste udgifter.',
    calculation: 'Omsætning − varekøb − fragt − gebyrer, emballage og pluk/pak − annoncer − salg holdt ude.',
    costs: 'Variable omkostninger og annoncer er med; faste udgifter er ikke. Ekskl. moms.',
    source: `${ORDERS} ${COSTS_KNOWN}`, period: PERIOD,
    missing: 'Varer uden kostpris og manglende gebyrer eller fragt. Salg uden kendt omkostning holdes ude, og tallet er så foreløbigt.',
    unit: 'kr', semantics: 'higher-better', aggregation: 'sum', needsCosts: true, kinds: FLOW,
  },
  margin: {
    id: 'margin', name: 'Fortjenstmargin',
    short: 'Hvor mange procent af omsætningen der er resultat før skat.',
    meaning: 'Resultat før skat i procent af omsætningen uden moms.',
    calculation: 'Resultat før skat ÷ omsætning. Over flere dage eller uger regnes den af de samlede tal, ikke som gennemsnit af dagenes procenter.',
    costs: 'Som Resultat før skat. Ekskl. moms.',
    source: `${ORDERS} ${COSTS_KNOWN}`, period: PERIOD,
    missing: 'Som Resultat før skat. Uden omsætning er marginen ukendt, ikke 0 %.',
    unit: 'pct', semantics: 'higher-better', aggregation: 'ratio', needsCosts: true, kinds: LINE,
    ratio: { numerator: 'Resultat før skat', denominator: 'Omsætning' },
  },
  orders: {
    id: 'orders', name: 'Ordrer',
    short: 'Antal ordrer med salg i perioden.',
    meaning: 'Antal ordrer med salg i perioden, også dem der senere er refunderet.',
    calculation: 'Antal ordrer med en købsdato i perioden. En ordre, der kun har en refusion i perioden, tælles ikke.',
    costs: 'Ingen omkostninger. Antal, ikke beløb.',
    source: ORDERS, period: PERIOD,
    missing: 'Intet. Samme tal som på Ordrer-siden.',
    unit: 'num', semantics: 'higher-better', aggregation: 'sum', needsCosts: false, kinds: FLOW,
  },
  aov: {
    id: 'aov', name: 'Gns. ordreværdi',
    short: 'Omsætning pr. ordre.',
    meaning: 'Hvad en ordre i gennemsnit er værd, uden moms.',
    calculation: 'Omsætning ÷ antal ordrer.',
    costs: 'Ingen omkostninger. Ekskl. moms.',
    source: ORDERS, period: PERIOD,
    missing: 'Uden ordrer er tallet ukendt, ikke 0 kr.',
    unit: 'kr', semantics: 'higher-better', aggregation: 'ratio', needsCosts: false, kinds: LINE,
    ratio: { numerator: 'Omsætning', denominator: 'Ordrer' },
  },
  ads: {
    id: 'ads', name: 'Annoncekøb',
    short: 'Alt brugt på annoncer. Trækkes kun fra én gang.',
    meaning: 'Alt, der er brugt på annoncer i perioden, Meta og andre kanaler.',
    calculation: 'Summen af annonceudgifter pr. dag. Indgår kun én gang i Dækningsbidrag og Resultat før skat.',
    costs: 'En udgift, ikke en omsætning. Ekskl. moms.',
    source: 'Annonceudgifter fra Meta og andre kanaler (i demoen: demodata).', period: PERIOD,
    missing: 'Kanaler, der ikke er forbundet, mangler. Er Meta afbrudt, er forbruget for lavt.',
    unit: 'kr', semantics: 'neutral', aggregation: 'sum', needsCosts: false, kinds: FLOW,
  },
  roas: {
    id: 'roas', name: 'ROAS (Meta)',
    short: 'Metas tilskrevne værdi pr. annoncekrone. Ikke ekstra salg.',
    meaning: 'Hvor meget værdi Meta selv tilskriver sine annoncer for hver krone brugt hos Meta. Det er ikke ekstra salg.',
    calculation: 'Værdi, Meta tilskriver ÷ Metas forbrug. Værdien er inkl. moms og uden refusioner, så ROAS kan ikke lægges oven i butikkens omsætning.',
    costs: 'Ingen omkostninger trækkes fra. Værdi inkl. moms, forbrug ekskl. moms.',
    source: 'Meta (tilskrevne køb) og annonceforbrug. Kræver, at Meta er forbundet.', period: PERIOD,
    missing: 'Uden forbundet Meta, eller uden forbrug i perioden, er ROAS ukendt, ikke 0.',
    unit: 'ratio', semantics: 'higher-better', aggregation: 'ratio', needsCosts: false, kinds: LINE,
    ratio: { numerator: 'Værdi Meta tilskriver', denominator: 'Metas forbrug' },
  },
  mer: {
    id: 'mer', name: 'MER',
    short: 'Butikkens omsætning pr. annoncekrone, alle kanaler.',
    meaning: 'Marketing efficiency ratio: hvor mange kroner butikken omsætter for hver krone brugt på annoncer i alt. Siger noget om hele butikken, ikke om én annonce.',
    calculation: 'Omsætning uden moms ÷ alle annoncer (alle kanaler). Et forholdstal; det trækker intet fra.',
    costs: 'Ingen omkostninger trækkes fra. Omsætning ekskl. moms.',
    source: `${ORDERS} Annonceudgifter fra alle kanaler.`, period: PERIOD,
    missing: 'Uden annoncekøb i perioden er MER ukendt, ikke 0.',
    unit: 'ratio', semantics: 'higher-better', aggregation: 'ratio', needsCosts: false, kinds: LINE,
    ratio: { numerator: 'Omsætning', denominator: 'Annoncekøb (alle kanaler)' },
  },
  paymentFee: {
    id: 'paymentFee', name: 'Betalingsgebyrer',
    short: 'Hvad betalingerne koster, på de solgte ordrer.',
    meaning: 'Gebyrerne til betalingsudbyderne på periodens ordrer.',
    calculation: 'Faktisk gebyr, når det kendes; ellers din regel (fx en procent af ordren), mærket som skøn.',
    costs: 'En omkostning, der trækkes i Dækningsbidrag og Resultat før skat. Ekskl. moms.',
    source: 'Betalingsudbyderen eller dine regler under Omkostninger.', period: PERIOD,
    missing: 'Ordrer uden kendt gebyr og uden regel gør tallet foreløbigt.',
    unit: 'kr', semantics: 'neutral', aggregation: 'sum', needsCosts: true, kinds: FLOW,
  },
  fees: {
    id: 'fees', name: 'Gebyrer og pakning',
    short: 'Betalingsgebyrer, emballage og pluk/pak.',
    meaning: 'Betalingsgebyrer, emballage og pluk/pak på de solgte ordrer.',
    calculation: 'Betalingsgebyrer + emballage + pluk/pak.',
    costs: 'Omkostninger, der trækkes i Dækningsbidrag og Resultat før skat. Ekskl. moms.',
    source: 'Betalingsudbyderen og dine omkostninger.', period: PERIOD,
    missing: 'Ordrer uden kendt gebyr, emballage eller pluk/pak gør tallet foreløbigt.',
    unit: 'kr', semantics: 'neutral', aggregation: 'sum', needsCosts: true, kinds: FLOW,
  },
  shipping: {
    id: 'shipping', name: 'Fragt',
    short: 'Butikkens fragtomkostning, ikke det kunden betalte.',
    meaning: 'Hvad det koster butikken at sende ordrerne, også returfragt. Ikke det, kunden betalte for fragt.',
    calculation: 'Fragtomkostningen pr. ordre, summeret. Fragtindtægt er en del af omsætningen, ikke af dette tal.',
    costs: 'En omkostning, der trækkes i Dækningsbidrag og Resultat før skat. Ekskl. moms.',
    source: 'Dine fragtomkostninger eller regler under Omkostninger.', period: PERIOD,
    missing: 'Ordrer uden kendt fragtomkostning gør tallet foreløbigt.',
    unit: 'kr', semantics: 'neutral', aggregation: 'sum', needsCosts: true, kinds: FLOW,
  },
  cogs: {
    id: 'cogs', name: 'Vareforbrug',
    short: 'Kostprisen på de solgte varer.',
    meaning: 'Hvad varerne i de solgte ordrer kostede at købe ind (kostpris), også kaldet varekøb.',
    calculation: 'Kostpris pr. stk. som den var på købsdatoen × antal solgte, minus kostprisen på varer, der er kommet retur på lager.',
    costs: 'En omkostning, der trækkes i Dækningsbidrag og Resultat før skat. Ekskl. moms.',
    source: 'Kostpriser under Omkostninger (faktiske, skønnede eller dine egne).', period: PERIOD,
    missing: 'Varer uden kostpris tælles aldrig som 0 kr.; salget holdes ude, og tallet er foreløbigt.',
    unit: 'kr', semantics: 'neutral', aggregation: 'sum', needsCosts: true, kinds: FLOW,
  },
  refunds: {
    id: 'refunds', name: 'Returer og refusioner',
    short: 'Det kunderne har fået tilbage i perioden, inkl. moms.',
    meaning: 'Det, kunderne har fået tilbage i perioden. Bogføres på refusionsdagen, ikke på købsdagen.',
    calculation: 'Summen af refusioner i perioden, inkl. moms. De er allerede trukket fra i Omsætning (ekskl. moms); returfragt står under Fragt.',
    costs: 'Allerede trukket i Omsætning; trækkes ikke en gang til. Beløbet her er inkl. moms.',
    source: ORDERS, period: PERIOD,
    missing: 'Nyere ordrer kan stadig blive refunderet, så tallet kan stige.',
    unit: 'kr', semantics: 'higher-worse', aggregation: 'sum', needsCosts: false, kinds: FLOW,
  },
  fixed: {
    id: 'fixed', name: 'Faste udgifter',
    short: 'Registrerede udgifter, der ikke følger ordrerne.',
    meaning: 'Udgifter, der ikke afhænger af antal ordrer, fx abonnementer og løn, kun dem du har registreret.',
    calculation: 'Summen af registrerede faste udgifter i perioden. I grafen fordeles de jævnt på dagene.',
    costs: 'Trækkes kun i Resultat før skat, ikke i Dækningsbidrag. Ekskl. moms.',
    source: 'Dine faste udgifter under Omkostninger.', period: PERIOD,
    missing: 'Udgifter, du ikke har registreret, er ikke med.',
    unit: 'kr', semantics: 'higher-worse', aggregation: 'sum', needsCosts: false, kinds: FLOW,
  },
  costs: {
    id: 'costs', name: 'Udgifter i alt',
    short: 'Alle registrerede udgifter i perioden.',
    meaning: 'Alle registrerede udgifter: varer, fragt, gebyrer, pakning, annoncer og faste udgifter.',
    calculation: 'Varekøb + fragt + gebyrer, emballage og pluk/pak + annoncer + faste udgifter.',
    costs: 'Kun omkostninger. Ekskl. moms.',
    source: `${COSTS_KNOWN} Annonceudgifter og faste udgifter.`, period: PERIOD,
    missing: 'Manglende kostpriser og gebyrer er ikke med i summen.',
    unit: 'kr', semantics: 'neutral', aggregation: 'sum', needsCosts: true, kinds: FLOW,
  },
  cpo: {
    id: 'cpo', name: 'Annoncer pr. ordre',
    short: 'Annonceudgift pr. ordre. Ikke kundeanskaffelsespris.',
    meaning: 'Hvad annoncerne i gennemsnit koster pr. ordre. Ikke kundeanskaffelsespris, for den kræver kendskab til nye kunder.',
    calculation: 'Annoncekøb ÷ antal ordrer.',
    costs: 'Ingen omkostninger trækkes fra. Ekskl. moms.',
    source: `${ORDERS} Annonceudgifter fra alle kanaler.`, period: PERIOD,
    missing: 'Uden ordrer er tallet ukendt, ikke 0 kr.',
    unit: 'kr', semantics: 'higher-worse', aggregation: 'ratio', needsCosts: false, kinds: LINE,
    ratio: { numerator: 'Annoncekøb', denominator: 'Ordrer' },
  },
  cac: {
    id: 'cac', name: 'CAC',
    short: 'Annonceudgift pr. ny kunde.',
    meaning: 'Hvad det koster at få en ny kunde.',
    calculation: 'Annoncekøb ÷ nye kunder.',
    costs: 'Ingen omkostninger trækkes fra. Ekskl. moms.',
    source: 'Kræver kundedata fra Shopify.', period: PERIOD,
    missing: 'Vises kun, når nye og tilbagevendende kunder kan skelnes pålideligt.',
    unit: 'kr', semantics: 'higher-worse', aggregation: 'ratio', needsCosts: false, kinds: LINE,
    ratio: { numerator: 'Annoncekøb', denominator: 'Nye kunder' },
  },
  ncac: {
    id: 'ncac', name: 'Ny-kunde-CAC',
    short: 'Annonceudgift pr. kunde, der køber første gang.',
    meaning: 'Hvad det koster at få en kunde, der køber for første gang.',
    calculation: 'Annoncekøb ÷ førstegangskøbere.',
    costs: 'Ingen omkostninger trækkes fra. Ekskl. moms.',
    source: 'Kræver kundedata fra Shopify.', period: PERIOD,
    missing: 'Vises kun, når førstegangskøbere kan skelnes pålideligt.',
    unit: 'kr', semantics: 'higher-worse', aggregation: 'ratio', needsCosts: false, kinds: LINE,
    ratio: { numerator: 'Annoncekøb', denominator: 'Førstegangskøbere' },
  },
  conv: {
    id: 'conv', name: 'Konverteringsrate',
    short: 'Andel besøg, der ender i et køb.',
    meaning: 'Hvor stor en del af besøgene der ender i et køb.',
    calculation: 'Ordrer ÷ besøg.',
    costs: 'Ingen omkostninger.',
    source: 'Kræver besøgsdata fra Shopify.', period: PERIOD,
    missing: 'Vises kun, når besøgsdata findes.',
    unit: 'pct', semantics: 'higher-better', aggregation: 'ratio', needsCosts: false, kinds: LINE,
    ratio: { numerator: 'Ordrer', denominator: 'Besøg' },
  },
  liquidity: {
    id: 'liquidity', name: 'Disponibel likviditet',
    short: 'Penge på kontoen. Ikke det samme som resultat.',
    meaning: 'Penge på kontoen. Likviditet er ikke resultat: den regnes aldrig af salg eller fortjeneste, men starter fra en banksaldo.',
    calculation: 'Banksaldo plus penge på vej ind minus penge på vej ud.',
    costs: 'Ikke et resultat. Indeholder moms og alle betalinger.',
    source: 'Din saldo under Likviditet. Demoens saldo er opdigtet, medmindre du selv har skrevet din.', period: 'Standen på dagen, ikke en sum over perioden.',
    missing: 'Uden en registreret saldo er tallet ukendt.',
    unit: 'kr', semantics: 'higher-better', aggregation: 'stock', needsCosts: false, kinds: LINE,
  },
};

export const definition = (id: MetricId): MetricDefinition => DEFINITIONS[id];

export const isMetricId = (value: string): value is MetricId => (METRIC_IDS as readonly string[]).includes(value);

/** Ændringens farve efter tallets semantik: ændring + semantik → 'gain', 'loss' eller ingen vurdering. */
export function toneOf(semantics: Semantics, diff: number): 'gain' | 'loss' | '' {
  if (diff === 0 || semantics === 'neutral') return '';
  return (diff > 0) === (semantics === 'higher-better') ? 'gain' : 'loss';
}

/** Hvorfor farven er, som den er, i ord (til skærmlæsere og tooltip). */
export function toneText(semantics: Semantics, tone: 'gain' | 'loss' | ''): string {
  if (tone === 'gain') return 'bedre';
  if (tone === 'loss') return 'værre';
  return semantics === 'neutral' ? 'ingen vurdering' : 'uændret';
}
