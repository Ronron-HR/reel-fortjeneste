import db from "../db.server";

/** Alt, appen har gemt om butikken. En ny tabel med feltet shop skal med her; webhook-testen tjekker det. */
export const deleteShopData = (shop: string) => db.$transaction([
  db.session.deleteMany({ where: { shop } }),
  db.shippingCost.deleteMany({ where: { shop } }),
  db.adSpend.deleteMany({ where: { shop } }),
  db.costSnapshot.deleteMany({ where: { shop } }),
  db.productCost.deleteMany({ where: { shop } }),
  db.shop.deleteMany({ where: { shop } }),
  db.costRuleSet.deleteMany({ where: { shop } }),
]);
