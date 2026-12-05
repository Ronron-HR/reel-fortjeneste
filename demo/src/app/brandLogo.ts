/**
 * Platformslogoer fra de eksisterende SVG-filer i demo/public/brand/integrations (Simple Icons-samlingen i OviaMetrics
 * integrationsbibliotek). Har en platform ingen fil (fx Klaviyo, Shipmondo, MobilePay), tegnes der intet opfundet logo:
 * kun et neutralt mærke med forbogstavet, og navnet står ved siden af.
 */
import { h, s } from '../dom.ts';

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

/** OviaMetrics eget mærke til nøgletal, der er regnet af OviaMetric og ikke hentes fra én platform. */
export function oviaMark(size = 18): SVGElement {
  return s('svg', { class: 'brand-logo ovia-mark', viewBox: '0 0 34 26', width: String(size), height: String(Math.round(size * 26 / 34)), 'aria-hidden': 'true' },
    s('path', { d: 'M1 4.5H33', stroke: '#0e7a52', 'stroke-width': '3', 'stroke-linecap': 'round', fill: 'none' }),
    s('path', { d: 'M1 11H17A11 11 0 0 1 28 22V25M1 16H17A6 6 0 0 1 23 22V25M1 21H17A1 1 0 0 1 18 22V25', stroke: '#1f2a2e', 'stroke-width': '3', 'stroke-linecap': 'round', fill: 'none' }));
}

/** Kilden, når et nøgletal entydigt kommer fra én platform (Shopify-ordrer); ellers null. */
export const METRIC_SOURCE: Record<string, string> = { sales: 'Shopify', orders: 'Shopify', aov: 'Shopify', refunds: 'Shopify' };
