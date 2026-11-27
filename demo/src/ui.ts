/** Fælles byggeklodser: beløb, datoer, mærker og periodevælger. */
import { formatKr, type Computed, type Dataset, type MissingPart, type Ore, type PeriodReport } from '@reel/engine';
import { h, type Child } from './dom.ts';
import { link, type Period, type PeriodKey } from './state.ts';

export interface Context {
  /** Data efter evt. fragtscenarie. */
  data: Dataset;
  computed: Computed;
  query: URLSearchParams;
  period: Period;
  report: (range: { from: string; to: string }) => PeriodReport;
}

const dayFormat = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const day = (date: string): string => dayFormat.format(new Date(`${date}T00:00:00Z`));
export const dayYear = (date: string): string => `${day(date)} ${date.slice(0, 4)}`;

export const simTag = () => h('span', { class: 'tag tag-sim' }, 'Simuleret');

export const money = (ore: Ore) => h('span', { class: 'amount' }, formatKr(ore));

/** Et resultat: tab vises med minus og tekst, ikke kun farve. */
export const result = (ore: Ore) =>
  h('span', { class: ore < 0 ? 'amount loss' : 'amount' }, formatKr(ore), ore < 0 ? ' · tab' : '');

/** Pakker et tal ind med "Simuleret"-markering, når scenariet påvirker det. */
export const marked = (value: Child, simulated: boolean) =>
  simulated ? h('span', { class: 'sim' }, value, ' ', simTag()) : value;

export const MISSING_LABEL: Record<MissingPart, string> = {
  unitCost: 'Kostpris mangler',
  shippingCharge: 'Fragtdata mangler',
  shipping: 'Butiksfragt mangler',
  paymentFee: 'Betalingsgebyr mangler',
  packaging: 'Emballage mangler',
  pickPack: 'Pluk/pak mangler',
};

export const missingTags = (missing: readonly MissingPart[]) =>
  missing.map((part) => h('span', { class: 'tag tag-missing' }, MISSING_LABEL[part]));

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function incompleteNotice(report: PeriodReport): Child {
  if (!report.incomplete) return null;
  const parts = [
    report.coverage.missing > 0 && plural(report.coverage.missing, 'linje uden kostpris', 'linjer uden kostpris'),
    report.ordersMissingOther > 0 && plural(report.ordersMissingOther, 'ordre med manglende data', 'ordrer med manglende data'),
  ].filter(Boolean);
  return h('p', { class: 'notice', role: 'note' },
    h('strong', {}, `Ufuldstændigt: ${parts.join(' og ')}`),
    ' Omsætningen fra disse salg er ikke regnet med som fortjeneste.');
}

export const empty = (title: string, text: string, action?: Child) =>
  h('div', { class: 'state' }, h('p', {}, h('strong', {}, title)), h('p', {}, text), action);

export function periodPicker(path: string, context: Context): Child {
  const { period, query } = context;
  const hrefFor = (key: PeriodKey) => {
    const next = new URLSearchParams(query);
    next.set('periode', key);
    if (key === 'egen') {
      next.set('fra', period.from);
      next.set('til', period.to);
    } else {
      next.delete('fra');
      next.delete('til');
    }
    return link(path, next);
  };
  const options: [PeriodKey, string][] = [['7', '7 dage'], ['30', '30 dage'], ['facit', 'Facitperiode'], ['egen', 'Egen periode']];

  const custom = period.key === 'egen' && h('form', {
    class: 'custom-period',
    onsubmit: (event: Event) => {
      event.preventDefault();
      const form = new FormData(event.target as HTMLFormElement);
      const next = new URLSearchParams(query);
      next.set('periode', 'egen');
      next.set('fra', String(form.get('fra')));
      next.set('til', String(form.get('til')));
      location.hash = link(path, next);
    },
  },
    h('label', {}, 'Fra', h('input', { type: 'date', name: 'fra', value: period.from, required: true })),
    h('label', {}, 'Til', h('input', { type: 'date', name: 'til', value: period.to, required: true })),
    h('button', { type: 'submit', class: 'button' }, 'Vis periode'),
  );

  return h('div', { class: 'period' },
    h('div', { class: 'segments', role: 'group', 'aria-label': 'Vælg periode' },
      options.map(([key, label]) => h('a', { href: hrefFor(key), 'aria-current': period.key === key ? 'true' : undefined }, label))),
    custom,
    period.range
      ? h('p', { class: 'muted' }, `${day(period.range.from)} til ${dayYear(period.range.to)}. Demodata slutter 22. nov. 2026.`)
      : h('p', { class: 'state error', role: 'alert' }, 'Ugyldig periode: fra-datoen skal være før eller samme dag som til-datoen.'),
  );
}
