import { DataTexture, LinearFilter, type Texture } from 'three'

// The soft round spots every lamp, fire and contact shadow is drawn with, side by side on one
// small white sheet. Only the alpha varies, so it also serves a finish that has no map.

/** Each spot's place on the sheet, its size in texels and its fade from the middle. */
const spots = {
  /** The halo round a headlamp. */
  halo: { at: 0, size: 64, fade: (r: number) => Math.max(0, 1 - 2 * r) ** 3 },
  /** Contact shade, and the pool of light under a lamp. */
  pool: { at: 64, size: 64, fade: (r: number) => Math.max(0, 1 - ((r * 64) / 31) ** 2) ** 3 },
  /** The glow of an ashpan. */
  ember: { at: 128, size: 32, fade: (r: number) => Math.max(0, 1 - 2 * r) ** 2 },
} as const
const WIDTH = 160
const HEIGHT = 64

const views = new Map<keyof typeof spots, Texture>()

/** One spot of the sheet, for a material of any layout. They share one texture and stay loaded. */
export function soft(name: keyof typeof spots): Texture {
  if (!views.size) {
    const texels = new Uint8Array(WIDTH * HEIGHT * 4).fill(255)
    for (let i = 3; i < texels.length; i += 4) texels[i] = 0
    const sheet = new DataTexture(texels, WIDTH, HEIGHT)
    sheet.name = 'Soft'
    sheet.magFilter = LinearFilter
    sheet.minFilter = LinearFilter
    for (const [key, { at, size, fade }] of Object.entries(spots)) {
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const r = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5)
          texels[4 * (WIDTH * y + at + x) + 3] = Math.round(255 * fade(r))
        }
      const view = sheet.clone()
      view.offset.set(at / WIDTH, 0)
      view.repeat.set(size / WIDTH, size / HEIGHT)
      view.needsUpdate = true
      views.set(key as keyof typeof spots, view)
    }
  }
  return views.get(name) as Texture
}
