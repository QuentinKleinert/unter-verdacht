import { defineConfig } from '@playwright/test'

const PORT = 4173

/** Spielt gegen den gebauten Stand in `dist`, mit denselben Sicherheits-Headern wie auf Vercel. */
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: process.env.CI ? 2 : 4,
  timeout: 60_000,
  expect: { timeout: 5_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'de-DE',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    actionTimeout: 6_000,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', isMobile: true } },
    { name: 'webkit', use: { browserName: 'webkit', isMobile: true } },
  ],
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
})
