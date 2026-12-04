/** Periode og søgning ligger i adressen; simuleringer kun i brugerens egen browser. */
import { isIsoDate, rulesFromValues, rulesToValues, type CostRules, type Ore, type Range, type RuleValues } from '@reel/engine';
import { LEVELS, type Level } from '@reel/screens';
import { CARRIERS, type Carrier } from '../data/carriers.ts';
import { DATA_RANGE, FACIT_RANGE, LAST_7_DAYS } from '../data/periods.ts';
import { keyPrefix } from './shops.ts';
import { DEFAULT_WARNINGS, WARNING_KEYS, type WarningRules } from './analysis.ts';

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

/** Det valgte fragtfirma. null = alle. */
export const carrierFrom = (query: URLSearchParams): Carrier | null =>
  CARRIERS.find((c) => c === query.get('fragt')) ?? null;

/** Adressen til en visning, med den valgte periode bevaret. */
export function link(path: string, query: URLSearchParams): string {
  const kept = new URLSearchParams();
  for (const name of ['periode', 'fra', 'til']) {
    const value = query.get(name);
    if (value) kept.set(name, value);
  }
  // Fanen på Økonomi og Likviditet følger med, så periodevælgeren ikke kaster en tilbage til første fane.
  const tab = query.get('fane');
  if (tab && (path.startsWith('/okonomi') || path.startsWith('/likviditet'))) kept.set('fane', tab);
  const search = kept.toString();
  return `#${path}${search ? `?${search}` : ''}`;
}

export type Scenario = Record<string, Ore>;
/** Butiksfragt gemmes pr. ordre-id, tilføjet kostpris pr. linje-id. */
export type Kind = 'fragt' | 'kostpris';
const KEYS: Record<Kind, string> = {
  fragt: 'reel-fortjeneste:fragtscenarie',
  kostpris: 'reel-fortjeneste:kostprisscenarie',
};
/** Hver butik har sine egne simuleringer og regler. */
const scoped = (key: string): string => key.replace('reel-fortjeneste:', `reel-fortjeneste:${keyPrefix()}`);
const memory = new Map<string, Scenario>();

export function readScenario(kind: Kind): Scenario {
  const slot = scoped(KEYS[kind]);
  const cached = memory.get(slot);
  if (cached) return cached;
  let loaded: Scenario = {};
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(slot) ?? '{}');
    loaded = Object.fromEntries(
      Object.entries(stored ?? {}).filter(([, ore]) => Number.isSafeInteger(ore) && ore >= 0 && ore <= 100_000_000),
    ) as Scenario;
  } catch {
    // Ulæselig eller blokeret lagring: start uden scenarie.
  }
  memory.set(slot, loaded);
  return loaded;
}

export function setScenario(kind: Kind, id: string, ore: Ore | null): void {
  const next = { ...readScenario(kind) };
  if (ore === null) delete next[id];
  else next[id] = ore;
  save(kind, next);
}

const RULES_KEY = 'reel-fortjeneste:regler';
/** Pr. butik: undefined = ikke læst endnu; null = demoens regler. */
const ownRules = new Map<string, CostRules | null>();

/** Brugerens egne omkostningsregler. null = demoens. */
export function readRules(): CostRules | null {
  const slot = scoped(RULES_KEY);
  const known = ownRules.get(slot);
  if (known !== undefined) return known;
  let rules: CostRules | null = null;
  try {
    const stored = JSON.parse(localStorage.getItem(slot) ?? 'null') as RuleValues | null;
    const parsed = stored && rulesFromValues(stored);
    if (parsed && parsed.ok) rules = parsed.rules;
  } catch {
    // Ulæselig eller blokeret lagring: brug demoens regler.
  }
  ownRules.set(slot, rules);
  return rules;
}

export function saveRules(rules: CostRules | null): void {
  ownRules.set(scoped(RULES_KEY), rules);
  try {
    if (rules) localStorage.setItem(scoped(RULES_KEY), JSON.stringify(rulesToValues(rules)));
    else localStorage.removeItem(scoped(RULES_KEY));
  } catch {
    // Uden lagring virker reglerne stadig, indtil siden lukkes.
  }
}

export function clearScenarios(): void {
  save('fragt', {});
  save('kostpris', {});
}

function save(kind: Kind, next: Scenario): void {
  memory.set(scoped(KEYS[kind]), next);
  try {
    localStorage.setItem(scoped(KEYS[kind]), JSON.stringify(next));
  } catch {
    // Uden lagring virker scenariet stadig, indtil siden lukkes.
  }
}

/** Et valg, der kun gemmes i brugerens browser. Virker også uden lagring, indtil siden lukkes. */
export function saved<T>(name: string, fallback: T, valid: (value: unknown) => value is T) {
  // Pr. butik: en anden butik ser aldrig den førstes valg. Den første butik bruger de gamle nøgler uændret.
  const keyOf = (): string => `reel-fortjeneste:${keyPrefix()}${name}`;
  const cache = new Map<string, T>();
  return {
    read(): T {
      const key = keyOf();
      const known = cache.get(key);
      if (known !== undefined) return known;
      let value = fallback;
      try {
        const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
        if (valid(stored)) value = stored;
      } catch {
        // Ulæselig eller blokeret lagring: brug udgangspunktet.
      }
      cache.set(key, value);
      return value;
    },
    write(value: T): void {
      cache.set(keyOf(), value);
      try {
        localStorage.setItem(keyOf(), JSON.stringify(value));
      } catch {
        // Uden lagring gælder valget, til siden lukkes.
      }
    },
  };
}

/** Fortjenestemål pr. måned i øre. 0 = intet mål. */
export const goal = saved<number>('maal', 0, (v): v is number => Number.isSafeInteger(v) && (v as number) >= 0);

/** Advarslernes til/fra og grænser. */
export const warningRules = saved<WarningRules>('advarsler', DEFAULT_WARNINGS, (v): v is WarningRules =>
  typeof v === 'object' && v !== null && WARNING_KEYS.every((k) => {
    const rule = (v as Record<string, { on?: unknown; limit?: unknown }>)[k];
    return typeof rule?.on === 'boolean' && Number.isSafeInteger(rule.limit) && (rule.limit as number) >= 0;
  }));

export interface Checklist {
  closed: boolean;
  /** Set via tjeklistens link eller ved at gemme regler. */
  rules: boolean;
  tab: boolean;
}

export const checklist = saved<Checklist>('komigang', { closed: false, rules: false, tab: false }, (v): v is Checklist =>
  typeof v === 'object' && v !== null && (['closed', 'rules', 'tab'] as const).every((k) => typeof (v as Checklist)[k] === 'boolean'));

export const tick = (change: Partial<Checklist>): void => checklist.write({ ...checklist.read(), ...change });

const keys = (v: unknown): v is string[] => Array.isArray(v) && v.every((k) => typeof k === 'string');
/** De nøgletal, overblikket kan vise; de fire første er udgangspunktet. */
export const KPI_KEYS = ['profit', 'margin', 'sales', 'expenses', 'mer', 'breakeven', 'cm1', 'cm2', 'cm3', 'aov', 'perorder'] as const;
export type KpiCard = (typeof KPI_KEYS)[number];
export const DEFAULT_KPIS: readonly KpiCard[] = KPI_KEYS.slice(0, 4);
export const kpiChoice = saved<string[]>('noegletal', [...DEFAULT_KPIS], keys);

/** Enkel (få tal og en forklaring) eller Avanceret (alle tal og eksport). Avanceret er udgangspunktet. */
export const levelChoice = saved<Level>('niveau', 'avanceret', (v): v is Level => (LEVELS as readonly unknown[]).includes(v));

/** De kolonner, brugeren har valgt pr. tabel. Tom liste = standardkolonnerne. */
export const columnChoice = { ordrer: saved<string[]>('vis-ordrer', [], keys), produkter: saved<string[]>('vis-produkter', [], keys) };
