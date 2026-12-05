/**
 * Anbefalinger som iagttagelser, ikke råd: for hver tre ting, der svarer på "Hvad skete der? Hvorfor betyder det noget? Hvad kan
 * jeg undersøge?". Alt regnes af de to perioders rapporter (derfor følger de periodevalget), og teksterne påstår aldrig en årsag:
 * de siger, hvad tallene viser, og hvor man kan kigge. Rene funktioner uden DOM.
 */
import type { Ore, PeriodReport } from '@reel/engine';
import { productMoves } from '@reel/screens';
import { bridgeVerdict, financeBridge, type BridgeKind } from './bridge.ts';
import { wholeKr } from './metrics.ts';

export interface Observation {
  id: string;
  /** Hvad skete der: tal fra de to perioder. */
  what: string;
  /** Hvorfor betyder det noget. */
  why: string;
  /** Hvad kan du undersøge. */
  check: string;
  href: string;
  action: string;
  /** Størrelsen på forskellen i øre; til at vælge de vigtigste. */
  weight: Ore;
}

const WHY: Record<BridgeKind, { why: string; check: string; href: string; action: string }> = {
  sales: { why: 'Vareforbrug, fragt og gebyrer følger ordrerne, så resultatet bevæger sig med omsætningen.', check: 'Se, hvilke kanaler og varer omsætningen kom fra.', href: '#/meta', action: 'Se kanalerne' },
  cogs: { why: 'Vareforbrug er kostprisen på det solgte. Ændres den, ændres avancen, selv hvis omsætningen er den samme.', check: 'Se, om kostpriserne eller varemixet er ændret.', href: '#/produkter', action: 'Se varerne' },
  shipping: { why: 'Fragt er en omkostning pr. ordre og kan flytte resultatet uden at salget ændres.', check: 'Se, om fragtreglerne eller ordrernes størrelse er ændret.', href: '#/omkostninger', action: 'Se fragtreglerne' },
  ads: { why: 'Annoncer trækkes fra resultatet, men mere forbrug betyder ikke automatisk mere salg.', check: 'Se forbrug og omsætning pr. kanal og kampagne.', href: '#/meta', action: 'Se annoncerne' },
  fees: { why: 'Betalingsgebyrer følger omsætningen, så de ændrer sig med salget og betalingsmåden.', check: 'Se, om gebyrsatserne eller betalingsmåderne er ændret.', href: '#/omkostninger', action: 'Se gebyrerne' },
  other: { why: 'Emballage, pluk/pak og faste udgifter er mindre poster, men faste udgifter rammer resultatet, selv når salget falder.', check: 'Se de registrerede faste udgifter og pakkeomkostninger.', href: '#/omkostninger', action: 'Se omkostningerne' },
  missing: { why: 'Salg uden kendt omkostning holdes ude af resultatet, så resultatet kan være for højt eller lavt, til prisen er skrevet.', check: 'Udfyld den manglende pris.', href: '#/omkostninger', action: 'Udfyld priser' },
};

const pct = (now: number, before: number): string => (before === 0 ? '' : ` (${now >= before ? '+' : '−'}${(Math.abs((now - before) / before) * 100).toLocaleString('da-DK', { maximumFractionDigits: 1 })} %)`);
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

export function observations(input: { now: PeriodReport; before: PeriodReport; names: readonly [string, string] }, limit = 3): Observation[] {
  const { now, before, names } = input;
  const out: Observation[] = [];
  const bridge = financeBridge(now, before);
  const change = bridge.after - bridge.before;

  if (now.totals.heldOut > 0) {
    out.push({
      id: 'missing', what: `${wholeKr(now.totals.heldOut)} salg i ${names[0]} er holdt ude af resultatet, fordi en omkostning mangler.`,
      ...WHY.missing, weight: now.totals.heldOut + Math.abs(change) + 1,
    });
  }

  if (change !== 0) {
    const driver = bridge.rows.filter((row) => row.kind !== 'missing' && Math.sign(row.effect) === Math.sign(change)).sort((x, y) => Math.abs(y.effect) - Math.abs(x.effect))[0];
    if (driver) {
      out.push({
        id: `driver-${driver.kind}`,
        what: `${bridgeVerdict(bridge, names[1], wholeKr)} Størst: ${lower(driver.label)} (${driver.effect > 0 ? '+' : '−'}${wholeKr(Math.abs(driver.effect))}).`,
        ...WHY[driver.kind], weight: Math.abs(change),
      });
    }
  }

  const [adsNow, adsBefore] = [now.adsTotal, before.adsTotal];
  if (adsNow > 0 && adsBefore > 0 && now.totals.net > 0 && before.totals.net > 0) {
    const [merNow, merBefore] = [now.totals.net / adsNow, before.totals.net / adsBefore];
    if (Math.abs(merNow - merBefore) / merBefore >= 0.05) {
      const fmt = (n: number): string => n.toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      out.push({
        id: 'mer', what: `Annoncer ${wholeKr(adsNow)}${pct(adsNow, adsBefore)} og omsætning ${wholeKr(now.totals.net)}${pct(now.totals.net, before.totals.net)}: omsætning pr. annoncekrone er ${fmt(merNow)} mod ${fmt(merBefore)}.`,
        why: 'Forholdet mellem omsætning og annoncer siger noget om hele butikken, ikke om hvilken annonce der gav salget.', check: 'Se forbrug og tilskrevet omsætning pr. kanal.', href: '#/meta', action: 'Se annoncerne',
        weight: Math.abs(adsNow - adsBefore),
      });
    }
  }

  const mover = productMoves(now, before).filter((m) => m.change !== 0).sort((x, y) => Math.abs(y.change) - Math.abs(x.change))[0];
  if (mover && Math.abs(mover.change) >= Math.max(1, Math.abs(change)) * 0.3) {
    out.push({
      id: `product-${mover.productId}`,
      what: `${mover.title}: ${wholeKr(mover.now)} i resultat efter annoncer mod ${wholeKr(mover.before)} (${mover.unitsNow} mod ${mover.unitsBefore} stk.).`,
      why: 'Varen flyttede resultatet mest. Færre solgte stk. kan opvejes af en vare, der er billigere at sælge.', check: 'Se varens salg, kostpris og returer.', href: `#/produkt/${mover.productId}`, action: `Se ${mover.title}`,
      weight: Math.abs(mover.change),
    });
  }

  const [refNow, refBefore] = [now.totals.refundGross, before.totals.refundGross];
  if (refBefore > 0 && refNow >= refBefore * 1.2 && refNow - refBefore >= 10_000) {
    out.push({
      id: 'refunds', what: `Refusioner ${wholeKr(refNow)}${pct(refNow, refBefore)} mod ${wholeKr(refBefore)}.`,
      why: 'Refusioner trækkes fra omsætningen den dag, de sker, og nyere ordrer kan stadig blive refunderet.', check: 'Se ordrerne med tab.', href: '#/tab', action: 'Se ordrer med tab',
      weight: refNow - refBefore,
    });
  }

  const [first, ...rest] = out;
  const ordered = first?.id === 'missing' ? [first, ...rest.sort((x, y) => y.weight - x.weight)] : out.sort((x, y) => y.weight - x.weight);
  return ordered.slice(0, limit);
}
