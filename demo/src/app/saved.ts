/**
 * Kort bekræftelse nederst på skærmen, når en ændring er gemt (kun i denne browser). Uden knap fanger den ingen klik;
 * med en knap (fx "Fortryd") kan den trykkes på, indtil den forsvinder.
 */
let box: HTMLElement | null = null;
let timer = 0;

export interface SavedAction { label: string; run: () => void }

export function confirmSaved(text = 'Gemt i denne browser', action?: SavedAction): void {
  if (typeof document === 'undefined') return;
  if (!box || !box.isConnected) {
    box = document.createElement('div');
    box.className = 'toast saved';
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('data-test', 'saved');
    document.body.append(box);
  }
  const line = document.createElement('p');
  line.textContent = action ? `${text} · ` : text;
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link';
    button.textContent = action.label;
    button.addEventListener('click', () => { action.run(); box?.replaceChildren(); box?.classList.remove('with-action'); });
    line.append(button);
  }
  box.classList.toggle('with-action', !!action);
  box.replaceChildren(line);
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { box?.replaceChildren(); box?.classList.remove('with-action'); }, action ? 6000 : 2200);
}
