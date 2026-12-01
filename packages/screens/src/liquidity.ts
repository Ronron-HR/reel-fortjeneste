/**
 * Likviditet: hvad der står på kontoen, og hvad der er på vej ind og ud. Udgangspunktet er en banksaldo,
 * ikke salg eller fortjeneste. Udbetalinger følger betalingsmetodens forsinkelse; udgifter betales, når de
 * forfalder. Alt frem i tiden er en forventning.
 */
import { saleRevenue, type Dataset, type IsoDate, type Order, type Ore, type Range } from '@reel/engine';
import type { CashInput, Certainty, Payment } from './contracts.ts';
import { addDays } from './format.ts';

export type FlowKind = 'payout' | 'ads' | 'fulfilment' | 'purchase' | 'fixed' | 'vat' | 'other';

export interface CashFlow {
  date: IsoDate;
  kind: FlowKind;
  label: string;
  /** Plus ind på kontoen, minus ud. */
  ore: Ore;
  certainty: Certainty | 'forventet';
}

const weekday = (date: IsoDate) => new Date(`${date}T00:00:00Z`).getUTCDay();
const addBusinessDays = (date: IsoDate, n: number) => {
  let d = date;
  for (let left = n; left > 0;) {
    d = addDays(d, 1);
    if (weekday(d) !== 0 && weekday(d) !== 6) left -= 1;
  }
  return d;
};
/** Mandagen efter datoen. */
const nextMonday = (date: IsoDate) => addDays(date, ((8 - weekday(date)) % 7) || 7);

/** Moms for en periode: salgsmoms minus skønnet købsmoms på registrerede udgifter. Kun et skøn. */
export function vatEstimate(data: Dataset, range: Range): { sales: Ore; input: Ore; due: Ore } {
  const inside = (d: string) => d >= range.from && d <= range.to;
  let sales = 0;
  let base = 0;
  for (const order of data.orders) {
    if (inside(order.date)) {
      sales += saleRevenue(order).vat;
      base += order.lines.reduce((a, l) => a + (l.unitCost.ore ?? 0) * l.quantity, 0)
        + (order.costs.shipping.ore ?? 0) + (order.costs.packaging.ore ?? 0) + (order.costs.pickPack.ore ?? 0);
    }
    for (const refund of order.refunds) {
      if (!inside(refund.date)) continue;
      const gross = refund.items.reduce((a, i) => a + i.amountGross, 0);
      sales -= Math.floor(gross / 5);
    }
  }
  base += data.fixedCosts.filter((f) => inside(f.date)).reduce((a, f) => a + f.ore, 0);
  // Annoncer fra udlandet afregnes med omvendt betalingspligt og går lige op.
  const input = Math.floor(base / 4);
  return { sales, input, due: Math.max(0, sales - input) };
}

export interface CashPlan {
  today: IsoDate;
  /** Saldoen i dag: butiksejerens egen, hvis den er skrevet, ellers regnet fra startsaldoen. */
  balance: Ore;
  computed: Ore;
  /** Forskellen mellem den skrevne og den regnede saldo. null uden egen saldo. */
  unexplained: Ore | null;
  history: { date: IsoDate; ore: Ore }[];
  /** Penge, kunderne har betalt, men som endnu ikke er udbetalt. */
  pending: CashFlow[];
  upcoming: CashFlow[];
  weeks: { from: IsoDate; to: IsoDate; inflow: Ore; outflow: Ore; end: Ore }[];
  /** Forventet saldo dag for dag frem i tiden. */
  ahead: { date: IsoDate; ore: Ore }[];
  lowest: { date: IsoDate; ore: Ore };
  nextVat: { label: string; due: IsoDate; ore: Ore; soFar: boolean };
  /** Gennemsnitlig udbetaling og udgift pr. uge de seneste fire uger, som skønnet bygger på. */
  weekly: { payouts: Ore; ads: Ore; fulfilment: Ore };
}

export interface CashOptions {
  /** Butiksejerens egen saldo i dag. */
  own: Ore | null;
  /** Salget frem i tiden i procent af de seneste fire uger: 100 = som nu. */
  salesPercent: number;
  /** Egne planlagte betalinger. */
  extra: Payment[];
  weeks: number;
}

const method = (order: Order, methodOf: (o: Order) => string) => methodOf(order);

function history(data: Dataset, input: CashInput, methodOf: (o: Order) => string): CashFlow[] {
  const flows: CashFlow[] = [];
  const start = input.opening.date;
  const weekly = new Map<string, { kind: FlowKind; label: string; ore: Ore }>();
  const bill = (date: IsoDate, kind: FlowKind, label: string, ore: Ore) => {
    if (ore === 0 || date < start) return;
    const key = `${nextMonday(date)}|${kind}`;
    const row = weekly.get(key) ?? { kind, label, ore: 0 };
    row.ore += ore;
    weekly.set(key, row);
  };
  for (const order of data.orders) {
    if (order.date >= start) {
      const paid = saleRevenue(order).paidGross - (order.costs.paymentFee.ore ?? 0);
      const how = method(order, methodOf);
      flows.push({ date: addBusinessDays(order.date, input.payoutDays[how] ?? 3), kind: 'payout', label: `Udbetaling ${how}`, ore: paid, certainty: 'betalt' });
      bill(order.date, 'fulfilment', 'Fragt og pakning, ugefaktura', (order.costs.shipping.ore ?? 0) + (order.costs.packaging.ore ?? 0) + (order.costs.pickPack.ore ?? 0));
    }
    for (const refund of order.refunds) {
      if (refund.date >= start) {
        flows.push({ date: refund.date, kind: 'payout', label: 'Refundering', ore: -refund.items.reduce((a, i) => a + i.amountGross, 0), certainty: 'betalt' });
        bill(refund.date, 'fulfilment', 'Fragt og pakning, ugefaktura', refund.returnShipping?.ore ?? 0);
      }
    }
  }
  for (const ad of data.adSpend) bill(ad.date, 'ads', 'Annoncer, ugeopkrævning', ad.ore);
  for (const [key, row] of weekly) flows.push({ date: key.split('|')[0]!, kind: row.kind, label: row.label, ore: -row.ore, certainty: 'betalt' });
  for (const f of data.fixedCosts) if (f.date >= start) flows.push({ date: f.date, kind: 'fixed', label: f.label, ore: -f.ore, certainty: 'betalt' });
  return flows;
}

export function cashPlan(data: Dataset, input: CashInput, today: IsoDate, methodOf: (o: Order) => string, options: CashOptions): CashPlan {
  const flows = history(data, input, methodOf);
  const vats = input.vat.map((v) => ({ ...v, estimate: vatEstimate(data, { from: v.from, to: v.to < today ? v.to : today }).due }));
  for (const v of vats) {
    if (v.due <= today && v.due >= input.opening.date) flows.push({ date: v.due, kind: 'vat', label: v.label, ore: -v.estimate, certainty: 'betalt' });
  }
  for (const p of input.purchases) if (p.date <= today) flows.push({ date: p.date, kind: 'purchase', label: p.label, ore: -p.ore, certainty: 'betalt' });

  const done = flows.filter((f) => f.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  let running = input.opening.ore;
  const trail: CashPlan['history'] = [];
  let i = 0;
  for (let date = input.opening.date; date <= today; date = addDays(date, 1)) {
    while (i < done.length && done[i]!.date <= date) running += done[i++]!.ore;
    trail.push({ date, ore: running });
  }
  const computed = running;
  const balance = options.own ?? computed;

  // Det, der er betalt af kunder eller brugt, men først rammer kontoen senere.
  const later = flows.filter((f) => f.date > today);
  const pending = later.filter((f) => f.kind === 'payout').sort((a, b) => a.date.localeCompare(b.date));
  const from = addDays(today, -27);
  const average = (kind: FlowKind) => Math.round(done.filter((f) => f.kind === kind && f.date >= from)
    .reduce((a, f) => a + Math.abs(f.ore) * (kind === 'payout' ? Math.sign(f.ore) : 1), 0) / 4);
  const weekly = { payouts: average('payout'), ads: average('ads'), fulfilment: average('fulfilment') };

  const horizon = addDays(today, options.weeks * 7);
  const scale = options.salesPercent / 100;
  const upcoming: CashFlow[] = later.filter((f) => f.kind !== 'payout').map((f) => ({ ...f, certainty: 'aftalt' as const }));
  for (const p of [...input.purchases, ...input.planned, ...options.extra]) {
    if (p.date > today && p.date <= horizon) {
      upcoming.push({ date: p.date, kind: input.purchases.includes(p) ? 'purchase' : 'other', label: p.label, ore: -p.ore, certainty: p.certainty });
    }
  }
  // Faste udgifter fortsætter ugentligt som de seneste fire.
  const fixed = data.fixedCosts.filter((f) => f.date >= from && f.date <= today);
  const fixedWeekly = Math.round(fixed.reduce((a, f) => a + f.ore, 0) / 4);
  for (let date = nextMonday(today); date <= horizon; date = addDays(date, 7)) {
    if (fixedWeekly) upcoming.push({ date, kind: 'fixed', label: 'Faste udgifter', ore: -fixedWeekly, certainty: 'forventet' });
    // Næste mandags faktura for de allerede kendte ordrer ligger i `later`.
    if (date > nextMonday(today)) {
      upcoming.push({ date, kind: 'ads', label: 'Annoncer, ugeopkrævning', ore: -weekly.ads, certainty: 'forventet' });
      upcoming.push({ date, kind: 'fulfilment', label: 'Fragt og pakning, ugefaktura', ore: -Math.round(weekly.fulfilment * scale), certainty: 'forventet' });
    }
  }
  for (const v of vats) {
    if (v.due > today && v.due <= horizon) {
      const open = v.to > today;
      const rest = open ? Math.round((vatEstimate(data, { from: addDays(today, -27), to: today }).due * scale / 28) * (Date.parse(v.to) - Date.parse(today)) / 86_400_000) : 0;
      upcoming.push({ date: v.due, kind: 'vat', label: v.label, ore: -(v.estimate + rest), certainty: 'skøn' });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));

  const weeks: CashPlan['weeks'] = [];
  const ahead: CashPlan['ahead'] = [];
  let end = balance;
  let lowest = { date: today, ore: balance };
  for (let n = 0; n < options.weeks; n++) {
    const start = addDays(today, n * 7 + 1);
    const stop = addDays(today, (n + 1) * 7);
    const known = pending.filter((f) => f.date >= start && f.date <= stop).reduce((a, f) => a + f.ore, 0);
    // Efter de kendte udbetalinger regnes med de seneste ugers gennemsnit.
    const expected = n === 0 ? Math.round(weekly.payouts * scale * 0.35) : Math.round(weekly.payouts * scale * (n === 1 ? 0.85 : 1));
    const out = upcoming.filter((f) => f.date >= start && f.date <= stop);
    const inflow = known + expected;
    const outflow = out.reduce((a, f) => a - f.ore, 0);
    // Dag for dag, så et lavpunkt midt i ugen ses. Resten af ugens indbetaling lægges på sidste dag.
    const share = Math.floor(inflow / 7);
    let day = end;
    for (let d = start; d <= stop; d = addDays(d, 1)) {
      day += (d === stop ? inflow - share * 6 : share) + out.filter((f) => f.date === d).reduce((a, f) => a + f.ore, 0);
      ahead.push({ date: d, ore: day });
      if (day < lowest.ore) lowest = { date: d, ore: day };
    }
    end = day;
    weeks.push({ from: start, to: stop, inflow, outflow, end });
  }
  const next = vats.find((v) => v.due > today)!;
  return {
    today, balance, computed, unexplained: options.own === null ? null : options.own - computed, history: trail, pending, upcoming, weeks, ahead, lowest,
    nextVat: { label: next.label, due: next.due, ore: next.estimate, soFar: next.to > today }, weekly,
  };
}
