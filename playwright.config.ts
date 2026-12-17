import { defineConfig } from '@playwright/test'
import type { Probe } from './e2e/fixture.ts'

/** Two free ports in a row. Set TRESTLE_E2E_PORT so parallel checkouts on one machine do not collide. */
const port = Number(process.env.TRESTLE_E2E_PORT ?? 4273)
/** The production build, for smoke tests. */
const site = `http://127.0.0.1:${port}`
/** The browser-test build (vite --mode e2e), which exposes the railway and paces software drawing. */
const probe = `http://127.0.0.1:${port + 1}`
const out = `output/e2e-build-${port + 1}`

export default defineConfig<Probe>({
  testDir: 'e2e',
  timeout: 45000,
  // Fail with evidence before the 12 minute CI job limit cancels the run.
  globalTimeout: process.env.CI ? 540000 : 0,
  workers: 1,
  // CI shards by test rather than by file, which keeps the shards close in length.
  fullyParallel: true,
  // One line per test with its duration, so CI logs show where the time budget goes.
  reporter: 'list',
  expect: { timeout: 12000 },
  webServer: [
    { command: `npm run preview -- --port ${port} --strictPort`, url: site },
    {
      command: `npx vite build --mode e2e --outDir ${out} --emptyOutDir --logLevel warn && npx vite preview --host 127.0.0.1 --outDir ${out} --port ${port + 1} --strictPort --bypass-lock`,
      url: probe,
    },
  ],
  use: {
    baseURL: site,
    probe,
    // A control that never appears fails within a minute instead of using up the whole test budget.
    actionTimeout: 60000,
    screenshot: 'only-on-failure',
    viewport: { width: 1366, height: 850 },
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', launchOptions: { args: ['--enable-unsafe-swiftshader'] } },
    },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
