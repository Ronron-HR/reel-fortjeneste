/**
 * Platformslogoer fra de eksisterende SVG-filer i demo/public/brand/integrations (Simple Icons-samlingen i OviaMetrics
 * integrationsbibliotek). Har en platform ingen fil (fx Klaviyo, Shipmondo, MobilePay), tegnes der intet opfundet logo:
 * kun et neutralt mærke med forbogstavet, og navnet står ved siden af.
 */
import { h } from '../dom.ts';

const FILES: Record<string, string> = {
  shopify: 'shopify', meta: 'meta', facebook: 'meta', google: 'googleads', 'google ads': 'googleads', googleads: 'googleads', tiktok: 'tiktok', klarna: 'klarna',
  stripe: 'stripe', paypal: 'paypal', dhl: 'dhl', dpd: 'dpd', ups: 'ups', 'google analytics': 'googleanalytics', mailchimp: 'mailchimp', brevo: 'brevo',
  pinterest: 'pinterest', snapchat: 'snapchat', instagram: 'instagram',
};

/** Filens navn for en platform, eller null, når vi ikke har en logofil. */
export const logoFile = (name: string): string | null => {
  const key = name.toLowerCase().replace(/\s*\(.*\)$/, '').trim();
  return FILES[key] ?? FILES[key.split(' ')[0] ?? ''] ?? null;
};

export function brandLogo(name: string, size = 20): HTMLElement {
  const file = logoFile(name);
  const box = `${size}px`;
  if (file) {
    return h('img', { class: 'brand-logo', src: `${import.meta.env.BASE_URL}brand/integrations/${file}.svg`, alt: '', width: String(size), height: String(size), style: `width:${box};height:${box}`, loading: 'lazy' });
  }
  return h('span', { class: 'brand-logo brand-letter', 'aria-hidden': 'true', style: `width:${box};height:${box};font-size:${Math.round(size * 0.55)}px` }, (name.trim()[0] ?? '?').toUpperCase());
}
