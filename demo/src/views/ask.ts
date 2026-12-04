/** Koncept "Spørg dine tal": faste spørgsmål, besvaret af motoren. Ingen fri tekst og ingen AI. */
import type { Range } from '@reel/engine';
import { DATA_RANGE, FULL_RANGE } from '../../data/periods.ts';
import { monthToDate } from '../analysis.ts';
import { QUESTIONS, replyTo, type Facts, type QuestionId } from '../concept.ts';
import { h, type Child } from '../dom.ts';
import { previousRange } from '../model.ts';
import { goal, link } from '../state.ts';
import { conceptBanner, icon, invalidPeriod, keepInAddress, rangeText, tag, type Context } from '../ui.ts';

/** Tal og enhed holdes sammen, så "73,84 kr." ikke brydes på smalle skærme. */
const together = (value: string) => value.replace(/(\d) (?=kr\.|ordre|pr\.|%)/g, '$1\u00a0');

export function ask(context: Context): Child {
  const title = h('h1', {}, 'Spørg dine tal');
  const banner = conceptBanner('Faste spørgsmål, besvaret af demoens regnemotor. Der er ingen AI bag, og man kan ikke skrive frit endnu.',
    'Eksempel: AI-assistent planlagt');
  const { period, query } = context;
  if (!period.range) return [title, banner, invalidPeriod()];
  const range: Range = period.range;
  const report = context.report(range);
  const previous = range.to > DATA_RANGE.to ? null : previousRange(range, FULL_RANGE.from);
  const facts: Facts = {
    report, previous: previous && context.report(previous), month: context.report(monthToDate(DATA_RANGE.to)),
    goal: goal.read(), computed: context.computed,
  };

  const href = (path: string) => {
    const [page, search = ''] = path.split('?');
    const base = link(page!, query);
    return search ? `${base}${base.includes('?') ? '&' : '?'}${search}` : base;
  };

  function exchange(id: QuestionId): HTMLElement[] {
    const question = QUESTIONS.find((q) => q.id === id)!;
    const reply = replyTo(id, facts);
    return [
      h('li', { class: 'asked' }, h('span', { class: 'hidden-text' }, 'Spørgsmål: '), question.text),
      h('li', { class: 'reply', 'data-question': id },
        h('p', { class: 'reply-text' }, h('span', { class: 'hidden-text' }, 'Svar: '), reply.text),
        reply.rows.length > 0 && h('dl', { class: 'pairs' },
          reply.rows.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, together(value))))),
        reply.note && h('p', { class: 'muted' }, reply.note),
        h('p', { class: 'reply-links' }, reply.links.map(([label, path]) => h('a', { class: 'button', href: href(path) }, label, icon('next'))))),
    ];
  }

  const first = QUESTIONS.find((q) => q.id === query.get('spg'))?.id ?? 'fald';
  const thread = h('ol', { class: 'thread' }, exchange(first));
  const choose = (id: QuestionId) => {
    keepInAddress('/spoerg', query, { spg: id });
    const added = exchange(id);
    thread.append(...added);
    added[0]!.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  return [
    title, banner,
    h('p', { class: 'muted' }, `Svarene gælder ${rangeText(range)}. Skift periode i toppen.`),
    h('section', { class: 'card chat', 'aria-label': 'Chat', 'data-tour': 'spoerg' },
      h('div', { role: 'log', 'aria-label': 'Samtale' }, thread),
      h('div', { class: 'ask-box' },
        h('div', { class: 'questions', role: 'group', 'aria-label': 'Vælg et spørgsmål' },
          QUESTIONS.map((q) => h('button', { type: 'button', class: 'chip', onclick: () => choose(q.id) }, q.text))),
        h('p', { class: 'muted', 'data-test': 'ask-planned' }, tag('Planlagt', 'tag-planned'), ' Frie spørgsmål kommer, når appen er i drift. Vælg et af spørgsmålene ovenfor.'))),
  ];
}
