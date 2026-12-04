/** Eksportfiler og forklaringer: linjerne skal summere præcist til det tal, de forklarer. */
import { describe, expect, it } from 'vitest';
import { buildReport, computeDataset, type Range } from '@reel/engine';
import { buildFullDataset } from '../demo/data/history.ts';
import { DATA_RANGE, FACIT_RANGE, FULL_RANGE, LAST_7_DAYS } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';
import { ordersCsv, productsCsv, statementCsv } from '../demo/src/advanced.ts';
import { lossGroups } from '../demo/src/analysis.ts';
import { explainKpi, explainLosses, explainOrder, explainProduct, type Explanation } from '../demo/src/explain.ts';
import { kpis } from '../demo/src/model.ts';

const data = withRules(buildFullDataset());
const computed = computeDataset(data);
const report = (range: Range) => buildReport(computed, range, data);
const RANGES: Range[] = [DATA_RANGE, FACIT_RANGE, LAST_7_DAYS, FULL_RANGE,
  { from: '2026-11-18', to: '2026-11-18' }, { from: '2026-11-19', to: '2026-11-19' }, { from: '2026-11-15', to: '2026-11-15' }];
const sum = (values: number[]) => values.reduce((a, v) => a + v, 0);

/** "1234,56" til øre; tomt felt er 0. */
const ore = (value: string) => Math.round(Number(value.replace(',', '.') || 0) * 100);
/** Rækker med felter efter overskrift. Demoens data har hverken semikolon eller linjeskift i felterne. */
function parse(file: string): Record<string, string>[] {
  const [head, ...rows] = file.trim().split(/\r?\n/).map((line) => line.split(';').map((f) => f.replace(/^"|"$/g, '')));
  return rows.map((row) => Object.fromEntries(head!.map((name, i) => [name, row[i]!])));
}
const minus = (row: Record<string, string>, columns: string[]) => ore(row['salg uden moms']!) - sum(columns.map((c) => ore(row[c]!)));
const adds = (found: Explanation) => {
  const rows = found.rows.filter((r) => r.ore !== undefined);
  expect(sum(rows.slice(0, -1).map((r) => r.ore!)), found.title).toBe(rows.at(-1)!.ore);
};

describe('eksport', () => {
  it('ordrer: salg uden moms − alle poster = fortjeneste, og filen summerer til regnestykket', () => {
    for (const range of RANGES) {
      const found = report(range);
      const rows = parse(ordersCsv(found.orders));
      for (const row of rows) {
        expect(minus(row, ['kostpris', 'fragt', 'gebyr', 'emballage', 'pluk/pak', 'annoncer', 'ikke regnet med']), row['ordre'])
          .toBe(ore(row['fortjeneste']!));
        expect(ore(row['kunden betalte']!) - ore(row['moms']!), row['ordre']).toBe(ore(row['salg uden moms']!));
      }
      expect(sum(rows.map((r) => ore(r['fortjeneste']!))) - found.adsUnallocated).toBe(found.result);
    }
  });

  it('produkter: salg uden moms − alle poster = fortjeneste efter returer', () => {
    for (const range of RANGES) {
      const found = report(range);
      const rows = parse(productsCsv(found));
      for (const row of rows) {
        expect(minus(row, ['kostpris', 'fragt, gebyr og pakning', 'annoncer', 'ikke regnet med']), row['produkt'])
          .toBe(ore(row['fortjeneste efter returer']!));
      }
      expect(sum(rows.map((r) => ore(r['fortjeneste efter returer']!))) - found.adsUnallocated).toBe(found.result);
    }
  });

  it('regnestykket: betaling til salg, og salg til resultat før skat', () => {
    for (const range of RANGES) {
      const amounts = parse(statementCsv(report(range))).map((r) => ore(r['beløb']!));
      expect(sum(amounts.slice(0, 3))).toBe(amounts[3]);
      expect(sum(amounts.slice(3, -1))).toBe(amounts.at(-1));
      expect(amounts.at(-1)).toBe(kpis(report(range)).profit);
    }
  });
});

describe('forklar tallet', () => {
  it('perioder, produkter og tabsgrupper', () => {
    for (const range of RANGES) {
      const found = report(range);
      for (const key of ['profit', 'sales', 'expenses'] as const) adds(explainKpi(key, found));
      for (const product of found.products) adds(explainProduct(product));
      adds(explainLosses(found));
      for (const group of lossGroups(found).groups) adds(explainLosses(found, group));
    }
  });

  it('hver ordre', () => computed.orders.forEach((order) => adds(explainOrder(order))));
});
