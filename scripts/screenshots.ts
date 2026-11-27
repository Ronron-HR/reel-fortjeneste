/** Skærmbilleder af alle visninger på desktop og 390 px. BASE_URL vælger lokal eller udgivet side. */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import type { Dataset } from '@reel/engine';

const base = process.env.BASE_URL ?? 'http://localhost:4173/reel-fortjeneste/';
const data = JSON.parse(readFileSync(new URL('../demo/public/data.json', import.meta.url), 'utf8')) as Dataset;
const refunded = data.orders.find((o) => o.refunds.length > 0)!.number;
const unknown = data.orders.find((o) => o.lines.some((l) => l.unitCost.ore === null))!.number;

const views: [name: string, hash: string, scenario?: string][] = [
  ['overblik', '#/'],
  ['overblik-facit', '#/?periode=facit'],
  ['overblik-egen', '#/?periode=egen&fra=2026-11-20&til=2026-11-02'],
  ['overblik-tom', '#/?periode=egen&fra=2025-01-01&til=2025-01-02'],
  ['ordrer', '#/ordrer?periode=facit'],
  ['ordrer-30', '#/ordrer'],
  ['ordrer-ingen-match', '#/ordrer?q=9999'],
  ['ordre-1041', '#/ordre/1041?periode=facit'],
  ['ordre-simuleret', '#/ordre/1042?periode=facit', '{"ordre-1042":5900}'],
  ['overblik-simuleret', '#/?periode=facit', '{"ordre-1042":5900}'],
  ['ordre-refusion', `#/ordre/${refunded}`],
  ['ordre-uden-kostpris', `#/ordre/${unknown}`],
  ['produkter', '#/produkter'],
  ['produkt-hoodie', '#/produkt/hoodie?periode=facit'],
];

const only = process.argv.slice(2);
mkdirSync('screenshots', { recursive: true });
const browser = await chromium.launch();
for (const [size, viewport] of [['desktop', { width: 1440, height: 900 }], ['390', { width: 390, height: 844 }]] as const) {
  for (const [name, hash, scenario] of views) {
    if (only.length && !only.includes(name)) continue;
    const page = await browser.newPage({ viewport, isMobile: size === '390', hasTouch: size === '390' });
    if (scenario) await page.addInitScript((s) => localStorage.setItem('reel-fortjeneste:fragtscenarie', s), scenario);
    await page.goto(base + hash);
    await page.locator('main h1').first().waitFor();
    // Den klæbende top ville ellers ligge midt i et helsidesbillede.
    await page.addStyleTag({ content: '.top { position: static; }' });
    await page.screenshot({ path: `screenshots/${name}-${size}.png`, fullPage: true, animations: 'disabled' });
    await page.close();
  }
}
await browser.close();
console.log('Skærmbilleder ligger i screenshots/');
