import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.js',
  workers: 1,
  timeout: 20000,
  reporter: 'line',
  use: {
    baseURL: 'http://localhost:3120',
    viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node server/index.mjs',
    env: { PORT: '3120', SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '', REQUIRE_AUTH: 'false' },
    url: 'http://localhost:3120/healthz',
  },
})
