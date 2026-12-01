/**
 * Forsiden (OviaMetric, arbejdsnavn), sektion 01-11 efter handoff'et. Udkast til godkendelse. Alle tal
 * regnes af motoren ud fra demoens datafil; der er ingen faste beløb i koden.
 */
import '../om/tokens.css';
import '@reel/screens/screens.css';
import './front.css';
import { h } from '@reel/screens/dom';
import type { DemoFile } from '../../data/file.ts';
import { nextTask } from '../task.ts';
import { compare } from './compare.ts';
import { hero } from './hero.ts';
import { createModel } from './model.ts';
import { navigation } from './nav.ts';
import { bridge, channels, price, products, statement, trust } from './sections.ts';
import { sources } from './sources.ts';
import { $ } from './ui.ts';

const menu = navigation();

async function load(): Promise<void> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data.json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const file = (await response.json()) as DemoFile;
    await nextTask();
    const model = createModel(file);
    // Én sektion ad gangen, så siden kan reagere imellem dem.
    for (const section of [hero, sources, compare, bridge, channels, products, statement, trust, price]) {
      section(model);
      await nextTask();
    }
    menu.fill(model);
    document.documentElement.dataset['ready'] = 'true';
    // Et direkte link til et afsnit rammer først rigtigt, når indholdet står der.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (error) {
    console.warn(error);
    $('#hero-line-text').textContent = 'Demodata kunne ikke hentes.';
    $('#hero-range').replaceChildren(h('button', { type: 'button', class: 'button', onclick: () => location.reload() }, 'Prøv igen'));
  }
}

void load();
