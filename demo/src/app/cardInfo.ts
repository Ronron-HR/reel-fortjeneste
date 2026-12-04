/**
 * Det, et nøgletalskort siger ud over tallet: status (foreløbigt, skøn, ukendt) og forklaringen bag ⓘ. Rene funktioner
 * af ordbogen (dictionary.ts) og periodens rapport, så de kan testes uden DOM. Ukendt står som ukendt, aldrig som 0.
 */
import { formatKr, type Range } from '@reel/engine';
import { dayYear, trust } from '@reel/screens';
import { toneText } from './dictionary.ts';
import type { Change, Metric, Rep } from './metrics.ts';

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
export function missingNow(m: Metric, rep: Rep | null): string {
  if (!rep) return 'Ingen data for perioden.';
  if (!m.needsCosts) return m.missing;
  const t = trust(rep.report);
  const now = t.level === 'preliminary'
    ? `${t.missing} omkostningsbeløb mangler, og ${formatKr(t.heldOut)} salg er holdt ude.`
    : t.level === 'estimated' ? `Intet mangler, men ${t.estimated} beløb er skøn.` : 'Intet mangler i perioden.';
  return `${now} ${m.missing}`;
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
