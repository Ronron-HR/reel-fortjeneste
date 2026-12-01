/**
 * Meta-forbindelsen i demoen. Intet forbindes: kontoerne er opdigtede, og hver konto svarer på sin egen måde,
 * så alle tilstande kan prøves: ikke forbundet, forbinder, henter, forbundet i demoen, manglende tilladelse
 * og fejlet synkronisering, med vej tilbage.
 */
import { type MetaStatus } from '@reel/screens';
import { META_ACCOUNTS } from '../../data/pilot.ts';
import { h } from '../dom.ts';
import { tag } from '../ui.ts';
import { pilot, update } from './state.ts';

export const STATUS_TEXT: Record<MetaStatus, string> = {
  'not-connected': 'Ikke forbundet', connecting: 'Forbinder', importing: 'Henter historik', connected: 'Forbundet i demoen',
  'no-permission': 'Mangler tilladelse', 'sync-failed': 'Synkroniseringen fejlede',
};
const KIND: Record<MetaStatus, string> = {
  'not-connected': 'tag-planned', connecting: 'tag-sim', importing: 'tag-sim', connected: 'tag-active', 'no-permission': 'tag-missing', 'sync-failed': 'tag-missing',
};
export const statusTag = (status: MetaStatus) => tag(STATUS_TEXT[status], KIND[status]);

/** Lidt ventetid, så "forbinder" og "henter" kan ses. Kan forkortes i tests. */
const WAIT = [600, 900] as const;

/** Forbinder en opdigtet konto og går gennem tilstandene. Ingen forespørgsler forlader browseren. */
export function connectDemo(accountId: string, redraw: () => void): void {
  const account = META_ACCOUNTS.find((a) => a.id === accountId);
  if (!account) return;
  update((p) => { p.meta = { status: 'connecting', account: account.id }; });
  redraw();
  setTimeout(() => {
    if (pilot().meta.account !== account.id) return;
    update((p) => { p.meta.status = 'importing'; });
    redraw();
    setTimeout(() => {
      if (pilot().meta.account !== account.id) return;
      update((p) => { p.meta.status = account.outcome === 'ok' ? 'connected' : account.outcome; });
      redraw();
    }, WAIT[1]);
  }, WAIT[0]);
}

export const disconnect = (redraw: () => void): void => { update((p) => { p.meta = { status: 'not-connected', account: null }; }); redraw(); };

/** Kontovalg og tilstand med de handlinger, der hører til hver tilstand. */
export function metaConnect(redraw: () => void): HTMLElement {
  const { status, account } = pilot().meta;
  const chosen = META_ACCOUNTS.find((a) => a.id === account);
  const busy = status === 'connecting' || status === 'importing';
  let selected = chosen?.id ?? META_ACCOUNTS[0]!.id;
  const list = h('fieldset', { class: 'pc-accounts', disabled: busy },
    h('legend', {}, 'Vælg annoncekonto (opdigtede konti)'),
    META_ACCOUNTS.map((a) => h('label', {}, h('input', { type: 'radio', name: 'meta-konto', value: a.id, checked: a.id === selected, onchange: () => { selected = a.id; } }),
      h('span', {}, h('strong', {}, a.name), h('small', {}, a.detail)))));
  const message = status === 'connected' ? h('p', {}, `${chosen?.name ?? 'Kontoen'} er forbundet i demoen. Der er ikke forbundet noget rigtigt.`)
    : status === 'no-permission' ? h('p', { class: 'state error', role: 'alert' }, 'Kontoen kan ikke læses. Du skal have mindst læseadgang til annoncekontoen i Meta. Vælg en anden konto, eller giv adgang igen (demoen låser den op).')
      : status === 'sync-failed' ? h('p', { class: 'state error', role: 'alert' }, 'Meta svarede ikke, og historikken blev ikke hentet. Ingen af dine tal er ændret. Prøv igen om lidt (demoen lykkes ved andet forsøg).')
        : busy ? h('p', { role: 'status' }, status === 'connecting' ? 'Forbinder til den opdigtede konto…' : 'Henter 90 dages opdigtet annoncehistorik…')
          : h('p', { class: 'muted' }, 'Meta er ikke forbundet. Uden Meta kender appen ikke annonceudgiften, og fortjenesten bliver for høj, hvis du ikke taster den ind.');
  return h('div', { class: 'pc-meta-connect', 'data-test': 'meta-connect', 'data-status': status },
    h('p', { class: 'pc-status' }, h('span', {}, 'Meta Ads'), statusTag(status)),
    message,
    list,
    h('p', { class: 'pc-actions' },
      status === 'connected' ? h('button', { type: 'button', class: 'button', onclick: () => disconnect(redraw) }, 'Afbryd i demoen')
        : status === 'no-permission' ? [
          h('button', { type: 'button', class: 'button primary', onclick: () => { update((p) => { p.meta.status = 'connected'; }); redraw(); } }, 'Giv adgang igen'),
          h('button', { type: 'button', class: 'button', onclick: () => disconnect(redraw) }, 'Vælg en anden konto')]
          : status === 'sync-failed' ? [
            h('button', { type: 'button', class: 'button primary', onclick: () => { update((p) => { p.meta.status = 'connected'; }); redraw(); } }, 'Prøv igen'),
            h('button', { type: 'button', class: 'button', onclick: () => disconnect(redraw) }, 'Vælg en anden konto')]
            : h('button', { type: 'button', class: 'button primary', disabled: busy, onclick: () => connectDemo(selected, redraw) }, busy ? 'Vent…' : 'Forbind i demoen')));
}
