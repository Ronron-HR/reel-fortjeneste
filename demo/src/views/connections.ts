/** "Forbindelser": de datakilder, appen er bygget til, med ærlig status. Ingen logoer, kun navne. */
import { h, type Child } from '../dom.ts';
import { answer, tag } from '../ui.ts';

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

export function connections(): Child {
  const all = CONNECTIONS.flatMap((g) => g.sources);
  const count = (status: Status) => all.filter((s) => s.status === status).length;
  return [
    h('h1', {}, 'Forbindelser'),
    answer('Bygget til de systemer danske webshops bruger',
      `${count('Bygget · afventer test')} bygget og afventer test, ${count('Demodata')} med demodata, ${count('Planlagt')} planlagt. Demoen henter intet fra nogen af dem.`),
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
