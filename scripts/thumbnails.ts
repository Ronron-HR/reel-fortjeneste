/**
 * Startsidens fire miniaturer, taget af demoen selv (kør "npm run build" og "npm run preview" først,
 * og "npm run build" igen bagefter). Gemmes i demo/public/thumbs.
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:4173/reel-fortjeneste/';
const out = fileURLToPath(new URL('../demo/public/thumbs/', import.meta.url));
const views: [name: string, hash: string, target: string][] = [
  ['overblik', '#/', 'main h1'],
  ['hvorfor-tab', '#/ordre/1056', 'main h1'],
  ['maanedsmaal', '#/', '.goal'],
  ['ugerapport', '#/rapporter', 'article.mail'],
];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [name, hash, target] of views) {
  const page = await browser.newPage({ viewport: { width: 760, height: 475 }, reducedMotion: 'reduce' });
  // Eksemplet med et mål; det står også under billedet.
  await page.addInitScript(() => {
    localStorage.setItem('reel-fortjeneste:maal', '800000');
    localStorage.setItem('reel-fortjeneste:komigang', JSON.stringify({ closed: true, rules: false, tab: false }));
  });
  await page.goto(base + hash);
  await page.locator(target).first().waitFor();
  await page.addStyleTag({ content: '.top, .menu-bottom { display: none !important; } body { padding-bottom: 0 !important; } main { padding-top: 16px; }' });
  await page.waitForTimeout(800);
  await page.locator(target).first().evaluate((element) => window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 16));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}${name}.jpg`, type: 'jpeg', quality: 82 });
  await page.close();
}
await browser.close();
console.log('Miniaturer ligger i demo/public/thumbs');
