/**
 * "Kan jeg stole på tallene?" og "Hvad bør jeg undersøge?". Rene opsummeringer af motorens rapporter:
 * intet gættes, og en sammenhæng bliver aldrig til en årsag.
 */
import { formatKr, formatTenths, marginTenths, type Ore, type PeriodReport, type ProductRow } from '@reel/engine';
import { periodProfit, profitBridge, signedKr } from './bridge.ts';
import { contribution } from './campaign.ts';
import { plural } from './format.ts';

export type TrustLevel = 'complete' | 'estimated' | 'preliminary';

export interface Trust {
  level: TrustLevel;
  /** Andel af omkostningsbeløbene, der er faktiske, i hele procent rundet ned. */
  actualPercent: number;
  actual: number;
  estimated: number;
  missing: number;
  estimatedOre: Ore;
  heldOut: Ore;
  headline: string;
  detail: string;
}

export function trust(report: PeriodReport): Trust {
  const { actual, estimated, missing } = report.dataQuality;
  const all = actual + estimated + missing;
  const heldOut = report.totals.heldOut;
  const level: TrustLevel = missing > 0 || heldOut > 0 ? 'preliminary' : estimated > 0 ? 'estimated' : 'complete';
  const headline = level === 'preliminary' ? 'Foreløbige tal' : level === 'estimated' ? 'Tallene hviler delvist på skøn' : 'Alle omkostninger er kendte';
  const detail = level === 'preliminary'
    ? `${formatKr(heldOut)} salg er holdt ude, fordi en omkostning mangler.`
    : level === 'estimated' ? `${formatKr(report.estimatedCosts)} af udgifterne er skøn, mest betalingsgebyrer.` : 'Intet mangler, og intet er skønnet.';
  return { level, actualPercent: all ? Math.floor((actual * 100) / all) : 0, actual, estimated, missing, estimatedOre: report.estimatedCosts, heldOut, headline, detail };
}

export type LeadKind = 'data' | 'cost' | 'ads' | 'product' | 'returns' | 'good';

export interface Lead {
  kind: LeadKind;
  title: string;
  /** Hvad der ses i tallene. Ikke hvorfor det skete. */
  observed: string;
  /** Hvad man kan undersøge, og hvad man kan overveje næste gang. */
  check: string;
  /** Beløbet bag, til rangering. */
  weight: Ore;
  href: string;
  action: string;
}

const adsShare = (r: PeriodReport) => marginTenths(r.adsTotal, r.totals.net);

/** Højst `most` ting at undersøge, den største først. Manglende data står altid øverst. */
export function leads(now: PeriodReport, before: PeriodReport, names: { a: string; b: string }, openRefunds = 0, most = 4): Lead[] {
  const found: Lead[] = [];
  const difference = contribution(now) - contribution(before);
  if (now.totals.heldOut > 0) {
    const lacking = new Set(now.orders.flatMap((o) => o.result.order.lines.filter((l) => l.unitCost.ore === null).map((l) => l.title)));
    found.push({
      kind: 'data', title: 'Udfyld de manglende kostpriser først', weight: Number.MAX_SAFE_INTEGER,
      observed: `${formatKr(now.totals.heldOut)} salg er ikke regnet med${lacking.size ? ` (${[...lacking].join(', ')})` : ''}.`,
      check: 'Indtil prisen er skrevet, er fortjenesten for lav eller for høj, og forklaringen kan skifte.',
      href: '#/omkostninger', action: 'Udfyld kostpriser',
    });
  }
  const worst = profitBridge(now, before).filter((s) => !['sales', 'heldOut'].includes(s.key) && s.effect < 0)
    .sort((a, b) => a.effect - b.effect);
  const ads = worst.find((s) => s.key === 'ads');
  const share = { now: adsShare(now), before: adsShare(before) };
  if (ads && share.now !== null && share.before !== null && share.now > share.before) {
    found.push({
      kind: 'ads', title: 'Annoncerne fyldte mere af salget', weight: -ads.effect,
      observed: `Annoncer tog ${formatTenths(share.now)} af salget mod ${formatTenths(share.before)} i ${names.b} (${signedKr(ads.effect)}).`,
      check: 'Se, hvilke kampagner der brugte mere, før du øger budgettet næste gang. Tallene viser ikke, om annoncerne skabte salget.',
      href: '#/meta', action: 'Se kampagnerne',
    });
  }
  const goods = worst.find((s) => s.key === 'cogs');
  const salesChange = now.totals.net - before.totals.net;
  const goodsShare = { now: marginTenths(now.totals.cogs, now.totals.net), before: marginTenths(before.totals.cogs, before.totals.net) };
  if (goods && goodsShare.now !== null && goodsShare.before !== null && goodsShare.now > goodsShare.before) {
    found.push({
      kind: 'cost', title: 'Varekøbet voksede hurtigere end salget', weight: -goods.effect,
      observed: `Varekøb udgjorde ${formatTenths(goodsShare.now)} af salget mod ${formatTenths(goodsShare.before)} (salget ${salesChange >= 0 ? 'steg' : 'faldt'} ${formatKr(Math.abs(salesChange))}).`,
      check: 'Tjek rabatter, nye indkøbspriser og hvilke varer der blev solgt flere af.',
      href: '#/produkter', action: 'Se varerne',
    });
  }
  const moved = productMoves(now, before);
  const down = moved.find((m) => m.change < 0);
  if (down) {
    found.push({
      kind: 'product', title: `${down.title} gav mindre`, weight: -down.change,
      observed: `${down.title} efterlod ${formatKr(down.now)} mod ${formatKr(down.before)} i ${names.b} efter annoncer (${down.unitsNow} mod ${down.unitsBefore} stk.).`,
      check: 'Se, om det skyldes færre solgte, mere rabat, højere kostpris eller returer.',
      href: `#/produkt/${down.productId}`, action: `Se ${down.title.toLowerCase()}`,
    });
  }
  const up = moved.find((m) => m.change > 0);
  if (up && difference > 0) {
    found.push({
      kind: 'good', title: `${up.title} trak mest op`, weight: up.change,
      observed: `${up.title} efterlod ${signedKr(up.change)} mere efter annoncer.`,
      check: 'Overvej, om varen skal have plads i næste kampagne, og tjek lageret.', href: `#/produkt/${up.productId}`, action: `Se ${up.title.toLowerCase()}`,
    });
  }
  const shipping = worst.find((s) => s.key === 'shipping' || s.key === 'fees');
  if (shipping) {
    found.push({
      kind: 'cost', title: shipping.label, weight: -shipping.effect,
      observed: `${shipping.label}: ${signedKr(shipping.effect)} i forhold til ${names.b}.`,
      check: 'Sammenhold med antal ordrer. Flere ordrer giver flere pakker; en højere pris pr. pakke er noget andet.',
      href: '#/omkostninger?sektion=udgifter', action: 'Se udgiftssatser',
    });
  }
  if (openRefunds > 0) {
    found.push({
      kind: 'returns', title: 'Vent med den endelige dom', weight: 0,
      observed: `${plural(openRefunds, 'ordre', 'ordrer')} i ${names.a} kan stadig blive returneret.`,
      check: 'Tallet for den nyeste periode kan falde, når returerne kommer.', href: '#/ordrer', action: 'Se ordrerne',
    });
  }
  const ordered = found.sort((a, b) => b.weight - a.weight);
  const returns = ordered.find((l) => l.kind === 'returns');
  const top = ordered.slice(0, most);
  return returns && !top.includes(returns) ? [...top.slice(0, most - 1), returns] : top;
}

export interface ProductMove { productId: string; title: string; now: Ore; before: Ore; change: Ore; unitsNow: number; unitsBefore: number }

/** Varernes ændring efter annoncer, størst fald og stigning først efter størrelse. */
export function productMoves(now: PeriodReport, before: PeriodReport): ProductMove[] {
  const of = (rows: ProductRow[], id: string) => rows.find((r) => r.productId === id);
  const ids = [...new Set([...now.products, ...before.products].map((r) => r.productId))];
  return ids.map((productId) => {
    const [a, b] = [of(now.products, productId), of(before.products, productId)];
    return {
      productId, title: (a ?? b)!.title, now: a?.after ?? 0, before: b?.after ?? 0, change: (a?.after ?? 0) - (b?.after ?? 0),
      unitsNow: a?.units ?? 0, unitsBefore: b?.units ?? 0,
    };
  }).sort((x, y) => Math.abs(y.change) - Math.abs(x.change) || x.title.localeCompare(y.title, 'da'));
}

/** Svaret i én sætning om resultatet før skat (samme begreb som hovedtallet): mere eller mindre end i sammenligningen? */
export function verdict(now: PeriodReport, before: PeriodReport, bName: string): string {
  const change = periodProfit(now) - periodProfit(before);
  if (change === 0) return `Resultat før skat er det samme som i ${bName}.`;
  return `Resultat før skat er ${formatKr(Math.abs(change))} ${change > 0 ? 'højere' : 'lavere'} end i ${bName}.`;
}

/** Samme svar for dækningsbidraget: det begreb, vandfaldet under "Hvad ændrede sig?" regner med. */
export function contributionVerdict(now: PeriodReport, before: PeriodReport, bName: string): string {
  const change = contribution(now) - contribution(before);
  if (change === 0) return `Dækningsbidraget er det samme som i ${bName}.`;
  return `Dækningsbidraget ${change > 0 ? 'steg' : 'faldt'} ${formatKr(Math.abs(change))} mod ${bName}.`;
}
