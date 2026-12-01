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
        const tag = new RegExp(`<link rel="stylesheet"[^>]*${file.replaceAll('.', '\.')}"[^>]*>`);
        if (!tag.test(html)) continue;
        // En funktion, så "$" i stilarket ikke tolkes. Filen bliver liggende: forsiden kan dele den.
        html = html.replace(tag, () => `<style>${String(asset.source)}</style>`);
      }
      return html;
    },
  },
};

/**
 * Hovedskriptet hentes, så snart siden har vist sin første tekst, så den ikke står blank imens. Visningen
 * meldes af browseren selv; uret bruges kun som reserve, hvis der intet vises (fx en fane i baggrunden).
 */
const startAfterPaint: Plugin = {
  name: 'start-after-paint',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      const tag = /<script type="module" crossorigin src="([^"]+)"><\/script>/;
      const found = tag.exec(html);
      if (!found) return html;
      const start = `<script>{let on=false;const go=()=>{if(!on){on=true;import('${found[1]}')}};`
        + `new PerformanceObserver((_,o)=>{o.disconnect();go()}).observe({type:'paint',buffered:true});setTimeout(go,1000)}</script>`;
      return html.replace(tag, '').replace('</body>', () => `${start}
  </body>`);
    },
  },
};

export default defineConfig({
  // GitHub Pages udgiver under /<reponavn>/. Ruterne er hash-baserede.
  base: '/reel-fortjeneste/',
  plugins: [inlineStyles, startAfterPaint],
  // Forsiden (OviaMetric, udkast) er en side for sig.
  build: { rollupOptions: { input: ['index.html', 'forside.html'] } },
});
