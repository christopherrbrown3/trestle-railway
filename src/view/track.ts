import { BoxGeometry, Color, Group, Vector2 } from 'three'
import { GAUGE, type Network, type Point } from '../rail/types.ts'
import type { Alignment } from '../world/field.ts'
import { cos, max, min, PI, random, smooth } from '../world/math.ts'
import { roadbed } from './engineering.ts'
import type { Maps } from './materials.ts'
import { at, Batch, type Frame, material, Surface } from './parts.ts'

const width = GAUGE / 2 + 0.034
const steel = 0xc3c4bd
const rust = 0x715043
const dark = 0x3f3b33

function extrusion(
  set: Surface,
  a: Frame,
  b: Frame,
  r: number,
  y: number,
  offset: number,
  h: number,
  u: number,
  w: number,
  color: Color,
) {
  set.face(
    at(a, r, y),
    at(b, r, y),
    at(b, offset, h),
    at(a, offset, h),
    u,
    w,
    0,
    Math.hypot(offset - r, h - y) / 1.75,
    color,
  )
}

function railSection(web: Surface, cap: Surface, a: Frame, b: Frame, f: number, shade: number) {
  const head = new Color(steel).multiplyScalar(shade)
  const iron = new Color(rust).multiplyScalar(shade)
  // Bright rolled rail heads stand proud of the darker web and flared foot.
  extrusion(cap, a, b, f + 0.035, 0, f - 0.035, 0, 0, 1, head)
  for (const s of [-1, 1]) {
    extrusion(web, a, b, f + s * 0.035, 0, f + s * 0.035, -0.041, 0, 1, iron)
    extrusion(web, a, b, f + s * 0.019, -0.039, f + s * 0.019, -0.112, 0, 1, iron)
    extrusion(web, a, b, f + s * 0.019, -0.112, f + s * 0.074, -0.132, 0, 1, iron)
    extrusion(web, a, b, f + s * 0.074, -0.132, f + s * 0.074, -0.149, 0, 1, iron)
  }
}
/**
 * A mast stands at least this far from the centre of every line. The stock is about 2.5 m
 * wide at the sill, so this leaves room for the mast's foot and a train's swing on a curve.
 */
export const MAST_CLEARANCE = 1.9
/** Lines this far above or below a mast's foot cannot meet it. */
const MAST_REACH = 6.5
/**
 * The side of its line each catenary mast stands on, one per span, or null where no mast
 * stands. Masts stand on the left unless that would put them in another line's way, as
 * where a loop leaves the main line, and then on the right. A mast with neither side clear
 * is left out and its neighbours carry the wire.
 */
export function mastSides(network: Network, graph: Alignment) {
  const degrees = new Map<string, number>()
  for (const track of network.tracks)
    for (const id of [track.a, track.b]) degrees.set(id, (degrees.get(id) ?? 0) + 1)
  // Every centre line, sampled every half metre and filed on a 4 m grid.
  const cell = 4
  const grid = new Map<string, Point[]>()
  const key = (x: number, z: number) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`
  for (const track of network.tracks) {
    const { sample, length } = roadbed(graph, track)
    const n = max(1, Math.ceil(length / 0.5))
    for (let i = 0; i <= n; i++) {
      const { x, y, z } = sample((length * i) / n).origin
      const k = key(x, z)
      const list = grid.get(k)
      if (list) list.push({ x, y, z })
      else grid.set(k, [{ x, y, z }])
    }
  }
  const clear = (p: Point) => {
    const cx = Math.floor(p.x / cell),
      cz = Math.floor(p.z / cell)
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (const c of grid.get(`${cx + dx},${cz + dz}`) ?? [])
          if (Math.abs(c.y - p.y) < MAST_REACH && Math.hypot(c.x - p.x, c.z - p.z) < MAST_CLEARANCE)
            return false
    return true
  }
  const sides = new Map<string, (number | null)[]>()
  for (const track of network.tracks) {
    const { sample, length } = roadbed(graph, track)
    const spans = Math.ceil(length / 21)
    const reach = track.structure === 'bridge' ? 2.02 : 2.35
    const row: (number | null)[] = []
    for (let i = 0; i < spans; i++) {
      // Tunnels carry the wire from the roof, and a junction keeps its throat clear.
      if (track.structure === 'tunnel' || (i === 0 && (degrees.get(track.a) ?? 0) > 2)) {
        row.push(null)
        continue
      }
      const t = sample((length * i) / spans)
      row.push([-reach, reach].find((side) => clear(at(t, side))) ?? null)
    }
    sides.set(track.id, row)
  }
  return sides
}
function mast(masts: Batch, t: Frame, side: number) {
  const green = 0x56635b
  const high = 6.48
  const foot = -0.48
  // The arms reach from the mast to the wire over the track, from either side.
  const k = Math.sign(side)
  masts.put(at(t, side, (high + foot) * 0.5), 0.14, high - foot, 0.165, green, t.rotation)
  masts.put(at(t, side, foot + 0.33), 0.39, 0.77, 0.38, 0x887e67, t.rotation)
  masts.put(at(t, side, high), 0.21, 0.105, 0.21, 0x484442, t.rotation)
  for (const j of [-1, 1]) {
    masts.put(at(t, side, 3, j * 0.073), 0.035, 6.46, 0.245, 0x74837b, t.rotation)
  }
  masts.bar(at(t, side, 5.8), at(t, 0.27 * k, 6.19), 0.075, green)
  masts.bar(at(t, side, 5.84), at(t, -0.02 * k, 5.1), 0.06, green)
  masts.bar(at(t, side, 4.3), at(t, side * 0.27, 6.07), 0.05, green)
  masts.bar(at(t, 0.12 * k, 6.14), at(t, -0.05 * k, 5), 0.033, 0x51493c)
  for (const h of [5.78, 5.98, 6.15]) {
    masts.put(at(t, 0, h), 0.135, 0.092, 0.135, 0x633628, t.rotation)
  }
  masts.put(at(t, side, 1.56), 0.19, 0.45, 0.18, 0xe8dcc2, t.rotation)
}
function buffer(blocks: Batch, t: Frame) {
  for (const k of [-1, 1]) {
    blocks.bar(at(t, k * width, -0.1, 0.14), at(t, k * width, 0.88, 0.14), 0.13, dark)
    blocks.bar(at(t, k * width, -0.1, 1.32), at(t, k * width, 0.88, 0.14), 0.1, dark)
  }
  blocks.put(at(t, 0, 0.8, 0.14), 0.21, 0.32, 2.05, 0xa42b21, t.rotation)
  for (const x of [-0.76, 0, 0.76])
    blocks.put(at(t, x, 0.8, 0.14), 0.23, 0.326, 0.24, 0xf9efd8, t.rotation)
}

export function buildRail(network: Network, graph: Alignment, maps: Maps, electrified = true) {
  const root = new Group()
  const web = new Surface(),
    cap = new Surface(),
    ballast = new Surface()
  const sleepers = new Batch(),
    clips = new Batch(),
    metal = new Batch(),
    wires = new Batch()
  const rng = random(701)
  const degrees = new Map<string, number>()
  const seen = new Set<string>()
  for (const track of network.tracks)
    for (const id of [track.a, track.b]) degrees.set(id, (degrees.get(id) ?? 0) + 1)
  const junction = (id: string) => (degrees.get(id) ?? 0) > 2
  const masts = electrified ? mastSides(network, graph) : undefined
  let index = 0
  for (const track of network.tracks) {
    const { sample, length } = roadbed(graph, track)
    const count = max(1, Math.round(length / 0.67))
    const tunnel = track.structure === 'tunnel'
    const bridge = track.structure === 'bridge'
    const branch = junction(track.a) || junction(track.b)
    const lift = ((index++ % 9) - 4) * 0.0022
    const light = (s: number) => (tunnel ? 0.088 + 0.912 * smooth(12, 0, min(s, length - s)) : 1)
    let last = sample(0)
    for (let i = 0; i < count; i++) {
      const u = (i * length) / count,
        w = ((i + 1) * length) / count
      const t = sample((u + w) * 0.5)
      const b = sample(w)
      const l = light(u)
      const gravel = new Color(0xc4b1a0).multiplyScalar((1.7 + rng() * 0.23) * l)
      extrusion(
        ballast,
        last,
        b,
        1.12,
        -0.251 + lift,
        -1.12,
        -0.251 + lift,
        u / 1.75,
        w / 1.75,
        gravel,
      )
      for (const sign of [-1, 1]) {
        extrusion(
          ballast,
          last,
          b,
          sign * 1.12,
          -0.251 + lift,
          sign * 1.69,
          -0.565 + lift,
          u / 1.75,
          w / 1.75,
          gravel,
        )
        railSection(web, cap, last, b, sign * width, l)
        if (bridge) {
          extrusion(
            web,
            last,
            b,
            sign * 0.35,
            -0.045,
            sign * 0.296,
            -0.045,
            0,
            1,
            new Color(0x635247),
          )
          extrusion(web, last, b, sign * 0.35, -0.045, sign * 0.35, -0.12, 0, 1, new Color(0x746659))
        }
      }
      // Align sleepers to tangent at their centres. Insulated clips flank each flange.
      const switchEnd =
        branch && ((junction(track.a) && u < 7) || (junction(track.b) && length - u < 7))
      const key = `${Math.round(t.origin.x * 1.9)},${Math.round(t.origin.z * 1.9)},${Math.round(t.origin.y)}`
      if (!switchEnd || !seen.has(key)) {
        const tie = new Color(0xffebd6).multiplyScalar((0.58 + rng() * 0.39) * l)
        sleepers.put(
          at(t, (rng() - 0.5) * 0.055, -0.213 + lift * 0.23),
          0.211,
          0.138,
          switchEnd ? 2.36 : 2.05,
          tie,
          t.rotation,
        )
        for (const k of [-1, 1]) {
          clips.put(
            at(t, k * width, -0.145),
            0.209,
            0.031,
            0.28,
            new Color(dark).multiplyScalar(l),
            t.rotation,
          )
          for (const delta of [-0.103, 0.103])
            clips.put(
              at(t, k * width + delta, -0.117),
              0.072,
              0.058,
              0.043,
              new Color(rust).multiplyScalar(l),
              t.rotation,
            )
        }
      }
      if (switchEnd) seen.add(key)
      last = b
    }
    if (degrees.get(track.a) === 1) buffer(metal, sample(0))
    if (degrees.get(track.b) === 1) buffer(metal, sample(length, -1))
    if (electrified) {
      const spans = Math.ceil(length / 21)
      const sides = masts?.get(track.id) ?? []
      let prev = sample(0),
        prevY = 6.14
      for (let i = 0; i < spans; i++) {
        const m = sample((length * i) / spans)
        const side = sides[i]
        if (side != null) mast(metal, m, side)
        for (let j = 1; j <= 8; j++) {
          const t = sample(((i + j / 8) * length) / spans)
          const y = 5.86 + 0.28 * cos((j / 4) * PI)
          wires.bar(at(prev, 0, 5), at(t, 0, 5), 0.031, 0x5e5949)
          if (!tunnel) {
            wires.bar(at(prev, 0, prevY), at(t, 0, y), 0.026, 0x524e45)
            if (j % 2 === 0) wires.bar(at(t, 0, y), at(t, 0, 5), 0.02, 0x5f594c)
          }
          prev = t
          prevY = y
        }
      }
    }
  }
  if (ballast.count) {
    ballast.mount(
      root,
      { map: maps.ballast, normalMap: maps['ballast-n'], normalScale: new Vector2(1.18, 1.18) },
      false,
    )
    // A bright glint on the rail head is essential at the viewing distance of a model.
    cap.mount(root, { roughness: 0.24, metalness: 0.78 }, false)
    web.mount(root, { roughness: 0.67, metalness: 0.34 }, false)
    const tie = new BoxGeometry()
    const uv = tie.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.65, uv.getX(i) * 0.093)
    sleepers.mount(root, material({ map: maps.oak }), false, tie)
    clips.mount(root, material({ metalness: 0.53, roughness: 0.57 }), false)
    metal.mount(root, material({ metalness: 0.42, roughness: 0.61 }))
    wires.mount(root, material({ metalness: 0.4, roughness: 0.4 }), false)
  }
  return root
}
