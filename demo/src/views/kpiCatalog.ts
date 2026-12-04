/** Alle nøgletal ét sted: navn, forklaring, gruppe, periodens tal og dagstallene bag kurven. */
import { formatKr, formatTenths, type Ore, type PeriodReport } from '@reel/engine';
import { metrics } from '../advanced.ts';
import { kpis } from '../model.ts';
import { DEFAULT_KPIS, type KpiCard } from '../state.ts';
import { definition } from '../app/dictionary.ts';

export const GROUPS = ['Fortjeneste', 'Salg', 'Annoncer', 'Ordrer'] as const;

interface Definition {
  /** Almindeligt navn og evt. fagudtrykket, der vises småt. */
  label: string;
  term?: string;
  group: (typeof GROUPS)[number];
  /** Én linje. */
  about: string;
}

export const KPI_NAMES: Record<KpiCard, Definition> = {
  profit: { label: definition('profit').name, group: 'Fortjeneste', about: definition('profit').short },
  margin: { label: definition('margin').name, group: 'Fortjeneste', about: definition('margin').short },
  expenses: { label: definition('costs').name, group: 'Fortjeneste', about: definition('costs').short },
  cm1: { label: 'Efter varekøb', term: 'CM1', group: 'Fortjeneste', about: 'Tilbage, når varerne er betalt.' },
  cm2: { label: 'Efter fragt, gebyrer og pakning', term: 'CM2', group: 'Fortjeneste', about: 'Tilbage efter varer, fragt, gebyrer og pakning.' },
  cm3: { label: 'Efter annoncer', term: 'CM3', group: 'Fortjeneste', about: 'Tilbage efter annoncer, før faste udgifter.' },
  sales: { label: definition('sales').name, group: 'Salg', about: definition('sales').short },
  mer: { label: 'Salg pr. annoncekrone', term: 'MER', group: 'Annoncer', about: definition('mer').short },
  breakeven: { label: 'Grænse for annoncer', term: 'break-even', group: 'Annoncer', about: 'Så meget skal hver annoncekrone mindst sælge for.' },
  aov: { label: definition('aov').name, group: 'Ordrer', about: definition('aov').short },
  perorder: { label: 'Fortjeneste pr. ordre', group: 'Ordrer', about: 'Hvad en ordre i gennemsnit giver efter annoncer.' },
};

export const fullName = (key: KpiCard): string => {
  const { label, term } = KPI_NAMES[key];
  return term ? `${label} (${term})` : label;
};

export const PRESETS: { name: string; keys: readonly KpiCard[] }[] = [
  { name: 'Standard', keys: DEFAULT_KPIS },
  { name: 'Fokus på annoncer', keys: ['profit', 'mer', 'breakeven', 'cm3'] },
  { name: 'Fokus på ordrer', keys: ['profit', 'sales', 'aov', 'perorder'] },
];

/** Periodens tal: øre, hundrededele (salg pr. annoncekrone) eller tiendedele procent (margin). null = findes ikke. */
export function kpiValue(key: KpiCard, report: PeriodReport): number | null {
  if (key === 'profit' || key === 'margin' || key === 'sales' || key === 'expenses') return kpis(report)[key];
  const m = metrics(report);
  return {
    mer: m.ads.mer, breakeven: m.ads.breakEven, cm1: m.cm1, cm2: m.cm2, cm3: m.cm3,
    aov: m.orderValue, perorder: m.profitPerOrder,
  }[key];
}

export const isRatio = (key: KpiCard): boolean => key === 'mer' || key === 'breakeven';

export const ratioText = (hundredths: number | null): string =>
  (hundredths === null ? '–' : formatKr(hundredths).replace(' kr.', ''));

export const kpiText = (key: KpiCard, value: Ore | null): string =>
  value === null ? '–' : key === 'margin' ? formatTenths(value) : isRatio(key) ? ratioText(value) : formatKr(value);
