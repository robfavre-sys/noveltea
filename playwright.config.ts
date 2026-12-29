import { defineConfig } from '@playwright/test'
export default defineConfig({ globalSetup: './tests/e2e/setup.ts', testDir: 'tests/e2e', workers: 4, fullyParallel: true, timeout: 45000, reporter: 'line', outputDir: '.tmp/results' })
