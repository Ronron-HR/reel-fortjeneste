/**
 * Omkostninger: ét sted, hvor man kan se, hvad der findes, hvad der mangler, hvad der er skønnet, hvad man selv kan rette, og hvad
 * en ændring påvirker. Under oversigten ligger fem afsnit (kostpriser, betalingsgebyrer, fragt, emballage/pluk-pak, faste og øvrige
 * udgifter); ét ad gangen, så siden er overskuelig. Alle skrivehandlinger går gennem datakildens indstillinger og kan fortrydes.
 * Ukendt er aldrig 0, og sidste års pris arves aldrig uden, at butiksejeren siger det.
 */
import { isEstimate, type Ore } from '@reel/engine';
import { missingProducts } from '@reel/screens';
import { methodOf } from '../../data/payments.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { feeSection } from '../costs/fees.ts';
import { noteBar } from '../costs/flow.ts';
import { priceSection, showMissing } from '../costs/prices.ts';
import { ruleSection } from '../costs/rules.ts';
import { countFees, countOrderCost, countUnitCost, levelOf, total, type Count, type Level } from '../costs/status.ts';
import { h, type Child } from '../dom.ts';
import { source } from '../source.ts';
import { plural, tag, type Context } from '../ui.ts';
import { expensesForm } from './costs.ts';
import { resetButton } from './onboarding.ts';
import { trustLine } from './shared.ts';
import { pilot } from './state.ts';

/** "3 af 4 varer står for 91 % af salget med ukendt kostpris." null, når intet mangler. */
export function impactLine(context: Context): { text: string; total: Ore; count: number } | null {
  const yoy = { from: DATA_RANGE.from.replace('2026', '2025'), to: DATA_RANGE.to.replace('2026', '2025') };
  const rows = missingProducts([context.world().data], DATA_RANGE, yoy);
  if (!rows.length) return null;
  const all = rows.reduce((a, r) => a + r.now + r.before, 0);
  const top = rows.slice(0, 3);
  const share = all ? Math.floor((top.reduce((a, r) => a + r.now + r.before, 0) * 100) / all) : 0;
  const text = rows.length <= 3 ? `${plural(rows.length, 'vare mangler', 'varer mangler')} kostpris: ${rows.map((r) => r.title).join(', ')}.`
    : `${top.length} af ${rows.length} varer står for ${share} % af salget med ukendt kostpris.`;
  return { text, total: all, count: rows.length };
}

type SectionId = 'kostpriser' | 'gebyrer' | 'fragt' | 'emballage' | 'faste';
const SECTIONS: { id: SectionId; title: string }[] = [
  { id: 'kostpriser', title: 'Kostpriser' }, { id: 'gebyrer', title: 'Betalingsgebyrer' }, { id: 'fragt', title: 'Fragt' },
  { id: 'emballage', title: 'Emballage og pluk/pak' }, { id: 'faste', title: 'Faste og øvrige udgifter' },
];
const isSection = (value: string | null): value is SectionId => SECTIONS.some((s) => s.id === value);

const LEVEL: Record<Level, { text: string; kind: string }> = {
  complete: { text: 'Komplet', kind: 'tag-active' }, estimated: { text: 'Delvist skønnet', kind: 'tag-demo' }, missing: { text: 'Mangler', kind: 'tag-missing' },
};
const sum = (a: Count, b: Count): Count => ({ actual: a.actual + b.actual, estimated: a.estimated + b.estimated, missing: a.missing + b.missing });

let lastView: string | null = null;

export function costsPage(context: Context, redraw: () => void): Child {
  const query = context.query;
  const wanted = query.get('sektion');
  const active: SectionId = isSection(wanted) ? wanted : 'kostpriser';
  const view = query.get('vis');
  if (view !== lastView) { lastView = view; showMissing(view === 'mangler'); }
  const w = context.world();
  const orders = w.data.orders;
  const report = w.report(DATA_RANGE);
  const impact = impactLine(context);
  const own = pilot();
  const settings = source().settings();

  const units = countUnitCost(orders);
  const fees = countFees(orders, methodOf, settings.get('feeRules'));
  const shipping = countOrderCost(orders, 'shipping');
  const packing = sum(countOrderCost(orders, 'packaging'), countOrderCost(orders, 'pickPack'));
  const fixed = w.data.fixedCosts;
  const fixedEstimated = fixed.filter((f) => isEstimate({ ore: f.ore, source: f.source })).length;
  const fixedCount: Count = { actual: fixed.length - fixedEstimated, estimated: fixedEstimated, missing: 0 };
  const fixedUnknown = fixed.length === 0 && !own.expenses.has.includes('fixed') && !(own.expenses.none ?? []).includes('fixed');

  const link = (id: SectionId, extra = '') => `#/omkostninger?sektion=${id}${extra}`;
  /** Arbejdsrækkerne: det, der kræver opmærksomhed, står først. Hver række har ét tydeligt næste skridt. */
  interface Work { id: SectionId; name: string; level: Level; status: string; extra: string }
  const work = (id: SectionId, name: string, count: Count, status: string, extra = '', forced?: Level): Work => ({ id, name, level: forced ?? levelOf(count), status, extra });
  const missingText = (count: Count, unit: string) => (count.missing ? `${count.missing} ${unit} mangler` : count.estimated > count.actual ? `Mest skønnet (${count.estimated} af ${total(count)} ${unit})` : count.estimated ? `${count.estimated} skønnet` : 'Komplet');
  const rows: Work[] = [
    work('kostpriser', 'Kostpriser', units, units.missing ? (impact ? plural(impact.count, 'vare mangler kostpris', 'varer mangler kostpris') : missingText(units, 'varelinjer')) : 'Alle varer har kostpris', units.missing ? '&vis=mangler' : ''),
    work('gebyrer', 'Betalingsgebyrer', fees, missingText(fees, 'ordrer')),
    work('fragt', 'Fragt', shipping, missingText(shipping, 'ordrer')),
    work('emballage', 'Emballage og pluk/pak', packing, missingText(packing, 'beløb')),
    work('faste', 'Faste og øvrige udgifter', fixedCount, fixedUnknown ? 'Ikke udfyldt' : missingText(fixedCount, 'dage'), '', fixedUnknown ? 'missing' : undefined),
  ];
  const rank: Record<Level, number> = { missing: 0, estimated: 1, complete: 2 };
  const ordered = [...rows].sort((x, y) => rank[x.level] - rank[y.level]);
  const workRow = (item: Work) => h('li', { class: `cx-work ${item.level}`, 'data-cost': item.id },
    h('div', { class: 'cx-work-text' }, h('a', { href: link(item.id, item.extra), class: 'cx-work-name', 'aria-label': `${item.name}: se og ret` }, item.name),
      h('span', { class: 'cx-work-status', 'data-label': 'Status' }, item.status)),
    h('a', { class: `button${item.level === 'missing' ? ' primary' : ''}`, href: link(item.id, item.extra) }, item.level === 'missing' ? 'Udfyld' : 'Se og redigér'));

  const detail = (id: SectionId, name: string, count: Count, unit: string, affects: string, forced?: Level) => {
    const level = forced ?? levelOf(count);
    const st = level === 'estimated' && count.estimated > count.actual ? { text: 'Mest skønnet', kind: 'tag-demo' } : LEVEL[level];
    return h('tr', { 'data-detail': id },
      h('th', { scope: 'row' }, name),
      h('td', { 'data-label': 'Status' }, tag(st.text, st.kind)),
      h('td', { 'data-label': 'Findes' }, `${count.actual} af ${total(count)} ${unit}`, count.estimated ? h('small', {}, `${count.estimated} er skønnet`) : null),
      h('td', { 'data-label': 'Mangler' }, count.missing ? h('strong', {}, `${count.missing} ${unit}`) : '–'),
      h('td', { 'data-label': 'En ændring påvirker' }, affects));
  };

  const overview = h('section', { class: 'pd-q cx-workspace', 'aria-labelledby': 'cx-overview', 'data-test': 'cost-overview' },
    h('h2', { id: 'cx-overview' }, 'Hvad skal du gøre?'),
    h('p', { class: 'pd-verdict', 'data-answer': true, 'data-test': 'cost-status' }, impact ? impact.text : 'Alle varer har en kostpris.'),
    h('ul', { class: 'cx-work-list', 'aria-label': 'Omkostninger: næste skridt' }, ordered.map(workRow)),
    h('details', { class: 'cx-quality', 'data-test': 'cost-quality' },
      h('summary', {}, 'Datakvalitet i detaljer'),
      h('table', { class: 'pc-table cardable cx-table cx-overview' },
        h('caption', { class: 'hidden-text' }, 'Omkostninger: status pr. gruppe'),
        h('thead', {}, h('tr', {}, ['Gruppe', 'Status', 'Findes', 'Mangler', 'En ændring påvirker'].map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {},
          detail('kostpriser', 'Kostpriser', units, 'varelinjer', 'Fortjenesten fra den dato, prisen gælder fra. Tidligere ordrer ændres ikke.'),
          detail('gebyrer', 'Betalingsgebyrer', fees, 'ordrer', 'Kun ordrer uden faktisk gebyr fra regelens startdato. Gamle ordrer ændres ikke.'),
          detail('fragt', 'Fragt (din udgift)', shipping, 'ordrer', 'Ordrer uden faktisk fragtomkostning fra datoen. Kundens fragtbetaling er indtægt og ændres ikke her.'),
          detail('emballage', 'Emballage og pluk/pak', packing, 'beløb', 'Ordrer uden faktisk beløb fra datoen.'),
          detail('faste', 'Faste og øvrige udgifter', fixedCount, 'dage', 'Dage i måneder uden faktisk fast udgift fra datoen.', fixedUnknown ? 'missing' : undefined))),
      h('p', { class: 'muted' }, `Tallene gælder alle eksempelordrer fra 1. januar 2025 og til i dag (${plural(orders.length, 'ordre', 'ordrer')}). Faktisk betyder, at tallet står i butikkens data. Skønnet er udfyldt af en regel eller et estimat, du har godkendt. Mangler er ukendt og tæller aldrig som 0 kr.`),
      trustLine(report, '#/omkostninger')));

  const nav = h('nav', { class: 'cx-nav', 'aria-label': 'Omkostningsgrupper', 'data-test': 'cost-nav' },
    SECTIONS.map((s) => h('a', { href: link(s.id), class: 'cx-tab', 'aria-current': s.id === active ? 'page' : undefined, 'data-section-link': s.id }, s.title)));

  const body = (() => {
    if (active === 'kostpriser') return priceSection(context, redraw);
    if (active === 'gebyrer') return feeSection(context, redraw);
    if (active === 'faste') return h('div', { class: 'cx-section' }, ruleSection('faste', context, redraw), h('h3', {}, 'Øvrige udgifter'), expensesForm(redraw, context, ['ads', 'fixed']));
    return ruleSection(active, context, redraw);
  })();
  const title = SECTIONS.find((s) => s.id === active)?.title ?? '';

  return h('div', { class: 'pd' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Omkostninger'),
      h('p', { class: 'muted' }, settings.where === 'browser' ? 'Rettelser gemmes kun i denne browser (eksempeldata).' : 'Rettelser gemmes på din konto.')),
    noteBar(),
    overview,
    nav,
    h('section', { class: 'pd-q', 'aria-labelledby': 'cx-title', 'data-test': 'cost-section' }, h('h2', { id: 'cx-title' }, title), body),
    h('section', { class: 'pd-q' },
      h('h2', {}, 'Opsætning og demodata'),
      h('p', { class: 'muted' }, own.onboarding === 'faerdig' ? 'Opsætningen er færdig.' : 'Opsætningen er ikke færdig.'),
      h('p', { class: 'pd-links' }, h('a', { class: 'more-link', href: '#/start' }, 'Gennemgå opsætningen →'), ' ', resetButton(redraw))));
}
