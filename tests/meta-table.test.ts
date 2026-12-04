import { describe, expect, it } from 'vitest';
import { COLUMNS, STANDARD_COLUMNS, cleanColumns, filterCampaigns, sortCampaigns, statusOf, type CampaignRow, type MetaCampaign } from '@reel/screens';

const camp = (id: string, name: string, spend: number, purchases: number, value: number): MetaCampaign => ({
  id, name, spend, purchases, value, roas: spend ? Math.round((value * 100) / spend) : null, costPerPurchase: purchases ? Math.round(spend / purchases) : null,
});
const rows: CampaignRow[] = [
  { campaign: camp('a', 'Sommer', 100_00, 4, 400_00), before: camp('a', 'Sommer', 80_00, 2, 200_00) },
  { campaign: camp('b', 'Genkøb', 50_00, 0, 0), before: null },
  { campaign: camp('c', 'Pause', 0, 0, 0), before: null },
  { campaign: camp('d', 'Nyhed', 200_00, 10, 1000_00), before: null },
];

describe('kampagnetabel', () => {
  it('standardkolonnerne er Forbrug, Tilskrevet omsætning, ROAS, Køb og CPA', () => {
    expect(STANDARD_COLUMNS.map((id) => COLUMNS.find((c) => c.id === id)?.label)).toEqual(['Forbrug', 'Tilskrevet omsætning', 'ROAS', 'Køb', 'CPA']);
  });
  it('sorterer begge veje, og ukendt står altid sidst (aldrig som 0)', () => {
    expect(sortCampaigns(rows, 'spend', 'desc', 350_00).map((r) => r.campaign.id)).toEqual(['d', 'a', 'b', 'c']);
    expect(sortCampaigns(rows, 'spend', 'asc', 350_00).map((r) => r.campaign.id)).toEqual(['c', 'b', 'a', 'd']);
    // ROAS og CPA er ukendt uden forbrug/køb: de lægges bagest uanset retning.
    expect(sortCampaigns(rows, 'cpa', 'asc', 350_00).map((r) => r.campaign.id).slice(0, 2)).toEqual(['d', 'a']);
    expect(sortCampaigns(rows, 'cpa', 'desc', 350_00).map((r) => r.campaign.id).slice(0, 2)).toEqual(['a', 'd']);
    expect(sortCampaigns(rows, 'roas', 'desc', 350_00).at(-1)?.campaign.id).toBe('c');
  });
  it('filtrerer på søgning, kampagne og afledt status', () => {
    expect(filterCampaigns(rows, { query: 'ny', status: 'all', campaign: 'all' }).map((r) => r.campaign.id)).toEqual(['d']);
    expect(filterCampaigns(rows, { query: '', status: 'nospend', campaign: 'all' }).map((r) => r.campaign.id)).toEqual(['c']);
    expect(filterCampaigns(rows, { query: '', status: 'nopurchase', campaign: 'all' }).map((r) => r.campaign.id)).toEqual(['b']);
    expect(filterCampaigns(rows, { query: '', status: 'all', campaign: 'a' }).map((r) => r.campaign.id)).toEqual(['a']);
    expect(statusOf(rows[0]!.campaign)).toBe('spend');
  });
  it('gemte kolonnevalg renses: ukendte fjernes, rækkefølgen er tabellens, tomt giver standard', () => {
    expect(cleanColumns(['roas', 'spend', 'findes-ikke'])).toEqual(['spend', 'roas']);
    expect(cleanColumns([])).toEqual([...STANDARD_COLUMNS]);
    expect(cleanColumns('ødelagt')).toEqual([...STANDARD_COLUMNS]);
  });
});
