/** Fortryd for kostpriser: et lille lager af tidligere tilstande i denne session. Gemmes ikke ud over browserens egen kopi. */
import { pilot, update } from './state.ts';

type Entries = ReturnType<typeof pilot>['costs']['entries'];

const stack: Entries[] = [];
/** En besked om det sidste, der skete, så den kan vises efter, at siden er tegnet igen. */
let note = '';

export const pushUndo = (): void => {
  stack.push(structuredClone(pilot().costs.entries));
  if (stack.length > 20) stack.shift();
};
export const canUndo = (): boolean => stack.length > 0;
export const undo = (): void => {
  const previous = stack.pop();
  if (previous) update((p) => { p.costs.entries = previous; });
  note = previous ? 'Den sidste ændring er fortrudt.' : '';
};
export const clearUndo = (): void => { stack.length = 0; note = ''; };
export const setNote = (text: string): void => { note = text; };
export const takeNote = (): string => { const text = note; note = ''; return text; };
