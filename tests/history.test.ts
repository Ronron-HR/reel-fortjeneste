/** Historikken forlænges kun bagud. Alt fra 24. okt. og frem er bitvis uændret. */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, type Dataset } from '@reel/engine';
import { buildDemoDataset } from '../demo/data/generate.ts';
import { buildFullDataset, buildHistoryBatch } from '../demo/data/history.ts';
import { DATA_RANGE, FACIT_RANGE, HISTORY_RANGE, LAST_7_DAYS } from '../demo/data/periods.ts';

/**
 * SHA-256 af de udgivne data uden betalingsgebyr og returfragt. Taget før gebyrerne blev til skøn efter
 * metode, så den viser, at intet andet er ændret. Facitgebyrerne kontrolleres i facittesten.
 */
const PUBLISHED = 'bf4403c959ca50e1898777fc6a19d781d9e9068efdd265746281c663097d9ac8';
const sha = (data: Dataset) => createHash('sha256').update(JSON.stringify({
  ...data,
  orders: data.orders.map((o) => ({
    ...o,
    costs: { ...o.costs, paymentFee: undefined },
    refunds: o.refunds.map((r) => ({ ...r, returnShipping: undefined })),
  })),
})).digest('hex');
const since = (data: Dataset, from: string): Dataset => ({
  orders: data.orders.filter((o) => o.date >= from),
  adSpend: data.adSpend.filter((a) => a.date >= from),
  fixedCosts: data.fixedCosts.filter((f) => f.date >= from),
});

const current = buildDemoDataset();
const full = buildFullDataset();

describe('historik bagud', () => {
  it('data fra 24. okt. er bitvis de samme som de udgivne', () => {
    expect(sha(current)).toBe(PUBLISHED);
    expect(sha(since(full, DATA_RANGE.from))).toBe(PUBLISHED);
  });

  it('alle nye poster ligger før 24. okt. og dækker 30 dage', () => {
    const history = buildHistoryBatch();
    const dates = [...history.orders, ...history.adSpend, ...history.fixedCosts].map((p) => p.date);
    expect(dates.every((d) => d >= HISTORY_RANGE.from && d <= HISTORY_RANGE.to)).toBe(true);
    expect(new Set(history.orders.map((o) => o.date)).size).toBe(30);
    expect(history.orders.every((o) => o.number < 1001 && o.refunds.length === 0)).toBe(true);
    expect(new Set(full.orders.map((o) => o.number)).size).toBe(full.orders.length);
    expect(full.orders).toHaveLength(current.orders.length + history.orders.length);
  });

  it.each([
    ['30 dage', DATA_RANGE], ['7 dage', LAST_7_DAYS], ['facitperioden', FACIT_RANGE],
    ...Array.from({ length: 30 }, (_, i) => {
      const date = new Date(Date.parse(`${DATA_RANGE.from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
      return [date, { from: date, to: date }] as const;
    }),
  ] as const)('samme rapport med og uden historik: %s', (_name, range) => {
    expect(buildReport(computeDataset(full), range, full)).toEqual(buildReport(computeDataset(current), range, current));
  });

  it('er ens ved hver build', () => expect(buildFullDataset()).toEqual(full));
});
