/** "Forbindelser": de datakilder, appen er bygget til, med ærlig status. Ingen logoer, kun navne. */
import { h, type Child } from '../dom.ts';
import { metaConnect } from '../pilot/metaConnect.ts';
import { META_SYNCED } from '../../data/pilot.ts';
import { answer, dayYear, tag } from '../ui.ts';
import { pilot } from '../pilot/state.ts';
import { emailConnected, setEmailConnected } from '../emailState.ts';

/** Shopify får først "Aktiv", når installationen er prøvet i en rigtig butik. */
export type Status = 'Bygget · afventer test' | 'Demodata' | 'Planlagt';

interface Source {
  name: string;
  status: Status;
  note: string;
}

export const CONNECTIONS: { group: string; sources: Source[] }[] = [
  {
    group: 'Webshop',
    sources: [{
      name: 'Shopify', status: 'Bygget · afventer test',
      note: 'Appen henter ordrer, rabatter, moms, fragt, refusioner, kostpris og Shopify Payments-gebyrer. Den er ikke prøvet i en rigtig butik.',
    }],
  },
  {
    group: 'Fragt',
    sources: [
      { name: 'Shipmondo', status: 'Planlagt', note: 'I dag importerer appen fragtomkostninger fra en CSV-fil.' },
      { name: 'Webshipper', status: 'Planlagt', note: 'I dag importerer appen fragtomkostninger fra en CSV-fil.' },
    ],
  },
  {
    group: 'Betalinger',
    sources: [
      { name: 'Vipps MobilePay', status: 'Planlagt', note: 'Ikke koblet på. Gebyret skønnes af din sats; demoens metode og sats er opdigtede.' },
      { name: 'Klarna', status: 'Planlagt', note: 'Ikke koblet på. Gebyret skønnes af din sats; demoens metode og sats er opdigtede.' },
    ],
  },
  {
    group: 'Annoncer',
    sources: [
      { name: 'Meta', status: 'Demodata', note: 'Demoens udgifter er opdigtede. Appen importerer dem fra en CSV-fil.' },
      { name: 'Google', status: 'Demodata', note: 'Demoens udgifter er opdigtede. Appen importerer dem fra en CSV-fil.' },
      { name: 'TikTok', status: 'Planlagt', note: 'Ikke koblet på.' },
    ],
  },
  {
    group: 'Bogføring',
    sources: [
      { name: 'e-conomic', status: 'Planlagt', note: 'Ikke koblet på.' },
      { name: 'Dinero', status: 'Planlagt', note: 'Ikke koblet på.' },
      { name: 'Billy', status: 'Planlagt', note: 'Ikke koblet på.' },
    ],
  },
];

const CLASS: Record<Status, string> = { 'Bygget · afventer test': 'tag-active', Demodata: 'tag-demo', Planlagt: 'tag-planned' };

export function connections(redraw: () => void = () => undefined): Child {
  const all = CONNECTIONS.flatMap((g) => g.sources);
  const count = (status: Status) => all.filter((s) => s.status === status).length;
  return [
    h('h1', {}, 'Integrationer'),
    answer('Bygget til de systemer danske webshops bruger',
      `${count('Bygget · afventer test')} bygget og afventer test, ${count('Demodata')} med demodata, ${count('Planlagt')} planlagt. Demoen henter intet fra nogen af dem.`),
    h('section', { class: 'pc-q-connect', 'data-test': 'demo-connections' },
      h('h2', {}, 'Dine forbindelser i demoen'),
      h('p', { class: 'muted' }, 'Intet her er forbundet til noget rigtigt. Shopify er forbundet gennem installationen i den rigtige app; Meta vælges her med opdigtede konti.'),
      h('p', { class: 'pc-status' }, h('span', {}, 'Shopify'), tag('Forbundet i demoen', 'tag-active')),
      metaConnect(redraw),
      h('p', { class: 'pc-status', 'data-test': 'email-connect' }, h('span', {}, 'E-mail (Klaviyo)'), emailConnected() ? tag('Forbundet i demoen (eksempeldata)', 'tag-active') : tag('Ikke forbundet', 'tag-planned'), ' ',
        h('button', { type: 'button', class: 'button', 'data-test': 'email-toggle', onclick: () => { setEmailConnected(!emailConnected()); redraw(); } }, emailConnected() ? 'Afbryd e-mail i demoen' : 'Forbind e-mail i demoen')),
      pilot().meta.status === 'connected' ? h('p', { class: 'muted' }, `Sidst opdateret ${dayYear(META_SYNCED.date)} kl. ${META_SYNCED.time} (opdigtet).`) : null),
    h('div', { class: 'connections' }, CONNECTIONS.map(({ group, sources }) =>
      h('section', {},
        h('h2', {}, group),
        h('ul', { class: 'card' }, sources.map((source) =>
          h('li', {},
            h('div', {}, h('strong', {}, source.name), h('p', { class: 'muted' }, source.note)),
            h('div', { class: 'status' }, tag(source.status, CLASS[source.status])))))))),
    h('p', { class: 'muted' }, 'Bygget · afventer test: findes i appen, men er ikke prøvet i en rigtig butik. Demodata: vises i demoen med opdigtede tal. Planlagt: findes ikke endnu.'),
  ];
}
