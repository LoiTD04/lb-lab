import { defineConfig } from '@playwright/test'

/** E2E chạy trên stack Docker (mặc định http://localhost:8088) bằng Microsoft Edge có sẵn trên máy. */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 90_000,
  workers: 1,
  reporter: [['list']],
  outputDir: '../work/e2e/results',
  use: {
    baseURL: process.env.LAB_E2E_URL ?? 'http://localhost:8088',
    channel: process.env.LAB_E2E_CHANNEL ?? 'msedge',
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
  },
})
