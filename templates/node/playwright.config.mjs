import { defineConfig, devices } from '@playwright/test'
const port = process.env.PORT || '5180'
const baseURL = process.env.BASE_URL || `http://127.0.0.1:${port}`
export default defineConfig({
  testDir: './test/e2e', workers: 1, retries: 0,
  use: { ...devices['Desktop Chrome'], baseURL, trace: 'retain-on-failure', launchOptions: process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {} },
  webServer: process.env.BASE_URL ? undefined : {
    command: 'node server.mjs', url: `${baseURL}/readyz`, reuseExistingServer: false,
    timeout: 30_000, env: { PORT: port, HOST: '127.0.0.1', PUBLIC_ORIGIN: baseURL },
  },
})
