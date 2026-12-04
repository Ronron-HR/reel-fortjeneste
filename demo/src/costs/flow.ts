/**
 * Fælles for alle skrivehandlinger på Omkostninger: bekræftelse ved sletning, indlæsning/succes/fejl på ét sted og fortryd.
 * Skrivningen går gennem datakildens SettingsStore (asynkron), så samme skærm virker, når indstillingerne ligger på en konto.
 */
import { h } from '../dom.ts';
import { source } from '../source.ts';
import { confirmSaved } from '../app/saved.ts';
import type { DocKey, SettingsDocs, WriteResult } from '../settings.ts';

export interface ConfirmOptions {
  title: string;
  body: string;
  confirm: string;
  /** Sletning og andet, der ikke kan ses bagefter uden fortryd. */
  danger?: boolean;
}

/** En almindelig <dialog> med fokusfælde fra browseren. Escape og "Annuller" svarer false. */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'sheet cx-dialog', 'aria-labelledby': 'cx-dialog-title', 'data-test': 'confirm-dialog' });
    let answer = false;
    const close = (value: boolean) => { answer = value; dialog.close(); };
    dialog.append(
      h('h2', { id: 'cx-dialog-title' }, options.title),
      h('p', {}, options.body),
      h('div', { class: 'cx-actions' },
        h('button', { type: 'button', class: 'button', onclick: () => close(false) }, 'Annuller'),
        h('button', { type: 'button', class: `button ${options.danger ? 'danger' : 'primary'}`, 'data-test': 'confirm-yes', onclick: () => close(true) }, options.confirm)));
    dialog.addEventListener('close', () => { dialog.remove(); resolve(answer); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export interface Note { kind: 'ok' | 'fail' | 'pending'; text: string }

/** Det sidste, der skete, så beskeden overlever, at siden tegnes igen. Nulstilles, når en ny handling begynder. */
let note: Note | null = null;
export function setNote(next: Note | null): void {
  note = next;
  // Er linjen allerede på siden (en skrivning er undervejs), opdateres den uden at tegne siden forfra.
  const live = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('[data-test="write-status"]');
  if (!live) return;
  live.hidden = !next;
  live.className = `cx-status${next ? ` is-${next.kind}` : ''}`;
  live.setAttribute('role', next?.kind === 'fail' ? 'alert' : 'status');
  live.textContent = next?.text ?? '';
}

/** Én linje, der viser indlæsning, succes eller fejl for den seneste handling. Fejl læses op som alarm, resten som status. */
export function noteBar(): HTMLElement {
  return h('p', {
    class: `cx-status${note ? ` is-${note.kind}` : ''}`, role: note?.kind === 'fail' ? 'alert' : 'status', 'aria-live': 'polite', hidden: !note, 'data-test': 'write-status',
  }, note?.text ?? '');
}

export interface Saving<K extends DocKey> {
  key: K;
  value: SettingsDocs[K];
  /** Beskrivelse af, hvad der er gemt, til succesbeskeden og fortryd. */
  done: string;
  /** Tegn siden igen, når skrivningen er afsluttet (også ved fortryd). */
  redraw: () => void;
}

const where = () => (source().settings().where === 'browser' ? 'i denne browser' : 'på din konto');

/**
 * Gemmer et dokument med indlæsning, succes og fejl, og tilbyder fortryd, der sætter det forrige dokument tilbage.
 * Returnerer resultatet, så kalderen kan lukke sin redigering ved succes og lade den stå åben ved fejl.
 */
export async function save<K extends DocKey>(saving: Saving<K>): Promise<WriteResult> {
  const store = source().settings();
  const previous = structuredClone(store.get(saving.key));
  setNote({ kind: 'pending', text: 'Gemmer…' });
  const result = await store.put(saving.key, saving.value);
  if (!result.ok) {
    setNote({ kind: 'fail', text: result.message });
    saving.redraw();
    return result;
  }
  setNote({ kind: 'ok', text: `${saving.done} Gemt ${where()}.` });
  confirmSaved(`${saving.done} Gemt ${where()}`, {
    label: 'Fortryd',
    run: () => {
      void store.put(saving.key, previous).then((undone) => {
        setNote(undone.ok ? { kind: 'ok', text: 'Ændringen er fortrudt.' } : { kind: 'fail', text: undone.message });
        confirmSaved(undone.ok ? 'Ændringen er fortrudt' : undone.message);
        saving.redraw();
      });
    },
  });
  saving.redraw();
  return result;
}

/** Gendan udgangspunktet for et dokument, med fortryd. */
export async function resetDoc<K extends DocKey>(key: K, redraw: () => void, done: string): Promise<WriteResult> {
  const store = source().settings();
  const previous = structuredClone(store.get(key));
  const result = await store.reset(key);
  if (!result.ok) { setNote({ kind: 'fail', text: result.message }); redraw(); return result; }
  setNote({ kind: 'ok', text: done });
  confirmSaved(done, {
    label: 'Fortryd',
    run: () => { void store.put(key, previous).then((undone) => { setNote(undone.ok ? { kind: 'ok', text: 'Ændringen er fortrudt.' } : { kind: 'fail', text: undone.message }); redraw(); }); },
  });
  redraw();
  return result;
}
