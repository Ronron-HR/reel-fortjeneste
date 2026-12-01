/** 02: Hero som produktvindue. Faner vælger periode, kontakten vælger tallet i graf og kvadrater. */
import { formatKr, formatTenths, marginTenths } from '@reel/engine';
import { day, dayYear, rangeText } from '@reel/screens';
import { areaCompare, h, lineChart, segmented, tweenText, type Series } from '@reel/screens/dom';
import { datesIn } from '../model.ts';
import {
  changeOf, METRICS, otherRange, periodRange, show, STATE_WORDS, textOf, valueOf, type MetricKey, type Model, type PeriodKey, type Side,
} from './model.ts';
import { $, toneClass } from './ui.ts';

const TABS: [PeriodKey, string][] = [['bw', 'Black Week'], ['30', '30 dage'], ['okt', 'Oktober'], ['aar', 'År til dato']];
const KPIS: MetricKey[] = ['sales', 'contribution', 'profit', 'margin'];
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

  /* Nøgletal: felterne bygges én gang; kun teksten skrives om. */
  const fields = KPIS.map((key) => {
    const value = h('dd', { class: 'kpi-value' });
    const other = h('dd', { class: 'kpi-other' });
    const change = h('dd', { class: 'kpi-change' });
    return { key, value, other, change, element: h('div', { class: `kpi-${key}` }, h('dt', { class: 'label' }, METRICS[key].label), value, other, change) };
  });
  $('#hero-kpis').replaceChildren(...fields.map((f) => f.element));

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

  function sentence(): string {
    const { a, b } = sides(period);
    const name = period === 'bw' ? `Black Week ${a.range.from.slice(0, 4)}` : period === '30' ? `30 dage til ${day(a.range.to)}`
      : period === 'okt' ? `Oktober ${a.range.from.slice(0, 4)}` : `År til dato ${a.range.from.slice(0, 4)}`;
    if (a.found && b.found) {
      const part = (key: MetricKey, word: string) => {
        const found = changeOf(a, b, key);
        return found.tenths === null || found.tenths === 0 ? `${word} er uændret`
          : `${word} er ${formatTenths(Math.abs(found.tenths))} ${found.tenths > 0 ? 'højere' : 'lavere'}`;
      };
      return `${name}: ${part('sales', 'salget uden moms')}, og ${part('profit', 'fortjenesten')} end samme dage ${b.range.from.slice(0, 4)}.`;
    }
    if (a.state === 'not-started') {
      return `${name} er ikke begyndt i demodata (til ${day(today)}).${b.found ? ` Året før gav ugen ${formatKr(valueOf(b, 'profit')!)} i fortjeneste.` : ''}`;
    }
    if (a.found) {
      return `${name}: ${formatKr(valueOf(a, 'profit')!)} i fortjeneste. Året før mangler data før ${dayYear(covered.lastYear.from)}, så der sammenlignes ikke.`;
    }
    return `${name} kan ikke regnes, fordi demodata mangler en del af året. Hullet i grafen er manglende data, ikke 0.`;
  }

  function draw(): void {
    const { a, b } = sides(period);
    for (const [i, tab] of tabs.entries()) {
      const on = TABS[i]![0] === period;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', `tab-${period}`);
    $('#hero-line-text').textContent = sentence();
    $('#hero-range').textContent = `A: ${rangeText(a.range)} · B: ${rangeText(b.range)}`;
    for (const field of fields) {
      const { key } = field;
      tweenText(field.value, valueOf(a, key), (v) => (v === null ? (a.state === 'data' ? '–' : STATE_WORDS[a.state]) : show(key, v)));
      field.value.classList.toggle('missing', a.state !== 'data');
      field.other.textContent = `${b.range.from.slice(0, 4)}: ${textOf(b, key)}`;
      const change = changeOf(a, b, key);
      field.change.textContent = change.text;
      field.change.className = `kpi-change ${toneClass(change.tone)}`;
    }
    const names: [string, string] = [a.range.from.slice(0, 4), b.range.from.slice(0, 4)];
    chart.update({ ...series(), label: `${METRICS[metric].label} dag for dag, ${names[0]} mod ${names[1]}. Brug venstre og højre piletast.` });
    squares.update(
      { label: names[0], value: valueOf(a, metric), text: textOf(a, metric) },
      { label: names[1], value: valueOf(b, metric), text: textOf(b, metric) });
    const gained = valueOf(a, metric) !== null && valueOf(b, metric) !== null
      ? marginTenths(valueOf(a, metric)! - valueOf(b, metric)!, Math.abs(valueOf(b, metric)!)) : null;
    $('#hero-legend').textContent = `${METRICS[metric].label}. Kvadraternes areal er beløbet.${gained === null ? '' : ` Forskel: ${gained > 0 ? '+' : ''}${formatTenths(gained)}.`}`;
  }
  draw();
}
