/**
 * Skærmbilleder af alle sider ved 1440, 390 og 320 px til visuel gennemgang (F1).
 * BASE_URL vælger server, OUT mappen; resten af argumenterne vælger sider (navn) eller størrelser (1440/390/320).
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:4192/reel-fortjeneste/';
const out = process.env.OUT ?? 'docs/design/bevis/efter-2026-12-05';

const pages: [name: string, hash: string][] = [
  ['overblik', '#/'],
  ['okonomi', '#/okonomi'],
  ['likviditet', '#/likviditet'],
  ['annoncer', '#/meta'],
  ['produkter', '#/produkter'],
  ['ordrer', '#/ordrer'],
  ['omkostninger', '#/omkostninger'],
  ['opsaetning', '#/start'],
  ['integrationer', '#/forbindelser'],
  ['indstillinger', '#/indstillinger'],
  ['rapporter', '#/okonomi?fane=rapporter'],
  ['udvikling', '#/okonomi?fane=udvikling'],
  ['produkt', '#/produkt/hoodie'],
  ['regnskab', '#/okonomi?fane=detaljer'],
];
const sizes: Record<string, { width: number; height: number }> = { '1440': { width: 1440, height: 900 }, '390': { width: 390, height: 844 }, '320': { width: 320, height: 640 } };

const args = process.argv.slice(2);
const wantSizes = args.filter((a) => a in sizes);
const wantPages = args.filter((a) => !(a in sizes));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const size of wantSizes.length ? wantSizes : Object.keys(sizes)) {
  const viewport = sizes[size];
  if (!viewport) continue;
  for (const [name, hash] of pages) {
    if (wantPages.length && !wantPages.includes(name)) continue;
    const context = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, locale: 'da-DK' });
    await context.addInitScript(() => localStorage.setItem('reel-fortjeneste:pilot', JSON.stringify({
      onboarding: 'faerdig', step: 6, skipped: [], meta: { status: 'connected', account: 'fjordlin-dkk' }, costs: { missing: [], entries: {} },
      expenses: { has: [], extras: { fixedMonthly: null, adsMonthly: null } },
      comparison: { mode: 'maaned', a: '', b: '', from: '', to: '', pickA: 'optakt-26', pickB: 'optakt-25', swap: false }, cash: { own: null, salesPercent: 100, extra: [] },
    })));
    const page = await context.newPage();
    await page.goto(base + hash);
    await page.locator('main h1').first().waitFor({ state: 'attached' });
    await page.waitForTimeout(700);
    await page.addStyleTag({ content: '.top { position: static !important; } .menu-bottom { position: static !important; }' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const clip = process.env['CLIP']?.split(',').map(Number);
    const box = clip && clip.length === 2 ? { clip: { x: 0, y: clip[0] ?? 0, width: viewport.width, height: clip[1] ?? 800 } } : {};
    await page.screenshot({ path: `${out}/${name}-${size}${box.clip ? '-clip' : ''}.png`, fullPage: true, animations: 'disabled', ...box });
    if (overflow > 0) console.log(`VANDRET OVERFLOW ${name} ${size}: ${overflow}px`);
    await context.close();
  }
}
await browser.close();
console.log(`Skærmbilleder i ${out}/`);
