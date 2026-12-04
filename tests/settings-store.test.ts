/** Butikkens indstillinger: udgangspunktet ændrer ingen tal, to butikker har hver deres, og en fejlet skrivning rulles tilbage. */
import { describe, expect, it } from 'vitest';
import { buildFullDataset } from '../demo/data/history.ts';
import { FULL_RANGE } from '../demo/data/periods.ts';
import { withRules } from '../demo/data/rules.ts';
import type { PaymentFeeRule } from '@reel/engine';
import { applyCostBook, emptyBook } from '@reel/screens';
import { applyModel } from '../demo/src/costModel.ts';
import { defaultsFor, localSettings, type Backend } from '../demo/src/settings.ts';
import { SHOPS } from '../demo/src/shops.ts';

const memory = (fail = false): Backend & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    read: (k) => data.get(k) ?? null,
    write: (k, t) => { if (fail) throw new Error('fuld lagring'); data.set(k, t); },
    remove: (k) => { data.delete(k); },
  };
};
const [first, second] = [SHOPS[0]!, SHOPS[1]!];

describe('udgangspunktet', () => {
  it('giver nøjagtig de samme ordrer som før regelsystemet (ingen tal flytter sig)', () => {
    const raw = buildFullDataset();
    const old = applyCostBook(withRules(raw), emptyBook());
    const d = defaultsFor(first.id);
    const now = applyModel(raw, { versions: d.ruleVersions, fees: d.feeRules, prices: d.costPrices }, emptyBook(), FULL_RANGE);
    expect(now.orders).toEqual(old.orders);
    expect(now.fixedCosts).toEqual(old.fixedCosts);
  });

  it('er markeret som skøn, så ingen tror, at grundlaget er bekræftet', () => {
    expect(defaultsFor(first.id).feeRules.every((r) => !r.basisConfirmed)).toBe(true);
  });
});

describe('to butikker', () => {
  it('har hver deres indstillinger, og en ændring i den ene ses ikke i den anden', async () => {
    const backend = memory();
    const a = localSettings(first, backend);
    const b = localSettings(second, backend);
    expect(a.get('feeRules').map((r) => r.method).sort()).toEqual(['Klarna', 'Kort', 'MobilePay']);
    expect(b.get('feeRules').map((r) => r.method)).toEqual(['Kort']);
    const rules = a.get('feeRules').filter((r) => r.method !== 'MobilePay');
    expect(await a.put('feeRules', rules)).toEqual({ ok: true });
    expect(a.get('feeRules')).toHaveLength(2);
    expect(b.get('feeRules')).toHaveLength(1);
    // Den første butiks nøgler er de gamle (uden forstavelse), den anden har sit eget navnerum.
    expect([...backend.data.keys()]).toEqual(['reel-fortjeneste:gebyrregler']);
    await b.put('dashboard', { ids: ['profit'], pinned: [], wide: [], hidden: ['mer'] });
    expect(backend.data.has('reel-fortjeneste:nordlys:kort')).toBe(true);
    expect(a.get('dashboard').ids).toEqual(defaultsFor(first.id).dashboard.ids);
  });

  it('en genindlæsning (ny adapter på samme lager) finder det gemte', async () => {
    const backend = memory();
    await localSettings(second, backend).put('costPrices', { kaffe: [{ from: '2026-06-01', ore: 4_000 }] });
    expect(localSettings(second, backend).get('costPrices')).toEqual({ kaffe: [{ from: '2026-06-01', ore: 4_000 }] });
    expect(localSettings(second, backend).isCustom('costPrices')).toBe(true);
    expect(localSettings(second, backend).isCustom('feeRules')).toBe(false);
  });
});

describe('skrivning', () => {
  it('afviser ugyldige værdier uden at ændre noget', async () => {
    const store = localSettings(first, memory());
    const before = store.get('feeRules');
    const invalid: PaymentFeeRule[] = JSON.parse('[{"id":"x"}]');
    const result = await store.put('feeRules', invalid);
    expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
    expect(store.get('feeRules')).toEqual(before);
  });

  it('ruller tilbage og melder fejl, når lageret svigter', async () => {
    const store = localSettings(first, memory(true));
    const seen: string[] = [];
    store.onRollback((key) => seen.push(key));
    const before = store.get('dashboard');
    const result = await store.put('dashboard', { ids: ['profit'], pinned: [], wide: [] });
    expect(result).toMatchObject({ ok: false, code: 'internal' });
    expect(store.get('dashboard')).toEqual(before);
    expect(seen).toEqual(['dashboard']);
  });

  it('gendan standard fjerner det gemte', async () => {
    const backend = memory();
    const store = localSettings(first, backend);
    await store.put('dashboard', { ids: ['profit'], pinned: [], wide: [] });
    await store.reset('dashboard');
    expect(store.get('dashboard')).toEqual(defaultsFor(first.id).dashboard);
    expect(store.isCustom('dashboard')).toBe(false);
  });

  it('ødelagt tekst i lageret giver udgangspunktet, ikke en fejl', () => {
    const backend = memory();
    backend.data.set('reel-fortjeneste:kort', '{ikke json');
    expect(localSettings(first, backend).get('dashboard')).toEqual(defaultsFor(first.id).dashboard);
  });
});
