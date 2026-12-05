/** "+1.234,00 kr. (+12,3 %)" med retning i ord, ikke kun farve. */
import { formatTenths } from '@reel/engine';
import { signedKr } from '@reel/screens';
import { h } from '../dom.ts';
import { change } from '../model.ts';

/** Et antal (fx ordrer) med fortegn: "+254", aldrig "2,54 kr.". */
export const signedCount = (n: number): string => `${n < 0 ? '−' : '+'}${Math.abs(n).toLocaleString('da-DK')}`;

/** `count`: forskellen er et antal og ikke et beløb i øre. */
export function delta(now: number, before: number, compact = false, count = false): HTMLElement {
  const diff = now - before;
  const pct = change(now, before);
  const word = compact ? '' : diff > 0 ? ' mere' : diff < 0 ? ' mindre' : '';
  return h('span', { class: diff > 0 ? 'gain' : diff < 0 ? 'loss' : '', 'data-direction': diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat' },
    diff === 0 ? 'Uændret' : `${count ? signedCount(diff) : signedKr(diff)}${word}`, pct !== null && diff !== 0 ? ` (${pct > 0 ? '+' : ''}${formatTenths(pct)})` : '');
}
