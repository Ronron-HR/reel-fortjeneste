/**
 * Valgliste i appens stil, i stedet for et indbygget <select>: en knap (combobox) der åbner en liste (listbox).
 * Tastatur: Enter/mellemrum/pil ned åbner, pile og Home/End flytter, Enter vælger, Escape lukker og giver fokus tilbage,
 * Tab lukker, første bogstav hopper til næste valg. Valg, der ikke kan vælges, står med grunden (aria-disabled). Touch-mål
 * er mindst 44 px højt (se system.css). Selve navigationen er en ren funktion, så den kan testes.
 */
import { h } from '../dom.ts';
import { icon } from '../icons.ts';

export interface SelectOption {
  value: string;
  label: string;
  /** En kort linje under navnet. */
  hint?: string;
  /** Hvorfor valget ikke kan vælges (null/udeladt: kan vælges). */
  disabled?: string | null;
}

export type NavKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End';

/** Det næste valg, der kan vælges, i pilens retning (uden at gå rundt). -1, når intet valg kan vælges. */
export function nextEnabled(options: readonly SelectOption[], from: number, key: NavKey): number {
  const ok = (i: number) => i >= 0 && i < options.length && !options[i]!.disabled;
  if (key === 'Home') { const i = options.findIndex((_, k) => ok(k)); return i; }
  if (key === 'End') { for (let i = options.length - 1; i >= 0; i--) if (ok(i)) return i; return -1; }
  const step = key === 'ArrowDown' ? 1 : -1;
  for (let i = from + step; i >= 0 && i < options.length; i += step) if (ok(i)) return i;
  return ok(from) ? from : -1;
}

/** Første valg (efter det aktive), hvis navn begynder med bogstavet; -1 hvis intet. */
export function typeAhead(options: readonly SelectOption[], from: number, letter: string): number {
  const wanted = letter.toLocaleLowerCase('da-DK');
  for (let k = 1; k <= options.length; k++) {
    const i = (from + k) % options.length;
    if (!options[i]!.disabled && options[i]!.label.toLocaleLowerCase('da-DK').startsWith(wanted)) return i;
  }
  return -1;
}

let counter = 0;

/**
 * Siden tegnes forfra, når et valg ændres, så det element, der havde fokus, er væk. Giver fokus til det nye element med samme
 * markering, så tastaturbrugeren ikke mister sin plads. Prøver et par billeder, fordi tegningen kan komme lidt efter.
 */
export function refocus(selector: string, old: Element | null = null): void {
  let tries = 0;
  const tick = () => {
    const next = document.querySelector<HTMLElement>(selector);
    if (next && next !== old) next.focus();
    else if (tries++ < 30) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function select(config: { label: string; value: string; options: readonly SelectOption[]; onChange: (value: string) => void; className?: string; test?: string }): HTMLElement {
  const id = `sel-${++counter}`;
  const { options } = config;
  const chosen = Math.max(0, options.findIndex((o) => o.value === config.value));
  let active = chosen;
  const labelId = `${id}-label`;
  const trigger = h('button', {
    type: 'button', class: 'sel-trigger', id: `${id}-button`, role: 'combobox', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-controls': `${id}-list`,
    'aria-labelledby': `${labelId} ${id}-button`, ...(config.test ? { 'data-test': config.test } : {}),
  }, h('span', { class: 'sel-value' }, options[chosen]?.label ?? ''), icon('chevron'));
  const list = h('ul', { class: 'sel-list', id: `${id}-list`, role: 'listbox', 'aria-labelledby': labelId, hidden: true, tabindex: '-1' },
    options.map((o, i) => h('li', {
      id: `${id}-o${i}`, role: 'option', class: `sel-option${o.disabled ? ' disabled' : ''}`, 'data-value': o.value, 'aria-selected': String(i === chosen), 'aria-disabled': o.disabled ? 'true' : undefined,
      onclick: () => { if (!o.disabled) pick(i); },
    }, h('span', { class: 'sel-name' }, o.label), o.disabled ? h('small', {}, o.disabled) : o.hint ? h('small', {}, o.hint) : null)));
  const root = h('div', { class: `sel${config.className ? ` ${config.className}` : ''}` }, h('span', { id: labelId, class: 'hidden-text' }, config.label), trigger, list);

  const mark = () => {
    list.querySelectorAll('.sel-option').forEach((n, i) => n.classList.toggle('active', i === active));
    trigger.setAttribute('aria-activedescendant', `${id}-o${active}`);
    list.children[active]?.scrollIntoView({ block: 'nearest' });
  };
  function open(): void {
    active = chosen;
    list.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    mark();
    document.addEventListener('pointerdown', outside, true);
  }
  function close(refocus: boolean): void {
    list.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    document.removeEventListener('pointerdown', outside, true);
    if (refocus) trigger.focus();
  }
  function outside(event: Event): void {
    if (!root.contains(event.target as Node)) close(false);
  }
  function pick(i: number): void {
    close(true);
    if (options[i] && options[i]!.value !== config.value) {
      config.onChange(options[i]!.value);
      if (config.test) refocus(`[data-test="${config.test}"]`, trigger);
    }
  }
  trigger.addEventListener('click', () => (list.hidden ? open() : close(true)));
  trigger.addEventListener('keydown', (event) => {
    const key = event.key;
    const isOpen = !list.hidden;
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      event.preventDefault();
      if (!isOpen) { open(); return; }
      const next = nextEnabled(options, active, key);
      if (next >= 0) { active = next; mark(); }
    } else if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (!isOpen) open(); else if (!options[active]?.disabled) pick(active);
    } else if (key === 'Escape') {
      if (isOpen) { event.preventDefault(); event.stopPropagation(); close(true); }
    } else if (key === 'Tab') {
      if (isOpen) close(false);
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const found = typeAhead(options, active, key);
      if (found >= 0) { if (!isOpen) open(); active = found; mark(); }
    }
  });
  return root;
}
