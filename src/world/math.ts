export const { min, max, abs, hypot, cos, sin, PI } = Math
export const clamp = (v: number, lo = 0, hi = 1) => min(hi, max(lo, v))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function smooth(a: number, b: number, x: number) {
  const k = clamp((x - a) / (b - a))
  return k * k * (3 - 2 * k)
}
export function random(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let h = Math.imul(s ^ (s >>> 15), 1 | s)
    h = (h + Math.imul(h ^ (h >>> 7), 61 | h)) ^ h
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296
  }
}
function hash(x: number, z: number) {
  let s = Math.imul(x, 0x5bd1e995) ^ Math.imul(z, 0x1b873593)
  s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d)
  s = Math.imul(s ^ (s >>> 12), 0x297a2d39)
  return (s ^ (s >>> 15)) / 2147483648
}
export function noise(x: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(z)
  const a = smooth(0, 1, x - i),
    b = smooth(0, 1, z - j)
  return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b)
}
export function fbm(x: number, z: number, n = 4) {
  let f = 0,
    w = 0.6
  for (let l = 0; l < n; l++) {
    f += noise(x, z) * w
    const nx = 1.73 * x - 1.19 * z + 5.37
    z = 1.19 * x + 1.73 * z + 13.1
    x = nx
    w *= 0.49
  }
  return f
}
