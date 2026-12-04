/** Det, brugeren selv har valgt i appen: periode, sammenligning og nøgletalskort. Gemmes kun lokalt i denne browser. */
import { FACIT_RANGE } from '../../data/periods.ts';
import { saved } from '../state.ts';
import type { Layout } from '../settings.ts';
import { source } from '../source.ts';
import { confirmSaved } from './saved.ts';
import { COMPARE_NAMES, defaultView, PERIOD_NAMES, type View } from './range.ts';

const validView = (value: unknown): value is View => {
  if (typeof value !== 'object' || value === null) return false;
  const x: Record<string, unknown> = { ...value };
  const text = (k: string) => typeof x[k] === 'string';
  const optional = (k: string, ok: (n: unknown) => boolean) => x[k] === undefined || x[k] === null || ok(x[k]);
  return typeof x['period'] === 'string' && x['period'] in PERIOD_NAMES && typeof x['compare'] === 'string' && x['compare'] in COMPARE_NAMES
    && text('from') && text('to') && text('cfrom') && text('cto')
    // Ældre gemte valg har hverken år eller kvartal.
    && optional('year', Number.isInteger) && optional('quarter', (n) => n === 1 || n === 2 || n === 3 || n === 4);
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

/** Nøgletalskort: rækkefølge, fastgjorte, brede og skjulte. Gemmes pr. butik via datakilden (se settings.ts). */
export type { Layout } from '../settings.ts';
export { DEFAULT_LAYOUT } from '../settings.ts';
export const layout = (): Layout => source().settings().get('dashboard');
export function setLayout(change: (draft: Layout) => void): Layout {
  const next = structuredClone(layout());
  change(next);
  // Fastgjorte kort står altid først, i den rækkefølge de er valgt.
  next.ids = [...next.ids.filter((i) => next.pinned.includes(i)), ...next.ids.filter((i) => !next.pinned.includes(i))];
  // Siden vises med den nye værdi med det samme; en fejl rulles tilbage og meldes, og siden tegnes igen.
  const store = source().settings();
  const where = store.where === 'browser' ? 'i denne browser' : 'på din konto';
  const result = store.put('dashboard', next);
  confirmSaved(`Dit dashboard er gemt ${where}`);
  void result.then((done) => { if (!done.ok) confirmSaved(done.message); });
  return next;
}
export const resetLayout = (): void => { void source().settings().reset('dashboard'); };
