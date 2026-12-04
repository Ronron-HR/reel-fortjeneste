/**
 * Butikkens indstillinger bag én typet grænseflade: gebyrregler, øvrige omkostningsregler med gyldighed, kostpriser med
 * gyldighedsdato og dashboardets nøgletal. Skærmene bruger kun `SettingsStore` (se source.ts). I dag er den eneste implementation
 * en lokal adapter, der gemmer pr. butik i denne browser. En HTTP-implementation tilsluttes uden at skærmene ændres:
 *
 *   feeRules    -> GET/POST/DELETE /api/v1/fee-rules        (felterne her svarer til FeeRuleDto)
 *   costPrices  -> GET/POST/DELETE /api/v1/costs            (ProductCostDto: product, fromDate, unitCostOre)
 *   dashboard   -> GET/PUT         /api/v1/settings          (kpiOrder, hiddenCards, ...)
 *   ruleVersions: ingen rute endnu (fragt, emballage, pluk/pak, faste udgifter); kræver en ny ressource i backend.
 *
 * Skrivning er asynkron, så skærmene altid viser indlæsning, succes og fejl; den lokale adapter svarer med det samme.
 * `get` viser den nye værdi med det samme (så siden kan tegnes igen uden at vente). Mislykkes skrivningen, rulles værdien tilbage,
 * `put` svarer med fejlen, og `onRollback` giver besked, så skærmen kan tegne det rigtige igen.
 */
import { noRules, type CostRules, type PaymentFeeRule, type RuleVersion } from '@reel/engine';
import type { PriceChange } from '@reel/screens';
import { DEMO_RULES } from '../data/rules.ts';
import { activeShop, keyPrefix, type ShopInfo } from './shops.ts';
import { readRules } from './state.ts';

/** Nøgletalskort på overblikket: rækkefølge, fastgjorte, brede og skjulte, samt grafens valg. */
export interface Layout {
  ids: string[];
  pinned: string[];
  wide: string[];
  /** Nøgletal, brugeren selv har skjult (de kan hentes frem igen i biblioteket). */
  hidden?: string[];
  chart?: string;
  grain?: 'dag' | 'uge' | 'maaned' | 'kvartal';
  kind?: 'line' | 'bar';
}

export const DEFAULT_LAYOUT: Layout = { ids: ['sales', 'profit', 'contribution', 'margin', 'ads', 'orders'], pinned: [], wide: [] };

/** Prishistorik pr. vare. Nøglen er varens id. */
export type CostPrices = Record<string, PriceChange[]>;

export interface SettingsDocs {
  feeRules: PaymentFeeRule[];
  ruleVersions: RuleVersion[];
  costPrices: CostPrices;
  dashboard: Layout;
}
export type DocKey = keyof SettingsDocs;

export type WriteError = 'validation_failed' | 'forbidden' | 'offline' | 'conflict' | 'rate_limited' | 'internal';
export type WriteResult = { ok: true } | { ok: false; code: WriteError; message: string };

export interface SettingsStore {
  readonly shop: ShopInfo;
  /** Hvor indstillingerne ligger. Skal vises, så ingen tror, at de er gemt hos os. */
  readonly where: 'browser' | 'konto';
  /** Den seneste gemte værdi (eller udgangspunktet). Synkron, så en tegning aldrig venter. */
  get<K extends DocKey>(key: K): SettingsDocs[K];
  /** Gemmer hele dokumentet. Ved fejl rulles værdien tilbage til den, der var gemt. */
  put<K extends DocKey>(key: K, value: SettingsDocs[K]): Promise<WriteResult>;
  /** Gendan butikkens udgangspunkt. */
  reset<K extends DocKey>(key: K): Promise<WriteResult>;
  /** Er dokumentet ændret af brugeren (ikke udgangspunktet)? */
  isCustom(key: DocKey): boolean;
  /** Kaldes, når en skrivning mislykkedes efter, at skærmen allerede har vist den nye værdi. */
  onRollback(listener: (key: DocKey, error: WriteResult) => void): void;
}

// ---------------------------------------------------------------------------------------------------------------
// Udgangspunkter pr. butik. Intet her er en rigtig butiks tal.

const FROM = '2025-01-01';

function feesFrom(rules: CostRules, prefix: string): PaymentFeeRule[] {
  return Object.entries(rules.fees).flatMap(([method, fee]) => fee ? [{
    id: `${prefix}-${method.toLowerCase()}`, method, basisPoints: fee.basisPoints, fixedOre: fee.fixedOre, extraOre: 0,
    includeVat: true, includeShipping: true, basisConfirmed: false, currency: 'DKK', validFrom: FROM, validTo: null,
  }] : []);
}

const withoutFees = ({ fees: _fees, ...rest }: CostRules): RuleVersion['rules'] => rest;

/**
 * Den første butik starter med demoens opdigtede satser (og tager en tidligere gemt, egen regel med, så intet går tabt).
 * Den anden butik er nyoprettet: kun kort, én fragtpris og ingen MobilePay-regel, så et ukendt gebyr også kan ses.
 */
export function defaultsFor(shopId: string): SettingsDocs {
  if (shopId === 'nordlys') {
    return {
      feeRules: [{ id: 'std-kort', method: 'Kort', basisPoints: 190, fixedOre: 180, extraOre: 0, includeVat: false, includeShipping: false, basisConfirmed: false, currency: 'DKK', validFrom: FROM, validTo: null }],
      ruleVersions: [{ validFrom: FROM, rules: { ...withoutFees(noRules()), packagingOre: 700, shipping: { GLS: { S: 4900, M: 5500 } } } }],
      costPrices: {},
      dashboard: { ids: ['profit', 'sales', 'mer'], pinned: [], wide: [] },
    };
  }
  const own = readRules() ?? DEMO_RULES;
  return { feeRules: feesFrom(own, 'std'), ruleVersions: [{ validFrom: FROM, rules: withoutFees(own) }], costPrices: {}, dashboard: structuredClone(DEFAULT_LAYOUT) };
}

// ---------------------------------------------------------------------------------------------------------------
// Kontrol af det, der læses fra lagring. Ingen typepåstande: alt er indsnævret fra unknown.

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isInt = (v: unknown): v is number => Number.isSafeInteger(v);
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function isFeeRule(v: unknown): v is PaymentFeeRule {
  return isRecord(v) && typeof v['id'] === 'string' && typeof v['method'] === 'string' && isInt(v['basisPoints']) && isInt(v['fixedOre']) && isInt(v['extraOre'])
    && typeof v['includeVat'] === 'boolean' && typeof v['includeShipping'] === 'boolean' && typeof v['basisConfirmed'] === 'boolean'
    && typeof v['currency'] === 'string' && isDay(v['validFrom']) && (v['validTo'] === null || isDay(v['validTo']));
}

const isRuleVersion = (v: unknown): v is RuleVersion => isRecord(v) && isDay(v['validFrom']) && isRecord(v['rules']) && isRecord(v['rules']['shipping']);
const isChange = (v: unknown): v is PriceChange => isRecord(v) && isDay(v['from']) && isInt(v['ore']) && v['ore'] > 0 && (v['estimate'] === undefined || typeof v['estimate'] === 'boolean');
const isCostPrices = (v: unknown): v is CostPrices => isRecord(v) && Object.values(v).every((list) => Array.isArray(list) && list.every(isChange));
const isLayout = (v: unknown): v is Layout => isRecord(v) && isStrings(v['ids']) && isStrings(v['pinned']) && isStrings(v['wide']) && (v['hidden'] === undefined || isStrings(v['hidden']));

const VALID: { [K in DocKey]: (v: unknown) => v is SettingsDocs[K] } = {
  feeRules: (v): v is PaymentFeeRule[] => Array.isArray(v) && v.every(isFeeRule),
  ruleVersions: (v): v is RuleVersion[] => Array.isArray(v) && v.length > 0 && v.every(isRuleVersion),
  costPrices: isCostPrices,
  dashboard: isLayout,
};

// ---------------------------------------------------------------------------------------------------------------
// Lokal adapter. `backend` kan udskiftes i test; i browseren er det localStorage.

export interface Backend {
  read(key: string): string | null;
  write(key: string, text: string): void;
  remove(key: string): void;
}

export const browserBackend: Backend = {
  read: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  write: (key, text) => { localStorage.setItem(key, text); },
  remove: (key) => { try { localStorage.removeItem(key); } catch { /* ingen lagring */ } },
};

/** Navnene på de gamle nøgler, så en allerede gemt dashboardtilstand følger med. */
const NAME: Record<DocKey, string> = { feeRules: 'gebyrregler', ruleVersions: 'regelversioner', costPrices: 'kostpriser', dashboard: 'kort' };

export function localSettings(shop: ShopInfo, backend: Backend = browserBackend, defaults: SettingsDocs = defaultsFor(shop.id)): SettingsStore {
  const keyOf = (key: DocKey) => `reel-fortjeneste:${keyPrefix(shop.id)}${NAME[key]}`;
  const cache = new Map<DocKey, unknown>();
  const listeners: ((key: DocKey, error: WriteResult) => void)[] = [];

  function load<K extends DocKey>(key: K): SettingsDocs[K] {
    const known = cache.get(key);
    if (known !== undefined && VALID[key](known)) return known;
    let value = structuredClone(defaults[key]);
    const text = backend.read(keyOf(key));
    if (text !== null) {
      try {
        const stored: unknown = JSON.parse(text);
        if (VALID[key](stored)) value = stored;
      } catch {
        // Ulæselig tekst: brug udgangspunktet i stedet for at vise noget forkert.
      }
    }
    cache.set(key, value);
    return value;
  }

  return {
    shop,
    where: 'browser',
    get: load,
    isCustom: (key) => backend.read(keyOf(key)) !== null,
    onRollback: (listener) => { listeners.push(listener); },
    async put(key, value) {
      if (!VALID[key](value)) return { ok: false, code: 'validation_failed', message: 'Indstillingen kunne ikke gemmes: værdierne er ugyldige.' };
      const previous = cache.get(key);
      cache.set(key, structuredClone(value));
      try {
        backend.write(keyOf(key), JSON.stringify(value));
      } catch {
        if (previous === undefined) cache.delete(key); else cache.set(key, previous);
        const error: WriteResult = { ok: false, code: 'internal', message: 'Kunne ikke gemme. Din ændring er ikke gemt.' };
        listeners.forEach((fn) => fn(key, error));
        return error;
      }
      return { ok: true };
    },
    async reset(key) {
      backend.remove(keyOf(key));
      cache.delete(key);
      return { ok: true };
    },
  };
}

const stores = new Map<string, SettingsStore>();

/** Lokal adapter for en butik (én pr. butik og side-indlæsning). */
export function settingsFor(shop: ShopInfo = activeShop()): SettingsStore {
  let store = stores.get(shop.id);
  if (!store) {
    store = localSettings(shop);
    stores.set(shop.id, store);
  }
  return store;
}
