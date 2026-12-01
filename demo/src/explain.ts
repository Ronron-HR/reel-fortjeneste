/**
 * "Forklar tallet": hvad et nøgletal betyder, regnestykket med periodens tal og et link til detaljen.
 * Forklaringerne er rene funktioner; visningen er en almindelig <dialog>.
 */
import {
  adEfficiency, formatKr, formatTenths, sumTotals, type Ore, type OrderResult, type PeriodOrder, type PeriodReport,
  type ProductRow,
} from '@reel/engine';
import { lossGroups, CAUSE_LABEL, type BreakEven, type Forecast, type LossGroup } from './analysis.ts';
import { metrics } from './advanced.ts';
import type { Parts } from '@reel/screens';
import { partsBlock } from '@reel/screens/dom';
import { h, type Child } from './dom.ts';
import { icon } from './icons.ts';
import { kpis } from './model.ts';

export interface Row {
  label: string;
  value: string;
  /** Beløbet med fortegn, når rækken indgår i en sum. */
  ore?: Ore;
  total?: boolean;
}

export interface Explanation {
  title: string;
  /** Én sætning uden fagudtryk. */
  meaning: string;
  rows: Row[];
  link?: { href: string; text: string };
  /** Posterne bag tallet, ordre for ordre. */
  parts?: Parts[];
}

const plus = (label: string, ore: Ore): Row => ({ label, ore, value: formatKr(ore) });
const minus = (label: string, ore: Ore): Row => ({ label, ore: 0 - ore, value: formatKr(0 - ore) });
const sum = (label: string, ore: Ore): Row => ({ label, ore, value: formatKr(ore), total: true });
const text = (label: string, value: string, total = false): Row => ({ label, value, total });
/** Fradrag, der er 0, fylder bare. */
const used = (rows: Row[]) => rows.filter((r) => r.total || r.ore !== 0);

export type KpiKey = 'profit' | 'margin' | 'sales' | 'expenses';

export function explainKpi(key: KpiKey, report: PeriodReport): Explanation {
  const t = report.totals;
  const k = kpis(report);
  const expenseRows = [
    minus('Varekøb', t.cogs), minus('Fragt, også returfragt', t.shipping),
    minus('Betalingsgebyrer, emballage og pluk/pak', t.paymentFee + t.packaging + t.pickPack),
    minus('Annoncer', report.adsTotal), minus('Faste udgifter', report.fixed),
  ];
  if (key === 'profit') {
    return {
      title: 'Reel fortjeneste', meaning: 'Det, du har tilbage af salget, når moms og alle udgifter er trukket fra.',
      rows: used([plus('Salg uden moms', k.sales), ...expenseRows,
        minus('Salg, der ikke er regnet med, fordi en omkostning mangler', k.excluded), sum('Reel fortjeneste', k.profit)]),
      link: { href: '#/ordrer', text: 'Se ordrerne bag tallet' },
    };
  }
  if (key === 'margin') {
    return {
      title: 'Profitmargin', meaning: 'Hvor mange øre du har tilbage af hver krone, du sælger for uden moms.',
      rows: [plus('Reel fortjeneste', k.profit), plus('Salg uden moms', k.sales),
        text('Fortjeneste delt med salg', formatTenths(k.margin), true),
        text('Ændringen på overblikket står i procentpoint (pp)', 'forskellen mellem to procenttal')],
      link: { href: '#/produkter', text: 'Se hvilke produkter der tjener mest' },
    };
  }
  if (key === 'sales') {
    return {
      title: 'Salg uden moms', meaning: 'Det, kunderne betalte, uden moms og uden det, du har betalt tilbage.',
      rows: used([plus('Kunderne betalte', t.paidGross), minus('Betalt tilbage til kunder', t.refundGross),
        minus('Moms (25 %)', t.vat), sum('Salg uden moms', t.net)]),
      link: { href: '#/ordrer', text: 'Se ordrerne' },
    };
  }
  return {
    title: 'Udgifter i alt', meaning: 'Alt, det har kostet at sælge: varer, fragt, gebyrer, pakning, annoncer og faste udgifter.',
    rows: used([...expenseRows.map((r) => ({ ...r, ore: 0 - r.ore!, value: formatKr(0 - r.ore!) })), sum('Udgifter i alt', k.expenses)]),
    link: { href: '#/noegletal?regnestykke=1', text: 'Se hele regnestykket' },
  };
}

export function explainMinimum(found: BreakEven): Explanation {
  return {
    title: 'Mindste ordre med overskud', meaning: 'Så stor skal en gennemsnitlig ordre være, før den dækker varen, omkostningerne og annoncerne.',
    rows: [
      text('Fragt, gebyr og pakning pr. ordre (gennemsnit)', formatKr(found.costs)),
      text('Annoncer pr. ordre (gennemsnit)', formatKr(found.ads)),
      text('Tilbage af salget efter varens kostpris', `${found.kept} %`),
      text('(Omkostninger + annoncer) delt med andelen', `${formatKr(found.minimum)} uden moms`, true),
      text('Med 25 % moms', formatKr(found.gross)),
    ],
    link: { href: '#/tab', text: 'Se tabsordrerne' },
  };
}

export function explainAds(report: PeriodReport): Explanation {
  const ads = adEfficiency(report);
  return {
    title: 'Hvad annoncerne giver', meaning: 'Hvor mange kroner du sælger for, hver gang du bruger én krone på annoncer, og hvor lavt tallet må blive.',
    rows: [
      text('Salg uden moms', formatKr(ads.sales)), text('Annoncer', formatKr(ads.ads)),
      text('Salg pr. annoncekrone (salg delt med annoncer)', ads.mer === null ? '–' : formatKr(ads.mer), true),
      text('Tilbage efter vare, fragt, gebyr og pakning', formatKr(ads.contribution)),
      text('Grænsen (salg delt med det, der er tilbage)', ads.breakEven === null ? '–' : formatKr(ads.breakEven), true),
    ],
    link: { href: '#/tab', text: 'Se tabsordrerne' },
  };
}

export function explainFees(found: { method: string; orders: number; fee: Ore }[]): Explanation {
  return {
    title: 'Gebyr pr. betalingsmetode', meaning: 'Hvad betalingen i gennemsnit koster dig pr. ordre, alt efter hvordan kunden betaler.',
    rows: found.filter((m) => m.orders > 0).map((m) =>
      text(`${m.method}: ${formatKr(m.fee)} på ${m.orders} ordrer`, `${formatKr(Math.round(m.fee / m.orders))} pr. ordre`)),
    link: { href: '#/indstillinger', text: 'Se satserne' },
  };
}

export function explainQuality(report: PeriodReport): Explanation {
  const { actual, estimated, missing } = report.dataQuality;
  return {
    title: 'Datagrundlag', meaning: 'Hvor mange af omkostningsbeløbene der er rigtige tal, hvor mange der er skønnet, og hvor mange der mangler.',
    rows: [
      text('Faktiske beløb', String(actual)), text('Skøn efter dine regler', String(estimated)), text('Mangler', String(missing)),
      text('Beløb i alt', String(actual + estimated + missing), true),
      text('Skøn i udgifterne', formatKr(report.estimatedCosts)),
    ],
    link: { href: '#/indstillinger', text: 'Se omkostningsreglerne' },
  };
}

export function explainLosses(report: PeriodReport, group?: LossGroup): Explanation {
  const found = lossGroups(report);
  const rows = group
    ? group.orders.map((o) => minus(`Ordre #${o.result.order.number}`, 0 - o.totals.after))
    : found.groups.map((g) => minus(`${CAUSE_LABEL[g.cause]} (${g.orders.length})`, g.loss));
  return {
    title: group ? `Tab: ${CAUSE_LABEL[group.cause]}` : 'Samlet tab',
    meaning: 'Summen af resultatet på de ordrer, der gav minus. Ordrer med manglende data er ikke med.',
    rows: [...rows, sum('Tab i alt', 0 - (group ? group.loss : found.total))],
    link: { href: '#/tab', text: 'Se tab-analysen' },
  };
}

export function explainOrderStats(key: 'count' | 'average' | 'losses', orders: PeriodOrder[]): Explanation {
  const total = orders.reduce((a, o) => a + o.totals.after, 0);
  const losses = orders.filter((o) => !o.incomplete && o.totals.after < 0).length;
  const link = { href: '#/tab', text: 'Se tab-analysen' };
  if (key === 'count') {
    return { title: 'Antal ordrer', meaning: 'Ordrerne i listen lige nu.', rows: [text('Ordrer', String(orders.length), true)], link };
  }
  if (key === 'losses') {
    return {
      title: 'Ordrer med tab', meaning: 'Ordrer, hvor udgifterne var større end salget. Ordrer med manglende data tælles ikke.',
      rows: [text('Ordrer i listen', String(orders.length)), text('Heraf med tab', String(losses), true)], link,
    };
  }
  return {
    title: 'Gennemsnitlig fortjeneste pr. ordre', meaning: 'Det, en ordre i listen i gennemsnit gav, efter annoncer og før faste udgifter.',
    rows: [plus('Fortjeneste på de viste ordrer', total), text('Antal ordrer', String(orders.length)),
      text('Gennemsnit, rundet ned', orders.length ? formatKr(Math.floor(total / orders.length)) : '–', true)],
    link,
  };
}

export function explainOrder(found: OrderResult): Explanation {
  const t = sumTotals(found.events.map((e) => e.totals));
  return {
    title: `Fortjeneste på ordre #${found.order.number}`,
    meaning: 'Det, ordren gav, efter moms, varen, fragt, gebyr, pakning og annoncer. Faste udgifter er ikke med.',
    rows: used([plus('Kunden betalte', t.paidGross), minus('Betalt tilbage', t.refundGross), minus('Moms', t.vat),
      minus('Varen', t.cogs), minus('Fragt, gebyr og pakning', t.variable - t.cogs), minus('Annoncer', t.ads),
      minus('Salg, der ikke er regnet med', t.heldOut), sum('Fortjeneste på ordren', t.after)]),
    link: { href: '#/tab', text: 'Se tab-analysen' },
  };
}

export function explainProduct(row: ProductRow): Explanation {
  return {
    title: `Fortjeneste på ${row.title}`,
    meaning: 'Varens egen andel af hver ordre efter returer, udgifter og annoncer. Faste udgifter er ikke med.',
    rows: [plus('Salg uden moms', row.net), minus('Udgifter, annoncer og salg uden fuld data', row.net - row.after),
      sum('Fortjeneste efter returer', row.after), text('Solgt', `${row.units} stk.`),
      text('Pr. stk., rundet ned', row.perUnit === null ? '–' : formatKr(row.perUnit))],
    link: { href: `#/produkt/${encodeURIComponent(row.productId)}`, text: 'Se ordrerne bag tallet' },
  };
}

export function explainForecast(found: Forecast, goal: Ore): Explanation {
  return {
    title: `Mål og prognose for ${found.month}`,
    meaning: 'Hvor langt du er mod månedens mål, og hvor måneden ender, hvis resten går som hidtil.',
    rows: [
      text(`Reel fortjeneste 1. til ${found.days}. ${found.month}`, formatKr(found.profit)),
      text('Dage gået', `${found.days} af ${found.monthDays}`),
      text(`Fortjeneste / ${found.days} × ${found.monthDays} (skøn)`, formatKr(found.forecast), true),
      ...(goal > 0 ? [text('Dit mål', formatKr(goal)), text('Mangler nu', formatKr(Math.max(0, goal - found.profit)))] : []),
    ],
    link: { href: '#/indstillinger?sektion=maal', text: goal > 0 ? 'Ret målet' : 'Sæt et mål' },
  };
}

export type Metric = 'mer' | 'breakeven' | 'cm1' | 'cm2' | 'cm3' | 'aov' | 'perorder';

/** De avancerede nøgletal. Fagudtrykket forklares altid her. */
export function explainMetric(key: Metric, report: PeriodReport): Explanation {
  const m = metrics(report);
  const t = report.totals;
  const value = (ore: Ore | null) => (ore === null ? '–' : formatKr(ore));
  const ratio = (v: number | null) => (v === null ? '–' : formatKr(v).replace(' kr.', ''));
  const link = { href: '#/ordrer', text: 'Se ordrerne' };
  const counted = t.net - t.heldOut;
  const make = (title: string, meaning: string, rows: Row[]): Explanation => ({ title, meaning, rows, link });
  switch (key) {
    case 'mer': return make('MER (marketing efficiency ratio)', 'Hvor mange kroner du sælger for uden moms, for hver krone du bruger på annoncer i alt.',
      [text('Salg uden moms', formatKr(t.net)), text('Annoncer', formatKr(report.adsTotal)), text('Salg delt med annoncer', ratio(m.ads.mer), true)]);
    case 'breakeven': return make('Break-even MER', 'Den laveste MER, hvor annoncerne lige tjener sig hjem før faste udgifter.',
      [text('Salg uden moms', formatKr(t.net)), text('CM2 (tilbage før annoncer)', formatKr(m.cm2)), text('Salg delt med CM2', ratio(m.ads.breakEven), true)]);
    case 'cm1': return make('CM1 (dækningsbidrag 1)', 'Det, der er tilbage af salget, når varerne er betalt.',
      used([plus('Salg uden moms, med kendte omkostninger', counted), minus('Varekøb', t.cogs), sum('CM1', m.cm1)]));
    case 'cm2': return make('CM2 (dækningsbidrag 2)', 'Det, der er tilbage efter varer, fragt, gebyrer og pakning.',
      used([plus('CM1', m.cm1), minus('Fragt', t.shipping), minus('Gebyrer', t.paymentFee), minus('Emballage og pluk/pak', t.packaging + t.pickPack), sum('CM2', m.cm2)]));
    case 'cm3': return make('CM3 (dækningsbidrag 3)', 'Det, der er tilbage efter annoncer. Herfra skal de faste udgifter betales.',
      used([plus('CM2', m.cm2), minus('Annoncer', report.adsTotal), sum('CM3', m.cm3)]));
    case 'aov': return make('Gennemsnitlig ordreværdi', 'Hvad en ordre i gennemsnit er værd ved salget, før eventuelle refusioner.',
      [text('Ordrer', String(m.orders)), text('Gennemsnit uden moms', value(m.orderValue), true), text('Gennemsnit med moms', value(m.orderValueGross))]);
    default: return make('Fortjeneste pr. ordre', 'Periodens resultat efter annoncer, delt ligeligt på ordrerne. Faste udgifter er ikke med.',
      [text('CM3', formatKr(m.cm3)), text('Ordrer', String(m.orders)), text('Pr. ordre, rundet ned', value(m.profitPerOrder), true)]);
  }
}

export function showExplanation(found: Explanation): void {
  document.querySelector<HTMLDialogElement>('dialog.explain-dialog')?.close();
  const dialog = h('dialog', { class: 'sheet explain-dialog', 'aria-labelledby': 'explain-title' });
  const close = () => dialog.close();
  dialog.append(
    h('div', { class: 'sheet-head' }, h('h2', { id: 'explain-title' }, found.title),
      h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Luk', onclick: close }, icon('close'))),
    h('p', {}, found.meaning),
    h('dl', { class: 'sum-list' }, found.rows.map((r) =>
      h('div', { class: r.total ? 'total' : '' }, h('dt', {}, r.label), h('dd', { class: 'amount' }, r.value)))),
    ...(found.parts ?? []).map((parts) => partsBlock(parts, false, (order) => `#/ordre/${order}`, close)),
    found.link ? h('p', {}, h('a', { class: 'more-link', href: found.link.href, onclick: close }, found.link.text)) : '',
  );
  // Klik på baggrunden lukker.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  const leave = () => close();
  window.addEventListener('hashchange', leave);
  dialog.addEventListener('close', () => { window.removeEventListener('hashchange', leave); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}

/** Et stort tal, man kan trykke på. */
export function explained(value: Child, label: string, build: () => Explanation): HTMLElement {
  const shown = h('span', {}, value);
  // Skærmlæsere skal høre tallet, ikke kun at det kan forklares.
  return h('button', { type: 'button', class: 'explain', 'aria-label': `Forklar ${label}: ${shown.textContent}`, onclick: () => showExplanation(build()) },
    shown);
}

/** Til nøgletal, der står som en sætning. */
export const explainLink = (label: string, build: () => Explanation): HTMLElement =>
  h('button', { type: 'button', class: 'link explain-link', 'aria-label': `Forklar tallet: ${label}`, onclick: () => showExplanation(build()) },
    'Forklar tallet');
