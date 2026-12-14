import { chromium, webkit } from 'playwright'
import { createServer } from 'vite'

export async function withRenderer(engine, viewport, probe) {
  if (!['webkit', 'chrome'].includes(engine)) throw Error('Choose webkit or chrome')
  const vite = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false },
    // Probe pages import native ES modules after navigation. A late optimiser
    // reload would invalidate the isolated page halfway through a capture.
    cacheDir: 'output/renderer-cache',
    optimizeDeps: { noDiscovery: true, include: [] },
    logLevel: 'error',
  })
  let browser
  try {
    await vite.listen()
    browser =
      engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
    const page = await browser.newPage({ viewport })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/probe.html', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<link rel="icon" href="data:,"><body style="margin:0"><canvas style="width:100vw;height:100vh"></canvas></body>',
      }),
    )
    await page.goto(new URL('/probe.html', vite.resolvedUrls.local[0]).href)
    await probe(page, browser.version())
    if (errors.length) throw Error(errors.join('\n'))
  } finally {
    await browser?.close()
    await vite.close()
  }
}
