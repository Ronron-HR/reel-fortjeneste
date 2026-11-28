/** Startsiden før overblikket. Alle tal regnes af motoren; intet loves, som ikke findes. */
import { formatKr } from '@reel/engine';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { explained, explainKpi } from '../explain.ts';
import { kpis } from '../model.ts';
import { bigMoney, rangeText, tag, type Context } from '../ui.ts';

/** De tre stærkeste skærmbilleder: billede, titel, én sætning, adresse, status og mærkets udseende. */
const FEATURES = [
  ['overblik', 'Overblik', 'Hvad du har tilbage efter moms og udgifter, og om det går op eller ned.', '#/', 'I demo og app', 'tag-demo'],
  ['hvorfor-tab', 'Hvorfor tab', 'Én sætning om, hvad der gjorde en ordre til et tab, og forslag til at gøre noget ved det.', '#/tab', 'I demo · planlagt i appen', 'tag-demo'],
  ['annoncer', 'Annoncer', 'Fortjeneste efter annoncer pr. kanal og kampagne, ikke kun salg.', '#/annoncer', 'Koncept · demodata', 'tag-concept'],
] as const;

export function start(context: Context, startTour: () => void): Child {
  const report = context.report(DATA_RANGE);
  const t = report.totals;
  const { profit, excluded, expenses } = kpis(report);
  const reason = (title: string, text: string) => h('li', { class: 'card reason' }, h('h3', {}, title), h('p', {}, text));
  const part = (label: string, ore: number) => ore !== 0 && h('li', {}, h('span', {}, label), h('span', { class: 'amount' }, formatKr(ore)));

  return h('div', { class: 'start' },
    h('p', { class: 'eyebrow' }, 'Reel fortjeneste · demo med fiktive data'),
    h('h1', {}, h('span', {}, 'Shopify viser hvad du sælger. '), h('span', {}, 'Reel fortjeneste viser hvad du tjener.')),
    h('p', { class: 'lead' }, 'For ejere af skandinaviske webshops, der vil vide, hvad de reelt tjener på hver ordre.'),
    h('p', { class: 'muted' }, 'Demoen regner i dag med dansk moms og i danske kroner.'),
    h('section', { class: 'card compare-card', 'aria-label': 'Før og efter fra demobutikken' },
      h('p', { class: 'compare-line', 'data-answer': true },
        h('span', { class: 'side-before' }, 'Kunderne betalte: ',
          explained(bigMoney(t.paidGross), 'Kunderne betalte', () => explainKpi('sales', report))), ' ',
        h('span', { class: 'side-after' }, 'Reelt tilbage: ',
          explained(bigMoney(profit, false), 'Reelt tilbage', () => explainKpi('profit', report)))),
      h('p', { class: 'muted' }, `Demobutikken Fjordlin, ${rangeText(DATA_RANGE)}. Fiktive data. `,
        t.refundGross > 0 ? `Betalingen er inkl. moms og før ${formatKr(t.refundGross)} i refusion.` : 'Betalingen er inkl. moms.'),
      h('details', { class: 'where' },
        h('summary', {}, 'Hvor blev resten af?'),
        h('ul', {},
          part('Refunderet til kunder', t.refundGross),
          part('Moms', t.vat),
          part('Udgifter i alt, inkl. annoncer og faste udgifter', expenses),
          part('Salg uden kostpris, ikke regnet med', excluded)),
        report.estimatedCosts > 0 && h('p', { class: 'muted' },
          `Heraf er ${formatKr(report.estimatedCosts)} af udgifterne skøn efter demoens opdigtede satser.`))),
    h('div', { class: 'start-actions' },
      h('a', { class: 'button primary large', href: '#/' }, 'Se demoen'),
      h('button', { type: 'button', class: 'button large', onclick: startTour }, 'Vis rundtur')),
    h('h2', {}, 'Det viser demoen'),
    h('ul', { class: 'features' }, FEATURES.map(([image, title, text, href, status, kind]) => h('li', { class: 'card' },
      h('a', { href },
        h('img', { src: `${import.meta.env.BASE_URL}thumbs/${image}.jpg`, width: '760', height: '475', loading: 'lazy', alt: `Skærmbillede fra demoen: ${title}` }),
        h('h3', {}, title)),
      h('p', {}, text),
      h('p', {}, tag(status, kind))))),
    h('p', { class: 'muted' }, 'Billederne viser demoen med fiktive data. Shopify-appen har overblik, ordrer og produkter, men er ikke prøvet i en rigtig butik.'),
    h('p', { class: 'vision-link' }, h('a', { href: '#/vision' }, 'Se visionen: i dag, næste 3 måneder og senere →')),
    h('h2', {}, 'Hvorfor Reel fortjeneste'),
    h('ul', { class: 'reasons' },
      reason('Dansk moms regnet rigtigt',
        '25 % moms trækkes fra salget, før der regnes fortjeneste. Rabatter og refusioner regnes med.'),
      reason('Hele regnestykket pr. ordre',
        'Fra kundens betaling til fortjenesten: moms, kostpris, fragt, gebyr, emballage, pluk/pak og annoncer, linje for linje.'),
      reason('Ærlig om skøn og manglende data',
        'Skøn er mærket som skøn. Mangler en omkostning helt, tæller salget ikke som fortjeneste.')),
    h('p', { class: 'coming' }, 'På vej: MobilePay, Klarna, Shipmondo, e-conomic og drift i EU ',
      h('a', { href: '#/forbindelser' }, 'Se forbindelser →')),
    h('p', { class: 'muted' }, 'Demoen kræver intet login og sender ingen data nogen steder.'));
}
