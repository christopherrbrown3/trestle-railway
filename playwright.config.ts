import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  timeout: 45000,
  workers: 1,
  expect: { timeout: 12000 },
  webServer: { command: 'npm run preview -- --port 4273 --strictPort', url: 'http://127.0.0.1:4273' },
  use: {
    baseURL: 'http://127.0.0.1:4273',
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
