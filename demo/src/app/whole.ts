/**
 * Hele kroner i oversigter. Oversigter (kort, lister, tabeller, sætninger) viser beløb fra 100 kr. og op i hele kroner;
 * øre står i detaljevisninger (ordrens regnestykke, Regnskab i detaljer, Omkostninger, Indstillinger, regnestykker og
 * forklaringspaneler) og som tooltip ("Præcist: 6.016,41 kr."). Det er kun visning: tallene under rundes aldrig.
 * Under 100 kr. beholdes øre, fordi det oftest er stykpriser og satser.
 *
 * `reel-fortjeneste:exakt` = "1" slår afrundingen fra (bruges af browsertests, der kontrollerer summer i øre).
 */
const AMOUNT = /(−|-)?(\d{1,3}(?:\.\d{3})+|\d+),(\d\d) kr\./g;
const SKIP = 'input, textarea, select, option, script, style, dialog, [role="dialog"], .sheet, [data-exact], .ac-tip, .ac-read, table.statement, .sum-list, .timeline';

/** Rund beløb fra 100 kr. og op til hele kroner i en tekst. Rent tekstarbejde, så det kan testes. */
export function roundLarge(text: string): string {
  return text.replace(AMOUNT, (full, sign: string | undefined, whole: string, dec: string) => {
    const ore = Number(whole.replace(/\./g, '')) * 100 + Number(dec);
    if (ore < 10_000) return full;
    const kr = Math.round(ore / 100);
    return `${sign ? '−' : ''}${kr.toLocaleString('da-DK')} kr.`;
  });
}

export const exactMode = (): boolean => {
  try { return localStorage.getItem('reel-fortjeneste:exakt') === '1'; } catch { return false; }
};

function wrapText(node: Text): void {
  const text = node.data;
  if (!text.includes(' kr.') || !text.includes(',')) return;
  let last = 0;
  let changed = false;
  const parts: (string | HTMLElement)[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const rounded = roundLarge(m[0]);
    if (rounded === m[0]) continue;
    changed = true;
    parts.push(text.slice(last, m.index));
    const span = document.createElement('span');
    span.className = 'whole';
    span.dataset['exact'] = m[0];
    span.title = `Præcist: ${m[0]}`;
    span.textContent = rounded;
    parts.push(span);
    last = (m.index ?? 0) + m[0].length;
  }
  if (!changed) return;
  parts.push(text.slice(last));
  node.replaceWith(...parts);
}

/** Skærmlæserens navn skal indeholde den synlige tekst: har knappen fået afrundet tal, gør dens aria-label det også. */
function roundLabels(root: Element): void {
  for (const el of [root, ...root.querySelectorAll('[aria-label]')]) {
    const label = el.getAttribute('aria-label');
    if (!label || !label.includes(' kr.') || el.closest(SKIP) || el.closest('[data-exact-scope]')) continue;
    const rounded = roundLarge(label);
    if (rounded !== label) el.setAttribute('aria-label', rounded);
  }
}

/** Gennemgå en gren og afrund beløbene i tekstknuderne. */
export function roundBranch(root: Node): void {
  if (exactMode()) return;
  const host = root instanceof Element ? root : root.parentElement;
  if (host?.closest(SKIP) || host?.closest('[data-exact-scope]')) return;
  if (root.nodeType === Node.TEXT_NODE) { wrapText(root as Text); return; }
  if (root instanceof Element) roundLabels(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(SKIP) || n.parentElement?.closest('[data-exact-scope]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  nodes.forEach(wrapText);
}

let observer: MutationObserver | null = null;

/** Afrund hele visningen nu og alt, der tegnes senere (sortering, åbning af kort, diagramaflæsning m.m.). */
export function keepRounded(view: HTMLElement): void {
  roundBranch(view);
  if (observer) return;
  observer = new MutationObserver((records) => {
    observer!.disconnect();
    for (const r of records) {
      if (r.type === 'characterData') roundBranch(r.target);
      r.addedNodes.forEach((n) => { if (n.nodeType === Node.ELEMENT_NODE || n.nodeType === Node.TEXT_NODE) roundBranch(n); });
    }
    observer!.observe(view, { childList: true, subtree: true, characterData: true });
  });
  observer.observe(view, { childList: true, subtree: true, characterData: true });
}
