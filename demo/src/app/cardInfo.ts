/**
 * Det, et nøgletalskort siger ud over tallet: status (foreløbigt, skøn, ukendt) og forklaringen bag ⓘ. Rene funktioner
 * af ordbogen (dictionary.ts) og periodens rapport, så de kan testes uden DOM. Ukendt står som ukendt, aldrig som 0.
 */
import { formatKr, formatTenths, marginTenths, type Range } from '@reel/engine';
import { contribution, dayYear, figures, periodProfit, trust } from '@reel/screens';
import { toneText } from './dictionary.ts';
import { format, type Change, type Metric, type Rep } from './metrics.ts';

/** text: kort mærke på kortet; detail: hvad der tælles, som forklaring i tooltip og for skærmlæsere (og under ⓘ). */
export type CardStatus = { level: 'preliminary' | 'estimated' | 'unknown'; text: string; detail: string } | null;

/** Status til kortet: ukendt (ingen data), foreløbigt (omkostninger mangler) eller skøn. null: intet at sige. */
export function statusOf(m: Metric, rep: Rep | null, value: number | null): CardStatus {
  if (!rep || value === null) { const text = m.aggregation === 'ratio' && rep ? 'Ukendt: ingen nævner i perioden' : 'Ukendt: ingen data for perioden'; return { level: 'unknown', text, detail: text }; }
  if (!m.needsCosts) return null;
  const t = trust(rep.report);
  if (t.level === 'preliminary') return { level: 'preliminary', text: 'Foreløbigt', detail: t.missing > 0 ? `Foreløbigt: ${t.missing} ${t.missing === 1 ? 'omkostning' : 'omkostninger'} mangler` : 'Foreløbigt: salg holdt ude' };
  if (t.level === 'estimated') return { level: 'estimated', text: 'Indeholder skøn', detail: `Indeholder skøn: ${t.estimated} ${t.estimated === 1 ? 'omkostning' : 'omkostninger'} skønnet` };
  return null;
}

export interface InfoRow { label: string; value: string }

/** Hvad der mangler i perioden, i klar tekst, efter motorens egen tælling. */
export function missingNow(m: Metric, rep: Rep | null, brief = false): string {
  if (!rep) return 'Ingen data for perioden.';
  if (!m.needsCosts) return m.missing;
  const t = trust(rep.report);
  const now = t.level === 'preliminary'
    ? `${t.missing} omkostningsbeløb mangler, og ${formatKr(t.heldOut)} salg er holdt ude.`
    : t.level === 'estimated' ? `Intet mangler, men ${t.estimated} beløb er skøn.` : 'Intet mangler i perioden.';
  return brief ? now : `${now} ${m.missing}`;
}

/** Rækkerne bag ⓘ: betydning, beregning, omkostninger inkl./ekskl., datakilde, periode, hvad der mangler og opdateret hvornår. */
export function infoRows(m: Metric, input: { rep: Rep | null; a: Range | null; b: Range | null; today: string; aText: string; bText: string }): InfoRow[] {
  const { rep, a, b, today } = input;
  const period = a ? `${input.aText}${b ? ` mod ${input.bText}` : ''}. ${m.period}` : m.period;
  return [
    { label: 'Betydning', value: m.meaning },
    { label: 'Beregning', value: m.ratio ? `${m.calculation} Tæller: ${m.ratio.numerator}. Nævner: ${m.ratio.denominator}.` : m.calculation },
    { label: 'Omkostninger', value: m.costs },
    { label: 'Datakilde', value: m.source },
    { label: 'Periode', value: period },
    { label: 'Hvad mangler', value: missingNow(m, rep) },
    { label: 'Opdateret', value: `Data til og med ${dayYear(today)}. Demodata; en rigtig forbindelse viser tidspunktet for seneste synkronisering.` },
  ];
}

/** Ændringens vurdering i ord til skærmlæsere og tooltip: "−10,6 % · værre" eller "+450 kr. · ingen vurdering". */
export const changeSummary = (m: Metric, change: Change): string => `${change.text} · ${toneText(m.semantics, change.tone)}`;

const kr = (ore: number): string => formatKr(ore);
const minus = (label: string, ore: number): string => ` − ${label} ${kr(ore)}`;

/**
 * Regnestykket med periodens faktiske beløb, i hele øre ("Omsætning 21.662,35 kr. − vareforbrug …"). Bruger de samme
 * felter som motoren, så ledene summerer til tallet på kortet. null: kortet har intet at regne (ingen data, eller et
 * nøgletal uden regnestykke ud over definitionen).
 */
export function calcFor(m: Metric, rep: Rep | null): string | null {
  if (!rep) return null;
  const r = rep.report;
  const t = r.totals;
  const orders = figures(r).orders;
  const fees = t.paymentFee + t.packaging + t.pickPack;
  switch (m.id) {
    case 'sales': return `Kunderne betalte ${kr(t.paidGross)} − refunderet ${kr(t.refundGross)} − moms ${kr(t.vat)} = ${kr(t.net)}`;
    case 'profit':
      return `Omsætning ${kr(t.net)}${minus('vareforbrug', t.cogs)}${minus('fragt', t.shipping)}${minus('gebyrer og pakning', fees)}${minus('annoncer', r.adsTotal)}${minus('faste udgifter', r.fixed)}${minus('salg holdt ude', t.heldOut)} = ${kr(periodProfit(r))}`;
    case 'contribution':
      return `Omsætning ${kr(t.net)}${minus('vareforbrug', t.cogs)}${minus('fragt', t.shipping)}${minus('gebyrer og pakning', fees)}${minus('annoncer', r.adsTotal)}${minus('salg holdt ude', t.heldOut)} = ${kr(contribution(r))}`;
    case 'margin': return t.net === 0 ? null : `Resultat før skat ${kr(periodProfit(r))} ÷ omsætning ${kr(t.net)} = ${formatTenths(marginTenths(periodProfit(r), t.net) ?? 0)}`;
    case 'aov': return orders === 0 ? null : `Omsætning ${kr(t.net)} ÷ ${orders} ordrer = ${kr(figures(r).orderValue ?? 0)}`;
    case 'orders': return `${orders} ordrer med salg i perioden.`;
    case 'mer': return r.adsTotal === 0 ? null : `Omsætning ${kr(t.net)} ÷ alle annoncer ${kr(r.adsTotal)} = ${((figures(r).mer ?? 0) / 100).toLocaleString('da-DK', { minimumFractionDigits: 2 })}`;
    case 'roas': return !rep.meta || rep.meta.roas === null ? null : `Værdi Meta tilskriver ${kr(rep.meta.value)} ÷ Metas forbrug ${kr(rep.meta.spend)} = ${(rep.meta.roas / 100).toLocaleString('da-DK', { minimumFractionDigits: 2 })}`;
    case 'cogs': return `Kostpris på de solgte varer, efter returer på lager: ${kr(t.cogs)}`;
    case 'shipping': return `Fragtomkostninger på periodens ordrer: ${kr(t.shipping)}`;
    case 'paymentFee': return `Betalingsgebyrer på periodens ordrer: ${kr(t.paymentFee)}`;
    case 'fees': return `Betalingsgebyrer ${kr(t.paymentFee)} + emballage ${kr(t.packaging)} + pluk/pak ${kr(t.pickPack)} = ${kr(fees)}`;
    case 'refunds': return `Refunderet i perioden, inkl. moms: ${kr(t.refundGross)}`;
    case 'fixed': return `Registrerede faste udgifter i perioden: ${kr(r.fixed)}`;
    case 'ads': return `Annoncer i perioden, alle kanaler: ${kr(r.adsTotal)}`;
    case 'cpo': return orders === 0 ? null : `Annoncer ${kr(r.adsTotal)} ÷ ${orders} ordrer = ${kr(Math.round(r.adsTotal / orders))}`;
    default: return null;
  }
}

/** Den korte tekst i informationsboksen: hvad det betyder, regnestykket, kilden og det vigtigste, der mangler. */
export interface InfoContent {
  meaning: string;
  calc: string | null;
  source: string;
  /** Kun når noget mangler, er skønnet eller ukendt; ellers null, så boksen ikke fyldes med "intet mangler". */
  important: string | null;
  /** "Mod de 30 dage før: 6.374 kr. → 5.696 kr. (−10,6 %)". */
  versus: string | null;
}

export function infoContent(m: Metric, input: { rep: Rep | null; now: number | null; before: number | null; change: Change | null; bText: string | null }): InfoContent {
  const { rep, now, before, change, bText } = input;
  const status = statusOf(m, rep, now);
  const fmt = (n: number | null): string => (n === null ? '–' : format(m, n, true));
  return {
    meaning: m.meaning,
    calc: calcFor(m, rep) ?? (m.ratio ? `${m.ratio.numerator} ÷ ${m.ratio.denominator}.` : m.calculation),
    source: m.source,
    important: !rep ? 'Der er ingen data for perioden.' : status && status.level !== 'unknown' ? missingNow(m, rep, true) : status ? status.text : null,
    versus: bText && change && before !== null ? `Mod ${bText}: ${fmt(before)} → ${fmt(now)} · ${change.text}` : null,
  };
}
