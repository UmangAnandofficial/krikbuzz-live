import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  timeout: 35000,
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3121',
    launchOptions: process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {},
  },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'node server/index.js',
        env: { PORT: '3121', DB_PATH: ':memory:', AI_MODE: 'off' },
        url: 'http://localhost:3121/api/health',
      },
})
