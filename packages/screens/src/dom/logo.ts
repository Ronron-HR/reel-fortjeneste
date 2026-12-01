/**
 * Pladsen til en integrations logo. Indtil de officielle logofiler findes, står der en tom plads med navnet.
 * Teksten ved pladsen siger "Integrerer med" om det, der virker, og "Planlagt integration" om resten.
 */
import { h } from './h.ts';

export type IntegrationState = 'integrates' | 'planned';
export const INTEGRATION_TEXT: Record<IntegrationState, string> = {
  integrates: 'Integrerer med', planned: 'Planlagt integration',
};

export const logoSlot = (name: string): HTMLElement => h('span', { class: 'logo-slot', 'data-logo': name }, name);

/** Der er ingen logofiler endnu: en stiplet firkant og navnet som tekst. Der tegnes aldrig et opdigtet logo. */
export const integrationLogo = (name: string): HTMLElement =>
  h('span', { class: 'om-logo', 'data-logo': name }, h('span', { class: 'om-logo-box', 'aria-hidden': 'true' }), h('span', {}, name));
