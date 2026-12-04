/**
 * Kampagnetabellen på Annoncer: kolonner, sortering, filtre og afledt status. Rene funktioner, så de kan testes.
 * Der findes ingen sum af tilskrevet omsætning: Metas køb og værdi kan overlappe mellem kampagner og kanaler og må aldrig lægges sammen
 * med butikkens salg.
 */
import type { MetaCampaign } from './meta.ts';

export type ColumnId = 'spend' | 'value' | 'roas' | 'purchases' | 'cpa' | 'share' | 'spendChange' | 'roasBefore';
export type CampaignSortDir = 'asc' | 'desc';
/** Afledt af tallene i perioden; Meta leverer ikke en kampagnestatus i eksempeldata. */
export type CampaignStatus = 'spend' | 'nospend' | 'nopurchase';

export interface ColumnDef {
  id: ColumnId;
  label: string;
  /** Kort forklaring, der vises ved kolonnen. */
  hint: string;
  standard: boolean;
}

export const COLUMNS: readonly ColumnDef[] = [
  { id: 'spend', label: 'Forbrug', hint: 'Det kampagnen har brugt i perioden (ekskl. moms).', standard: true },
  { id: 'value', label: 'Tilskrevet omsætning', hint: 'Værdien af de køb, Meta tilskriver kampagnen (inkl. moms, før refusioner). Ikke butikkens salg.', standard: true },
  { id: 'roas', label: 'ROAS', hint: 'Tilskrevet omsætning pr. annoncekrone ifølge Meta (platformsattribution). Butikkens eget tal er MER.', standard: true },
  { id: 'purchases', label: 'Køb', hint: 'Antal køb, Meta tilskriver kampagnen.', standard: true },
  { id: 'cpa', label: 'CPA', hint: 'Forbrug pr. tilskrevet køb (cost per acquisition).', standard: true },
  { id: 'share', label: 'Andel af forbrug', hint: 'Kampagnens andel af Metas samlede forbrug i perioden.', standard: false },
  { id: 'spendChange', label: 'Forbrug mod sammenligning', hint: 'Forskel i forbrug mod sammenligningsperioden.', standard: false },
  { id: 'roasBefore', label: 'ROAS i sammenligning', hint: 'ROAS i sammenligningsperioden, til at se retningen.', standard: false },
];

export const STANDARD_COLUMNS: readonly ColumnId[] = COLUMNS.filter((c) => c.standard).map((c) => c.id);

export const isColumnId = (value: unknown): value is ColumnId => COLUMNS.some((c) => c.id === value);

export function statusOf(c: MetaCampaign): CampaignStatus {
  if (c.spend === 0) return 'nospend';
  return c.purchases === 0 ? 'nopurchase' : 'spend';
}

export const STATUS_TEXT: Record<CampaignStatus, string> = {
  spend: 'Forbrug og køb',
  nospend: 'Intet forbrug i perioden',
  nopurchase: 'Forbrug uden tilskrevne køb',
};

export interface CampaignRow { campaign: MetaCampaign; before: MetaCampaign | null }

/** Værdien en kolonne sorteres efter. null = ukendt (sorteres altid sidst, aldrig som 0). */
export function sortValue(row: CampaignRow, column: ColumnId, totalSpend: number): number | null {
  const { campaign: c, before } = row;
  switch (column) {
    case 'spend': return c.spend;
    case 'value': return c.value;
    case 'roas': return c.roas;
    case 'purchases': return c.purchases;
    case 'cpa': return c.costPerPurchase;
    case 'share': return totalSpend > 0 ? Math.round((c.spend * 1000) / totalSpend) : null;
    case 'spendChange': return before ? c.spend - before.spend : null;
    case 'roasBefore': return before?.roas ?? null;
  }
}

export function sortCampaigns(rows: readonly CampaignRow[], column: ColumnId, dir: CampaignSortDir, totalSpend: number): CampaignRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, column, totalSpend);
    const y = sortValue(b, column, totalSpend);
    if (x === null && y === null) return a.campaign.name.localeCompare(b.campaign.name, 'da');
    if (x === null) return 1;
    if (y === null) return -1;
    return x === y ? a.campaign.name.localeCompare(b.campaign.name, 'da') : (x - y) * sign;
  });
}

export interface CampaignFilter { query: string; status: CampaignStatus | 'all'; campaign: string }

export function filterCampaigns(rows: readonly CampaignRow[], filter: CampaignFilter): CampaignRow[] {
  const q = filter.query.trim().toLocaleLowerCase('da-DK');
  return rows.filter((r) => (filter.campaign === 'all' || r.campaign.id === filter.campaign)
    && (filter.status === 'all' || statusOf(r.campaign) === filter.status)
    && (q === '' || r.campaign.name.toLocaleLowerCase('da-DK').includes(q)));
}

/** Gemte kolonnevalg kan være gamle eller ødelagte: kun kendte kolonner beholdes, i tabellens rækkefølge; tomt valg giver standard. */
export function cleanColumns(value: unknown): ColumnId[] {
  const wanted = Array.isArray(value) ? value.filter(isColumnId) : [];
  const out = COLUMNS.map((c) => c.id).filter((id) => wanted.includes(id));
  return out.length ? out : [...STANDARD_COLUMNS];
}
