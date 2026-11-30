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
