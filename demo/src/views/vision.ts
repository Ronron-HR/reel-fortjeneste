/** "Vision": hvad der virker i dag, hvad der er planlagt, og hvad der kun er koncept. Intet loves med en dato. */
import { h, type Child } from '../dom.ts';
import { tag } from '../ui.ts';

export type Stage = 'Bygget' | 'Planlagt' | 'Koncept';
export interface Item {
  title: string;
  stage: Stage;
  text: string;
  /** Side i demoen, hvor det kan ses. */
  path?: string;
}

const CLASS: Record<Stage, string> = { Bygget: 'tag-built', Planlagt: 'tag-planned', Koncept: 'tag-concept' };

export const VISION: { title: string; lead: string; items: Item[] }[] = [
  {
    title: 'I dag',
    lead: 'Virker i demoen på opdigtede data.',
    items: [
      { title: 'Resultat før skat og margin', stage: 'Bygget', text: 'Efter dansk moms, varekøb, fragt, gebyrer, pakning, annoncer og faste udgifter.', path: '/' },
      { title: 'Hele regnestykket pr. ordre', stage: 'Bygget', text: 'Linje for linje, med refusioner og mulighed for at prøve en anden fragtpris.', path: '/ordrer' },
      { title: 'Hvorfor tab?', stage: 'Bygget', text: 'Største årsag, rabat og kostpris, og et forslag til hver gruppe af tab.', path: '/tab' },
      { title: 'Fortjeneste pr. produkt', stage: 'Bygget', text: 'Efter annoncer, med returandel.', path: '/produkter' },
      { title: 'Mål, prognose og advarsler', stage: 'Bygget', text: 'Gemmes kun i denne browser i demoen.', path: '/indstillinger?sektion=maal' },
      { title: 'Ugerapport som forhåndsvisning', stage: 'Bygget', text: 'Siden viser rapporten. Der sendes ingen mail.', path: '/rapporter' },
      { title: 'Egne regler, valgfrie nøgletal og CSV', stage: 'Bygget', text: 'Satser for gebyr, fragt og pakning, nøgletal og kolonner efter eget valg, og eksport.', path: '/indstillinger?sektion=regler' },
    ],
  },
  {
    title: 'Næste 3 måneder',
    lead: 'Planlagt. Intet af det er i drift.',
    items: [
      { title: 'Shopify-appen i en rigtig butik', stage: 'Planlagt', text: 'Koden til overblik, ordrer og produkter findes, men har aldrig kørt i en butik.' },
      { title: 'Drift i EU', stage: 'Planlagt', text: 'Server og database til appen.' },
      { title: 'Tab-analyse, mål og advarsler i appen', stage: 'Planlagt', text: 'Det, demoen viser, flyttes over i appen og gemmes pr. butik.' },
      { title: 'Rapporter sendt på mail', stage: 'Planlagt', text: 'Ugerapporten sendes automatisk.' },
      { title: 'Faktisk fragt og betalingsgebyr', stage: 'Planlagt', text: 'Fra fragtfirma, MobilePay og Klarna i stedet for skøn.', path: '/forbindelser' },
    ],
  },
  {
    title: 'Senere',
    lead: 'Retningen. Konceptsiderne kan prøves med demodata.',
    items: [
      { title: 'Annoncer og resultat før skat', stage: 'Koncept', text: 'Fortjeneste efter annoncer pr. kanal og kampagne. Kræver data fra Meta, Google og TikTok.', path: '/annoncer' },
      { title: 'Kunder', stage: 'Koncept', text: 'Genkøb, kundeværdi og fortjeneste pr. kunde.', path: '/kunder' },
      { title: 'Spørg dine tal', stage: 'Koncept', text: 'I dag faste spørgsmål uden AI. En AI-assistent er planlagt.', path: '/spoerg' },
      { title: 'Daglig opsummering på mobilen', stage: 'Koncept', text: 'En kort besked om gårsdagen.', path: '/dagsrapport' },
      { title: 'Bogføring', stage: 'Planlagt', text: 'e-conomic, Dinero og Billy.' },
      { title: 'Norske og svenske butikker', stage: 'Planlagt', text: 'Valuta og momsregler ud over de danske.' },
    ],
  },
];

export function vision(startTour: () => void): Child {
  return [
    h('h1', {}, 'Vision'),
    h('div', { class: 'answer' },
      h('p', { class: 'headline', 'data-answer': true }, 'Målet: én analyseplatform for skandinaviske webshops med resultat før skat i midten'),
      h('p', { class: 'muted' }, 'Her står, hvad der virker nu, og hvad der ikke gør endnu.')),
    h('div', { class: 'roadmap', 'data-tour': 'vision' }, VISION.map((column) =>
      h('section', { 'aria-label': column.title },
        h('h2', {}, column.title),
        h('p', { class: 'muted' }, column.lead),
        h('ul', {}, column.items.map((item) => h('li', { class: item.stage === 'Koncept' ? 'card concept' : 'card' },
          h('p', {}, tag(item.stage, CLASS[item.stage])),
          h('h3', {}, item.path ? h('a', { href: `#${item.path}` }, item.title) : item.title),
          h('p', { class: 'muted' }, item.text))))))),
    h('div', { class: 'start-actions' },
      h('a', { class: 'button primary', href: '#/' }, 'Se demoen'),
      h('button', { type: 'button', class: 'button', onclick: startTour }, 'Vis rundtur')),
  ];
}
