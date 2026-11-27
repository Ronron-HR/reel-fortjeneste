import { defineConfig, devices } from '@playwright/test';

// BASE_URL peger testene på den udgivede side. Uden den testes det lokale build.
const live = process.env.BASE_URL;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: { baseURL: live ?? 'http://localhost:4173/reel-fortjeneste/', locale: 'da-DK', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobil-390', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: live ? undefined : { command: 'npm run preview', url: 'http://localhost:4173/reel-fortjeneste/', reuseExistingServer: false },
});
