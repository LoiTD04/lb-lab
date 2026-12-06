import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/** Chụp ảnh giao diện cho Chương 5: npx playwright test --config playwright.shots.config.ts */
export default defineConfig({ ...base, testMatch: '**/*.shots.ts', timeout: 300_000 })
