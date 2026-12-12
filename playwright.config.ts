import { defineConfig, devices } from '@playwright/test'

const apiPort = process.env.E2E_API_PORT || '8787'
const webPort = process.env.E2E_WEB_PORT || '5173'
const baseURL = `http://localhost:${webPort}`

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 90_000,
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `node server/server.mjs`,
      url: `http://127.0.0.1:${apiPort}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        MOCK: '1',
        PORT: apiPort,
        PUBLIC_URL: baseURL,
        DATABASE_PATH: 'e2e/.data/app.db',
        SECRETS_KEY: 'e2e-test-secret',
      },
    },
    {
      command: `npx vite --port ${webPort} --strictPort`,
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})