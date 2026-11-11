import { defineConfig, devices } from '@playwright/test'

const port = process.env.PORT || '5106'
export default defineConfig({
  testDir: './test/e2e',
  workers: 1,
  use: { ...devices['Desktop Chrome'], baseURL: process.env.BASE_URL || `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  webServer: process.env.BASE_URL ? undefined : {
    command: 'node --env-file-if-exists=.env scripts/static-server.mjs --root dist --fallback index.html',
    url: `http://127.0.0.1:${port}/healthz`,
    reuseExistingServer: false,
    env: { PORT: port },
  },
})
