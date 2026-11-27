import { mkdirSync, writeFileSync } from 'node:fs';
import { buildFullDataset } from '../demo/data/history.ts';

const target = new URL('../demo/public/data.json', import.meta.url);
mkdirSync(new URL('.', target), { recursive: true });
const data = buildFullDataset();
writeFileSync(target, JSON.stringify(data));
console.log(`Demodata: ${data.orders.length} ordrer, ${data.adSpend.length} annonceposter`);
