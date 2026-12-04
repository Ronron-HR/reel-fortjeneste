/** 03: Otte kilder til otte regnskabslinjer. Valget skifter selv hver 3,2 s, indtil man vælger. */
import { formatKr } from '@reel/engine';
import { rangeText, type AmountKey } from '@reel/screens';
import { h, integrationLogo, reducedMotion, s } from '@reel/screens/dom';
import { periodRange, type Model } from './model.ts';
import { $, openAmounts } from './ui.ts';

export const CYCLE_MS = 3200;

interface Source {
  name: string;
  status: string;
  line: string;
  ore: number;
  /** Posterne bag linjen; udeladt for en enkelt annoncekanal. */
  key?: AmountKey;
  how: string;
}

export function sources(model: Model): void {
  const found = model.find(periodRange('30', model.file.today))!;
  const { report, data } = found;
  const t = report.totals;
  const ads = (channel: string) => data.adSpend.filter((a) => a.channel === channel && a.date >= report.from && a.date <= report.to)
    .reduce((sum, a) => sum + a.ore, 0);
  const list: Source[] = [
    { name: 'Shopify', status: 'Bygget · afventer test', line: 'Salg uden moms', ore: t.net, key: 'sales', how: 'Det kunderne betalte efter rabat og refusion, minus 25 % moms.' },
    { name: 'Kostpriser', status: 'Demodata', line: 'Varekøb', ore: -t.cogs, key: 'cogs', how: 'Kostprisen på ordredatoen pr. vare. Varer retur på lager trækkes fra igen.' },
    { name: 'GLS · PostNord · DAO', status: 'Planlagt', line: 'Fragt', ore: -t.shipping, key: 'shipping', how: 'Butikkens fragtomkostning pr. pakke og eventuel returfragt. Priserne er opdigtede.' },
    { name: 'MobilePay · kort · Klarna', status: 'Opdigtede satser', line: 'Betalingsgebyrer', ore: -t.paymentFee, key: 'paymentFee', how: 'Gebyret pr. ordre efter betalingsmåde. Hvor gebyret mangler, regnes et skøn, der er mærket.' },
    { name: 'Pakkeregler', status: 'Egne satser', line: 'Emballage og pluk/pak', ore: -(t.packaging + t.pickPack), how: 'Dine egne satser pr. ordre og pr. vare.' },
    { name: 'Meta Ads', status: 'Demodata · planlagt', line: 'Annoncer, Meta', ore: -ads('Meta'), how: 'Annonceudgiften dag for dag, fordelt på dagens ordrer efter salg.' },
    { name: 'Google Ads', status: 'Demodata · planlagt', line: 'Annoncer, Google', ore: -ads('Google'), how: 'Annonceudgiften dag for dag, fordelt på dagens ordrer efter salg.' },
    { name: 'Faste udgifter', status: 'Egne poster', line: 'Faste udgifter', ore: -report.fixed, key: 'fixed', how: 'Abonnementer og apps på den dato, de er bogført.' },
  ];
  let selected = 0;
  let chosen = false;
  let visible = false;
  let timer = 0;

  const buttons = list.map((source, i) => {
    const choose = () => { chosen = true; select(i); restart(); };
    return h('button', {
      type: 'button', onclick: choose, onfocus: choose,
      onmouseenter: () => { chosen = true; select(i); restart(); },
    }, integrationLogo(source.name), h('span', { class: 'label' }, source.status));
  });
  const lines = list.map((source, i) => h('li', {}, h('span', {}, source.line), h('span', { class: 'amount', 'data-line': String(i) }, formatKr(source.ore))));

  const path = s('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' });
  const faint = list.map(() => s('path', { class: 'faint', fill: 'none', 'vector-effect': 'non-scaling-stroke' }));
  const curve = s('svg', { 'aria-hidden': 'true' }, faint, path);
  const marker = h('span', { class: 'flow-marker', 'aria-hidden': 'true' });
  const middle = h('div', { class: 'flow-curve' }, curve as unknown as Node, marker);
  const detail = h('div', { class: 'flow-detail', 'aria-live': 'polite' });
  const stop = h('button', { type: 'button', class: 'text-link stop-cycle', onclick: () => { chosen = true; restart(); } }, 'Stop automatisk skift');

  const sourceColumn = h('ul', { class: 'flow-sources', 'aria-label': 'Kilder' }, buttons.map((b) => h('li', {}, b)));
  const lineColumn = h('ol', { class: 'flow-lines', 'aria-label': 'Regnskabslinjer' }, lines);
  const grid = h('div', { class: 'flow' }, sourceColumn, middle, lineColumn);
  const held = t.heldOut;
  $('#kilder-body').replaceChildren(grid,
    h('dl', { class: 'flow-total' },
      held > 0 && h('div', { class: 'held' }, h('dt', {}, 'Salg uden kendt kostpris, ikke regnet med'), h('dd', {}, formatKr(-held))),
      h('div', { class: 'result' }, h('dt', {}, `Resultat før skat, ${rangeText(report)}`), h('dd', {}, formatKr(report.afterFixed)))),
    detail, stop);

  /** Kurven går fra den valgte kildes midte til linjens midte. */
  function draw(): void {
    const box = middle.getBoundingClientRect();
    if (!box.width) return;
    const mid = (element: Element) => { const r = element.getBoundingClientRect(); return Math.round(r.top + r.height / 2 - box.top); };
    const [from, to] = [mid(buttons[selected]!), mid(lines[selected]!)];
    const w = Math.round(box.width);
    const through = (y1: number, y2: number) => `M 0 ${y1} C ${w * 0.5} ${y1}, ${w * 0.5} ${y2}, ${w} ${y2}`;
    faint.forEach((line, i) => line.setAttribute('d', through(mid(buttons[i]!), mid(lines[i]!))));
    const d = through(from, to);
    curve.setAttribute('viewBox', `0 0 ${w} ${Math.round(box.height)}`);
    path.setAttribute('d', d);
    marker.style.offsetPath = `path('${d}')`;
    // Bevægelsen begynder forfra på den nye kurve.
    marker.classList.remove('run');
    void marker.offsetWidth;
    marker.classList.add('run');
  }

  function select(i: number): void {
    selected = i;
    for (const [n, button] of buttons.entries()) button.setAttribute('aria-pressed', String(n === i));
    for (const [n, line] of lines.entries()) line.classList.toggle('current', n === i);
    const source = list[i]!;
    detail.replaceChildren(
      h('p', {}, h('strong', {}, `${source.name} → ${source.line}: ${formatKr(source.ore)}`)),
      h('p', {}, source.how),
      ...(source.key ? [h('button', {
        type: 'button', class: 'text-link', onclick: () => openAmounts(source.line, source.key!, [found]),
      }, 'Se posterne ned til ordrerne')] : []));
    // På smalle skærme ruller den valgte chip ind i sin egen række, uden at siden flytter sig.
    const chip = buttons[i]!.parentElement!;
    if (sourceColumn.scrollWidth > sourceColumn.clientWidth) {
      sourceColumn.scrollTo({ left: chip.offsetLeft - buttons[0]!.parentElement!.offsetLeft, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
    draw();
  }

  /** Skifter kun, mens afsnittet ses, ingen har valgt, og bevægelse er tilladt. */
  function restart(): void {
    clearInterval(timer);
    const cycling = !chosen && !reducedMotion();
    stop.hidden = !cycling;
    if (cycling && visible) timer = window.setInterval(() => select((selected + 1) % list.length), CYCLE_MS);
  }

  new IntersectionObserver((entries) => { visible = entries.at(-1)!.isIntersecting; restart(); }, { threshold: 0.25 }).observe(grid);
  let queued = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(draw);
  }).observe(grid);
  select(0);
  restart();
}
