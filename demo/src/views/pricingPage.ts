/**
 * Pris. Prisen er ikke besluttet, og der vises ingen beløb. Siden viser kun det besluttede princip, at prisen
 * skal bygge på gennemsnittet over flere måneder, med et regneeksempel på demobutikkens ordrer omkring Black Friday.
 */
import { averageOrders, blackFriday, monthVolumes, plural, rangeText, type MonthVolume } from '@reel/screens';
import { figureButton, segmented, showBreakdown } from '@reel/screens/dom';
import { h, type Child } from '../dom.ts';
import { day, tag, type Context } from '../ui.ts';

const UNDECIDED = [
  'Prisen i kroner og eventuelle trin',
  'Hvor mange måneder gennemsnittet regnes over',
  'Om den igangværende måned tæller med',
  'Binding og opsigelse',
  'Prøveperiode',
];

export function pricingPage(context: Context): Child {
  const { pricing, lastYear } = context.file;
  const months = monthVolumes(lastYear.orders, pricing.exampleStart, pricing.exampleMonths);
  const friday = blackFriday(Number(pricing.exampleStart.slice(0, 4)));
  const busy = months.findIndex((m) => friday >= m.from && friday <= m.to);
  const quiet = Math.min(...months.map((m) => m.orders.length));
  /** Med n måneder: den travle alene, den og måneden før, eller dem alle. */
  const window = (n: number): MonthVolume[] =>
    (n === 1 ? [months[busy]!] : n >= months.length ? months : months.slice(Math.max(0, busy - n + 1), busy + 1));

  const list = h('ul', { class: 'month-bars' });
  const outcome = h('div', { class: 'price-outcome', 'data-test': 'price-outcome' });
  const draw = (n: number) => {
    const used = window(n);
    const most = Math.max(...months.map((m) => m.orders.length), 1);
    list.replaceChildren(...months.map((m, i) => h('li', { class: used.includes(m) ? 'used' : '' },
      h('span', {}, rangeText(m), i === busy && [' ', tag('Black Friday', 'tag-missing')]),
      h('span', { class: 'reach-track', 'aria-hidden': 'true' }, h('span', { class: 'month-fill', style: `width:${(m.orders.length * 100) / most}%` })),
      figureButton(String(m.orders.length), `ordrer ${rangeText(m)}`, () => showBreakdown({
        title: `Ordrer ${rangeText(m)}`, meaning: 'Hver ordre i måneden tæller én gang.', rows: [],
        parts: [{
          title: 'Ordrerne', items: m.orders.map((o) => ({ label: `#${o.number}`, value: day(o.date) })),
          total: { label: 'Ordrer', value: String(m.orders.length), total: true },
        }],
      })),
      h('span', { class: 'hidden-text' }, used.includes(m) ? 'tæller med' : 'tæller ikke med'))));
    const average = averageOrders(used);
    outcome.replaceChildren(
      h('p', { class: 'outcome-label' }, 'Ordrer, prisen i eksemplet ville bygge på'),
      h('p', { class: 'outcome-figure', 'data-test': 'price-orders' }, String(average)),
      h('p', {}, n === 1
        ? 'Kun Black Friday-måneden: hele toppen slår igennem.'
        : `Gennemsnit af ${used.map((m) => m.orders.length).join(' + ')} ordrer delt med ${used.length}, afrundet.`),
      h('p', {}, average > quiet
        ? `Det er stadig ${plural(average - quiet, 'ordre', 'ordrer')} mere end i den stille måned. Et gennemsnit dæmper Black Friday, men fjerner den ikke.`
        : 'Det svarer til den stille måned.'),
      h('p', { class: 'outcome-price' }, h('strong', {}, 'Pris: ikke besluttet')));
  };
  draw(pricing.exampleMonths);

  return [
    h('h1', {}, 'Pris'),
    h('p', { class: 'note-line', 'data-answer': true, 'data-test': 'price-undecided' },
      h('strong', {}, 'Prisen er ikke besluttet. '), 'Her står ingen beløb, før de er det. Besluttet er princippet: prisen skal bygge på gennemsnittet over flere måneder.'),
    h('section', { class: 'card price-example', 'aria-labelledby': 'price-example-title' },
      h('div', { class: 'price-months' },
        h('h2', { id: 'price-example-title' }, 'Regneeksempel med Black Friday'),
        h('p', { class: 'muted' }, 'Demobutikkens opdigtede ordrer året før, delt i måneder på 30 dage.'),
        h('div', {}, h('p', { class: 'muted' }, 'Antal måneder i gennemsnittet ', tag('Eksempel', 'tag-demo')),
          segmented('Antal måneder i gennemsnittet', [['1', 'Kun travl måned'], ['2', '2 måneder'], ['3', '3 måneder']] as const,
            String(pricing.exampleMonths) as '1' | '2' | '3', (key) => draw(Number(key)))),
        list),
      outcome),
    h('div', { class: 'two decided' },
      h('section', { class: 'card' }, h('h2', {}, 'Besluttet'),
        h('ul', {}, h('li', {}, 'Prisen skal bygge på gennemsnittet over flere måneder.'), h('li', {}, 'Siden skal selv regne et eksempel med Black Friday.'))),
      h('section', { class: 'card', 'data-test': 'undecided' }, h('h2', {}, 'Ikke besluttet endnu'),
        h('ul', {}, UNDECIDED.map((text) => h('li', {}, text))))),
  ];
}
