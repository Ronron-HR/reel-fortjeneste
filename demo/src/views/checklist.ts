/** "Kom i gang": fire skridt for en ny bruger. Kan lukkes; fremdriften gemmes kun i browseren. */
import { h, type Child } from '../dom.ts';
import { icon } from '../icons.ts';
import { checklist, goal, tick, warningRules } from '../state.ts';
import { localNote } from '../ui.ts';

export function checklistCard(closed: () => void): Child {
  const state = checklist.read();
  if (state.closed) return null;
  const steps: [string, string, boolean][] = [
    ['Tjek dine omkostningsregler', '#/indstillinger?sektion=regler', state.rules],
    ['Sæt et månedsmål', '#/indstillinger?sektion=maal', goal.read() > 0],
    ['Se hvorfor ordrer giver tab', '#/tab', state.tab],
    ['Slå advarsler til', '#/indstillinger?sektion=advarsler', Object.values(warningRules.read()).some((r) => r.on)],
  ];
  const done = steps.filter((s) => s[2]).length;
  const card = h('section', { class: 'card checklist', 'aria-label': 'Kom i gang' },
    h('div', { class: 'sheet-head' },
      h('h2', {}, 'Kom i gang ', h('span', { class: 'count-of', 'data-test': 'steps' }, `${done}/${steps.length}`)),
      h('button', {
        type: 'button', class: 'icon-button', 'aria-label': 'Luk kom i gang',
        onclick: () => { tick({ closed: true }); card.remove(); closed(); },
      }, icon('close'))),
    done === steps.length && h('p', {}, 'Du er klar. Luk listen, når du vil.'),
    h('ol', {}, steps.map(([label, href, ok]) => h('li', { class: ok ? 'done' : '' },
      h('a', { href }, h('span', { class: 'box', 'aria-hidden': 'true' }, ok && icon('check')), h('span', {}, label),
        h('span', { class: 'hidden-text' }, ok ? ' (færdig)' : ' (mangler)'))))),
    localNote());
  return card;
}
