/**
 * Datasundhed: viser selv, når tallene ikke passer. Ordrer og refunderinger holdes op mod et udtræk fra
 * butikken, kostpriser mod motorens resultat, og sendte køb og samtykke mod en log. Udtrækket og loggen er
 * input; hentningen af dem er ikke en del af denne model.
 */
import { formatKr, saleRevenue, type IsoDate, type Order, type Ore, type PeriodReport, type Range } from '@reel/engine';
import type { Item } from './breakdown.ts';
import { day, plural } from './format.ts';

/** Én ordre, som butikken har den. */
export interface ShopRecord {
  number: number;
  date: IsoDate;
  /** Det, kunden betalte, inkl. moms. */
  paidGross: Ore;
  refunds: { date: IsoDate; amountGross: Ore }[];
}

/** Hvad der er sendt til annonceplatformen om ét køb. Samme id fra browser og server tælles én gang. */
export interface PurchaseRecord {
  number: number;
  date: IsoDate;
  consent: boolean;
  events: { via: 'browser' | 'server'; id: string }[];
  /** Om platformen kunne koble købet til en bruger. */
  matched: boolean;
}

export interface CheckData {
  shop: ShopRecord[];
  purchases: PurchaseRecord[];
}

export type Health = 'ok' | 'check' | 'wrong' | 'missing';
export const HEALTH_TEXT: Record<Health, string> = { ok: 'I orden', check: 'Tjek', wrong: 'Passer ikke', missing: 'Mangler' };

export type CheckKey = 'orders' | 'refunds' | 'costs' | 'purchases' | 'consent';

export interface Check {
  key: CheckKey;
  title: string;
  status: Health;
  /** Resultatet i få ord, med tal. */
  headline: string;
  /** Hvad der er sammenlignet. */
  what: string;
  /** "Sådan retter du det". null, når der intet er at rette. */
  fix: string | null;
  /** Står i klar tekst, når kontrollen bygger på eksempeldata til en integration, der ikke findes endnu. */
  label: string | null;
  /** Ordrerne bag resultatet; afvigelserne står først. */
  items: Item[];
}

const EXAMPLE = 'Eksempeldata. Planlagt integration.';
const inside = (date: string, range: Range) => date >= range.from && date <= range.to;
const line = (number: number, date: string, value: string): Item => ({ label: `#${number} · ${day(date)}`, order: number, value });

function orderCheck(orders: readonly Order[], shop: readonly ShopRecord[], range: Range): Check {
  const own = new Map(orders.filter((o) => inside(o.date, range)).map((o) => [o.number, o]));
  const theirs = new Map(shop.filter((r) => inside(r.date, range)).map((r) => [r.number, r]));
  const deviations: Item[] = [];
  const matched: Item[] = [];
  let missingHere = 0;
  for (const number of [...new Set([...theirs.keys(), ...own.keys()])].sort((a, b) => a - b)) {
    const [mine, record] = [own.get(number), theirs.get(number)];
    if (!mine) {
      missingHere += 1;
      // Ordren findes ikke her, så der er ingen ordreside at linke til.
      deviations.push({ label: `#${number} · ${day(record!.date)}`, value: `Findes i Shopify (${formatKr(record!.paidGross)}), mangler her` });
    } else if (!record) deviations.push(line(number, mine.date, 'Findes her, ikke i Shopify'));
    else {
      const paid = saleRevenue(mine).paidGross;
      if (paid === record.paidGross) matched.push(line(number, mine.date, `${formatKr(paid)} begge steder`));
      else deviations.push(line(number, mine.date, `Her ${formatKr(paid)}, i Shopify ${formatKr(record.paidGross)}`));
    }
  }
  const all = deviations.length + matched.length;
  const status: Health = theirs.size === 0 ? 'missing' : deviations.length > 0 ? 'wrong' : 'ok';
  return {
    key: 'orders', title: 'Ordrer afstemt mod Shopify', status, label: EXAMPLE,
    headline: status === 'missing' ? 'Intet udtræk for perioden' : `${matched.length} af ${all} ordrer stemmer`,
    what: 'Hver ordre i perioden holdes op mod et udtræk fra Shopify på nummer og beløb inkl. moms.',
    fix: status !== 'wrong' ? null : missingHere > 0
      ? 'Åbn ordren i Shopify, og hent ordrerne igen. Indtil den er hentet, mangler dens salg og udgifter i tallene.'
      : 'Åbn ordren begge steder, og se, om den er ændret i Shopify efter hentningen. Hent den derefter igen.',
    items: [...deviations, ...matched],
  };
}

function refundCheck(orders: readonly Order[], shop: readonly ShopRecord[], range: Range): Check {
  const sums = (rows: [number, string, Ore][]) => {
    const found = new Map<string, Ore>();
    for (const [number, date, ore] of rows) {
      if (inside(date, range)) found.set(`${date}|${number}`, (found.get(`${date}|${number}`) ?? 0) + ore);
    }
    return found;
  };
  const own = sums(orders.flatMap((o) => o.refunds.map((r): [number, string, Ore] =>
    [o.number, r.date, r.items.reduce((a, i) => a + i.amountGross, 0)])));
  const theirs = sums(shop.flatMap((s) => s.refunds.map((r): [number, string, Ore] => [s.number, r.date, r.amountGross])));
  const deviations: Item[] = [];
  const matched: Item[] = [];
  for (const key of [...new Set([...theirs.keys(), ...own.keys()])].sort()) {
    const [date, number] = key.split('|') as [string, string];
    const [mine, record] = [own.get(key), theirs.get(key)];
    if (mine === record) matched.push(line(Number(number), date, `${formatKr(mine!)} begge steder`));
    else {
      deviations.push(line(Number(number), date,
        `Her ${mine === undefined ? 'mangler den' : formatKr(mine)}, i Shopify ${record === undefined ? 'mangler den' : formatKr(record)}`));
    }
  }
  const all = deviations.length + matched.length;
  const covered = shop.some((s) => inside(s.date, range));
  const status: Health = deviations.length > 0 ? 'wrong' : covered ? 'ok' : 'missing';
  return {
    key: 'refunds', title: 'Refunderinger', status, label: EXAMPLE,
    headline: status === 'missing' ? 'Intet udtræk for perioden'
      : all === 0 ? 'Ingen refunderinger i perioden' : `${matched.length} af ${plural(all, 'refundering', 'refunderinger')} stemmer`,
    what: 'Refunderinger bogført i perioden holdes op mod udtrækket fra Shopify på ordre, dato og beløb.',
    fix: status !== 'wrong' ? null : 'Åbn refunderingen i Shopify, og hent ordren igen, så beløb og dato passer.',
    items: [...deviations, ...matched],
  };
}

function costCheck(report: PeriodReport): Check {
  const without = report.orders.filter((o) => o.hasSale && o.result.linesWithoutCost.length > 0);
  const { lines, missing } = report.coverage;
  return {
    key: 'costs', title: 'Produkter uden kostpris', label: null,
    status: lines === 0 ? 'missing' : missing > 0 ? 'check' : 'ok',
    headline: lines === 0 ? 'Intet salg i perioden'
      : missing === 0 ? `Alle ${lines} varelinjer har kostpris`
        : `${missing} af ${lines} varelinjer mangler kostpris`,
    what: missing === 0
      ? 'Hver solgt varelinje skal have en kostpris, før den tæller som fortjeneste.'
      : `Salg for ${formatKr(report.totals.heldOut)} uden moms er ikke regnet med som fortjeneste, fordi omkostninger mangler.`,
    fix: missing === 0 ? null : 'Skriv kostprisen på varen i Shopify. Åbn ordren her for at prøve et beløb af med det samme.',
    items: without.flatMap((o) => o.result.order.lines.filter((l) => o.result.linesWithoutCost.includes(l.id))
      .map((l) => line(o.result.order.number, o.result.order.date, `${l.title}: kostpris mangler`))),
  };
}

export interface PurchaseSummary {
  orders: PurchaseRecord[];
  consented: PurchaseRecord[];
  /** Med samtykke, men intet sendt. */
  unsent: PurchaseRecord[];
  /** Sendt med to forskellige id'er og derfor talt to gange. */
  doubled: PurchaseRecord[];
  /** Sendt som præcis ét køb. */
  once: PurchaseRecord[];
  /** Sendt uden samtykke. */
  withoutConsent: PurchaseRecord[];
  sent: PurchaseRecord[];
  matched: PurchaseRecord[];
  /** Sendte hændelser i alt og unikke køb efter fjernelse af dubletter. */
  events: number;
  unique: number;
}

export const eventIds = (purchase: PurchaseRecord): number => new Set(purchase.events.map((e) => e.id)).size;

export function purchaseSummary(purchases: readonly PurchaseRecord[], range: Range): PurchaseSummary {
  const orders = purchases.filter((p) => inside(p.date, range));
  const consented = orders.filter((p) => p.consent);
  const sent = orders.filter((p) => p.events.length > 0);
  return {
    orders, consented, sent,
    unsent: consented.filter((p) => p.events.length === 0),
    doubled: consented.filter((p) => eventIds(p) > 1),
    once: consented.filter((p) => eventIds(p) === 1),
    withoutConsent: sent.filter((p) => !p.consent),
    matched: sent.filter((p) => p.matched),
    events: orders.reduce((a, p) => a + p.events.length, 0),
    unique: orders.reduce((a, p) => a + eventIds(p), 0),
  };
}

/** Højst hver tiende må fejle, før kontrollen går fra "Tjek" til "Passer ikke". */
function purchaseCheck(found: PurchaseSummary): Check {
  const problems = found.unsent.length + found.doubled.length;
  const status: Health = found.consented.length === 0 ? 'missing'
    : problems === 0 ? 'ok' : problems * 10 > found.consented.length ? 'wrong' : 'check';
  return {
    key: 'purchases', title: 'Køb sendt til Meta', status, label: EXAMPLE,
    headline: found.consented.length === 0 ? 'Ingen køb med samtykke i perioden'
      : `${found.once.length} af ${found.consented.length} køb med samtykke sendt præcis én gang`,
    what: 'Køb med samtykke skal sendes én gang. Samme id fra browser og server tælles som ét køb.',
    fix: problems === 0 ? null : [
      found.unsent.length > 0 && `Send ${plural(found.unsent.length, 'manglende køb', 'manglende køb')} igen fra serveren.`,
      found.doubled.length > 0 && 'Brug samme hændelses-id i browser og på server, så et køb ikke tælles to gange.',
    ].filter(Boolean).join(' '),
    items: [
      ...found.unsent.map((p) => line(p.number, p.date, 'Ikke sendt')),
      ...found.doubled.map((p) => line(p.number, p.date, 'Talt to gange: to forskellige id\'er')),
      ...found.once.map((p) => line(p.number, p.date, 'Sendt én gang')),
    ],
  };
}

function consentCheck(found: PurchaseSummary): Check {
  const wrong = found.withoutConsent.length;
  return {
    key: 'consent', title: 'Samtykke', label: EXAMPLE,
    status: found.orders.length === 0 ? 'missing' : wrong > 0 ? 'wrong' : 'ok',
    headline: found.orders.length === 0 ? 'Ingen køb i perioden'
      : `${found.consented.length} af ${found.orders.length} gav samtykke, ${wrong} sendt uden`,
    what: 'Uden samtykke må købet ikke sendes. Køb uden samtykke tæller stadig i fortjenesten.',
    fix: wrong === 0 ? null : 'Stop afsendelsen uden samtykke, og tjek, at samtykkebanneret styrer både browser og server.',
    items: [
      ...found.withoutConsent.map((p) => line(p.number, p.date, 'Sendt uden samtykke')),
      ...found.consented.map((p) => line(p.number, p.date, 'Samtykke givet')),
    ],
  };
}

/** Periodens fem kontroller i fast rækkefølge. */
export function dataHealth(report: PeriodReport, orders: readonly Order[], checks: CheckData): Check[] {
  const range = { from: report.from, to: report.to };
  const purchases = purchaseSummary(checks.purchases, range);
  return [
    orderCheck(orders, checks.shop, range),
    refundCheck(orders, checks.shop, range),
    costCheck(report),
    purchaseCheck(purchases),
    consentCheck(purchases),
  ];
}

/** Én linje øverst: hvor mange der skal ses på. */
export function healthSummary(checks: readonly Check[]): string {
  const count = (status: Health) => checks.filter((c) => c.status === status).length;
  return [
    count('wrong') > 0 && `${count('wrong')} passer ikke`,
    count('check') > 0 && `${count('check')} skal tjekkes`,
    count('missing') > 0 && `${count('missing')} mangler data`,
    count('ok') > 0 && `${count('ok')} i orden`,
  ].filter(Boolean).join(', ');
}
