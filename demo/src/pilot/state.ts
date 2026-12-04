/**
 * Det, demoen husker om pilotoplevelsen: hvor langt opsætningen er, Meta-forbindelsen, kostpriser og
 * udgifter, likviditetens egne tal og den valgte sammenligning. Alt gemmes kun i denne browser og kan
 * nulstilles. Intet sendes nogen steder.
 */
import { MODE_IDS, emptyBook, type CostBook, type ExtraExpenses, type MetaStatus, type ModeId, type Payment } from '@reel/screens';
import { saved } from '../state.ts';
import { confirmSaved } from '../app/saved.ts';

export type OnboardingState = 'ny' | 'i-gang' | 'faerdig' | 'sprunget-over';

export interface Pilot {
  onboarding: OnboardingState;
  /** Det trin, opsætningen står på: 1 til 6. */
  step: number;
  /** Trin, der er gennemført eller sprunget over, så en tilbagevendende bruger kan fortsætte. */
  skipped: number[];
  meta: { status: MetaStatus; account: string | null };
  costs: CostBook;
  /** Hvilke udgifter butiksejeren har sagt, at butikken har. */
  /** `has`: udgifter butikken har. `none`: butiksejeren har sagt, at der ingen er. Hverken eller = ved ikke endnu. */
  expenses: { has: string[]; none?: string[]; extras: ExtraExpenses };
  comparison: { mode: ModeId; a: string; b: string; from: string; to: string; pickA: string; pickB: string; swap: boolean };
  cash: { own: number | null; salesPercent: number; extra: Payment[] };
  /** "Hvad har jeg råd til?": det, butiksejeren selv har sat. Ældre gemte tilstande har den ikke. */
  plan?: Partial<PlanChoice>;
}

export interface PlanChoice {
  /** Varekøb, der overvejes (øre). */
  inventory: number;
  /** Annoncebudget for perioden (øre); null = som forventet. */
  ads: number | null;
  /** Det mindste, der skal stå på kontoen (øre). */
  reserve: number;
  /** Medregn kun udbetalinger, der er på vej, eller også forventet salg. */
  incoming: 'paa-vej' | 'forventet';
  /** Forventet omsætning ekskl. moms pr. annoncekrone; null = seneste 30 dage. */
  salesPerKr: number | null;
  /** Dagen varekøbet betales (til laveste saldo); null = om en uge. */
  inventoryDate: string | null;
}

export const freshPilot = (): Pilot => ({
  onboarding: 'ny', step: 1, skipped: [],
  meta: { status: 'connected', account: 'fjordlin-dkk' },
  costs: emptyBook(),
  expenses: { has: [], extras: { fixedMonthly: null, adsMonthly: null } },
  comparison: { mode: 'maaned', a: '', b: '', from: '', to: '', pickA: 'optakt-26', pickB: 'optakt-25', swap: false },
  cash: { own: null, salesPercent: 100, extra: [] },
});

const num = (v: unknown) => v === null || Number.isSafeInteger(v);

const valid = (v: unknown): v is Pilot => {
  const p = v as Pilot;
  return typeof p === 'object' && p !== null
    && ['ny', 'i-gang', 'faerdig', 'sprunget-over'].includes(p.onboarding) && Number.isInteger(p.step) && p.step >= 1 && p.step <= 6
    && Array.isArray(p.skipped) && typeof p.meta?.status === 'string' && Array.isArray(p.costs?.missing)
    && typeof p.costs.entries === 'object' && p.costs.entries !== null && Array.isArray(p.expenses?.has)
    && num(p.expenses.extras?.fixedMonthly) && num(p.expenses.extras?.adsMonthly)
    && (MODE_IDS as readonly string[]).includes(p.comparison?.mode) && num(p.cash?.own) && Number.isSafeInteger(p.cash.salesPercent)
    && Array.isArray(p.cash.extra);
};

const store = saved<Pilot>('pilot', freshPilot(), valid);

/** Den gemte tilstand. Ændres den, skal siden tegnes igen. */
export const pilot = (): Pilot => store.read();

export function update(change: (draft: Pilot) => void): Pilot {
  const next = structuredClone(store.read());
  change(next);
  store.write(next);
  confirmSaved();
  return next;
}

export const resetPilot = (): void => store.write(freshPilot());

export const planChoice = (): PlanChoice => ({ inventory: 0, ads: null, reserve: 1_000_000, incoming: 'paa-vej', salesPerKr: null, inventoryDate: null, ...store.read().plan });

/** Nøglen, der skifter, når noget ændres, som påvirker tallene. Bruges til at huske beregninger. */
export const signature = (): string => {
  const p = store.read();
  return JSON.stringify([p.costs, p.expenses.extras]);
};
