import { defineConfig, devices } from '@playwright/test'

const port = process.env.PORT || '5105'
const baseURL = process.env.BASE_URL || `http://127.0.0.1:${port}`
export default defineConfig({
  testDir: './test/e2e',
  workers: 1,
  use: { ...devices['Desktop Chrome'], baseURL, trace: 'retain-on-failure' },
  webServer: process.env.BASE_URL ? undefined : {
    command: 'npm start',
    url: `${baseURL}/healthz`,
    reuseExistingServer: false,
    env: { PORT: port },
  },
})
