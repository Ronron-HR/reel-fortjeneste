/** Det, brugeren selv har valgt i appen: periode, sammenligning og nøgletalskort. Gemmes kun lokalt i denne browser. */
import { FACIT_RANGE } from '../../data/periods.ts';
import { saved } from '../state.ts';
import { confirmSaved } from './saved.ts';
import { COMPARE_NAMES, defaultView, PERIOD_NAMES, type View } from './range.ts';

const validView = (v: unknown): v is View => {
  const x = v as View;
  return typeof x === 'object' && x !== null && x.period in PERIOD_NAMES && x.compare in COMPARE_NAMES
    && typeof x.from === 'string' && typeof x.to === 'string' && typeof x.cfrom === 'string' && typeof x.cto === 'string';
};
const viewStore = saved<View>('view', defaultView(), validView);
export const view = (): View => viewStore.read();

/** Valget fra adressen (?periode=7|30|facit|egen&fra=&til=) går forud for det gemte, så gamle links og dybe links virker. */
export function effectiveView(query: URLSearchParams): View {
  const key = query.get('periode');
  const stored = viewStore.read();
  if (key === '7' || key === '30') return { ...stored, period: key, compare: 'forrige' };
  if (key === 'facit') return { ...stored, period: 'egen', from: FACIT_RANGE.from, to: FACIT_RANGE.to, compare: 'ingen' };
  if (key === 'egen') return { ...stored, period: 'egen', from: query.get('fra') ?? '', to: query.get('til') ?? '', compare: 'forrige' };
  return stored;
}

/** Fjerner periode fra adressen, når brugeren selv vælger en ny. */
export function dropPeriodFromAddress(): void {
  const [path = '', search = ''] = location.hash.slice(1).split('?');
  const query = new URLSearchParams(search);
  if (!query.has('periode')) return;
  for (const k of ['periode', 'fra', 'til']) query.delete(k);
  history.replaceState(null, '', `#${path}${query.size ? `?${query}` : ''}`);
}
export function setView(change: (draft: View) => void): View {
  const next = { ...viewStore.read() };
  change(next);
  viewStore.write(next);
  return next;
}

/** Nøgletalskort: rækkefølge, fastgjorte og størrelse. */
export interface Layout { ids: string[]; pinned: string[]; wide: string[]; chart?: string; grain?: 'dag' | 'uge' | 'maaned'; kind?: 'line' | 'bar' }
export const DEFAULT_LAYOUT: Layout = { ids: ['sales', 'profit', 'contribution', 'margin', 'ads', 'orders'], pinned: [], wide: [] };
const validLayout = (v: unknown): v is Layout => {
  const x = v as Layout;
  return typeof x === 'object' && x !== null && Array.isArray(x.ids) && x.ids.every((i) => typeof i === 'string') && Array.isArray(x.pinned) && Array.isArray(x.wide);
};
const layoutStore = saved<Layout>('kort', structuredClone(DEFAULT_LAYOUT), validLayout);
export const layout = (): Layout => layoutStore.read();
export function setLayout(change: (draft: Layout) => void): Layout {
  const next = structuredClone(layoutStore.read());
  change(next);
  // Fastgjorte kort står altid først, i den rækkefølge de er valgt.
  next.ids = [...next.ids.filter((i) => next.pinned.includes(i)), ...next.ids.filter((i) => !next.pinned.includes(i))];
  layoutStore.write(next);
  confirmSaved('Dit dashboard er gemt i denne browser');
  return next;
}
export const resetLayout = (): void => layoutStore.write(structuredClone(DEFAULT_LAYOUT));
