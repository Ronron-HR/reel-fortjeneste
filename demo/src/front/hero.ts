/** 02: Hero som produktvindue. Faner vælger periode, kontakten vælger tallet i graf og kvadrater. */
import { formatKr, formatTenths, marginTenths } from '@reel/engine';
import { day, dayYear, profitBridge, rangeText, signedKr } from '@reel/screens';
import { areaCompare, h, lineChart, segmented, tweenText, type Series } from '@reel/screens/dom';
import { datesIn } from '../model.ts';
import {
  changeOf, METRICS, otherRange, periodRange, show, STATE_WORDS, textOf, valueOf, type MetricKey, type Model, type PeriodKey, type Side,
} from './model.ts';
import { $, toneClass } from './ui.ts';

const TABS: [PeriodKey, string][] = [['bw', 'Black Week'], ['30', '30 dage'], ['okt', 'Oktober'], ['aar', 'År til dato']];
const KPIS = ['sales', 'contribution', 'rate', 'ads', 'orders'] as const;
type Shown = 'sales' | 'contribution';
const SHOWN: [Shown, string][] = [['sales', 'Omsætning'], ['contribution', 'Dækningsbidrag']];

export function hero(model: Model): void {
  const { today, covered } = model.file;
  const memo = new Map<PeriodKey, { a: Side; b: Side }>();
  const sides = (key: PeriodKey) => {
    let found = memo.get(key);
    if (!found) {
      // Black Week lægges ved siden af Black Week efter afstanden til dagen; resten efter datoen.
      const other = otherRange(key, key === 'bw' ? 'event' : 'aar', today);
      found = { a: model.side(periodRange(key, today)), b: model.side(other) };
      memo.set(key, found);
    }
    return found;
  };
  let period: PeriodKey = '30';
  let metric: Shown = 'sales';

  /* Faner */
  const panel = $('#hero-panel');
  const tabs = TABS.map(([key, name]) => h('button', {
    type: 'button', role: 'tab', id: `tab-${key}`, 'aria-controls': 'hero-panel',
    onclick: () => { period = key; draw(); },
    onkeydown: (event: Event) => {
      const { key: pressed } = event as KeyboardEvent;
      const at = TABS.findIndex(([k]) => k === key);
      const next = pressed === 'ArrowRight' ? at + 1 : pressed === 'ArrowLeft' ? at - 1 : pressed === 'Home' ? 0 : pressed === 'End' ? TABS.length - 1 : null;
      if (next === null) return;
      event.preventDefault();
      const target = (next + TABS.length) % TABS.length;
      period = TABS[target]![0];
      draw();
      tabs[target]!.focus();
    },
  }, name));
  $('#hero-tabs').replaceChildren(...tabs);
  $('#hero-metric').replaceChildren(segmented('Tallet i grafen', SHOWN, metric, (key) => { metric = key; draw(); }));

  /* Nøgletal: felterne bygges én gang; kun teksten skrives om. Dækningsgrad = dækningsbidrag pr. salgskrone. */
  const rate = (side: Side) => {
    const [part, whole] = [valueOf(side, 'contribution'), valueOf(side, 'sales')];
    return part === null || whole === null ? null : marginTenths(part, whole);
  };
  const names = { sales: 'Omsætning (ekskl. moms)', contribution: 'Dækningsbidrag', rate: 'Dækningsgrad', ads: 'Annoncer', orders: 'Ordrer' };
  const fields = KPIS.map((key) => {
    const value = h('dd', { class: 'kpi-value' });
    const change = h('span', { class: 'kpi-change' });
    const other = h('span', { class: 'kpi-other' });
    return { key, value, other, change, element: h('div', { class: `kpi-${key}` }, h('dt', {}, names[key]), value, h('dd', {}, change, ' ', other)) };
  });
  $('#hero-kpis').replaceChildren(...fields.map((f) => f.element));
  const profit = h('p', { class: 'kpi-value' });
  const profitChange = h('p', { class: 'kpi-change' });
  const margin = h('span', { class: 'kpi-value' });
  $('#hero-profit').replaceChildren(h('div', { class: 'kpi-profit' }, h('p', { class: 'note' }, 'Fortjeneste'), profit, profitChange),
    h('p', { class: 'note kpi-margin' }, 'Margin ', margin));

  const series = (): Series => {
    const { a, b } = sides(period);
    const [valuesA, valuesB] = [model.daily(a.range, metric), model.daily(b.range, metric)];
    const dates = datesIn(a.range);
    const notes: NonNullable<Series['notes']> = [];
    // Hvor en serie begynder midt i perioden, siges hvorfor.
    for (const [k, values, range] of [['a', valuesA, a.range], ['b', valuesB, b.range]] as const) {
      const first = values.findIndex((v) => v !== null);
      if (first > 0) notes.push({ i: first, k, t: `Data fra ${dayYear(datesIn(range)[first]!)}` });
    }
    return {
      unit: 'kr', a: valuesA, b: valuesB, labelsA: dates.map(dayYear), labelsB: datesIn(b.range).map(dayYear), xLabels: dates.map(day),
      band: period === 'bw' ? { from: 4, to: 4, label: 'Black Friday' } : undefined, notes,
    };
  };

  const chart = lineChart({
    ...series(), names: ['A', 'B'], good: 'up', kind: 'front-canvas',
    padRight: () => (window.innerWidth < 640 ? 48 : 64), axisWidth: () => (window.innerWidth < 640 ? 44 : 56),
    label: 'Dag for dag mod året før. Brug venstre og højre piletast.',
  });
  $('#hero-chart').replaceChildren(chart.element);
  const squares = areaCompare();
  $('#hero-squares').replaceChildren(squares.element);

  /** Linjen over vinduet: to led, farvet efter om de er gode. */
  function sentence(): [string, number, string, number] {
    const { a, b } = sides(period);
    const name = period === 'bw' ? `Black Week ${a.range.from.slice(0, 4)}` : period === '30' ? `30 dage til ${day(a.range.to)}`
      : period === 'okt' ? `Oktober ${a.range.from.slice(0, 4)}` : `År til dato ${a.range.from.slice(0, 4)}`;
    if (a.found && b.found) {
      const part = (key: MetricKey, word: string): [string, number] => {
        const found = changeOf(a, b, key);
        const text = found.tenths === null || found.tenths === 0 ? `uændret ${word}`
          : `${formatTenths(Math.abs(found.tenths))} ${found.tenths > 0 ? 'mere' : 'mindre'} i ${word}`;
        return [text, found.tone];
      };
      const [sales, salesTone] = part('sales', 'salg');
      const [earned, earnedTone] = part('profit', 'fortjeneste');
      return [`${name}: ${sales} end samme dage ${b.range.from.slice(0, 4)}.`, salesTone > 0 ? 1 : 0, `${earned[0]!.toUpperCase()}${earned.slice(1)}.`, earnedTone];
    }
    if (a.state === 'not-started') {
      return [`${name} er ikke begyndt i demodata (til ${day(today)}).`, 0,
        b.found ? `Året før gav ugen ${formatKr(valueOf(b, 'profit')!)} i fortjeneste.` : '', 0];
    }
    if (a.found) {
      return [`${name}: ${formatKr(valueOf(a, 'profit')!)} i fortjeneste.`, 0,
        `Året før mangler data før ${dayYear(covered.lastYear.from)}, så der sammenlignes ikke.`, 0];
    }
    return [`${name} kan ikke regnes, fordi demodata mangler en del af året.`, 0, 'Hullet i grafen er manglende data, ikke 0.', 0];
  }

  function draw(): void {
    const { a, b } = sides(period);
    for (const [i, tab] of tabs.entries()) {
      const on = TABS[i]![0] === period;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', `tab-${period}`);
    const [first, firstTone, second, secondTone] = sentence();
    $('#hero-line-text').replaceChildren(h('span', { class: toneClass(firstTone) }, first), ' ', h('span', { class: toneClass(secondTone) }, second));
    const side = (kind: 'a' | 'b', range: typeof a.range) =>
      h('span', { class: `legend-${kind}` }, `${kind.toUpperCase()} · ${rangeText(range)}`);
    $('#hero-range').replaceChildren(side('a', a.range), side('b', b.range));
    for (const field of fields) {
      const { key } = field;
      const value = (one: Side) => (key === 'rate' ? rate(one) : valueOf(one, key));
      const text = (v: number | null) => (key === 'rate' ? (v === null ? '–' : formatTenths(v)) : show(key, v));
      tweenText(field.value, value(a), (v) => (v === null ? (a.state === 'data' ? '–' : STATE_WORDS[a.state]) : text(v)));
      field.value.classList.toggle('missing', a.state !== 'data');
      field.other.textContent = `mod ${b.state === 'data' ? text(value(b)) : STATE_WORDS[b.state].toLowerCase()}`;
      if (key === 'rate') {
        const [now, then] = [rate(a), rate(b)];
        const diff = now === null || then === null ? null : now - then;
        field.change.textContent = diff === null ? '–' : `${diff > 0 ? '+' : ''}${formatTenths(diff).replace(' %', ' pp')}`;
        field.change.className = `kpi-change ${toneClass(diff ?? 0)}`;
      } else {
        const change = changeOf(a, b, key);
        field.change.textContent = change.tenths === null ? '–' : change.text;
        field.change.className = `kpi-change ${toneClass(change.tone)}`;
      }
    }
    tweenText(profit, valueOf(a, 'profit'), (v) => (v === null ? (a.state === 'data' ? '–' : STATE_WORDS[a.state]) : formatKr(v)));
    const gain = changeOf(a, b, 'profit');
    profitChange.textContent = gain.tenths === null ? `mod ${textOf(b, 'profit').toLowerCase()}` : `${gain.text} mod ${textOf(b, 'profit')}`;
    profitChange.className = `kpi-change ${toneClass(gain.tone)}`;
    margin.textContent = textOf(a, 'margin');
    const steps = a.found && b.found ? profitBridge(a.found.report, b.found.report) : [];
    const most = Math.max(...steps.map((x) => Math.abs(x.effect)), 1);
    $('#hero-moved').replaceChildren(...(steps.length ? steps.map((step) => h('li', {},
      h('span', {}, step.label), h('span', { class: toneClass(step.effect) }, signedKr(step.effect)),
      h('span', { class: `moved-bar ${step.effect > 0 ? 'up' : 'down'}`, 'aria-hidden': 'true', style: `width:${(Math.abs(step.effect) * 100) / most}%` })))
      : [h('li', {}, h('span', {}, 'Intet at sammenligne i perioden.'))]));
    const names: [string, string] = [a.range.from.slice(0, 4), b.range.from.slice(0, 4)];
    chart.update({ ...series(), label: `${METRICS[metric].label} dag for dag, ${names[0]} mod ${names[1]}. Brug venstre og højre piletast.` });
    squares.update(
      { label: names[0], value: valueOf(a, 'profit'), text: textOf(a, 'profit') },
      { label: names[1], value: valueOf(b, 'profit'), text: textOf(b, 'profit') });
    $('#hero-legend').textContent = 'Kvadraternes areal er fortjenesten: fyldt er A, stiplet er B.';
  }
  draw();
}
