import { mkdirSync, writeFileSync } from 'node:fs';
import { buildDemoFile } from '../demo/data/file.ts';

const target = new URL('../demo/public/data.json', import.meta.url);
mkdirSync(new URL('.', target), { recursive: true });
const data = buildDemoFile();
writeFileSync(target, JSON.stringify(data));
console.log(`Demodata: ${data.orders.length} ordrer i 2026, ${data.lastYear.orders.length} ordrer året før, ${data.checks.purchases.length} køb i loggen`);
