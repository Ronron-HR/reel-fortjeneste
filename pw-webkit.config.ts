import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', reporter: [['line']], use: { baseURL: process.env.BASE_URL, locale: 'da-DK' },
  projects: [{ name: 'webkit-desktop', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit-mobil', use: { ...devices['iPhone 13'] } }],
});
