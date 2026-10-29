import { defineConfig, devices } from '@playwright/test'

const port = process.env.PORT || '5100'
export default defineConfig({
  testDir: './test/e2e',
  workers: 1,
  retries: 0,
  use: { ...devices['Desktop Chrome'], baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  webServer: {
    command: 'node --env-file-if-exists=.env scripts/static-server.mjs --root dist --fallback index.html',
    url: `http://127.0.0.1:${port}/healthz`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { PORT: port },
  },
})
