/** Startsiden før overblikket. Alle tal regnes af motoren; intet loves, som ikke findes. */
import { formatKr } from '@reel/engine';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { kpis } from '../model.ts';
import { bigMoney, rangeText, tag, type Context } from '../ui.ts';

export function start(context: Context, startTour: () => void): Child {
  const report = context.report(DATA_RANGE);
  const t = report.totals;
  const { profit, excluded, expenses } = kpis(report);
  const reason = (title: string, status: Child, text: string) =>
    h('li', { class: 'card reason' }, h('h3', {}, title, ' ', status), h('p', {}, text));
  const part = (label: string, ore: number) => ore !== 0 && h('li', {}, h('span', {}, label), h('span', { class: 'amount' }, formatKr(ore)));

  return h('div', { class: 'start' },
    h('p', { class: 'eyebrow' }, 'Reel fortjeneste · demo med fiktive data'),
    h('h1', {}, h('span', {}, 'Shopify viser hvad du sælger. '), h('span', {}, 'Reel fortjeneste viser hvad du tjener.')),
    h('section', { class: 'card compare-card', 'aria-label': 'Før og efter fra demobutikken' },
      h('p', { class: 'compare-line', 'data-answer': true },
        h('span', { class: 'side-before' }, 'Kunderne betalte: ', bigMoney(t.paidGross)), ' ',
        h('span', { class: 'side-after' }, 'Reelt tilbage: ', bigMoney(profit, false))),
      h('p', { class: 'muted' }, `Demobutikken Fjordlin, ${rangeText(DATA_RANGE)}. Fiktive data. `,
        t.refundGross > 0 ? `Betalingen er inkl. moms og før ${formatKr(t.refundGross)} i refusion.` : 'Betalingen er inkl. moms.'),
      h('details', { class: 'where' },
        h('summary', {}, 'Hvor blev resten af?'),
        h('ul', {},
          part('Refunderet til kunder', t.refundGross),
          part('Moms', t.vat),
          part('Udgifter i alt, inkl. annoncer og faste udgifter', expenses),
          part('Salg uden kostpris, ikke regnet med', excluded)))),
    h('div', { class: 'start-actions' },
      h('a', { class: 'button primary large', href: '#/' }, 'Se demoen'),
      h('button', { type: 'button', class: 'button large', onclick: startTour }, 'Vis rundtur')),
    h('h2', {}, 'Hvorfor Reel fortjeneste'),
    h('ul', { class: 'reasons' },
      reason('Dansk moms', tag('I demo og app', 'tag-active'),
        '25 % moms trækkes fra salget, før der regnes fortjeneste. Rabatter og refusioner regnes med.'),
      reason('Lokale betalinger og fragt', tag('Planlagt', 'tag-planned'),
        'Målet er MobilePay, Klarna, GLS, PostNord og DAO. I dag viser demoen betalingsmetode og fragtfirma som demodata, og ingen af dem er koblet på.'),
      reason('Data i EU', tag('Planlagt', 'tag-planned'),
        'Ikke opfyldt endnu: demoen ligger på GitHub Pages, og appen er ikke sat i drift. Målet er drift i EU.')),
    h('p', { class: 'muted' }, 'Demoen kræver intet login og sender ingen data nogen steder.'));
}
