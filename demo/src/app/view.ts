/** Det, brugeren selv har valgt i appen: periode, sammenligning og nøgletalskort. Gemmes kun lokalt i denne browser. */
import { FACIT_RANGE } from '../../data/periods.ts';
import { saved } from '../state.ts';
import type { Layout } from '../settings.ts';
import { source } from '../source.ts';
import { confirmSaved } from './saved.ts';
import type { Quarter } from './period.ts';
import { COMPARE_MODES, defaultView, PERIOD_NAMES, type CompareMode, type PeriodId, type View } from './range.ts';

/** Et gemt valg, som det kan se ud fra ældre versioner (fx med sammenligningen "samme-kvartal" eller "egen"). */
interface StoredView {
  period: PeriodId; compare: string; from: string; to: string; cfrom: string; cto: string;
  year?: number | null; quarter?: number | null; month?: number | null; cmode?: string; cyear?: number | null; cquarter?: number | null; cmonth?: number | null;
}
const isPeriodId = (x: unknown): x is PeriodId => typeof x === 'string' && x in PERIOD_NAMES;
const validView = (value: unknown): value is StoredView => {
  if (typeof value !== 'object' || value === null) return false;
  const x: Record<string, unknown> = { ...value };
  const text = (k: string) => typeof x[k] === 'string';
  const optional = (k: string, ok: (n: unknown) => boolean) => x[k] === undefined || x[k] === null || ok(x[k]);
  const month = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 12;
  const quarter = (n: unknown) => n === 1 || n === 2 || n === 3 || n === 4;
  return isPeriodId(x['period']) && typeof x['compare'] === 'string'
    && text('from') && text('to') && text('cfrom') && text('cto')
    // Ældre gemte valg har hverken år, kvartal, måned eller selvvalgt sammenligning.
    && optional('year', Number.isInteger) && optional('quarter', quarter) && optional('month', month)
    && optional('cmode', (n) => typeof n === 'string') && optional('cyear', Number.isInteger) && optional('cquarter', quarter) && optional('cmonth', month);
};
const asQuarter = (n: number | null | undefined): Quarter | null => (n === 1 || n === 2 || n === 3 || n === 4 ? n : null);
const asMode = (n: string | undefined): CompareMode => COMPARE_MODES.find((m) => m === n) ?? 'kvartal';

/**
 * Gør et gemt valg til nutidens valg. Ældre versioner gemte sammenligningen som "forrige-maaned", "forrige-kvartal",
 * "samme-kvartal" eller "egen"; de betyder det samme som "forrige", "sidste-aar" eller en selvvalgt periode med datoer.
 */
export function migrateView(stored: StoredView): View {
  const base = defaultView();
  const legacy: Record<string, Pick<View, 'compare'> & Partial<Pick<View, 'cmode'>>> = {
    'forrige-maaned': { compare: 'forrige' }, 'forrige-kvartal': { compare: 'forrige' }, 'samme-kvartal': { compare: 'sidste-aar' }, egen: { compare: 'valgt', cmode: 'datoer' },
  };
  const mapped = legacy[stored.compare];
  const known = (['forrige', 'sidste-aar', 'valgt', 'ingen'] as const).find((c) => c === stored.compare);
  return {
    ...base, period: stored.period, from: stored.from, to: stored.to, cfrom: stored.cfrom, cto: stored.cto,
    compare: mapped?.compare ?? known ?? 'forrige', cmode: mapped?.cmode ?? asMode(stored.cmode),
    year: stored.year ?? null, quarter: asQuarter(stored.quarter), month: stored.month ?? null,
    cyear: stored.cyear ?? null, cquarter: asQuarter(stored.cquarter), cmonth: stored.cmonth ?? null,
  };
}
const viewStore = saved<StoredView>('view', defaultView(), validView);
export const view = (): View => migrateView(viewStore.read());

/** Valget fra adressen (?periode=7|30|facit|egen&fra=&til=) går forud for det gemte, så gamle links og dybe links virker. */
export function effectiveView(query: URLSearchParams): View {
  const key = query.get('periode');
  const stored = view();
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
  const next = view();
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
