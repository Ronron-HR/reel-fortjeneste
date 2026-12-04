/** 01: Navigation med store menuer. Hover skifter, Esc lukker; på smalle skærme en liste i fuld skærm. */
import { formatKr } from '@reel/engine';
import { channelRows, dataHealth, perKroneText, signedKr, yearBefore } from '@reel/screens';
import { h, integrationLogo } from '@reel/screens/dom';
import { lossOrders } from '../model.ts';
import { before, periodRange, type Model } from './model.ts';
import { $, arrow, demo } from './ui.ts';

interface Item {
  key: string;
  name: string;
  text: string;
  href: string;
  /** Et tal fra datafilen til forhåndsvisningen. */
  figure: (model: Model) => [string, string];
}

const now = (model: Model) => model.find(periodRange('30', model.file.today))!;
const previous = (model: Model) => model.find(before(periodRange('30', model.file.today)))!;

const PRODUCT: Item[] = [
  { key: 'overblik', name: 'Overblik', text: 'Fortjeneste, margin og salg for den valgte periode.', href: demo('#/'),
    figure: (m) => [formatKr(now(m).report.afterFixed), 'resultat før skat, 30 dage'] },
  { key: 'sammenligning', name: 'Sammenligning', text: 'Mod sidste år, samme ugedage eller samme begivenhed.', href: demo('#/sammenligning'),
    figure: (m) => {
      const pair = periodRange('30', m.file.today);
      const last = m.find({ from: yearBefore(pair.from), to: yearBefore(pair.to) })!;
      return [signedKr(now(m).report.afterFixed - last.report.afterFixed), 'mod samme dage sidste år'];
    } },
  { key: 'bridge', name: 'Profit Bridge', text: 'Hvilke poster der ændrede fortjenesten.', href: '#bro',
    figure: (m) => [signedKr(now(m).report.afterFixed - previous(m).report.afterFixed), 'mod de 30 dage før'] },
  { key: 'ordrer', name: 'Ordrer', text: 'Regnestykket for hver enkelt ordre.', href: demo('#/ordrer'),
    figure: (m) => [String(now(m).report.orders.filter((o) => o.hasSale).length), 'ordrer i 30 dage'] },
  { key: 'tab', name: 'Hvorfor tab', text: 'Ordrer med tab og den største årsag.', href: demo('#/tab'),
    figure: (m) => [String(lossOrders(now(m).report).length), 'ordrer gav tab i 30 dage'] },
  { key: 'produkter', name: 'Produkter', text: 'Fortjeneste pr. vare efter returer.', href: demo('#/produkter'),
    figure: (m) => {
      const best = now(m).report.products[0]!;
      return [formatKr(best.after), `${best.title}, mest tjent`];
    } },
  { key: 'annoncer', name: 'Annoncer og sporing', text: 'Dækningsbidrag pr. annoncekrone. Sporing er planlagt.', href: demo('#/kanaler'),
    figure: (m) => {
      const found = now(m);
      const { total } = channelRows(found.report, found.data.adSpend, m.file.attribution);
      return [`${perKroneText(total.perKrone)} kr.`, 'dækningsbidrag pr. annoncekrone, 30 dage'];
    } },
  { key: 'datasundhed', name: 'Datasundhed', text: 'Hvad der ikke stemmer, og hvordan det rettes.', href: demo('#/'),
    figure: (m) => {
      const found = now(m);
      const checks = dataHealth(found.report, found.data.orders, m.file.checks);
      return [`${checks.filter((c) => c.status === 'ok').length} af ${checks.length}`, 'kontroller i orden'];
    } },
  { key: 'rapporter', name: 'Rapporter', text: 'Forhåndsvisning af en ugerapport. Intet sendes.', href: demo('#/rapporter'),
    figure: (m) => [formatKr(m.find(periodRange('7', m.file.today))!.report.afterFixed), 'fortjeneste, seneste 7 dage'] },
];

/** Status som på demoens side "Forbindelser". Ingen henter data i demoen. */
export const INTEGRATIONS: [string, string][] = [
  ['Shopify', 'Bygget · afventer test'], ['Meta Ads', 'Demodata · planlagt'], ['Google Ads', 'Demodata · planlagt'],
  ['TikTok Ads', 'Planlagt'], ['GLS', 'Planlagt'], ['PostNord', 'Planlagt'], ['Vipps MobilePay', 'Planlagt'], ['Klarna', 'Planlagt'],
];

export function navigation(): { fill: (model: Model) => void } {
  const header = $('.site-head');
  const triggers = [...header.querySelectorAll<HTMLButtonElement>('[data-menu]')];
  let model: Model | null = null;
  let open: string | null = null;
  let closing = 0;

  const preview = h('div', { class: 'mega-preview' });
  function show(item: Item): void {
    const figure = model ? item.figure(model) : null;
    preview.replaceChildren(
      h('p', { class: 'label' }, item.name),
      h('p', { class: 'mega-figure' }, figure ? figure[0] : '–'),
      h('p', { class: 'mega-caption' }, figure ? `${figure[1]} · demodata` : 'Henter demodata…'),
      h('p', {}, item.text),
      h('p', {}, h('a', { class: 'text-link', href: item.href }, `Åbn ${item.name.toLowerCase()}`, arrow('→'))));
    for (const link of products.querySelectorAll('a')) link.classList.toggle('current', link.dataset['key'] === item.key);
  }
  const products = h('ul', { class: 'mega-list' }, PRODUCT.map((item) => h('li', {}, h('a', {
    href: item.href, 'data-key': item.key, onmouseenter: () => show(item), onfocus: () => show(item), onclick: () => close(),
  }, h('span', {}, item.name), h('small', {}, item.text)))));

  const tiles = () => h('ul', { class: 'mega-tiles' }, INTEGRATIONS.map(([name, status]) =>
    h('li', {}, integrationLogo(name), h('span', { class: 'label' }, status))));

  const panels: Record<string, HTMLElement> = {
    produkt: h('div', { class: 'mega', id: 'mega-produkt', hidden: true }, h('div', { class: 'wrap mega-grid' }, products, preview)),
    integrationer: h('div', { class: 'mega', id: 'mega-integrationer', hidden: true }, h('div', { class: 'wrap' }, tiles(),
      h('p', {}, h('a', { class: 'text-link', href: demo('#/forbindelser') }, 'Se status for alle forbindelser', arrow('→')),
        ' Officielle logofiler mangler, så navnene står som tekst.'))),
  };
  header.append(...Object.values(panels));

  function set(name: string | null): void {
    clearTimeout(closing);
    open = name;
    for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== name;
    for (const trigger of triggers) trigger.setAttribute('aria-expanded', String(trigger.dataset['menu'] === name));
  }
  function close(): void { set(null); }

  for (const trigger of triggers) {
    const name = trigger.dataset['menu']!;
    trigger.setAttribute('aria-controls', `mega-${name}`);
    trigger.addEventListener('click', (event) => {
      // Med mus har hover allerede åbnet menuen; klikket må ikke lukke den igen.
      set(open === name && (event as PointerEvent).pointerType !== 'mouse' ? null : name);
    });
    trigger.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') set(name); });
    // Panelet følger efter knappen i tabulatorrækkefølgen.
    trigger.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab' || event.shiftKey || open !== name) return;
      const first = panels[name]!.querySelector<HTMLElement>('a');
      if (!first) return;
      event.preventDefault();
      first.focus();
    });
    panels[name]!.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const links = [...panels[name]!.querySelectorAll<HTMLElement>('a')];
      if (event.shiftKey && event.target === links[0]) { event.preventDefault(); trigger.focus(); }
      if (!event.shiftKey && event.target === links.at(-1)) {
        close();
        const next = trigger.nextElementSibling as HTMLElement | null;
        if (next) { event.preventDefault(); next.focus(); }
      }
    });
  }
  header.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') closing = window.setTimeout(close, 200);
  });
  header.addEventListener('pointerenter', () => clearTimeout(closing));
  header.addEventListener('focusout', (event) => {
    if (open && event.relatedTarget instanceof Node && !header.contains(event.relatedTarget)) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !open) return;
    const trigger = triggers.find((t) => t.dataset['menu'] === open);
    close();
    trigger?.focus();
  });
  document.addEventListener('click', (event) => { if (open && !header.contains(event.target as Node)) close(); });

  // Smalle skærme: en liste i fuld skærm. <dialog> holder fokus inde og lukker med Esc.
  const sheet = h('dialog', { class: 'menu-sheet', 'aria-label': 'Menu' });
  const leave = () => sheet.close();
  const anchor = (href: string, label: string) => h('li', {}, h('a', { href, onclick: leave }, label, arrow()));
  sheet.append(
    h('div', { class: 'menu-sheet-head' }, h('span', { class: 'label' }, 'Menu'),
      h('button', { type: 'button', class: 'button', onclick: leave }, 'Luk')),
    h('p', { class: 'label' }, 'Produkt'), h('ul', {}, PRODUCT.map((p) => anchor(p.href, p.name))),
    h('p', { class: 'label' }, 'Forsiden'),
    h('ul', {}, anchor('#kilder', 'Kilder'), anchor('#sammenligning', 'Sammenligning'), anchor('#resultat', 'Resultatopgørelse'), anchor('#pris', 'Pris')),
    h('p', { class: 'label' }, 'Integrationer'), tiles(),
    h('p', {}, h('a', { class: 'button primary', href: demo('#/') }, 'Åbn demoen', arrow('→'))));
  document.body.append(sheet);
  $<HTMLButtonElement>('.burger').addEventListener('click', () => sheet.showModal());
  window.matchMedia('(min-width: 1040px)').addEventListener('change', () => { sheet.close(); close(); });

  show(PRODUCT[0]!);
  return {
    fill(loaded) {
      model = loaded;
      show(PRODUCT[0]!);
    },
  };
}
