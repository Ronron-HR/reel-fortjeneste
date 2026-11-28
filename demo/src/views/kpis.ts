/**
 * Overblikkets nøgletal. Fire vises som udgangspunkt; brugeren kan tilføje, fjerne og flytte kort.
 * Alle beløb kommer fra motorens rapport, og hvert kort har "Forklar tallet".
 */
import { formatKr, formatTenths, marginTenths, type Ore, type PeriodReport } from '@reel/engine';
import { FULL_RANGE } from '../../data/periods.ts';
import { metrics } from '../advanced.ts';
import { sparkline } from '../charts.ts';
import { h, type Child } from '../dom.ts';
import { explained, explainKpi, explainLink, explainMetric, type Explanation } from '../explain.ts';
import { change, incompleteOrders, kpis, previousRange, type Day } from '../model.ts';
import { DEFAULT_KPIS, KPI_KEYS, kpiChoice, type KpiCard } from '../state.ts';
import { bigMoney, changeBadge, icon, localNote, marginValue, marked, plural, type Context } from '../ui.ts';

interface Definition {
  /** Almindeligt navn og evt. fagudtrykket, der vises småt. */
  label: string;
  term?: string;
}

export const KPI_NAMES: Record<KpiCard, Definition> = {
  profit: { label: 'Reel fortjeneste' },
  margin: { label: 'Profitmargin' },
  sales: { label: 'Salg uden moms' },
  expenses: { label: 'Udgifter i alt' },
  mer: { label: 'Salg pr. annoncekrone', term: 'MER' },
  breakeven: { label: 'Grænse for annoncer', term: 'break-even' },
  cm1: { label: 'Efter varekøb', term: 'CM1' },
  cm2: { label: 'Efter fragt, gebyrer og pakning', term: 'CM2' },
  cm3: { label: 'Efter annoncer', term: 'CM3' },
  aov: { label: 'Gennemsnitlig ordre' },
  perorder: { label: 'Fortjeneste pr. ordre' },
};

const fullName = (key: KpiCard) => {
  const { label, term } = KPI_NAMES[key];
  return term ? `${label} (${term})` : label;
};

/** Gemte valg uden gentagelser og ukendte navne. */
const selected = (): KpiCard[] => [...new Set(kpiChoice.read())].filter((k): k is KpiCard => (KPI_KEYS as readonly string[]).includes(k));

const ratio = (hundredths: number | null) => (hundredths === null ? '–' : formatKr(hundredths).replace(' kr.', ''));

/** Fjerner, tilføjer og flytter kort. Tegner kun nøgletallene om, så resten af siden står stille. */
export function keyFigures(context: Context, report: PeriodReport, days: Day[]): HTMLElement {
  // Regneeksemplet sammenlignes ikke med noget; det skal kunne efterregnes for sig.
  const compare = context.period.key !== 'facit';
  const range = compare ? previousRange(report, FULL_RANGE.from) : null;
  const previous = range && context.report(range);

  const cards = h('div', {});
  const panel = h('div', { id: 'kpi-panel' });
  const status = h('p', { class: 'hidden-text', 'aria-live': 'polite' });
  let editing = context.query.get('tilpas') === '1';
  const toggle = h('button', {
    type: 'button', class: 'button small customise', 'aria-controls': 'kpi-panel',
    onclick: () => { editing = !editing; draw(); },
  }, icon('settings'), 'Tilpas nøgletal');

  function write(keys: KpiCard[], said: string, focus: string[]) {
    kpiChoice.write(keys);
    draw();
    status.textContent = said;
    // Fokus bliver ved det, man var i gang med, så tastaturet kan fortsætte.
    for (const target of focus) {
      const button = panel.querySelector<HTMLButtonElement>(`[data-do="${target}"]:not(:disabled)`);
      if (button) return button.focus();
    }
  }

  function draw() {
    const keys = selected();
    cards.replaceChildren(keys.length === 0
      ? h('div', { class: 'state', 'data-answer': true },
        h('p', {}, h('strong', {}, 'Ingen nøgletal valgt')),
        h('p', {}, 'Tryk på "Tilpas nøgletal" for at tilføje kort, eller nulstil til de fire.'),
        h('button', { type: 'button', class: 'button', onclick: () => write([...DEFAULT_KPIS], 'Nøgletallene er nulstillet', []) }, 'Nulstil'))
      : h('dl', { class: keys.join() === DEFAULT_KPIS.join() ? 'cards standard' : 'cards', 'data-answer': true },
        keys.map((key) => card(key, report, previous, compare, days))));
    toggle.setAttribute('aria-expanded', String(editing));
    panel.hidden = !editing;
    panel.replaceChildren(...(editing ? [customiser(keys)] : []));
  }

  function customiser(keys: KpiCard[]): HTMLElement {
    const button = (action: string, label: string, content: Child, onclick: () => void, disabled = false) =>
      h('button', { type: 'button', class: content === label ? 'button small' : 'icon-button', 'data-do': action, 'aria-label': label, disabled, onclick }, content);
    const move = (index: number, step: -1 | 1) => {
      const next = [...keys];
      [next[index], next[index + step]] = [next[index + step]!, next[index]!];
      const key = keys[index]!;
      const way = step < 0 ? 'up' : 'down';
      write(next, `${fullName(key)} er nu nummer ${index + step + 1} af ${keys.length}`,
        [`${way}:${key}`, `${step < 0 ? 'down' : 'up'}:${key}`]);
    };
    const name = (key: KpiCard) => h('span', { class: 'kpi-name' }, KPI_NAMES[key].label,
      KPI_NAMES[key].term && [' ', h('small', {}, `(${KPI_NAMES[key].term})`)]);
    const rest = KPI_KEYS.filter((k) => !keys.includes(k));
    return h('section', { class: 'card customiser', 'aria-label': 'Tilpas nøgletal' },
      h('div', { class: 'customiser-lists' },
        h('div', {},
          h('h2', {}, 'Vises nu'),
          keys.length === 0 ? h('p', { class: 'muted' }, 'Ingen.') : h('ol', { class: 'chosen' }, keys.map((key, i) => h('li', { 'data-key': key },
            name(key),
            button(`up:${key}`, `Flyt ${fullName(key)} op`, icon('up'), () => move(i, -1), i === 0),
            button(`down:${key}`, `Flyt ${fullName(key)} ned`, icon('down'), () => move(i, 1), i === keys.length - 1),
            button(`remove:${key}`, `Fjern ${fullName(key)}`, icon('close'), () => write(keys.filter((k) => k !== key),
              `${fullName(key)} er fjernet`, [`remove:${keys[i + 1] ?? keys[i - 1]}`, `add:${key}`])))))),
        h('div', {},
          h('h2', {}, 'Kan tilføjes'),
          rest.length === 0 ? h('p', { class: 'muted' }, 'Alle nøgletal vises.') : h('ul', { class: 'available' }, rest.map((key) => h('li', { 'data-key': key },
            name(key),
            h('button', {
              type: 'button', class: 'button small', 'data-do': `add:${key}`, 'aria-label': `Tilføj ${fullName(key)}`,
              onclick: () => write([...keys, key], `${fullName(key)} er tilføjet`, [`remove:${key}`]),
            }, 'Tilføj')))))),
      h('div', { class: 'column-foot' },
        button('reset', 'Nulstil', 'Nulstil', () => write([...DEFAULT_KPIS], 'Nøgletallene er nulstillet', ['reset'])),
        h('button', { type: 'button', class: 'button small primary', onclick: () => { editing = false; draw(); toggle.focus(); } }, 'Færdig'),
        localNote()));
  }

  draw();
  return h('section', { 'aria-label': 'Nøgletal', class: 'key-figures', 'data-tour': 'noegletal' },
    cards,
    report.orders.length === 0 && h('p', { class: 'muted' }, 'Ingen ordrer i perioden. Udgifterne tæller stadig.'),
    h('div', { class: 'customise-row' }, toggle), panel, status);
}

function card(key: KpiCard, report: PeriodReport, previous: PeriodReport | null, compare: boolean, days: Day[]): HTMLElement {
  const now = kpis(report);
  const before = previous && kpis(previous);
  const sim = report.simulated;
  const { label, term } = KPI_NAMES[key];
  const build = (name: string, value: Child, badge: Child, explain: () => Explanation, extra: Child[], primary = false) =>
    h('div', { class: primary ? 'card kpi primary' : 'card kpi', 'data-metric': key },
      h('dt', {}, label, term && [' ', h('small', {}, `(${term})`)]),
      h('dd', { class: 'value', 'data-test': name }, explained(value, label, explain)),
      compare && h('dd', { class: 'change' }, badge),
      extra,
      h('dd', { class: 'how' }, explainLink(`${label}, regnestykket`, explain)));
  const trend = (values: Child) => h('dd', { class: 'trend' }, values);
  const note = (text: Child, name?: string) => h('dd', { class: 'note', 'data-test': name }, text);
  const money = (current: Ore, old: Ore | undefined, goodWhenUp = true) =>
    changeBadge(old === undefined ? null : change(current, old), { goodWhenUp });

  if (key === 'profit') {
    const missing = report.coverage.missing;
    return build('after-fixed', marked(bigMoney(now.profit, false), sim), money(now.profit, before?.profit),
      () => explainKpi('profit', report), [
        trend(sparkline(days.map((d) => d.profit), 'profit')),
        report.incomplete && note(missing > 0 && report.ordersMissingOther === 0
          ? `Ufuldstændigt: ${plural(missing, 'linje', 'linjer')} uden kostpris`
          : `Ufuldstændigt: data mangler på ${plural(incompleteOrders(report).length, 'ordre', 'ordrer')}`),
        report.estimatedCosts > 0 && note(`Skøn i udgifterne: ${formatKr(report.estimatedCosts)}`, 'estimated'),
      ], true);
  }
  if (key === 'margin') {
    return build('margin', marked(marginValue(now.margin), sim),
      changeBadge(before && now.margin !== null && before.margin !== null ? now.margin - before.margin : null, { goodWhenUp: true, points: true }),
      () => explainKpi('margin', report), [
        trend(sparkline(days.map((d) => d.margin).filter((m) => m !== null), 'profit', { floor: -500 })),
        note(marked(`${formatTenths(report.margin)} før faste udgifter`, sim)),
      ]);
  }
  if (key === 'sales') {
    return build('sales', bigMoney(now.sales), money(now.sales, before?.sales), () => explainKpi('sales', report),
      [trend(sparkline(days.map((d) => d.sales), 'sales')), note('Efter rabat og refusion')]);
  }
  if (key === 'expenses') {
    return build('expenses', marked(bigMoney(now.expenses), sim), money(now.expenses, before?.expenses, false),
      () => explainKpi('expenses', report),
      [trend(sparkline(days.map((d) => d.expenses), 'cost')), note('Med annoncer og faste udgifter')]);
  }

  const m = metrics(report);
  const old = previous && metrics(previous);
  const found = {
    mer: { value: m.ads.mer, old: old?.ads.mer, note: 'Salg uden moms pr. krone i annoncer' },
    breakeven: { value: m.ads.breakEven, old: old?.ads.breakEven, note: 'Under dette taber annoncerne penge' },
    cm1: { value: m.cm1, old: old?.cm1, note: share(m.cm1, report) },
    cm2: { value: m.cm2, old: old?.cm2, note: share(m.cm2, report) },
    cm3: { value: m.cm3, old: old?.cm3, note: `Før faste udgifter · ${share(m.cm3, report)}` },
    aov: { value: m.orderValue, old: old?.orderValue, note: `Uden moms · ${m.orderValueGross === null ? '–' : formatKr(m.orderValueGross)} med moms` },
    perorder: { value: m.profitPerOrder, old: old?.profitPerOrder, note: `Efter annoncer, før faste · ${m.orders} ordrer` },
  }[key];
  const isRatio = key === 'mer' || key === 'breakeven';
  const value = found.value === null ? h('span', { class: 'big' }, '–')
    : isRatio ? h('span', { class: 'big amount' }, ratio(found.value)) : bigMoney(found.value);
  return build(key, marked(value, sim),
    changeBadge(found.value === null || found.old === null || found.old === undefined ? null : change(found.value, found.old),
      { goodWhenUp: key !== 'breakeven' }),
    () => explainMetric(key, report), [note(found.note)]);
}

const share = (ore: Ore, report: PeriodReport) => `${formatTenths(marginTenths(ore, report.totals.net))} af salget`;
