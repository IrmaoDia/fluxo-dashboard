import { defineConfig } from '@playwright/test'
const url = 'http://127.0.0.1:3101'
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 45000,
  webServer: { url, command: 'node scripts/e2e.mjs', reuseExistingServer: false },
  use: { baseURL: url, screenshot: 'only-on-failure' },
})
