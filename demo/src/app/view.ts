/** Det, brugeren selv har valgt i appen: periode, sammenligning og nøgletalskort. Gemmes kun lokalt i denne browser. */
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
export function setView(change: (draft: View) => void): View {
  const next = { ...viewStore.read() };
  change(next);
  viewStore.write(next);
  return next;
}

/** Nøgletalskort: rækkefølge, fastgjorte og størrelse. */
export interface Layout { ids: string[]; pinned: string[]; wide: string[]; chart?: string }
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
