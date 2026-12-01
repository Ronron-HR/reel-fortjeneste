import { defineConfig, type Plugin } from 'vite';

/** Stilarket skrives ind i siden, så første visning ikke venter på en ekstra hentning. */
const inlineStyles: Plugin = {
  name: 'inline-styles',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      for (const [file, asset] of Object.entries(bundle ?? {})) {
        if (asset.type !== 'asset' || !file.endsWith('.css')) continue;
        const tag = new RegExp(`<link rel="stylesheet"[^>]*${file.replace('.', '\.')}"[^>]*>`);
        if (!tag.test(html)) continue;
        // En funktion, så "$" i stilarket ikke tolkes.
        html = html.replace(tag, () => `<style>${String(asset.source)}</style>`);
        delete bundle![file];
      }
      return html;
    },
  },
};

export default defineConfig({
  // GitHub Pages udgiver under /<reponavn>/. Ruterne er hash-baserede.
  base: '/reel-fortjeneste/',
  plugins: [inlineStyles],
});
