/** Kort bekræftelse, når en ændring er gemt (kun i denne browser). Rører ikke ved sidens indhold og fanger ingen klik. */
let box: HTMLElement | null = null;
let timer = 0;

export function confirmSaved(text = 'Gemt i denne browser'): void {
  if (typeof document === 'undefined') return;
  if (!box || !box.isConnected) {
    box = document.createElement('div');
    box.className = 'toast saved';
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('data-test', 'saved');
    document.body.append(box);
  }
  const line = document.createElement('p');
  line.textContent = text;
  box.replaceChildren(line);
  window.clearTimeout(timer);
  timer = window.setTimeout(() => box?.replaceChildren(), 2200);
}
