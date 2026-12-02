/**
 * Omkostninger: kostpriser og andre udgifter samlet ét sted. Rettelser slår straks igennem i alle tal.
 * Ukendt er aldrig 0; sidste års pris arves aldrig uden, at butiksejeren siger det.
 */
import { formatKr, type Ore } from '@reel/engine';
import { missingProducts } from '@reel/screens';
import { h, type Child } from '../dom.ts';
import { DATA_RANGE } from '../../data/periods.ts';
import { plural, type Context } from '../ui.ts';
import { costBulk, costTable, expensesForm } from './costs.ts';
import { costFilter, costTools, costUndoBar } from './costTools.ts';
import { trustLine } from './shared.ts';
import { resetButton } from './onboarding.ts';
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

export function costsPage(context: Context, redraw: () => void): Child {
  const w = context.world();
  const report = w.report(DATA_RANGE);
  const impact = impactLine(context);
  const own = pilot();
  return h('div', { class: 'pd' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Omkostninger'),
      h('p', { class: 'muted' }, 'Ret og udfyld, hvad en vare koster, og hvad butikken ellers bruger penge på. Rettelser slår straks igennem i alle tal og gemmes kun i denne browser.')),
    h('nav', { class: 'pc-jump', 'aria-label': 'Hvad vil du gøre?', 'data-test': 'cost-jump' },
      h('p', { class: 'pc-jump-title' }, 'Hvad vil du gøre?'),
      h('ul', {}, [
        ['Skrive en manglende kostpris', () => document.getElementById('k1')?.scrollIntoView({ behavior: 'smooth' })],
        ['Ændre en pris fra en bestemt dato', () => document.getElementById('k1')?.scrollIntoView({ behavior: 'smooth' })],
        ['Importere priser fra et regneark', () => { const box = document.querySelector<HTMLDetailsElement>('[data-test="import-box"]'); if (box) { box.open = true; box.scrollIntoView({ behavior: 'smooth' }); } }],
        ['Rette fragt, gebyrer og faste udgifter', () => document.getElementById('k2')?.scrollIntoView({ behavior: 'smooth' })],
      ].map(([text, go]) => h('li', {}, h('button', { type: 'button', class: 'link', onclick: go as () => void }, text as string))).concat([h('li', {}, h('a', { class: 'more-link', href: '#/likviditet' }, 'Skrive banksaldo og kommende betalinger →'))]))),
    h('section', { class: 'pd-q', 'data-test': 'cost-status' },
      h('p', { class: 'pd-verdict', 'data-answer': true }, impact ? impact.text : 'Alle varer har en kostpris.'),
      impact ? h('p', {}, `${formatKr(report.totals.heldOut)} salg er holdt ude af fortjenesten de seneste 30 dage, indtil prisen er skrevet. Tallene står som foreløbige.`) : null,
      trustLine(report, '#/omkostninger')),
    h('section', { class: 'pd-q', 'aria-labelledby': 'k1' },
      h('h2', { id: 'k1' }, 'Varernes kostpris'),
      h('p', { class: 'muted' }, 'Kostpris pr. stk. uden moms. Skriv prisen direkte i rækken. En vare uden pris tæller ikke som 0 kr., men holdes ude af fortjenesten. Har prisen været en anden sidste år, så skriv den; ellers siger du selv, at dagens pris også gjaldt.'),
      costUndoBar(redraw),
      costTools(redraw),
      costBulk(redraw),
      costFilter(),
      costTable(context, redraw, { onlyMissing: false })),
    h('section', { class: 'pd-q', id: 'udgifter', 'aria-labelledby': 'k2' },
      h('h2', { id: 'k2' }, 'Andre udgifter'),
      expensesForm(redraw, context)),
    h('section', { class: 'pd-q' },
      h('h2', {}, 'Opsætning og demodata'),
      h('p', { class: 'muted' }, own.onboarding === 'faerdig' ? 'Opsætningen er færdig.' : 'Opsætningen er ikke færdig.'),
      h('p', { class: 'pd-links' }, h('a', { class: 'more-link', href: '#/start' }, 'Gennemgå opsætningen →'), ' ', resetButton(redraw))));
}
