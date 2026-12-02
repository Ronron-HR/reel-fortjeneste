import type { Page } from '@playwright/test';

/**
 * Lader page.goto og page.reload først være færdige, når appen har tegnet den nye side (body[data-drawn] er adressen).
 * Uden det kan en test række ud efter elementer fra den forrige side, mens den nye tegnes. I WebKit afsluttes goto for
 * en hash-adresse, før sidens egen adresse er skiftet, så der også ventes på, at adressen faktisk er ændret (eller var den samme).
 */
export function waitForDrawn(page: Page): void {
  // De ældre browsertests kontrollerer summer i øre; hele kroner testes i pilot.spec afsnit 13.
  void page.addInitScript(() => { try { localStorage.setItem('reel-fortjeneste:exakt', '1'); } catch { /* ingen lagring */ } });
  for (const name of ['goto', 'reload'] as const) {
    const original = page[name].bind(page) as (...args: unknown[]) => Promise<unknown>;
    (page as unknown as Record<string, unknown>)[name] = async (...args: unknown[]) => {
      const was = await page.evaluate(() => location.hash).catch(() => '');
      let target: string | null = null;
      try { if (name === 'goto' && typeof args[0] === 'string') target = new URL(args[0], page.url()).hash; } catch { target = null; }
      const result = await original(...args);
      await page.waitForFunction(([before, aim]) => {
        const hash = location.hash;
        return document.body?.dataset['drawn'] === hash.slice(1) && (aim === null || aim === before || hash !== before);
      }, [was, target] as const, { timeout: 4000 }).catch(() => undefined);
      return result;
    };
  }
}
