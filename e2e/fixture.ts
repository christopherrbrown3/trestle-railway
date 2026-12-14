import { test as base, expect, type Page } from '@playwright/test'

/** Fixture options the browser-test build's specs read from playwright.config.ts. */
export type Probe = { probe: string }

declare global {
  interface Window {
    trestle: {
      game: {
        building: boolean
        view: string
        layout: {
          network: { tracks: unknown[]; switches: Record<string, string> }
          pieces: unknown[]
          trains: { cursor: { track: string; s: number } }[]
          strokes: unknown[]
        }
        camera: { position: { constructor: new (x: number, y: number, z: number) => unknown } }
        project(p: unknown): { x: number; y: number }
      }
      editor: { session: { busy: boolean } }
    }
  }
}

export const test = base.extend<Probe & { errors: string[] }>({
  probe: ['http://127.0.0.1:4274', { option: true }],
  // Software WebGL fills a sixteenth of the pixels at quarter density; layout and input stay in CSS pixels.
  deviceScaleFactor: 0.25,
  viewport: { width: 960, height: 680 },
  /** Opens the browser-test build and collects uncaught page errors. */
  errors: async ({ page, probe }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(probe)
    await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90000 })
    await use(errors)
  },
})
export { expect }

const drawn = (page: Page) =>
  page.locator('canvas#railway').evaluate((c: HTMLCanvasElement) => Number(c.dataset.drawn ?? 0))

/** Resolve after the railway has submitted this many more pictures to WebGL. */
export async function frames(page: Page, count: number) {
  const target = (await drawn(page)) + count
  await expect.poll(() => drawn(page), { timeout: 60000 }).toBeGreaterThanOrEqual(target)
}
