import { defineConfig } from '@playwright/test'
import type { Probe } from './e2e/editor-fixture.ts'

/** The production build, for smoke tests. */
const site = 'http://127.0.0.1:4273'
/** The browser-test build (vite --mode e2e), which exposes the railway to the editor tests. */
const probe = 'http://127.0.0.1:4274'
const out = 'output/e2e-build'

export default defineConfig<Probe>({
  testDir: 'e2e',
  timeout: 45000,
  // Fail with evidence before the 12 minute CI job limit cancels the run.
  globalTimeout: process.env.CI ? 540000 : 0,
  workers: 1,
  expect: { timeout: 12000 },
  webServer: [
    { command: 'npm run preview -- --port 4273 --strictPort', url: site },
    {
      command: `npx vite build --mode e2e --outDir ${out} --emptyOutDir --logLevel warn && npx vite preview --host 127.0.0.1 --outDir ${out} --port 4274 --strictPort --bypass-lock`,
      url: probe,
    },
  ],
  use: {
    baseURL: site,
    probe,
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
