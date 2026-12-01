/**
 * Kampagnen: en periode, der allerede er kørt, mod samme periode året før, og hvor forskellen mellem
 * salget og dækningsbidraget blev af. Alle beløb kommer fra motorens rapporter og er hele øre.
 */
import { formatKr, type IsoDate, type Ore, type PeriodReport, type Range } from '@reel/engine';
import { periodProfit, profitBridge, type BridgeKey, type BridgeStep } from './bridge.ts';
import { periodState, type PeriodState } from './compare.ts';
import { presetPair, type Pair } from './presets.ts';

export const CAMPAIGN_KEYS = ['optakt', 'black-week', 'sidste-aar', 'egen'] as const;
export type CampaignKey = (typeof CAMPAIGN_KEYS)[number];

export const CAMPAIGN_NAMES: Record<CampaignKey, string> = {
  optakt: 'Optakt til Black Friday', 'black-week': 'Black Friday-ugen (Black Week)', 'sidste-aar': 'De seneste 30 dage', egen: 'Egen periode',
};

export interface Campaign {
  key: CampaignKey;
  /** A = i år, B = året før. */
  pair: Pair;
  states: readonly [PeriodState, PeriodState];
  /** Kun en periode, der er kørt og har data i begge år, kan undersøges. */
  ready: boolean;
}

/** Perioden og dens to datoer. `recent` er de seneste 30 dage; `custom` er brugerens egen periode i år. */
export function campaign(
  key: CampaignKey, recent: Range, today: IsoDate, covered: readonly Range[], custom: Range = recent,
): Campaign {
  const pair = key === 'optakt' || key === 'black-week' ? presetPair(key, recent, today)
    : presetPair('sidste-aar', key === 'egen' ? custom : recent, today);
  const states = [periodState(pair.a, today, covered), periodState(pair.b, today, covered)] as const;
  return { key, pair, states, ready: states.every((s) => s === 'data') };
}

/** Dækningsbidrag: det, salget efterlader til faste udgifter og fortjeneste. */
export const contribution = (report: PeriodReport): Ore => periodProfit(report) + report.fixed;

export interface Change { now: Ore; before: Ore; change: Ore }
const change = (now: Ore, before: Ore): Change => ({ now, before, change: now - before });

export interface CampaignResult {
  sales: Change;
  contribution: Change;
  fixed: Change;
  profit: Change;
  /** Salgets ændring minus dækningsbidragets: det af mersalget, der ikke blev til dækningsbidrag. */
  gap: Ore;
  /** Posterne bag forskellen, størst først. Deres virkninger summerer til −gap, til øre. */
  costs: BridgeStep[];
}

export function campaignResult(now: PeriodReport, before: PeriodReport): CampaignResult {
  const sales = change(now.totals.net, before.totals.net);
  const kept = change(contribution(now), contribution(before));
  return {
    sales, contribution: kept,
    fixed: change(now.fixed, before.fixed),
    profit: change(periodProfit(now), periodProfit(before)),
    gap: sales.change - kept.change,
    costs: profitBridge(now, before).filter((s) => s.key !== 'sales' && s.key !== 'fixed')
      .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)),
  };
}

const kr = (ore: Ore) => formatKr(Math.abs(ore));
const moved = (ore: Ore) => (ore > 0 ? `steg ${kr(ore)}` : ore < 0 ? `faldt ${kr(ore)}` : 'var uændret');
const sentence = (text: string) => (text.endsWith('.') ? text : `${text}.`);

/** Svaret på "gav perioden mere fortjeneste end sidste år?". */
export function profitAnswer({ profit }: CampaignResult): string {
  if (profit.change === 0) return 'Fortjenesten var den samme som sidste år.';
  return `${profit.change > 0 ? 'Ja' : 'Nej'}. Fortjenesten var ${kr(profit.change)} ${profit.change > 0 ? 'højere' : 'lavere'} end sidste år.`;
}

/** Forskellen i ord: først hvad der skete, så det, man kan trykke på. */
export function gapSentence({ sales, contribution: kept, gap }: CampaignResult): { happened: string; open: string } {
  const joined = sales.change > 0 && kept.change > 0 && gap > 0 ? 'men dækningsbidraget steg kun' : null;
  // Beløb slutter på "kr.", så sætningen får ikke et punktum mere.
  const happened = joined
    ? `Salget steg ${kr(sales.change)}, ${joined} ${kr(kept.change)}`
    : sentence(`Salget ${moved(sales.change)}, ${sales.change > 0 && kept.change < 0 ? 'men' : 'og'} dækningsbidraget ${moved(kept.change)}`);
  const open = gap === 0 ? 'Se posterne bag'
    : joined ? `Se, hvor de øvrige ${kr(gap)} gik hen`
      : sales.change > 0 && gap > 0 ? `Se, hvor forskellen på ${kr(gap)} blev af`
        : `Se, hvad forskellen på ${kr(gap)} består af`;
  return { happened, open };
}

export type ThreadKey = BridgeKey | 'base' | 'end';

/** Én tråd: hvor meget den dækker, hvor den kommer fra, og hvor den ender. */
export interface Thread { ore: Ore; from: ThreadKey; to: ThreadKey }

export interface Flow {
  /** Så meget en hel tråd dækker. */
  unit: Ore;
  /** Fra venstre mod højre. De, der går fra, ligger yderst til højre; først nævnte post yderst. */
  threads: Thread[];
  /** Det, der kommer til: lavere udgifter og mersalg. */
  joins: { key: BridgeKey; ore: Ore }[];
  /** Det, der går fra, størst først: højere udgifter og mindre salg. */
  leaves: { key: BridgeKey; ore: Ore }[];
}

/** En rund trådværdi (1, 2, 2,5 eller 5 gange ti i kroner), så der højst bliver omkring `most` tråde. */
export function threadUnit(total: Ore, most: number): Ore {
  const wanted = Math.max(1, total / 100 / most);
  const power = 10 ** Math.floor(Math.log10(wanted));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= wanted)!;
  return Math.round(step * power) * 100;
}

/**
 * Trådene fra dækningsbidraget sidste år til i år. null, når et af de to er negativt: så kan det ikke
 * tegnes som tråde, og kun listen vises.
 */
export function campaignFlow(result: CampaignResult, most = 60): Flow | null {
  const { before, now } = result.contribution;
  if (before < 0 || now < 0) return null;
  const signed: { key: BridgeKey; ore: Ore }[] = [
    ...result.costs.map((s) => ({ key: s.key, ore: s.effect })),
    // Mersalget står til sidst, så dets tråde ligger yderst og er dem, udgifterne tager af.
    ...(result.sales.change === 0 ? [] : [{ key: 'sales' as const, ore: result.sales.change }]),
  ];
  const joins = signed.filter((s) => s.ore > 0);
  const leaves = signed.filter((s) => s.ore < 0).map((s) => ({ key: s.key, ore: -s.ore }))
    .sort((a, b) => b.ore - a.ore);
  const total = before + joins.reduce((a, j) => a + j.ore, 0);
  const unit = threadUnit(total, most);

  // Samme stribe delt to gange: efter hvor den kommer fra, og efter hvor den ender.
  const sources: [ThreadKey, Ore][] = [['base', before], ...joins.map((j) => [j.key, j.ore] as [ThreadKey, Ore])];
  const targets: [ThreadKey, Ore][] = [['end', now], ...[...leaves].reverse().map((l) => [l.key, l.ore] as [ThreadKey, Ore])];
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
  return { unit, threads, joins, leaves };
}
