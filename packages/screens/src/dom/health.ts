/** Boksen "Datasundhed": én række pr. kontrol med status i ord og farve, forklaring og "Sådan retter du det". */
import { HEALTH_TEXT, healthSummary, type Check } from '../health.ts';
import { showBreakdown, type OrderHref } from './breakdown.ts';
import { h } from './h.ts';

/** Så mange ordrer står i rækken; resten ligger bag "Se alle". */
const SHOWN = 4;

export function healthBox(checks: readonly Check[], options: { orderHref: OrderHref; open?: Check['key'] | null; note?: string }): HTMLElement {
  const row = (check: Check) => {
    const shown = check.items.slice(0, SHOWN);
    return h('li', { 'data-check': check.key, 'data-status': check.status },
      h('details', { open: options.open === check.key },
        h('summary', {},
          h('span', { class: `mark ${check.status}`, 'aria-hidden': 'true' }),
          h('span', { class: 'health-title' }, check.title),
          h('span', { class: 'health-headline' }, check.headline),
          h('span', { class: `health-status ${check.status}` }, HEALTH_TEXT[check.status])),
        h('div', { class: 'health-detail' },
          h('p', {}, check.what),
          check.fix && h('p', { class: 'health-fix' }, h('strong', {}, 'Sådan retter du det: '), check.fix),
          shown.length > 0 && h('ul', {}, shown.map((item) => h('li', {},
            h('span', {}, item.order !== undefined ? h('a', { href: options.orderHref(item.order) }, item.label) : item.label),
            h('span', {}, item.value)))),
          check.items.length > SHOWN && h('button', {
            type: 'button', class: 'link',
            onclick: () => showBreakdown({
              title: check.title, meaning: check.what, rows: [],
              parts: [{ title: 'Ordrerne bag', items: check.items, total: { label: 'Poster', value: String(check.items.length), total: true } }],
            }, options.orderHref),
          }, `Se alle ${check.items.length}`),
          check.label && h('p', { class: 'muted' }, check.label))));
  };
  return h('section', { class: 'card health', 'aria-labelledby': 'health-title', 'data-test': 'health' },
    h('div', { class: 'health-head' },
      h('h2', { id: 'health-title' }, 'Datasundhed'),
      h('p', { 'data-test': 'health-summary' }, healthSummary(checks))),
    h('ul', {}, checks.map(row)),
    options.note && h('p', { class: 'muted' }, options.note));
}
