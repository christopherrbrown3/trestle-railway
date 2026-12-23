import { Color, DataTexture, LinearFilter, SRGBColorSpace, type Texture } from 'three'

// The soft round spots every lamp, fire and contact shadow is drawn with, side by side on one
// small sheet. All but the flare are white and vary in alpha, so a finish with no map reads one.

/** Each spot's place on the sheet, its size in texels and its fade from the middle. */
const spots = {
  /** The halo round a headlamp. */
  halo: { at: 0, size: 64, fade: (r: number) => Math.max(0, 1 - 2 * r) ** 3 },
  /** Contact shade, and the pool of light under a lamp. */
  pool: { at: 64, size: 64, fade: (r: number) => Math.max(0, 1 - ((r * 64) / 31) ** 2) ** 3 },
  /** The glow of an ashpan. */
  ember: { at: 128, size: 32, fade: (r: number) => Math.max(0, 1 - 2 * r) ** 2 },
  /**
   * A tight core and a faint wide skirt, as a lamp looks through night air and a lens. The fall
   * is in the colour, not the alpha, so it looks alike with and without the film's light buffer.
   */
  flare: {
    at: 162,
    size: 64,
    fade: (r: number) => {
      const near = Math.max(0, 1 - 2 * r)
      return (near ** 6 + 0.1 * near ** 2) / FLARE
    },
  },
} as const
/** The flare's own peak, which the colour of its lamp makes up for. */
export const FLARE = 1.1
const WIDTH = 226
const HEIGHT = 64
/** From here the sheet is black and solid, one texel ahead of the flare. */
const DARK = 161

const views = new Map<keyof typeof spots, Texture>()

/** One spot of the sheet, for a material of any layout. They share one texture and stay loaded. */
export function soft(name: keyof typeof spots): Texture {
  if (!views.size) {
    const texels = new Uint8Array(WIDTH * HEIGHT * 4)
    for (let i = 0; i < texels.length; i++)
      texels[i] = (i % 4 === 3) === Math.floor(i / 4) % WIDTH >= DARK ? 255 : 0
    const tone = new Color()
    const sheet = new DataTexture(texels, WIDTH, HEIGHT)
    sheet.name = 'Soft'
    sheet.colorSpace = SRGBColorSpace
    sheet.magFilter = LinearFilter
    sheet.minFilter = LinearFilter
    for (const [key, { at, size, fade }] of Object.entries(spots)) {
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const i = 4 * (WIDTH * y + at + x)
          const level = fade(Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5))
          if (at > DARK)
            texels.fill(255 * tone.setScalar(level).convertLinearToSRGB().r + 0.5, i, i + 3)
          else texels[i + 3] = Math.round(255 * level)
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
