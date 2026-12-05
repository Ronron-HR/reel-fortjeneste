/**
 * Attributionstabellen (omsætning og ROAS pr. kanal): rækkerne summerer til Shopify, platformens tilskrivning summeres aldrig,
 * ROAS er "ikke relevant" uden forbrug og aldrig 0, ikke-forbundne kanaler har ingen tal, og datakilden er den eneste vej ind.
 */
import { buildReport, computeDataset, emptyDataset, mergeImport, type Dataset, type Range } from '@reel/engine';
import { type PeriodOrder } from '@reel/engine';
import { attributionTable, contributionOf, metaPeriod, periodProfit, sortRows, statementOf, type AttributionRow } from '@reel/screens';
import { describe, expect, it } from 'vitest';
import { buildDemoFile } from '../demo/data/file.ts';
import { DEMO_RULES, withRules } from '../demo/data/rules.ts';
import { buildEarlierHistory, TIMELINE } from '../demo/data/timeline.ts';
import { deltaPct } from '../demo/src/app/attributionCard.ts';
import { source, syntheticSource } from '../demo/src/source.ts';

const file = buildDemoFile();
const data: Dataset = withRules(mergeImport(mergeImport(mergeImport(emptyDataset(), buildEarlierHistory()), file.lastYear), mergeImport(emptyDataset(), file)), DEMO_RULES, TIMELINE);
const computed = computeDataset(data);
const report = (range: Range) => buildReport(computed, range, data);
const attribution = source().attribution(data.orders);
const channels = (metaConnected: boolean, emailConnected = true) => source().channels({ metaConnected, emailConnected });
const table = (range: Range, metaConnected = true, emailConnected = true) => attributionTable(report(range), data.adSpend, attribution, channels(metaConnected, emailConnected));

const RANGES: Range[] = [
  { from: '2026-10-24', to: '2026-11-22' }, { from: '2025-04-01', to: '2025-06-30' }, { from: '2025-01-01', to: '2025-12-31' }, { from: '2026-11-22', to: '2026-11-22' },
];

describe('datakilden', () => {
  it('er eksempeldata, og kanalerne står i rækkefølgen Meta, Google, e-mail', () => {
    expect(source()).toBe(syntheticSource);
    expect(source().synthetic).toBe(true);
    expect(source().label).toBe('Eksempeldata');
    expect(channels(true).map((c) => c.key)).toEqual(['Meta', 'Google', 'Klaviyo']);
    expect(channels(false)[0]!.connected).toBe(false);
  });
});

describe('kanalbidrag (finansielt bidrag pr. kanal)', () => {
  it('kanalernes bidrag summerer til butikkens dækningsbidrag, når alle omkostninger er kendt: hver ordre og hver annoncekrone tælles én gang', () => {
    const range: Range = { from: '2026-01-01', to: '2026-03-31' };
    const r = report(range);
    const t = table(range);
    if (t.total.contribution === null) throw new Error('perioden skal have kendte omkostninger');
    expect(t.rows.map((row) => row.contribution).every((c) => c !== null)).toBe(true);
    expect(t.rows.reduce((a, row) => a + (row.contribution ?? 0), 0)).toBe(t.total.contribution);
    expect(t.total.contribution).toBe(periodProfit(r) + r.fixed);
    // Resultat før skat = bidraget minus faste udgifter, så faste udgifter fordeles ikke på kanaler.
    expect(periodProfit(r)).toBe(t.total.contribution - r.fixed);
  });

  it('totalen er opstillingens dækningsbidrag også når annoncekroner ikke kan lægges på en ordre (de seneste 30 dage: 203 kr. ufordelt)', () => {
    const range: Range = { from: '2026-10-24', to: '2026-11-22' };
    const r = report(range);
    const t = table(range);
    const unallocatedAds = r.adsTotal - r.totals.ads;
    expect(unallocatedAds).toBeGreaterThan(0);
    // Motorens ordrefordelte "after" er højere med præcis de ufordelte annoncekroner; totalen skal være lig Resultat før skat + faste udgifter.
    expect(r.totals.after - unallocatedAds).toBe(periodProfit(r) + r.fixed);
    expect(t.total.contribution).toBe(periodProfit(r) + r.fixed);
    expect(statementOf(r, data).result + r.fixed).toBe(t.total.contribution);
    expect(t.total.spend).toBe(r.adsTotal);
  });

  it('er ikke tilskrevet omsætning minus annonceforbrug: Meta-bidraget bruger ordrernes egne omkostninger', () => {
    const range: Range = { from: '2026-01-01', to: '2026-03-31' };
    const meta = table(range).rows.find((x) => x.key === 'Meta')!;
    const naive = (meta.claimed ?? 0) - (meta.spend ?? 0);
    expect(meta.contribution).not.toBeNull();
    expect(meta.contribution).not.toBe(naive);
    expect(meta.contribution).not.toBe((meta.shopify ?? 0) - (meta.spend ?? 0));
  });

  it('er ukendt, ikke 0, når en omkostning mangler på en ordre, og for en kanal, der ikke er forbundet', () => {
    const range: Range = { from: '2026-01-01', to: '2026-03-31' };
    const order = report(range).orders.find((o) => o.hasSale);
    if (!order) throw new Error('perioden skal have en ordre');
    const missing: PeriodOrder = { ...order, totals: { ...order.totals, heldOut: 100 } };
    expect(contributionOf([order], 0)).not.toBeNull();
    expect(contributionOf([missing], 0)).toBeNull();
    expect(table(range, false).rows.find((x) => x.key === 'Meta')!.contribution).toBeNull();
  });
});

describe('attributionstabellen', () => {
  it('rækkernes Shopify-omsætning og ordrer summerer til Shopify i alt, i alle perioder', () => {
    for (const range of RANGES) {
      const t = table(range);
      const r = report(range);
      expect(t.total.shopify, `${range.from}`).toBe(r.totals.net);
      expect(t.rows.reduce((a, row) => a + (row.shopify ?? 0), 0)).toBe(r.totals.net);
      expect(t.rows.reduce((a, row) => a + (row.orders ?? 0), 0)).toBe(t.total.orders);
      expect(t.total.spend).toBe(r.adsTotal);
    }
  });

  it('platformens tilskrevne omsætning summeres aldrig: totalrækken har ingen', () => {
    const t = table(RANGES[0]!);
    expect(t.total.claimed).toBeNull();
    expect(t.total.note).toMatch(/summeres ikke/);
    expect(t.rows.find((r) => r.key === 'Meta')!.claimed).toBeGreaterThan(0);
  });

  it('Meta-rækken er den samme som Meta-siden: forbrug, tilskrevet værdi og ROAS', () => {
    for (const range of RANGES.slice(0, 3)) {
      const r = report(range);
      const meta = metaPeriod(r, data.adSpend, data.orders, attribution);
      const row = table(range).rows.find((x) => x.key === 'Meta')!;
      expect(row.spend).toBe(meta.spend);
      expect(row.claimed).toBe(meta.value);
      expect(row.roas).toBe(meta.roas);
      expect(row.children.reduce((a, c) => a + (c.spend ?? 0), 0)).toBe(meta.spend);
    }
  });

  it('kampagnerne under en kanal summerer til kanalens forbrug og ordrer', () => {
    const t = table(RANGES[2]!);
    for (const row of t.rows.filter((r) => r.children.length > 0)) {
      expect(row.children.reduce((a, c) => a + (c.spend ?? 0), 0), row.key).toBe(row.spend ?? 0);
      expect(row.children.reduce((a, c) => a + (c.orders ?? 0), 0), row.key).toBe(row.orders);
    }
  });

  it('annonce -> annoncesæt -> kampagne -> kanal summerer i øre og ordrer, i alle perioder', () => {
    for (const range of RANGES) {
      const t = table(range);
      for (const channel of t.rows.filter((r) => r.kind === 'paid')) {
        for (const campaign of channel.children) {
          expect(campaign.children.length, campaign.key).toBeGreaterThan(0);
          const sets = campaign.children;
          for (const field of ['spend', 'shopify', 'orders', 'claimed'] as const) {
            expect(sets.reduce((a, x) => a + (x[field] ?? 0), 0), `${campaign.key}.${field} ${range.from}`).toBe(campaign[field] ?? 0);
          }
          for (const set of sets) {
            expect(set.level).toBe('adset');
            for (const field of ['spend', 'shopify', 'orders', 'claimed'] as const) {
              expect(set.children.reduce((a, x) => a + (x[field] ?? 0), 0), `${set.key}.${field} ${range.from}`).toBe(set[field] ?? 0);
            }
            for (const ad of set.children) expect(ad.level).toBe('ad');
          }
        }
        for (const field of ['spend', 'shopify', 'orders', 'claimed'] as const) {
          expect(channel.children.reduce((a, x) => a + (x[field] ?? 0), 0), `${channel.key}.${field} ${range.from}`).toBe(channel[field] ?? 0);
        }
      }
    }
  });

  it('e-mail har omsætning og ordrer (eksempeldata) men aldrig ROAS, CPA eller forbrug; ikke forbundet giver ingen tal', () => {
    const range = RANGES[2]!;
    const email = table(range).rows.find((r) => r.key === 'Klaviyo')!;
    expect(email.status).toBe('data');
    expect(email.kind).toBe('owned');
    expect(email.shopify).toBeGreaterThan(0);
    expect(email.orders).toBeGreaterThan(0);
    expect(email.claimed).toBeGreaterThan(0);
    expect(email.spend).toBeNull();
    expect(email.roas).toBeNull();
    expect(email.roasNote).toBe('ikke-relevant');
    expect(email.cpa).toBeNull();
    expect(email.children.length).toBeGreaterThan(0);
    for (const c of email.children) { expect(c.roas, c.key).toBeNull(); expect(c.spend, c.key).toBeNull(); }
    expect(email.children.reduce((a, c) => a + (c.shopify ?? 0), 0)).toBe(email.shopify);
    // Selv med registreret annonceforbrug i datasættet får e-mail ikke ROAS: ROAS kræver forbrug på kanalen.
    const withSpend = attributionTable(report(range), [...data.adSpend, { channel: 'Klaviyo', date: '2026-11-01', ore: 100_00, source: 'Demodata' }], attribution, channels(true));
    expect(withSpend.rows.find((r) => r.key === 'Klaviyo')!.roas).toBeNull();
    const off = table(range, true, false).rows.find((r) => r.key === 'Klaviyo')!;
    expect(off.status).toBe('not-connected');
    expect(off.shopify).toBeNull();
  });

  it('rækkerne summerer stadig til Shopify, når e-mail har egne ordrer: e-mail tages ud af "Ikke tilskrevet"', () => {
    const t = table(RANGES[2]!);
    const off = table(RANGES[2]!, true, false);
    expect(off.rows.find((r) => r.key === 'rest')!.shopify).toBe((t.rows.find((r) => r.key === 'rest')!.shopify ?? 0) + (t.rows.find((r) => r.key === 'Klaviyo')!.shopify ?? 0));
  });

  it('ROAS er ikke relevant uden annoncekanal og ukendt (aldrig 0) uden forbrug', () => {
    const t = table(RANGES[0]!);
    const rest = t.rows.find((r) => r.key === 'rest')!;
    expect(rest.roas).toBeNull();
    expect(rest.roasNote).toBe('ikke-relevant');
    expect(rest.spend).toBeNull();
    expect(rest.shopify).toBeGreaterThan(0);
    // En periode helt uden annonceforbrug: ROAS er null med en grund, ikke 0.
    const none = attributionTable(report(RANGES[0]!), [], attribution, channels(true));
    for (const row of none.rows.filter((r) => r.kind === 'paid')) {
      expect(row.roas, row.key).toBeNull();
      expect(row.roasNote, row.key).toBe('intet-forbrug');
      expect(row.cpa, row.key).toBeNull();
    }
  });

  it('en ikke-forbundet kanal har ingen tal og en grund, aldrig 0', () => {
    const t = table(RANGES[0]!, false, false);
    for (const key of ['Meta', 'Klaviyo']) {
      const row = t.rows.find((r) => r.key === key)!;
      expect(row.status).toBe('not-connected');
      for (const f of ['spend', 'claimed', 'shopify', 'orders', 'roas', 'cpa'] as const) expect(row[f], `${key}.${f}`).toBeNull();
      expect(row.note).toBeTruthy();
    }
    // Ordrerne forsvinder ikke fra Shopify, fordi en kanal ikke er forbundet: Shopify i alt er uændret.
    expect(t.total.shopify).toBe(report(RANGES[0]!).totals.net);
  });

  it('CPA er forbrug pr. ordre og kun for betalte kanaler', () => {
    const meta = table(RANGES[0]!).rows.find((r) => r.key === 'Meta')!;
    expect(meta.cpa).toBe(Math.round(meta.spend! / meta.orders!));
    expect(table(RANGES[0]!).rows.find((r) => r.key === 'rest')!.cpa).toBeNull();
  });

  it('sortering: tal efter størrelse, ukendt nederst uanset retning, ikke-forbundne og "ikke tilskrevet" sidst', () => {
    const rows = table(RANGES[0]!, true, false).rows;
    for (const dir of ['asc', 'desc'] as const) {
      const sorted = sortRows(rows, 'roas', dir);
      expect(sorted.at(-1)!.status).toBe('not-connected');
      const known = sorted.filter((r) => r.status === 'data').map((r) => r.roas as number);
      expect([...known].sort((a, b) => (dir === 'asc' ? a - b : b - a))).toEqual(known);
    }
    const byLabel = sortRows(rows, 'label', 'asc').filter((r: AttributionRow) => r.status === 'data').map((r) => r.label);
    expect(byLabel).toEqual([...byLabel].sort((a, b) => a.localeCompare(b, 'da-DK')));
  });

  it('ændring mod sammenligning: procent, og ukendt eller 0 før er ingen ændring', () => {
    expect(deltaPct(120, 100)).toBe(20);
    expect(deltaPct(80, 100)).toBe(-20);
    expect(deltaPct(100, 100)).toBe(0);
    expect(deltaPct(1003, 1000)).toBeCloseTo(0.3, 5); // aldrig "uændret" for en reel ændring
    expect(deltaPct(100, 0)).toBeNull();
    expect(deltaPct(null, 100)).toBeNull();
    expect(deltaPct(100, null)).toBeNull();
  });
});
