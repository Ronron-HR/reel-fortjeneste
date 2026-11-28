/**
 * Hvorfor en ordre gav tab, og hvad ejeren kan gøre. Rene funktioner oven på motorens resultater:
 * ingen beløb ændres, de grupperes og forklares kun.
 */
import {
  adEfficiency, allocate, formatKr, formatTenths, marginTenths, sumTotals, type Ore, type OrderEvent, type OrderResult, type PeriodOrder, type PeriodReport,
} from '@reel/engine';
import { change, kpis, lossOrders } from './model.ts';

export type Cause = 'smaa' | 'refusion' | 'annoncer';

export interface CauseParts {
  cause: Cause;
  /** Det, refusionerne trak fra resultatet (inkl. returfragt og tilbageført kostpris). */
  refund: Ore;
  /** Annonceudgiften på ordren. */
  ads: Ore;
  /** Fragt, betalingsgebyr, emballage og pluk/pak ved salget. */
  costs: Ore;
}

const after = (events: readonly OrderEvent[]) => events.reduce((a, e) => a + e.totals.after, 0);

/** Den post, der flyttede mest: refusion, annoncer eller ordrens egne omkostninger (i den rækkefølge ved lighed). */
export function lossCause(events: readonly OrderEvent[]): CauseParts {
  const sale = sumTotals(events.filter((e) => e.kind === 'sale').map((e) => e.totals));
  const refund = 0 - after(events.filter((e) => e.kind === 'refund'));
  const ads = sale.ads;
  const costs = sale.shipping + sale.paymentFee + sale.packaging + sale.pickPack;
  const largest = Math.max(refund, ads, costs);
  const cause = largest <= 0 ? 'smaa' : refund === largest ? 'refusion' : ads === largest ? 'annoncer' : 'smaa';
  return { cause, refund, ads, costs };
}

/** Én sætning om den største årsag. Kun for en ordre med kendt tab. */
export function whyLoss(result: OrderResult): string | null {
  const { events, missing } = result;
  const total = after(events);
  if (missing.length > 0 || total >= 0) return null;
  const { cause, refund, ads, costs } = lossCause(events);
  const sale = events[0]!.totals;

  if (cause === 'refusion') {
    const refunds = events.slice(1);
    const gross = refunds.reduce((a, e) => a + e.totals.refundGross, 0);
    const freight = refunds.reduce((a, e) => a + (e.refund?.returnShipping?.ore ?? 0), 0);
    const what = [gross > 0 ? `refusionen på ${formatKr(gross)}` : 'returneringen', freight > 0 && `returfragt (${formatKr(freight)})`]
      .filter(Boolean).join(' og ');
    const first = what[0]!.toUpperCase() + what.slice(1);
    if (sale.after > 0) return `${first} vendte en fortjeneste på ${formatKr(sale.after)} til tab.`;
    if (sale.after === 0) return `${first} gjorde en ordre uden overskud til et tab.`;
    return `Ordren gav allerede tab ved salget, og ${what} gjorde tabet ${formatKr(refund)} større.`;
  }
  if (cause === 'annoncer') {
    const left = total + ads;
    const spent = events.length > 1 ? 'vare, fragt, gebyr, pakning og refusion' : 'vare, fragt, gebyr og pakning';
    return left > 0
      ? `Annoncerne den dag kostede ${formatKr(ads)} på ordren, mere end de ${formatKr(left)}, der var tilbage efter ${spent}.`
      : `Annoncerne den dag kostede ${formatKr(ads)} på ordren, og der var intet tilbage efter ${spent} til at betale dem.`;
  }
  const net = sale.net;
  if (net <= 0) return 'Ordren gav intet salg uden moms, så alle omkostninger blev til tab.';
  if (costs <= 0) return `Varen kostede ${formatKr(sale.cogs)}, mere end ordren solgte for uden moms (${formatKr(net)}).`;
  const share = costs * 2 > net ? 'over halvdelen' : `${Math.floor((costs * 100) / net)} %`;
  return `Ordren er for lille: fragt, pakning og gebyr (${formatKr(costs)}) æder ${share} af salget på ${formatKr(net)} uden moms.`;
}

/** Så mange procentpoint over den typiske andel skal varekøbet ligge, før kostprisen kaldes høj. */
export const HIGH_COST_POINTS = 10;

const listPrice = (order: OrderResult['order']): Ore =>
  Math.round((order.lines.reduce((a, l) => a + l.listGross, 0) * 4) / 5);

/** Varekøbets typiske andel af listeprisen uden moms, regnet på alle komplette ordrer. */
export function typicalCostShare(orders: readonly OrderResult[]): number {
  const complete = orders.filter((o) => o.missing.length === 0);
  const list = complete.reduce((a, o) => a + listPrice(o.order), 0);
  return list > 0 ? complete.reduce((a, o) => a + o.events[0]!.totals.cogs, 0) / list : 0;
}

export type Contribution = { cause: 'rabat' | 'kostpris'; text: string };

/**
 * Rabat og høj kostpris, når de spiller ind på et kendt tab. De står ved siden af den største årsag
 * og ændrer hverken den eller tab-analysens grupper.
 */
export function otherReasons(result: OrderResult, typical: number): Contribution[] {
  const { order, events, missing } = result;
  const loss = 0 - after(events);
  if (missing.length > 0 || loss <= 0) return [];
  const found: Contribution[] = [];
  const discount = Math.round((order.lines.reduce((a, l) => a + l.discountGross, 0) * 4) / 5);
  if (discount * 2 >= loss) {
    const size = discount >= loss ? 'mindst lige så meget som hele tabet' : 'mindst halvdelen af tabet';
    found.push({ cause: 'rabat', text: `Rabat: der blev givet ${formatKr(discount)} i rabat uden moms, ${size} på ${formatKr(loss)}` });
  }
  const list = listPrice(order);
  const cogs = events[0]!.totals.cogs;
  if (list > 0 && cogs / list >= typical + HIGH_COST_POINTS / 100) {
    const excess = cogs - Math.round(typical * list);
    // Kun uden refusion kan man sige, hvad en typisk kostpris havde givet.
    const effect = order.refunds.length === 0 && excess > loss
      ? 'Med en typisk kostpris havde ordren givet overskud.'
      : `Det er ${formatKr(excess)} mere end typisk.`;
    found.push({
      cause: 'kostpris',
      text: `Høj kostpris: varekøbet var ${formatKr(cogs)}, ${Math.round((cogs * 100) / list)} % af prisen uden moms før rabat (typisk ${Math.round(typical * 100)} %). ${effect}`,
    });
  }
  return found;
}

/** Så mange komplette ordrer skal der til, før et gennemsnit vises. */
export const MIN_ORDERS = 5;

export interface BreakEven {
  /** Salg uden moms, en gennemsnitlig ordre mindst skal have for at give overskud. */
  minimum: Ore;
  /** Samme beløb med 25 % moms. */
  gross: Ore;
  /** Antal komplette ordrer bag gennemsnittet. */
  orders: number;
  /** Gennemsnitlig fragt, gebyr, emballage og pluk/pak pr. ordre. */
  costs: Ore;
  /** Annonceudgift pr. ordre: al annonceudgift delt på alle salg. */
  ads: Ore;
  /** Hvor mange procent af salget der er tilbage efter varens kostpris. */
  kept: number;
}

/**
 * (gennemsnitlige ordreomkostninger + annoncer pr. ordre) / andelen efter varekøb. Rundet op.
 * null, når der er under MIN_ORDERS komplette salg, eller varen koster mindst lige så meget, som den sælges for.
 */
export function breakEvenOrder(report: Pick<PeriodReport, 'orders' | 'adsTotal'>): BreakEven | null {
  const sold = report.orders.filter((o) => o.hasSale);
  const complete = sold.filter((o) => !o.incomplete);
  const sale = sumTotals(complete.map((o) => o.result.events[0]!.totals));
  const left = sale.net - sale.cogs;
  if (complete.length < MIN_ORDERS || left <= 0) return null;
  const costs = (sale.shipping + sale.paymentFee + sale.packaging + sale.pickPack) / complete.length;
  const ads = report.adsTotal / sold.length;
  const minimum = Math.ceil(((costs + ads) * sale.net) / left);
  return {
    minimum, gross: Math.ceil((minimum * 5) / 4), orders: complete.length,
    costs: Math.round(costs), ads: Math.round(ads), kept: Math.floor((left * 100) / sale.net),
  };
}

export const CAUSE_LABEL: Record<Cause, string> = { smaa: 'Små ordrer', refusion: 'Refusioner', annoncer: 'Annoncer' };

export interface LossGroup {
  cause: Cause;
  orders: PeriodOrder[];
  /** Gruppens samlede tab som positivt beløb. */
  loss: Ore;
  /** Andel af alt tab i hele procent; grupperne summerer til 100. */
  share: number;
}

const periodEvents = (order: PeriodOrder, report: PeriodReport) =>
  order.result.events.filter((e) => e.date >= report.from && e.date <= report.to);

/**
 * Periodens tabsordrer delt efter den største årsag. Hver ordre står i præcis én gruppe. Ordrer med
 * manglende data tælles ikke som tab og står for sig i `unknown`.
 */
export function lossGroups(report: PeriodReport) {
  const losses = lossOrders(report);
  const byCause = new Map<Cause, PeriodOrder[]>();
  for (const order of losses) {
    const { cause } = lossCause(periodEvents(order, report));
    byCause.set(cause, [...(byCause.get(cause) ?? []), order]);
  }
  const found = [...byCause].map(([cause, orders]) => ({
    cause, orders: orders.sort((a, b) => a.totals.after - b.totals.after),
    loss: 0 - orders.reduce((a, o) => a + o.totals.after, 0),
  })).sort((a, b) => b.loss - a.loss);
  const shares = found.length ? allocate(100, found.map((g) => g.loss)) : [];
  const groups: LossGroup[] = found.map((g, i) => ({ ...g, share: shares[i]! }));
  return {
    groups, count: losses.length, total: groups.reduce((a, g) => a + g.loss, 0),
    unknown: report.orders.filter((o) => o.hasSale && o.incomplete),
  };
}

/** Dage, hvor al annonceudgift var større end det, dagens salg gav efter vare- og ordreomkostninger. */
export function adLossDays(report: PeriodReport): number {
  const days = new Map<string, { ads: Ore; left: Ore; unknown: boolean }>();
  const of = (date: string) => days.get(date) ?? days.set(date, { ads: 0, left: 0, unknown: false }).get(date)!;
  for (const order of report.orders.filter((o) => o.hasSale)) {
    const sale = order.result.events[0]!;
    const entry = of(sale.date);
    entry.ads += sale.totals.ads;
    entry.left += sale.totals.before;
    entry.unknown ||= order.incomplete;
  }
  for (const { date, ore } of report.unallocatedDays) of(date).ads += ore;
  // En dag med manglende omkostninger kan ikke afgøres og tælles ikke med.
  return [...days.values()].filter((d) => !d.unknown && d.ads > d.left).length;
}

/** Ét konkret, beregnet forslag til en gruppe. */
export function suggestion(group: LossGroup, report: PeriodReport): string {
  const count = group.orders.length;
  if (group.cause === 'refusion') {
    return `${group.share} % af tabet kommer fra ordrer, hvor refusionen var den største årsag. Se hvilke produkter der returneres mest.`;
  }
  if (group.cause === 'annoncer') {
    const days = adLossDays(report);
    return days > 0
      ? `På ${days} ${days === 1 ? 'dag' : 'dage'} kostede annoncerne mere, end salget gav efter vare, fragt, gebyr og pakning. Overvej at skrue ned på den slags dage.`
      : `Annoncerne var den største årsag på ${count} ${count === 1 ? 'ordre' : 'ordrer'}. Tjek, om de annoncer tjener sig hjem.`;
  }
  const advice = 'Overvej en minimumsgrænse for gratis fragt eller pakketilbud.';
  const limit = breakEvenOrder(report);
  if (limit) {
    const small = report.orders.filter((o) => o.hasSale && !o.incomplete && o.result.events[0]!.totals.net < limit.minimum);
    const average = Math.round(small.reduce((a, o) => a + o.totals.after, 0) / small.length);
    if (small.length > 0 && average < 0) {
      return `Ordrer under ${formatKr(limit.minimum)} uden moms giver i gennemsnit tab (${small.length} ordrer, ${formatKr(average)} pr. ordre). ${advice}`;
    }
  }
  const net = Math.round(group.orders.reduce((a, o) => a + o.result.events[0]!.totals.net, 0) / count);
  return `Tabsordrerne her havde i gennemsnit et salg på ${formatKr(net)} uden moms. ${advice}`;
}

/** Måneden, datoen ligger i: fra den 1. til datoen. */
export const monthToDate = (today: string) => ({ from: `${today.slice(0, 7)}-01`, to: today });

export interface Forecast {
  /** Månedens navn, fx "november". */
  month: string;
  /** Reel fortjeneste fra den 1. til i dag. */
  profit: Ore;
  days: number;
  monthDays: number;
  /** Samme tempo resten af måneden: fortjeneste / dage gået × dage i måneden. */
  forecast: Ore;
}

const monthName = new Intl.DateTimeFormat('da-DK', { month: 'long', timeZone: 'UTC' });

/** `report` skal dække monthToDate(report.to). Lineært skøn; ingen sæson eller kommende udgifter. */
export function monthForecast(report: PeriodReport): Forecast {
  const today = new Date(`${report.to}T00:00:00Z`);
  const days = today.getUTCDate();
  const monthDays = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate();
  const profit = kpis(report).profit;
  return { month: monthName.format(today), profit, days, monthDays, forecast: Math.round((profit * monthDays) / days) };
}

export const WARNING_KEYS = ['margin', 'loss', 'ads', 'cost'] as const;
export type WarningKey = (typeof WARNING_KEYS)[number];

/** Grænser: margin i tiendedele procent, tab i øre, kostpris i antal linjer. Annoncer har regnet grænse. */
export type WarningRules = Record<WarningKey, { on: boolean; limit: number }>;

export const DEFAULT_WARNINGS: WarningRules = {
  margin: { on: false, limit: 200 }, loss: { on: false, limit: 5000 }, ads: { on: false, limit: 0 }, cost: { on: false, limit: 1 },
};

export interface Warning {
  key: WarningKey;
  text: string;
  /** En dato fra data: den seneste hændelse bag advarslen. */
  date: string;
  /** Adresse uden periode, fx "/tab". */
  path: string;
}

const latest = (dates: readonly string[]) => [...dates].sort().at(-1)!;

/** Udløste advarsler for periodens tal. */
export function warnings(report: PeriodReport, rules: WarningRules): Warning[] {
  const found: Warning[] = [];
  const dataDates = [
    ...report.orders.flatMap((o) => periodEvents(o, report).map((e) => e.date)),
    ...report.unallocatedDays.map((d) => d.date),
  ];
  if (dataDates.length === 0) return found;
  const until = latest(dataDates);
  const { margin } = kpis(report);
  if (rules.margin.on && margin !== null && margin < rules.margin.limit) {
    found.push({
      key: 'margin', date: until, path: '/',
      text: `Profitmarginen er ${formatTenths(margin)}, under din grænse på ${formatTenths(rules.margin.limit)}`,
    });
  }
  if (rules.loss.on) {
    const big = lossOrders(report).filter((o) => 0 - o.totals.after > rules.loss.limit)
      .sort((a, b) => a.totals.after - b.totals.after);
    const worst = big[0];
    if (worst) {
      const number = worst.result.order.number;
      found.push({
        key: 'loss', path: big.length === 1 ? `/ordre/${number}` : '/tab',
        date: latest(big.map((o) => latest(periodEvents(o, report).map((e) => e.date)))),
        text: `${big.length} ${big.length === 1 ? 'ordre har' : 'ordrer har'} tabt over ${formatKr(rules.loss.limit)} Størst: #${number} med ${formatKr(0 - worst.totals.after)}`,
      });
    }
  }
  if (rules.ads.on) {
    const ads = adEfficiency(report);
    if (ads.verdict === 'under') {
      found.push({
        key: 'ads', date: until, path: '/tab',
        text: ads.mer !== null && ads.breakEven !== null
          ? `Annoncerne giver ${formatKr(ads.mer)} i salg pr. krone, under grænsen på ${formatKr(ads.breakEven)}`
          : 'Annoncerne taber penge: salget giver intet tilbage til at betale dem',
      });
    }
  }
  if (rules.cost.on && report.coverage.missing >= Math.max(1, rules.cost.limit)) {
    const without = report.orders.filter((o) => o.hasSale && o.result.linesWithoutCost.length > 0);
    const last = [...without].sort((a, b) => a.result.order.date.localeCompare(b.result.order.date)).at(-1)!;
    found.push({
      key: 'cost', date: last.result.order.date, path: `/ordre/${last.result.order.number}`,
      text: `Kostpris mangler på ${report.coverage.missing} ${report.coverage.missing === 1 ? 'varelinje' : 'varelinjer'}, senest ordre #${last.result.order.number}`,
    });
  }
  return found;
}

/** Ugens tal mod ugen før, bedste og dårligste produkt, største tab og én anbefaling. */
export function weekSummary(week: PeriodReport, previous: PeriodReport) {
  const [now, before] = [kpis(week), kpis(previous)];
  const found = lossGroups(week);
  const worstOrder = [...lossOrders(week)].sort((a, b) => a.totals.after - b.totals.after)[0] ?? null;
  const group = found.groups[0];
  const advice = group ? suggestion(group, week)
    : found.unknown.length > 0 ? `Tilføj de manglende omkostninger på ${found.unknown.length} ${found.unknown.length === 1 ? 'ordre' : 'ordrer'}, så ugens tal bliver komplette.`
      : 'Ingen ordrer gav tab. Hold øje med, om margin og annoncer holder niveauet i næste uge.';
  return {
    profit: now.profit, margin: now.margin,
    change: change(now.profit, before.profit),
    marginChange: now.margin === null || before.margin === null ? null : now.margin - before.margin,
    best: week.products[0] ?? null,
    worst: week.products.length > 1 ? week.products.at(-1)! : null,
    worstOrder,
    worstCause: worstOrder ? lossCause(periodEvents(worstOrder, week)).cause : null,
    advice,
  };
}

/** Så meget skal der til, før en returandel kaldes høj. */
export const HIGH_RETURNS = { sold: 10, returned: 2, tenths: 100 };

export interface Returns {
  sold: number;
  returned: number;
  /** Returandel i tiendedele procent. null uden salg. */
  share: number | null;
}

/** Af de varer, der er solgt i perioden: hvor mange er kommet retur på lager (uanset hvornår). */
export function returnsByProduct(report: PeriodReport): Map<string, Returns> {
  const found = new Map<string, Returns>();
  for (const { result, hasSale } of report.orders) {
    if (!hasSale) continue;
    const back = new Map<string, number>();
    for (const item of result.order.refunds.flatMap((r) => r.items)) {
      if (item.lineId) back.set(item.lineId, (back.get(item.lineId) ?? 0) + item.restockedQuantity);
    }
    for (const line of result.order.lines) {
      const entry = found.get(line.productId) ?? { sold: 0, returned: 0, share: null };
      entry.sold += line.quantity;
      entry.returned += back.get(line.id) ?? 0;
      entry.share = marginTenths(entry.returned, entry.sold);
      found.set(line.productId, entry);
    }
  }
  return found;
}

/** Sætning om det produkt, der returneres mest. null, når data ikke bærer den. */
export function returnInsight(report: PeriodReport): string | null {
  const returns = returnsByProduct(report);
  const high = report.products
    .map((p) => ({ title: p.title, ...(returns.get(p.productId) ?? { sold: 0, returned: 0, share: null }) }))
    .filter((p) => p.sold >= HIGH_RETURNS.sold && p.returned >= HIGH_RETURNS.returned && p.share! >= HIGH_RETURNS.tenths)
    .sort((a, b) => b.share! - a.share!)[0];
  return high
    ? `${high.title} returneres ofte: ${high.returned} af ${high.sold} solgte kom retur (${formatTenths(high.share)}). Tjek beskrivelsen, størrelsesguiden og kvaliteten.`
    : null;
}
