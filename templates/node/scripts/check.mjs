import { spawnSync } from 'node:child_process'
for (const file of ['server.mjs', 'public/app.js', 'playwright.config.mjs', 'test/unit/app.test.mjs', 'test/e2e/task-board.spec.mjs']) {
  const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
