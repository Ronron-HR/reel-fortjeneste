/** De store tal tæller op, første gang de vises efter indlæsning. Højst 400 ms og aldrig ved reduceret bevægelse. */
export const COUNT_MS = 400;

/** Tallet i starten af en tekst ("5.696,41", "−23,2 %") ved andelen `share` af vejen fra 0. */
export function partway(text: string, share: number): string {
  const found = /^(\D*?)(\d[\d.]*)(?:,(\d+))?(.*)$/s.exec(text);
  if (!found) return text;
  const [, before = '', whole = '', decimals = '', after = ''] = found;
  const scale = 10 ** decimals.length;
  const value = Math.round((Number(whole.replaceAll('.', '')) * scale + Number(decimals || 0)) * share);
  const integer = String(Math.floor(value / scale)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${before}${integer}${decimals ? `,${String(value % scale).padStart(decimals.length, '0')}` : ''}${after}`;
}

let done = false;

export function countUp(root: Element): void {
  if (done) return;
  const numbers = [...root.querySelectorAll('.kpi .value .amount, .compare-line .big .amount')]
    .map((element) => element.firstChild)
    .filter((node): node is Text => node instanceof Text)
    .map((node) => ({ node, text: node.data }));
  if (numbers.length === 0) return;
  done = true;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const started = performance.now();
  const step = (now: number) => {
    const share = Math.min(1, Math.max(0, (now - started) / COUNT_MS));
    for (const { node, text } of numbers) node.data = share === 1 ? text : partway(text, 1 - (1 - share) ** 3);
    if (share < 1) requestAnimationFrame(step);
  };
  step(started);
}
