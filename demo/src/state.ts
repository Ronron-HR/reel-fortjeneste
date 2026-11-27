/** Periode og søgning ligger i adressen; fragtscenariet kun i brugerens egen browser. */
import { isIsoDate, type Ore, type Range } from '@reel/engine';
import { DATA_RANGE, FACIT_RANGE, LAST_7_DAYS } from '../data/periods.ts';

export type PeriodKey = '7' | '30' | 'facit' | 'egen';

export interface Period {
  key: PeriodKey;
  /** null, når en egen periode er ugyldig. */
  range: Range | null;
  from: string;
  to: string;
}

export function periodFrom(query: URLSearchParams): Period {
  const key = query.get('periode');
  if (key === '7') return { key, range: LAST_7_DAYS, ...LAST_7_DAYS };
  if (key === 'facit') return { key, range: FACIT_RANGE, ...FACIT_RANGE };
  if (key === 'egen') {
    const from = query.get('fra') ?? DATA_RANGE.from;
    const to = query.get('til') ?? DATA_RANGE.to;
    const valid = isIsoDate(from) && isIsoDate(to) && from <= to;
    return { key, range: valid ? { from, to } : null, from, to };
  }
  return { key: '30', range: DATA_RANGE, ...DATA_RANGE };
}

/** Adressen til en visning, med den valgte periode bevaret. */
export function link(path: string, query: URLSearchParams): string {
  const kept = new URLSearchParams();
  for (const name of ['periode', 'fra', 'til']) {
    const value = query.get(name);
    if (value) kept.set(name, value);
  }
  const search = kept.toString();
  return `#${path}${search ? `?${search}` : ''}`;
}

export type Scenario = Record<string, Ore>;
const KEY = 'reel-fortjeneste:fragtscenarie';
let memory: Scenario | null = null;

export function readScenario(): Scenario {
  if (memory) return memory;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    memory = Object.fromEntries(
      Object.entries(stored ?? {}).filter(([, ore]) => Number.isSafeInteger(ore) && ore >= 0 && ore <= 100_000_000),
    ) as Scenario;
  } catch {
    memory = {};
  }
  return memory;
}

export function setScenario(orderId: string, ore: Ore | null): void {
  const next = { ...readScenario() };
  if (ore === null) delete next[orderId];
  else next[orderId] = ore;
  saveScenario(next);
}

export function saveScenario(next: Scenario): void {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Uden lagring virker scenariet stadig, indtil siden lukkes.
  }
}
