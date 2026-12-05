/** "Integrationer": tilgængelige kilder med logo, status og handling; planlagte står adskilt. Ingen logo opfindes: mangler en fil, vises et neutralt forbogstav. */
import { h, type Child } from '../dom.ts';
import { brandLogo } from '../app/brandLogo.ts';
import { metaConnect, statusTag } from '../pilot/metaConnect.ts';
import { META_SYNCED } from '../../data/pilot.ts';
import { dayYear, tag } from '../ui.ts';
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

/** Det, vi kan sige kort om hver tilgængelig kilde: hvad der hentes, og hvornår det sidst skete. */
const SYNC_LINE: Record<string, string> = {
  Shopify: 'Ordrer, produkter og refusioner. Ikke prøvet i en rigtig butik.',
  Google: 'Udgifter importeres fra en CSV-fil (eksempeldata).',
};

export function connections(redraw: () => void = () => undefined): Child {
  const all = CONNECTIONS.flatMap((g) => g.sources);
  const available = all.filter((s) => s.status !== 'Planlagt');
  const planned = all.filter((s) => s.status === 'Planlagt');
  const meta = pilot().meta.status;
  const metaLine = meta === 'connected' ? `Sidst opdateret ${dayYear(META_SYNCED.date)} kl. ${META_SYNCED.time} (opdigtet).` : 'Annonceudgifter og kampagner.';
  const mailOn = emailConnected();
  const card = (name: string, logoKey: string, status: Child, line: string, action: Child | null, test?: string) =>
    h('li', { class: 'int-card', 'data-test': test },
      h('div', { class: 'int-top' }, brandLogo(logoKey, 28), h('strong', {}, name), h('span', { class: 'status' }, status)),
      h('p', { class: 'muted' }, line),
      action ? h('div', { class: 'int-action' }, action) : null);
  const shopify = available.find((s) => s.name === 'Shopify');
  const google = available.find((s) => s.name === 'Google');
  return [
    h('h1', {}, 'Integrationer'),
    h('section', { class: 'int-section', 'data-test': 'demo-connections', 'aria-labelledby': 'int-avail' },
      h('h2', { id: 'int-avail', 'data-answer': true }, 'Tilgængelige'),
      h('ul', { class: 'int-grid' },
        shopify ? card('Shopify', 'shopify', tag(shopify.status, CLASS[shopify.status]), SYNC_LINE['Shopify'] ?? '', null) : null,
        card('Meta Ads', 'meta', statusTag(meta), metaLine, h('button', { type: 'button', class: 'button', onclick: () => { const target = document.querySelector<HTMLElement>('[data-test="meta-connect"]'); target?.scrollIntoView({ block: 'center' }); target?.querySelector<HTMLElement>('input[type="radio"]:checked, input[type="radio"], button')?.focus(); } }, meta === 'connected' ? 'Skift konto' : 'Forbind')),
        google ? card('Google Ads', 'google', tag(google.status, CLASS[google.status]), SYNC_LINE['Google'] ?? '', null) : null,
        h('li', { class: 'int-card', 'data-test': 'email-connect' },
          h('div', { class: 'int-top' }, brandLogo('Klaviyo', 28), h('strong', {}, 'E-mail (Klaviyo)'), h('span', { class: 'status' }, mailOn ? tag('Forbundet i demoen', 'tag-active') : tag('Ikke forbundet', 'tag-planned'))),
          h('p', { class: 'muted' }, mailOn ? 'Omsætning og ordrer fra e-mail (eksempeldata).' : 'Uden e-mail ligger e-mailordrer under Ikke tilskrevet.'),
          h('div', { class: 'int-action' }, h('button', { type: 'button', class: 'button', 'data-test': 'email-toggle', onclick: () => { setEmailConnected(!mailOn); redraw(); } }, mailOn ? 'Afbryd e-mail i demoen' : 'Forbind e-mail i demoen'))))),
    h('section', { class: 'int-section' }, h('h2', {}, 'Meta Ads: annoncekonto'), metaConnect(redraw)),
    h('section', { class: 'int-section', 'aria-labelledby': 'int-planned' },
      h('h2', { id: 'int-planned' }, 'Planlagt'),
      h('p', { class: 'muted' }, 'Findes ikke endnu. I dag kan fragt og gebyrer importeres fra CSV-filer.'),
      h('ul', { class: 'int-planned' }, planned.map((s) => h('li', {}, brandLogo(s.name, 20), h('strong', {}, s.name), h('span', { class: 'status' }, tag(s.status, CLASS[s.status])))))),
  ];
}
