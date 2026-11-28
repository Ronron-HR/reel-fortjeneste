/**
 * Konceptsiderne: annoncer, kunder, faste spørgsmål og dagsrapport. Alle beløb kommer fra motorens
 * rapport; kanaler, kampagner og kundenumre er opdigtede grupper oven på de samme ordrer.
 */
import {
  adEfficiency, allocate, formatKr, formatTenths, marginTenths, sumTotals, type Computed, type Dataset, type Order, type Ore,
  type PeriodOrder, type PeriodReport, type Range,
} from '@reel/engine';
import { CAMPAIGNS, type Campaign } from '../data/concept.ts';
import { CHANNELS, channelOf } from '../data/channels.ts';
import { channelRoas } from './advanced.ts';
import {
  breakEvenOrder, CAUSE_LABEL, lossGroups, monthForecast, otherReasons, typicalCostShare,
} from './analysis.ts';
import { change, datesIn, incompleteOrders, kpis, lossOrders, type Day } from './model.ts';

const total = <T>(rows: readonly T[], value: (row: T) => number): number => rows.reduce((a, r) => a + value(r), 0);
const saleNet = (orders: readonly PeriodOrder[]) => total(orders.filter((o) => o.hasSale), (o) => o.result.events[0]!.totals.net);
const perKrone = (sales: Ore, spend: Ore) => (spend > 0 ? Math.round((sales * 100) / spend) : null);

// ---------- Annoncer ----------

export interface AdRow {
  spend: Ore;
  orders: number;
  /** Salg uden moms ved købet på de tilskrevne ordrer. */
  sales: Ore;
  /** Bidrag før annoncer på de samme ordrer, inkl. periodens refusioner. */
  contribution: Ore;
  /** Fortjeneste efter annoncer, før faste udgifter. */
  profit: Ore;
  /** Salg pr. annoncekrone i hundrededele. null uden udgift. */
  roas: number | null;
}

function adRow(orders: PeriodOrder[], spend: Ore): AdRow {
  const contribution = total(orders, (o) => o.totals.before);
  const sales = saleNet(orders);
  return {
    spend, sales, contribution, profit: contribution - spend, roas: perKrone(sales, spend),
    orders: orders.filter((o) => o.hasSale).length,
  };
}

/** Kanalerne og "uden kanal" summerer til periodens annonceudgift og "Tilbage efter annoncer". */
export function channelProfit(report: PeriodReport, data: Pick<Dataset, 'adSpend'>) {
  const spend = new Map(channelRoas(report, data).map((r) => [r.channel, r.spend]));
  const names = [...new Set<string>([...CHANNELS, ...spend.keys()])];
  const rows = names.map((channel) => ({
    channel, ...adRow(report.orders.filter((o) => channelOf(o.result.order) === channel), spend.get(channel) ?? 0),
  }));
  const none = adRow(report.orders.filter((o) => channelOf(o.result.order) === null), 0);
  const all: AdRow = {
    ...adRow(report.orders, report.adsTotal), profit: report.result, sales: total([...rows, none], (r) => r.sales),
  };
  return { rows, none, all };
}

/** Den kampagne, ordren (opdigtet) regnes til: efter kanal og første vare. */
export function campaignOf(order: Order): Campaign | null {
  const channel = channelOf(order);
  if (!channel) return null;
  const own = CAMPAIGNS.filter((c) => c.channel === channel);
  return own.find((c) => c.products.includes(order.lines[0]?.productId ?? '')) ?? own.at(-1)!;
}

/** Kanalens udgift fordeles på dens kampagner (største rest i øre). Bedste står øverst. */
export function campaignRows(report: PeriodReport, data: Pick<Dataset, 'adSpend'>) {
  return channelProfit(report, data).rows.flatMap((channel) => {
    const own = CAMPAIGNS.filter((c) => c.channel === channel.channel);
    if (own.length === 0) return [];
    const shares = allocate(channel.spend, own.map((c) => c.weight));
    return own.map((campaign, i) => ({
      campaign, ...adRow(report.orders.filter((o) => campaignOf(o.result.order) === campaign), shares[i]!),
    }));
  }).filter((r) => r.spend !== 0 || r.contribution !== 0).sort((a, b) => b.profit - a.profit);
}

export const MER_WINDOW = 7;

/** Salg pr. annoncekrone og grænsen, hver dag regnet på de seneste syv dage. null uden syv dages data. */
export function merSeries(report: (range: Range) => PeriodReport, range: Range, historyStart: string) {
  return datesIn(range).map((date) => {
    const from = new Date(Date.parse(`${date}T00:00:00Z`) - (MER_WINDOW - 1) * 86_400_000).toISOString().slice(0, 10);
    if (from < historyStart) return { date, mer: null, breakEven: null };
    const { mer, breakEven } = adEfficiency(report({ from, to: date }));
    return { date, mer, breakEven };
  });
}

// ---------- Kunder ----------

/** Dato for hver kundes første køb i demoens historik. */
function firstPurchases(orders: readonly Order[], ids: ReadonlyMap<string, number>): Map<number, string> {
  const first = new Map<number, string>();
  for (const order of orders) {
    const id = ids.get(order.id)!;
    if (!first.has(id) || order.date < first.get(id)!) first.set(id, order.date);
  }
  return first;
}

export function customerStats(report: PeriodReport, orders: readonly Order[], ids: ReadonlyMap<string, number>) {
  const first = firstPurchases(orders, ids);
  const idOf = (o: PeriodOrder) => ids.get(o.result.order.id)!;
  const sold = report.orders.filter((o) => o.hasSale);
  const buyers = [...new Set(sold.map(idOf))];
  const group = (isNew: boolean) => {
    const own = sold.filter((o) => (first.get(idOf(o))! >= report.from) === isNew);
    return {
      customers: new Set(own.map(idOf)).size, orders: own.length, sales: saleNet(own),
      profit: total(own, (o) => o.totals.after),
    };
  };
  const repeaters = buyers.filter((id) => orders.filter((o) => ids.get(o.id) === id && o.date <= report.to).length > 1).length;
  const top = buyers.map((id) => {
    // Ældste først, så den sidste er kundens seneste køb.
    const own = sold.filter((o) => idOf(o) === id)
      .sort((a, b) => a.result.order.date.localeCompare(b.result.order.date) || a.result.order.number - b.result.order.number);
    return {
      id, orders: own, profit: total(own, (o) => o.totals.after), incomplete: own.some((o) => o.incomplete),
    };
  }).sort((a, b) => b.profit - a.profit || a.id - b.id);
  const fresh = group(true);
  const returning = group(false);
  return {
    customers: buyers.length, new: fresh, returning,
    /** Refusioner i perioden på køb fra før den. De hører ikke til periodens salg. */
    earlierRefunds: total(report.orders.filter((o) => !o.hasSale), (o) => o.totals.after),
    repeaters,
    /** Andel af periodens kunder, der har købt mindst to gange til og med periodens sidste dag. */
    repeatRate: marginTenths(repeaters, buyers.length),
    perCustomer: buyers.length ? Math.round((fresh.profit + returning.profit) / buyers.length) : null,
    top,
  };
}

/** Ordrer pr. uge delt i første køb og genkøb. Ugerne tælles bagfra fra periodens sidste dag. */
export function weeklyBuyers(report: PeriodReport, orders: readonly Order[], ids: ReadonlyMap<string, number>) {
  const seen = new Set<number>();
  const repeat = new Set<string>();
  for (const order of [...orders].sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number)) {
    const id = ids.get(order.id)!;
    if (seen.has(id)) repeat.add(order.id);
    seen.add(id);
  }
  const dates = datesIn(report);
  const weeks: { from: string; to: string; first: number; again: number }[] = [];
  for (let end = dates.length; end > 0; end -= 7) {
    const own = dates.slice(Math.max(0, end - 7), end);
    const [from, to] = [own[0]!, own.at(-1)!];
    const sold = report.orders.filter((o) => o.hasSale && o.result.order.date >= from && o.result.order.date <= to);
    const again = sold.filter((o) => repeat.has(o.result.order.id)).length;
    weeks.unshift({ from, to, first: sold.length - again, again });
  }
  return weeks;
}

const monthNumber = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

/** Kunder grupperet efter måneden for første køb, med samlet fortjeneste pr. kunde måned for måned. */
export function cohorts(computed: Computed, ids: ReadonlyMap<string, number>, until: string) {
  const first = firstPurchases(computed.orders.map((o) => o.order), ids);
  const months = [...new Set([...first.values()].map((d) => d.slice(0, 7)))].sort();
  return months.map((month) => {
    const members = new Set([...first].filter(([, date]) => date.startsWith(month)).map(([id]) => id));
    const own = computed.orders.filter((o) => members.has(ids.get(o.order.id)!));
    const length = monthNumber(until) - monthNumber(month) + 1;
    const values = Array.from({ length }, (_, offset) => {
      const events = own.flatMap((o) => o.events)
        .filter((e) => e.date <= until && monthNumber(e.date) - monthNumber(month) <= offset);
      return Math.round(sumTotals(events.map((e) => e.totals)).after / members.size);
    });
    const again = [...members].filter((id) => own.filter((o) => ids.get(o.order.id) === id).length > 1).length;
    return { month, customers: members.size, again: marginTenths(again, members.size), values };
  });
}

// ---------- Spørg dine tal ----------

export const QUESTIONS = [
  { id: 'fald', text: 'Hvorfor faldt fortjenesten?' },
  { id: 'stop', text: 'Hvilket produkt skal jeg stoppe med at annoncere for?' },
  { id: 'bedst', text: 'Hvilket produkt tjener jeg mest på?' },
  { id: 'tab', text: 'Hvorfor gav nogle ordrer tab?' },
  { id: 'penge', text: 'Hvor går pengene hen?' },
  { id: 'annoncer', text: 'Tjener mine annoncer sig hjem?' },
  { id: 'mindste', text: 'Hvor stor skal en ordre være for at give overskud?' },
  { id: 'maal', text: 'Når jeg mit mål for måneden?' },
] as const;
export type QuestionId = (typeof QUESTIONS)[number]['id'];

export interface Reply {
  text: string;
  rows: [string, string][];
  /** Adresser uden periode. */
  links: [label: string, path: string][];
  note?: string;
}

export interface Facts {
  report: PeriodReport;
  /** null, når historikken ikke dækker en forrige periode. */
  previous: PeriodReport | null;
  /** Fra den 1. i måneden til demoens seneste datadag. */
  month: PeriodReport;
  goal: Ore;
  computed: Computed;
}

/** Beløb ender på "kr.", så der sættes ikke et punktum mere. */
const end = (text: string) => (text.endsWith('.') ? text : `${text}.`);
const signed = (ore: Ore) => `${ore > 0 ? '+' : ''}${formatKr(ore)}`;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Hver posts virkning på fortjenesten. Summen er præcis ændringen. */
export function profitEffects(now: PeriodReport, before: PeriodReport) {
  const posts: [label: string, name: string, value: (r: PeriodReport) => Ore, sign: 1 | -1][] = [
    ['Salg uden moms', 'salget uden moms', (r) => r.totals.net, 1],
    ['Varekøb', 'varekøbet', (r) => r.totals.cogs, -1],
    ['Fragt', 'fragten', (r) => r.totals.shipping, -1],
    ['Gebyrer, emballage, pluk/pak', 'udgiften til gebyrer og pakning', (r) => r.totals.paymentFee + r.totals.packaging + r.totals.pickPack, -1],
    ['Annoncer', 'annonceudgiften', (r) => r.adsTotal, -1],
    ['Faste udgifter', 'beløbet til faste udgifter', (r) => r.fixed, -1],
    ['Salg uden kendt kostpris', 'salget uden kendt kostpris', (r) => r.totals.heldOut, -1],
  ];
  return posts.map(([label, name, value, sign]) => {
    const difference = value(now) - value(before);
    return {
      label, effect: sign * difference || 0,
      phrase: `${name} ${difference > 0 ? 'steg' : 'faldt'} ${formatKr(Math.abs(difference))}`,
    };
  });
}

function whyChanged({ report, previous }: Facts): Reply {
  const links: Reply['links'] = [['Se overblikket', '/'], ['Se tab-analysen', '/tab']];
  const now = kpis(report).profit;
  if (!previous) {
    return {
      text: 'Demoen har ingen data for hele perioden før, så det kan ikke afgøres, om fortjenesten er faldet. Vælg en kortere periode.',
      rows: [['Reel fortjeneste i perioden', formatKr(now)]], links,
    };
  }
  const before = kpis(previous).profit;
  const difference = now - before;
  // Alle poster står i broen, også dem der ikke har flyttet sig, så den kan efterregnes uden huller.
  const effects = profitEffects(report, previous);
  const sorted = effects.filter((e) => e.effect !== 0).sort((a, b) => a.effect - b.effect);
  const down = sorted[0] && sorted[0].effect < 0 ? sorted[0] : null;
  const up = sorted.at(-1) && sorted.at(-1)!.effect > 0 ? sorted.at(-1)! : null;
  const relative = change(now, before);
  const size = `${formatKr(Math.abs(difference))}${relative === null ? '' : ` (${formatTenths(Math.abs(relative))})`}`;
  const text = difference < 0
    ? [`Fortjenesten faldt ${size} mod perioden før.`, down && end(`Det trak mest ned, at ${down.phrase}`),
      up && end(`Den anden vej trak, at ${up.phrase}`)]
    : difference > 0
      ? [`Fortjenesten faldt ikke. Den steg ${size} mod perioden før.`, up && end(`Det løftede mest, at ${up.phrase}`),
        down && end(`Den anden vej trak, at ${down.phrase}`)]
      : ['Fortjenesten faldt ikke. Den er præcis den samme som i perioden før.'];
  return {
    text: text.filter(Boolean).join(' '),
    rows: [
      ['Fortjeneste i perioden før', formatKr(before)],
      ...effects.map((e): [string, string] => [`Virkning: ${e.label.toLowerCase()}`, signed(e.effect)]),
      ['Fortjeneste i perioden', formatKr(now)],
    ],
    links,
    note: 'Virkningen er postens ændring set fra fortjenesten: plus hjælper, minus trækker ned.',
  };
}

const ALLOCATED = 'Annoncerne er fordelt på varerne efter deres andel af salget, ikke efter hvilken annonce der solgte dem. Det kræver data fra annonceplatformene.';

/** Varer med komplette tal og mindst ét salg, bedste først. */
const comparable = (report: PeriodReport) => report.products.filter((p) => !p.incomplete && p.units > 0);

function productRows(report: PeriodReport): [string, string][] {
  return comparable(report).map((p) => [p.title, `${formatKr(p.after)} · ${formatKr(p.perUnit!)} pr. stk.`]);
}

function leftOut(report: PeriodReport): string {
  const names = report.products.filter((p) => p.incomplete).map((p) => p.title);
  return names.length ? ` Ikke vurderet, fordi omkostninger mangler: ${names.join(', ')}.` : '';
}

function stopAds({ report }: Facts): Reply {
  const products = comparable(report);
  const worst = products.filter((p) => p.after < 0).sort((a, b) => a.after - b.after)[0];
  const weakest = [...products].sort((a, b) => a.perUnit! - b.perUnit!)[0];
  const text = report.adsTotal === 0 ? 'Der er ingen annonceudgift i perioden, så der er intet at stoppe.'
    : !weakest ? 'Ingen varer har komplette tal i perioden, så det kan ikke afgøres.'
      : worst
        ? end(`Se på annoncerne for ${worst.title} først: efter annoncer gav ${worst.units} solgte ${formatKr(worst.after)}`)
        : end(`Ingen af de vurderede varer taber penge efter annoncer, så tallene peger ikke på en vare, du skal stoppe med. Svagest pr. solgt stk. er ${weakest.title} med ${formatKr(weakest.perUnit!)}`);
  const target = worst ?? weakest;
  return {
    text, rows: productRows(report),
    links: [...(target ? [[`Se ${target.title}`, `/produkt/${target.productId}`] as [string, string]] : []), ['Se annoncerne', '/annoncer']],
    note: ALLOCATED + leftOut(report),
  };
}

function bestProduct({ report }: Facts): Reply {
  const products = comparable(report);
  const best = products[0];
  const unit = [...products].sort((a, b) => b.perUnit! - a.perUnit!)[0];
  const text = !best || !unit ? 'Ingen varer har komplette tal i perioden.'
    : best.after <= 0 ? end(`Ingen af de vurderede varer gav overskud efter annoncer. Tættest på er ${best.title} med ${formatKr(best.after)}`)
      : [end(`${best.title} tjener mest: ${formatKr(best.after)} efter annoncer på ${best.units} solgte`),
        unit === best ? 'Den giver også mest pr. solgt stk.' : end(`Pr. solgt stk. giver ${unit.title} mest: ${formatKr(unit.perUnit!)}`)].join(' ');
  return {
    text, rows: productRows(report),
    links: [...(best ? [[`Se ${best.title}`, `/produkt/${best.productId}`] as [string, string]] : []), ['Se alle produkter', '/produkter']],
    note: `Før faste udgifter. ${ALLOCATED}${leftOut(report)}`,
  };
}

function whyLosses({ report, computed }: Facts): Reply {
  const found = lossGroups(report);
  const unknown = found.unknown.length
    ? ` ${count(found.unknown.length, 'ordre kan', 'ordrer kan')} ikke vurderes, fordi omkostninger mangler.` : '';
  if (found.count === 0) {
    return { text: `Ingen af de vurderede ordrer gav tab i perioden.${unknown}`, rows: [], links: [['Se tab-analysen', '/tab']] };
  }
  const largest = found.groups[0]!;
  const typical = typicalCostShare(computed.orders);
  const reasons = lossOrders(report).flatMap((o) => otherReasons(o.result, typical));
  const also = (cause: 'rabat' | 'kostpris') => count(reasons.filter((r) => r.cause === cause).length, 'ordre', 'ordrer');
  const worst = [...lossOrders(report)].sort((a, b) => a.totals.after - b.totals.after)[0]!.result.order.number;
  return {
    text: end(`${count(found.count, 'ordre gav tab', 'ordrer gav tab')} på ${formatKr(found.total)} i alt. Den største årsag er ${CAUSE_LABEL[largest.cause].toLowerCase()}: ${count(largest.orders.length, 'ordre', 'ordrer')} med et tab på ${formatKr(largest.loss)}`) + unknown,
    rows: [
      ...found.groups.map((g): [string, string] => [`Største årsag: ${CAUSE_LABEL[g.cause].toLowerCase()} (${g.orders.length})`, formatKr(0 - g.loss)]),
      ['Rabat spiller også ind', also('rabat')],
      ['Høj kostpris spiller også ind', also('kostpris')],
    ],
    links: [['Se tab-analysen', '/tab'], [`Se det største tab, #${worst}`, `/ordre/${worst}`]],
  };
}

function whereMoney({ report }: Facts): Reply {
  const t = report.totals;
  const { sales, expenses, profit, excluded } = kpis(report);
  const posts = ([
    ['Varekøb', t.cogs], ['Annoncer', report.adsTotal], ['Fragt', t.shipping], ['Betalingsgebyrer', t.paymentFee],
    ['Emballage og pluk/pak', t.packaging + t.pickPack], ['Faste udgifter', report.fixed],
  ] as [string, Ore][]).sort((a, b) => b[1] - a[1]);
  const [label, value] = posts[0]!;
  const share = sales > 0 ? ` (${formatTenths(marginTenths(value, sales))} af salget)` : '';
  return {
    text: value <= 0 ? 'Der er ingen udgifter i perioden.'
      : end(`Af ${formatKr(sales)} salg uden moms gik ${formatKr(expenses)} til udgifter. Den største post er ${label.toLowerCase()}: ${formatKr(value)}${share}`),
    rows: [
      ['Salg uden moms', formatKr(sales)],
      ...posts.filter(([, ore]) => ore !== 0).map(([name, ore]): [string, string] => [name, formatKr(0 - ore)]),
      ...(excluded ? [['Salg uden kendte omkostninger, ikke regnet med', formatKr(0 - excluded)] as [string, string]] : []),
      ['Reel fortjeneste', formatKr(profit)],
    ],
    links: [['Se hele regnestykket', '/?regnestykke=1']],
  };
}

function adsPayback({ report }: Facts): Reply {
  const found = adEfficiency(report);
  const lead = { over: 'Ja, samlet set. ', under: 'Nej, samlet set. ', even: 'De går lige akkurat op. ', unknown: '' }[found.verdict];
  const ratio = (value: number | null) => (value === null ? 'Kan ikke regnes' : formatKr(value));
  return {
    text: lead + found.text,
    rows: [
      ['Annonceudgift', formatKr(report.adsTotal)],
      ['Salg uden moms pr. annoncekrone', ratio(found.mer)],
      ['Grænsen, hvor annoncerne går i nul', ratio(found.breakEven)],
      ['Tilbage efter annoncer, før faste udgifter', formatKr(report.result)],
    ],
    links: [['Se annoncerne', '/annoncer']],
    note: 'Tallet er et gennemsnit for alt salg. Det siger ikke, hvad en ekstra annoncekrone vil give.',
  };
}

function smallest({ report }: Facts): Reply {
  const found = breakEvenOrder(report);
  if (!found) {
    return {
      text: 'Der er for få komplette ordrer i perioden til at regne det ud. Vælg en længere periode.', rows: [],
      links: [['Se ordrerne', '/ordrer']],
    };
  }
  return {
    text: `En ordre skal typisk være på mindst ${formatKr(found.minimum)} uden moms (${formatKr(found.gross)} med moms) for at give overskud.`,
    rows: [
      ['Fragt, gebyr og pakning pr. ordre', formatKr(found.costs)],
      ['Annoncer pr. ordre', formatKr(found.ads)],
      ['Tilbage af salget efter varekøb', `${found.kept} %`],
    ],
    links: [['Se tab-analysen', '/tab']],
    note: `Skøn ud fra ${found.orders} komplette ordrer. Faste udgifter er ikke med.`,
  };
}

function monthGoal({ month, goal }: Facts): Reply {
  const found = monthForecast(month);
  const gap = found.forecast - goal;
  const text = goal <= 0
    ? `Du har ikke sat et mål. Med samme tempo ender ${found.month} på ca. ${formatKr(found.forecast)}`
    : found.profit >= goal
      ? `Målet er nået indtil videre: ${formatKr(found.profit)} af ${formatKr(goal)}`
      : gap >= 0
        ? `Ja, hvis tempoet holder: ${found.month} ender på ca. ${formatKr(found.forecast)}, ${formatKr(gap)} over målet`
        : `Ikke med samme tempo: ${found.month} ender på ca. ${formatKr(found.forecast)}, ${formatKr(0 - gap)} under målet`;
  return {
    text: end(text),
    rows: [
      [`Reel fortjeneste, ${found.days} af ${found.monthDays} dage`, formatKr(found.profit)],
      ['Mål', goal > 0 ? formatKr(goal) : 'Ikke sat'],
      ['Prognose (skøn)', `ca. ${formatKr(found.forecast)}`],
    ],
    links: [[goal > 0 ? 'Ret målet' : 'Sæt et mål', '/indstillinger?sektion=maal']],
    note: `Skøn: samme tempo resten af måneden. Gælder altid ${found.month}, uanset den valgte periode.`,
  };
}

const REPLIES: Record<QuestionId, (facts: Facts) => Reply> = {
  fald: whyChanged, stop: stopAds, bedst: bestProduct, tab: whyLosses, penge: whereMoney, annoncer: adsPayback,
  mindste: smallest, maal: monthGoal,
};

export const replyTo = (id: QuestionId, facts: Facts): Reply => REPLIES[id](facts);

// ---------- Daglig opsummering ----------

/** `report` er dagen alene; `day` er samme dags tal fra overblikkets graf, med de faste udgifter fordelt. */
export function daySummary(report: PeriodReport, day: Day) {
  const orders = report.orders.filter((o) => o.hasSale).length;
  const losses = [...lossOrders(report)].sort((a, b) => a.totals.after - b.totals.after);
  const unknown = incompleteOrders(report).length;
  const worst = losses[0] ?? null;
  const headline = orders === 0 ? end(`Ingen salg. Reel fortjeneste ${formatKr(day.profit)}`)
    : `${formatKr(day.profit)} reel fortjeneste af ${formatKr(day.sales)} salg uden moms`;
  const status = [
    orders > 0 && (losses.length ? `${count(losses.length, 'ordre', 'ordrer')} gav tab.` : 'Ingen af de vurderede ordrer gav tab.'),
    unknown > 0 && `${count(unknown, 'ordre mangler', 'ordrer mangler')} omkostninger.`,
  ].filter(Boolean).join(' ');
  const advice: { text: string; path: string | null } = worst
    ? { text: end(`Start med ordre #${worst.result.order.number}, dagens største tab på ${formatKr(0 - worst.totals.after)}`), path: `/ordre/${worst.result.order.number}` }
    : unknown > 0
      ? { text: 'Tilføj de manglende omkostninger, så dagens tal bliver komplette.', path: '/ordrer?vis=mangler' }
      : adEfficiency(report).verdict === 'under'
        ? { text: 'Annoncerne kostede mere, end salget gav før annoncer. Tjek dem.', path: '/annoncer' }
        : { text: 'Intet at handle på ud fra dagens tal.', path: null };
  return { ...day, orders, losses: losses.length, unknown, worst, headline, status, advice };
}
