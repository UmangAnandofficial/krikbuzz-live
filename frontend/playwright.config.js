import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 35000,
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3121',
    // The minimal headless shell does not persist service-worker notifications.
    // Use Chromium's full headless browser on CI as well as in local tests.
    launchOptions: process.env.CHROMIUM
      ? { executablePath: process.env.CHROMIUM }
      : { channel: 'chromium' },
  },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        cwd: '..',
        command: (process.env.PYTHON ?? 'python') + ' -m backend.main',
        env: { PORT: '3121', DB_PATH: ':memory:', AI_MODE: 'off' },
        url: 'http://localhost:3121/api/health',
      },
})
