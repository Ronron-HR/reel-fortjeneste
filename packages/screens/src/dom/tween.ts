/** Bevægelse uden rammeværk. Tal skrives direkte i deres tekstfelt, så intet andet tegnes om. */
export const DURATION = 560;

export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const easeOut = (p: number): number => 1 - (1 - p) ** 3;

/**
 * Kalder `step` med andelen 0..1, højst én gang pr. billede. Uret er reserve, så en fane i baggrunden ikke
 * hænger midt i en bevægelse. Returnerer en funktion, der stopper bevægelsen.
 */
export function animate(duration: number, step: (share: number) => void): () => void {
  if (duration <= 0 || reducedMotion()) {
    step(1);
    return () => {};
  }
  const started = performance.now();
  let frame = 0;
  let timer = 0;
  const stop = () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  const tick = () => {
    stop();
    const share = Math.min(1, (performance.now() - started) / duration);
    step(share);
    if (share >= 1) return;
    frame = requestAnimationFrame(tick);
    timer = window.setTimeout(tick, 32);
  };
  frame = requestAnimationFrame(tick);
  timer = window.setTimeout(tick, 32);
  return stop;
}

const shown = new WeakMap<Element, { value: number | null; stop: () => void }>();

/**
 * Tæller et tal fra det viste til det nye. null (ingen data) skrives straks med `format(null)` og tælles
 * aldrig fra eller til 0.
 */
export function tweenText(element: Element, value: number | null, format: (value: number | null) => string): void {
  const before = shown.get(element);
  before?.stop();
  const state = { value: before ? before.value : value, stop: () => {} };
  shown.set(element, state);
  const from = state.value;
  if (from === null || value === null || from === value) {
    state.value = value;
    element.textContent = format(value);
    return;
  }
  state.stop = animate(DURATION, (share) => {
    state.value = share >= 1 ? value : Math.round(from + (value - from) * easeOut(share));
    element.textContent = format(state.value);
  });
}
