/** "Forbindelser": de datakilder, appen er bygget til, med ærlig status. Ingen logoer, kun navne. */
import { h, type Child } from '../dom.ts';
import { answer, tag } from '../ui.ts';

export type Status = 'Aktiv' | 'Demodata' | 'Planlagt';

interface Source {
  name: string;
  status: Status;
  note: string;
}

export const CONNECTIONS: { group: string; sources: Source[] }[] = [
  {
    group: 'Webshop',
    sources: [{
      name: 'Shopify', status: 'Aktiv',
      note: 'Bygget ind i appen: ordrer, rabatter, moms, fragt, refusioner, kostpris og Shopify Payments-gebyrer. Installationen er ikke verificeret i en rigtig butik.',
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
      { name: 'Vipps MobilePay', status: 'Planlagt', note: 'Ikke koblet på. Demoen viser MobilePay pr. ordre som opdigtede data.' },
      { name: 'Klarna', status: 'Planlagt', note: 'Ikke koblet på. Demoen viser Klarna pr. ordre som opdigtede data.' },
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

const CLASS: Record<Status, string> = { Aktiv: 'tag-active', Demodata: 'tag-demo', Planlagt: 'tag-planned' };

export function connections(): Child {
  const all = CONNECTIONS.flatMap((g) => g.sources);
  const count = (status: Status) => all.filter((s) => s.status === status).length;
  return [
    h('h1', {}, 'Forbindelser'),
    answer(`${count('Aktiv')} aktiv, ${count('Demodata')} med demodata, ${count('Planlagt')} planlagt`,
      'Datakilder, appen er bygget til. Demoen henter intet fra nogen af dem.'),
    h('div', { class: 'connections' }, CONNECTIONS.map(({ group, sources }) =>
      h('section', {},
        h('h2', {}, group),
        h('ul', { class: 'card' }, sources.map((source) =>
          h('li', {},
            h('div', {}, h('strong', {}, source.name), h('p', { class: 'muted' }, source.note)),
            h('div', { class: 'status' }, tag(source.name === 'Shopify' ? 'Aktiv i appen' : source.status, CLASS[source.status]),
              source.name === 'Shopify' && h('small', {}, 'Ikke verificeret i en butik')))))))),
    h('p', { class: 'muted' }, 'Aktiv: bygget ind i appen. Demodata: vises i demoen med opdigtede tal. Planlagt: findes ikke endnu.'),
  ];
}
