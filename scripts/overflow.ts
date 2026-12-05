/** Finder de elementer, der gør siden bredere end skærmen. Brug: node scripts/overflow.ts <bredde> <hash>. */
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:4192/reel-fortjeneste/';
const [width = '320', route = ''] = process.argv.slice(2);
const hash = `#/${route}`;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: Number(width), height: 700 }, isMobile: true, hasTouch: true, locale: 'da-DK' });
await context.addInitScript(() => localStorage.setItem('reel-fortjeneste:exakt', '1'));
await context.addInitScript(() => localStorage.setItem('reel-fortjeneste:pilot', JSON.stringify({
  onboarding: 'faerdig', step: 6, skipped: [], meta: { status: 'connected', account: 'fjordlin-dkk' }, costs: { missing: [], entries: {} },
  expenses: { has: [], extras: { fixedMonthly: null, adsMonthly: null } },
  comparison: { mode: 'maaned', a: '', b: '', from: '', to: '', pickA: 'optakt-26', pickB: 'optakt-25', swap: false }, cash: { own: null, salesPercent: 100, extra: [] },
})));
const page = await context.newPage();
await page.goto(base + hash);
await page.locator('main h1').first().waitFor({ state: 'attached' });
await page.waitForTimeout(600);
const found = await page.evaluate(() => {
  const limit = document.documentElement.clientWidth;
  return [...document.querySelectorAll('body *')].filter((n) => n.getBoundingClientRect().right > limit + 0.5 && getComputedStyle(n).position !== 'fixed')
    .slice(0, 12).map((n) => `${n.tagName.toLowerCase()}.${n.className} right=${Math.round(n.getBoundingClientRect().right)}`);
});
console.log(`scrollWidth-clientWidth=${await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)}`, found);
await browser.close();
