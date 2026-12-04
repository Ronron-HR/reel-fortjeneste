/**
 * "Hvad har jeg råd til?": den mindste model, der kan vise forskellen på fortjeneste og penge på kontoen.
 * Alt er hele øre. Resultatet er en forventning ud fra de tal, butiksejeren selv sætter, ikke en garanti.
 * Annoncer tælles kun én gang: budgettet er med her, og ikke også i de øvrige betalinger.
 */
import type { Ore } from '@reel/engine';
import type { BridgeKey } from './bridge.ts';
import { threadUnit, type Flow, type Thread, type ThreadKey } from './campaign.ts';

export interface AffordInput {
  /** Penge på kontoen i dag. */
  cash: Ore;
  /** Penge, der kommer ind inden for perioden (udbetalinger). */
  incoming: Ore;
  /** Kendte betalinger i perioden, uden annoncer og moms. Et positivt beløb. */
  payments: Ore;
  /** Moms, der skal betales i perioden. Et positivt beløb. */
  vat: Ore;
  /** Varekøb, butiksejeren overvejer. */
  inventory: Ore;
  /** Annoncebudget i perioden. */
  ads: Ore;
  /** Det mindste, der skal stå på kontoen. */
  reserve: Ore;
}

export type AffordLevel = 'trygt' | 'stramt' | 'mangler';

export interface AffordResult {
  /** Penge tilbage på kontoen efter alt det ovenstående. Kan være negativ. */
  remaining: Ore;
  /** Pladsen over den ønskede reserve. Negativ, når reserven ikke holder. */
  room: Ore;
  level: AffordLevel;
}

export function afford(input: AffordInput): AffordResult {
  const remaining = input.cash + input.incoming - input.payments - input.vat - input.inventory - input.ads;
  const room = remaining - input.reserve;
  return { remaining, room, level: remaining < 0 ? 'mangler' : room < 0 ? 'stramt' : 'trygt' };
}

/** Tråde fra pengene i dag til det, der er tilbage. null, når pengene ikke slår til (så kan det ikke tegnes). */
export function fundsFlow(start: Ore, leaves: { key: BridgeKey; ore: Ore }[], most = 60): Flow | null {
  const out = leaves.filter((l) => l.ore > 0).sort((a, b) => b.ore - a.ore);
  const end = start - out.reduce((sum, l) => sum + l.ore, 0);
  if (start <= 0 || end < 0) return null;
  const unit = threadUnit(start, most);
  const sources: [ThreadKey, Ore][] = [['base', start]];
  const targets: [ThreadKey, Ore][] = [['end', end], ...[...out].reverse().map((l) => [l.key, l.ore] as [ThreadKey, Ore])];
  const threads: Thread[] = [];
  let [s, t] = [0, 0];
  let [left, kept] = [sources[0]![1], targets[0]![1]];
  while (s < sources.length && t < targets.length) {
    if (left === 0) { left = sources[++s]?.[1] ?? 0; continue; }
    if (kept === 0) { kept = targets[++t]?.[1] ?? 0; continue; }
    const ore = Math.min(unit, left, kept);
    threads.push({ ore, from: sources[s]![0], to: targets[t]![0] });
    left -= ore;
    kept -= ore;
  }
  return { unit, threads, joins: [], leaves: out };
}

export interface AdsMargin {
  /** Andelen af omsætningen ekskl. moms, der er tilbage efter varekøb, fragt og gebyrer, men før annoncer (0 til 1). */
  margin: number;
  /** Så mange kroner omsætning ekskl. moms skal hver annoncekrone mindst give for at dække sig selv. */
  breakEven: number;
}

/** Ud fra en periodes omsætning ekskl. moms, dækningsbidrag (efter annoncer) og annoncer. null, når der ikke er noget at regne på. */
export function adsMargin(net: Ore, contributionAfterAds: Ore, ads: Ore): AdsMargin | null {
  if (net <= 0) return null;
  const margin = (contributionAfterAds + ads) / net;
  return margin > 0 ? { margin, breakEven: 1 / margin } : null;
}

/** Forventet virkning på dækningsbidraget af ekstra annoncer, hvis hver krone giver `salesPerKr` kr. omsætning ekskl. moms. */
export const adsEffect = (extraAds: Ore, salesPerKr: number, margin: number): Ore => Math.round(extraAds * (salesPerKr * margin - 1));
