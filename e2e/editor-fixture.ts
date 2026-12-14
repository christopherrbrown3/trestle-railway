import { test as base, expect, type Page } from '@playwright/test'

/** Fixture options the editor tests read from playwright.config.ts. */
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

/** Idle milliseconds after each drawn frame, so software WebGL leaves the processor to edits. */
const FRAME_GAP = 500

/** Space animation frames out without changing what each frame draws. */
function throttleFrames(gap: number) {
  const request = window.requestAnimationFrame.bind(window)
  const cancel = window.cancelAnimationFrame.bind(window)
  const pending = new Map<number, { timer?: number; frame?: number }>()
  let last = 0
  let next = 0
  window.requestAnimationFrame = (callback) => {
    const id = ++next
    const entry: { timer?: number; frame?: number } = {}
    pending.set(id, entry)
    entry.timer = window.setTimeout(
      () => {
        entry.timer = undefined
        entry.frame = request((t) => {
          pending.delete(id)
          try {
            callback(t)
          } finally {
            last = performance.now()
          }
        })
      },
      Math.max(0, last + gap - performance.now()),
    )
    return id
  }
  window.cancelAnimationFrame = (id) => {
    const entry = pending.get(id)
    if (!entry) return
    pending.delete(id)
    if (entry.timer !== undefined) clearTimeout(entry.timer)
    if (entry.frame !== undefined) cancel(entry.frame)
  }
}

export const test = base.extend<Probe & { errors: string[] }>({
  probe: ['http://127.0.0.1:4274', { option: true }],
  // Software WebGL fills a sixteenth of the pixels at quarter density; layout and input stay in CSS pixels.
  deviceScaleFactor: 0.25,
  viewport: { width: 960, height: 680 },
  errors: async ({ page, probe }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(throttleFrames, FRAME_GAP)
    await page.goto(probe)
    await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90000 })
    await use(errors)
  },
})
export { expect }

/** Resolve after the railway has drawn this many more frames. */
export const frames = (page: Page, count: number) =>
  page.evaluate(
    (count) =>
      new Promise<void>((done) => {
        const tick = (n: number) => (n ? requestAnimationFrame(() => tick(n - 1)) : done())
        tick(count)
      }),
    count,
  )
