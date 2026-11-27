/** Butikkens omkostningsregler. Gemmes som siden Indstillingers felter. */
import { noRules, rulesFromValues, rulesToValues, type CostRules } from "@reel/engine";
import db from "../db.server";

export async function rulesFor(shop: string): Promise<CostRules> {
  const saved = await db.costRuleSet.findUnique({ where: { shop } });
  const parsed = saved && rulesFromValues(JSON.parse(saved.values) as Record<string, string>);
  // Ingen opdigtede standardsatser i en rigtig butik: uden egne regler er beløbet "Mangler".
  return parsed && parsed.ok ? parsed.rules : noRules();
}

export async function saveRules(shop: string, rules: CostRules) {
  const values = JSON.stringify(rulesToValues(rules));
  await db.costRuleSet.upsert({ where: { shop }, create: { shop, values }, update: { values } });
}
