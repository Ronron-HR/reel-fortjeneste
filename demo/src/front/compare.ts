/** 04: Sammenligning. Periode A mod B, to kvadrater, graf og tolv rækker. En række vælger grafens tal. */
import { day, dayYear, rangeText } from '@reel/screens';
import { h, lineChart, tweenText, type Series } from '@reel/screens/dom';
import { datesIn } from '../model.ts';
import {
  changeOf, isEvent, METRIC_KEYS, METRICS, MODE_KEYS, MODE_NAMES, otherRange, PERIOD_KEYS, PERIOD_NAMES, periodRange, show,
  STATE_WORDS, textOf, valueOf, warnings, type MetricKey, type ModeKey, type Model, type PeriodKey,
} from './model.ts';
import { $, toneClass } from './ui.ts';

const PRESETS = PERIOD_KEYS.filter((k) => k !== 'aar');

export function compare(model: Model): void {
  const { today } = model.file;
  let period: PeriodKey = '30';
  /** Det valg, der gælder for almindelige perioder; begivenheder har deres eget. */
  let ordinary: ModeKey = 'aar';
  let metric: MetricKey = 'profit';
  const mode = (): ModeKey => (isEvent(period) ? 'event' : ordinary);
  const sides = () => ({ a: model.side(periodRange(period, today)), b: model.side(otherRange(period, mode(), today)) });

  const choice = (name: string, onclick: () => void) => h('button', { type: 'button', onclick }, name);
  const presets = PRESETS.map((key) => choice(PERIOD_NAMES[key], () => { period = key; draw(); }));
  const modes = MODE_KEYS.map((key) => choice(MODE_NAMES[key], () => {
    if (isEvent(period) !== (key === 'event')) return;
    if (key !== 'event') ordinary = key;
    draw();
  }));
  const why = h('p', { class: 'choice-note', id: 'mode-note' });
  $('#cmp-a').replaceChildren(...presets);
  $('#cmp-b').replaceChildren(...modes);
  $('#cmp-b').after(why);

  const card = (kind: 'a' | 'b') => {
    const range = h('p', { class: 'period-dates' });
    const value = h('p', { class: 'period-value' });
    return { range, value, element: h('div', { class: `period ${kind}` }, h('p', { class: 'label' }, `Periode ${kind.toUpperCase()}`), range, value) };
  };
  const [cardA, cardB] = [card('a'), card('b')];
  const metricName = h('p', { class: 'label' });
  const difference = h('p', { class: 'period-change' });
  $('#cmp-periods').replaceChildren(cardA.element, cardB.element, h('div', { class: 'period diff' }, metricName, difference));

  const list = h('ul', {});
  $('#cmp-warnings').replaceChildren(h('p', { class: 'label' }, 'Før du læser tallene'), list);

  const series = (): Series => {
    const { a, b } = sides();
    const [dates, other] = [datesIn(a.range), datesIn(b.range)];
    const length = Math.max(dates.length, other.length);
    const pad = <T>(values: T[], empty: T) => [...values, ...Array<T>(length - values.length).fill(empty)];
    return {
      unit: METRICS[metric].unit,
      a: pad(model.daily(a.range, metric), null), b: pad(model.daily(b.range, metric), null),
      labelsA: pad(dates.map(dayYear), 'Ingen dag i A'), labelsB: pad(other.map(dayYear), ''),
      xLabels: pad(dates.map(day), ''),
      band: period === 'bw' ? { from: 4, to: 4, label: 'Black Friday' } : undefined,
    };
  };
  const chart = lineChart({
    ...series(), names: ['A', 'B'], good: METRICS[metric].good, theme: 'dark', kind: 'front-canvas tall',
    padRight: () => (window.innerWidth < 640 ? 48 : 64), axisWidth: () => (window.innerWidth < 640 ? 44 : 60),
    label: 'Periode A og B dag for dag. Brug venstre og højre piletast.',
  });
  const chartTitle = h('p', { class: 'chart-title' });
  $('#cmp-chart').replaceChildren(chartTitle, chart.element);
  /* SquareCompare: arealet er beløbet. Salget yderst, fortjenesten inderst; B er stiplet. */
  const square = (kind: string) => h('span', { class: `sq ${kind}` });
  const boxes = { salesA: square('sales a'), salesB: square('sales b'), profitA: square('profit a'), profitB: square('profit b') };
  const label = (kind: string, name: string) => {
    const value = h('strong', {});
    const change = h('span', {});
    return { value, change, element: h('p', { class: `sq-label ${kind}` }, h('span', {}, name), value, change) };
  };
  const [salesLabel, profitLabel] = [label('sales', 'Omsætning (ekskl. moms)'), label('profit', 'Fortjeneste')];
  $('#cmp-squares').replaceChildren(
    h('div', { class: 'sq-box' }, boxes.salesA, boxes.salesB, boxes.profitA, boxes.profitB, salesLabel.element, profitLabel.element),
    h('p', { class: 'note' }, 'Arealet af hvert kvadrat svarer til beløbet. Fyldt er fortjeneste i A; stiplet er periode B.'));

  /* Tabellen bygges én gang. */
  const rows = METRIC_KEYS.map((key) => {
    const button = h('button', { type: 'button', onclick: () => { metric = key; draw(); } }, METRICS[key].label);
    const [a, b, change] = [h('td', { class: 'num a' }), h('td', { class: 'num b' }), h('td', { class: 'num change' })];
    return { key, button, a, b, change, element: h('tr', { 'data-metric': key }, h('th', { scope: 'row' }, button), a, b, change) };
  });
  $('#cmp-table').replaceChildren(h('table', {},
    h('caption', {}, 'Tolv tal i de to perioder. Vælg en række for at se den i grafen.'),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Tal'), h('th', { scope: 'col', class: 'num a' }, 'A'),
      h('th', { scope: 'col', class: 'num b' }, 'B'), h('th', { scope: 'col', class: 'num change' }, 'Ændring'))),
    h('tbody', {}, rows.map((r) => r.element))));

  function draw(): void {
    const { a, b } = sides();
    const event = isEvent(period);
    presets.forEach((button, i) => button.setAttribute('aria-pressed', String(PRESETS[i] === period)));
    modes.forEach((button, i) => {
      const key = MODE_KEYS[i]!;
      button.setAttribute('aria-pressed', String(key === mode()));
      // Slået fra, men stadig til at finde med tastaturet, så forklaringen kan læses.
      const off = event !== (key === 'event');
      button.setAttribute('aria-disabled', String(off));
      if (off) button.setAttribute('aria-describedby', 'mode-note');
      else button.removeAttribute('aria-describedby');
    });
    why.textContent = event
      ? 'En begivenhed sammenlignes med samme begivenhed sidste år, talt i dage fra Black Friday.'
      : '"Samme begivenhed" kan vælges for Black Week og optakten.';

    cardA.range.textContent = rangeText(a.range);
    cardB.range.textContent = rangeText(b.range);
    for (const [target, side] of [[cardA, a], [cardB, b]] as const) {
      tweenText(target.value, valueOf(side, metric), (v) => (v === null ? (side.state === 'data' ? '–' : STATE_WORDS[side.state]) : show(metric, v)));
      target.value.classList.toggle('missing', side.state !== 'data');
    }
    metricName.textContent = `${METRICS[metric].label}: ændring`;
    const found = changeOf(a, b, metric);
    difference.textContent = found.text;
    difference.className = `period-change ${toneClass(found.tone)}`;

    const notes = warnings(model, a, b, mode());
    list.replaceChildren(...(notes.length ? notes : ['Begge perioder har fulde data og lige mange dage.']).map((t) => h('li', {}, t)));

    chartTitle.textContent = `${METRICS[metric].label}, dag for dag`;
    chart.update({ ...series(), good: METRICS[metric].good, label: `${METRICS[metric].label} dag for dag i periode A og B. Brug venstre og højre piletast.` });
    const most = Math.max(...[a, b].flatMap((side) => [valueOf(side, 'sales') ?? 0, Math.abs(valueOf(side, 'profit') ?? 0)]), 1);
    const size = (element: HTMLElement, value: number | null) => {
      element.hidden = value === null;
      const share = Math.sqrt(Math.abs(value ?? 0) / most) * 100;
      element.style.width = element.style.height = `${share.toFixed(2)}%`;
      element.classList.toggle('negative', (value ?? 0) < 0);
      return share;
    };
    // Teksten følger salgskvadratets overkant, så den ikke krydser rammen.
    const salesShare = size(boxes.salesA, valueOf(a, 'sales'));
    salesLabel.element.style.top = `calc(${(valueOf(a, 'sales') === null ? 0 : 100 - salesShare).toFixed(2)}% + 10px)`;
    size(boxes.salesB, valueOf(b, 'sales'));
    size(boxes.profitA, valueOf(a, 'profit'));
    size(boxes.profitB, valueOf(b, 'profit'));
    for (const [target, key] of [[salesLabel, 'sales'], [profitLabel, 'profit']] as const) {
      target.value.textContent = textOf(a, key);
      const found = changeOf(a, b, key);
      target.change.textContent = found.tenths === null ? `B: ${textOf(b, key)}` : `${found.text} mod B`;
      target.change.className = toneClass(found.tone);
    }
    for (const row of rows) {
      row.button.setAttribute('aria-pressed', String(row.key === metric));
      row.element.classList.toggle('current', row.key === metric);
      for (const [cell, side] of [[row.a, a], [row.b, b]] as const) {
        tweenText(cell, valueOf(side, row.key), (v) => (v === null ? (side.state === 'data' ? '–' : STATE_WORDS[side.state]) : show(row.key, v)));
      }
      const change = changeOf(a, b, row.key);
      row.change.textContent = change.tenths === null ? '–' : change.text;
      row.change.className = `num change ${toneClass(change.tone)}`;
    }
  }
  draw();
}
