/**
 * Butikkens omkostningslag oven på ordrerne: først øvrige regler med gyldighed (fragt, emballage, pluk/pak, faste udgifter),
 * så betalingsgebyrregler, så kostpriser med gyldighedsdato oven på kostbogen. Faktiske værdier i ordrerne røres aldrig.
 * Motoren regner; her samles kun det, butikken har indstillet (se settings.ts).
 */
import { applyFeeRules, applyRuleVersions, type Dataset, type PaymentFeeRule, type Range, type RuleVersion } from '@reel/engine';
import { applyCostBook, type CostBook } from '@reel/screens';
import { factsOf } from '../data/rules.ts';
import { methodOf } from '../data/payments.ts';
import { source } from './source.ts';
import type { CostPrices } from './settings.ts';

export interface CostModel {
  versions: RuleVersion[];
  fees: PaymentFeeRule[];
  prices: CostPrices;
}

/** Det, den valgte butik har indstillet lige nu. */
export function currentModel(): CostModel {
  const settings = source().settings();
  return { versions: settings.get('ruleVersions'), fees: settings.get('feeRules'), prices: settings.get('costPrices') };
}

/** Kostbogen med de nye prisændringer lagt på. En ændring i prishistorikken vinder over de ældre felter for sine datoer. */
export function bookWith(book: CostBook, prices: CostPrices): CostBook {
  const entries = { ...book.entries };
  for (const [id, history] of Object.entries(prices)) entries[id] = { ...entries[id], history };
  return { ...book, entries };
}

export function applyModel(data: Dataset, model: CostModel, book: CostBook, range: Range): Dataset {
  const ruled = applyRuleVersions(data, model.versions, factsOf, range);
  const fees = applyFeeRules(ruled, model.fees, (order) => methodOf(order));
  return applyCostBook(fees, bookWith(book, model.prices));
}
