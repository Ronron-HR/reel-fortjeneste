/**
 * Om e-mailsystemet (Klaviyo) er forbundet i demoen. Forbundet er udgangspunktet (eksempeldata); "ikke forbundet" er en
 * selvstændig datatilstand, der kan vælges under Integrationer, så man kan se, hvordan skærmene opfører sig uden e-maildata.
 */
import { saved } from './state.ts';

const store = saved<boolean>('email-forbundet', true, (v): v is boolean => typeof v === 'boolean');

export const emailConnected = (): boolean => store.read();
export const setEmailConnected = (on: boolean): void => store.write(on);
