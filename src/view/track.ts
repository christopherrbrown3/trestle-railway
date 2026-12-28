import { BoxGeometry, Color, CylinderGeometry, Group, Quaternion, Vector2, type Vector3 } from 'three'
import type { GaugeProfile, Network, Point } from '../rail/types.ts'
import type { Alignment, Field } from '../world/field.ts'
import { cos, max, min, PI, random, smooth } from '../world/math.ts'
import { layBallast } from './ballast.ts'
import { roadbed } from './engineering.ts'
import type { Maps } from './materials.ts'
import { at, Batch, type Frame, material, Surface, X, Y } from './parts.ts'
import { bedded, TrackDetail } from './track-detail.ts'

const halfHead = 0.035
// Half-width and height of the head, web and foot, including the rolled edges.
const section = [
  [halfHead - 0.005, 0],
  [halfHead, -0.005],
  [halfHead, -0.041],
  [0.019, -0.046],
  [0.019, -0.112],
  [0.074, -0.132],
  [0.074, -0.149],
] as const
const steel = 0xd8d8d1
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
  const bright = new Color(steel).multiplyScalar(shade)
  const iron = new Color(rust).multiplyScalar(shade)
  // Bright rolled rail heads stand proud of the darker web and flared foot.
  const flat = section[0][0]
  extrusion(cap, a, b, f + flat, 0, f - flat, 0, 0, 1, bright)
  for (let i = 1; i < section.length; i++) {
    const [r, y] = section[i - 1]
    const [q, h] = section[i]
    for (const s of [-1, 1])
      extrusion(i === 1 ? cap : web, a, b, f + s * r, y, f + s * q, h, 0, 1, i === 1 ? bright : iron)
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
function buffer(blocks: Batch | undefined, web: Surface, t: Frame, width: number, beam: number) {
  for (const k of [-1, 1]) {
    // Close the cut face of each rail under the stop.
    const f = k * width
    for (let i = 1; i < section.length; i++) {
      const [r, y] = section[i - 1]
      const [q, h] = section[i]
      web.face(at(t, f - r, y), at(t, f + r, y), at(t, f + q, h), at(t, f - q, h), 0, 1, 0, 1, rust)
    }
    if (!blocks) continue
    blocks.bar(at(t, k * width, -0.1, 0.14), at(t, k * width, 0.88, 0.14), 0.13, dark)
    blocks.bar(at(t, k * width, -0.1, 1.32), at(t, k * width, 0.88, 0.14), 0.1, dark)
  }
  if (!blocks) return
  blocks.put(at(t, 0, 0.8, 0.14), 0.21, 0.32, beam, 0xa42b21, t.rotation)
  for (const x of [-0.37 * beam, 0, 0.37 * beam])
    blocks.put(at(t, x, 0.8, 0.14), 0.23, 0.326, 0.24, 0xf9efd8, t.rotation)
}

/** Planked road surface just below rail level, with a flangeway on each inside face. */
function crossing(planks: Batch, t: Frame, profile: GaugeProfile, step: number) {
  const outer = profile.gauge / 2 + 2 * halfHead + 0.02
  const width = profile.ballastTop - outer
  const run = profile.ballastToe + 0.25 - profile.ballastTop
  const rise = 0.51
  for (const shift of [-step / 4, step / 4]) {
    const atDeck = (z: number, w: number) =>
      planks.put(at(t, z, -0.11, shift), step / 2 - 0.01, 0.19, w, 0xd7c4a9, t.rotation)
    atDeck(0, profile.gauge - 0.16)
    for (const side of [-1, 1]) {
      atDeck(side * (outer + width / 2), width)
      // Continue down the shoulder until the outer edge meets the road.
      const slope = new Quaternion().setFromAxisAngle(X, side * Math.atan2(rise, run))
      planks.put(
        at(t, side * (profile.ballastTop + run / 2), -0.11 - rise / 2, shift),
        step / 2 - 0.01,
        0.19,
        Math.hypot(run, rise) + 0.1,
        0xc7b9a2,
        t.rotation.clone().multiply(slope),
      )
    }
  }
}

/** Vary the patch of oak along the grain and taper a fine split in from each sawn end. */
function timberFinish(maps: Maps) {
  const wood = material({ map: maps.oak })
  wood.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 timber;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
       float seed = fract(dot(instanceMatrix[3].xz, vec2(.273, .379)));
       vMapUv += vec2(seed, fract(seed * 7.9));
       timber = vec3(position.xz, seed);`,
      )
    shader.fragmentShader =
      'varying vec3 timber;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
       float end = .5 - abs(timber.y);
       float split = abs(timber.x + .58*(timber.z-.5) + .013*sin(end*205.));
       float taper = .022 * (1. - smoothstep(0., .035 + .08*timber.z, end));
       diffuseColor.rgb *= .32 + .68*smoothstep(0., .008, split - taper + .008);`,
      )
  }
  return wood
}

export function buildRail(field: Field, graph: Alignment, maps: Maps) {
  const { layout, profile } = field
  const { network } = layout
  const timber = layout.gauge === 'standard'
  const electrified = profile.catenary.includes(layout.land)
  // In the hollows of Appalachia the ballast lies uneven, laid by src/view/ballast.ts.
  const uneven = layout.land === 'appalachian'
  // Gauge is measured between the inner faces of the heads.
  const rail = profile.gauge / 2 + halfHead
  const { ballastTop: top, ballastToe: toe } = profile
  const run = toe - top
  const root = new Group()
  const web = new Surface(),
    cap = new Surface(),
    ballast = new Surface()
  const sleepers = new Batch(),
    planks = new Batch(),
    clips = new Batch(),
    spikes = timber ? new Batch() : undefined,
    metal = new Batch(),
    wires = new Batch()
  const rng = random(701)
  let hasCrossing = false
  const degrees = new Map<string, number>()
  const switchTies = new Map<string, Vector3[]>()
  for (const track of network.tracks)
    for (const id of [track.a, track.b]) degrees.set(id, (degrees.get(id) ?? 0) + 1)
  const junction = (id: string) => (degrees.get(id) ?? 0) > 2
  const masts = electrified ? mastSides(network, graph) : undefined
  let index = 0
  for (const track of network.tracks) {
    const { sample, length } = roadbed(graph, track)
    const count = max(1, Math.round(length / profile.tieSpacing))
    const tunnel = track.structure === 'tunnel'
    const bridge = track.structure === 'bridge'
    const lift = ((index++ % 9) - 4) * 0.0022
    const bed = (timber ? -0.2 : -0.251) + lift
    const base = -0.565 + lift
    const slope = Math.hypot(run, bed - base) / 1.75
    const stop = (t: Frame, gravel: Color) => {
      // Appalachian tracks end at a modelled bumping post (src/view/engineering.ts).
      buffer(uneven ? undefined : metal, web, t, rail, profile.tie)
      if (uneven) return
      // Continue the shoulder down to ground level across the end of the line.
      ballast.face(
        at(t, -top, bed),
        at(t, top, bed),
        at(t, toe, base, -run),
        at(t, -toe, base, -run),
        0,
        (2 * top) / 1.75,
        0,
        slope,
        gravel,
      )
    }
    const light = (s: number) => (tunnel ? 0.088 + 0.912 * smooth(12, 0, min(s, length - s)) : 1)
    if (uneven) {
      // A deck holds its ballast in a tray, so the shoulder draws in before a bridge begins.
      const [a, b] = [track.a, track.b].map((id) =>
        network.tracks.some((t) => t.structure === 'bridge' && (t.a === id || t.b === id)),
      )
      layBallast(ballast, field, {
        length,
        sample,
        light,
        loose: (s) => (bridge ? 0 : (a ? smooth(0, 3, s) : 1) * (b ? smooth(0, 3, length - s) : 1)),
        stops: [degrees.get(track.a) === 1, degrees.get(track.b) === 1],
      })
    }
    let last = sample(0)
    for (let i = 0; i < count; i++) {
      const u = (i * length) / count,
        w = ((i + 1) * length) / count
      const middle = (u + w) * 0.5
      const t = sample(middle + (timber ? (rng() - 0.5) * min(0.01, w - u) : 0))
      const b = sample(w)
      const l = light(u)
      const gravel = timber
        ? new Color(0xfff4e8).multiplyScalar((3.3 + rng() * 0.45) * l)
        : new Color(0xc4b1a0).multiplyScalar((1.7 + rng() * 0.23) * l)
      const start = i === 0 && degrees.get(track.a) === 1
      const end = i === count - 1 && degrees.get(track.b) === 1
      if (!uneven) extrusion(ballast, last, b, top, bed, -top, bed, u / 1.75, w / 1.75, gravel)
      if (start) stop(last, gravel)
      if (end) stop(sample(length, -1), gravel)
      for (const sign of [-1, 1]) {
        if (!uneven)
          ballast.face(
            at(last, sign * top, bed),
            at(b, sign * top, bed),
            at(b, sign * toe, base, end ? run : 0),
            at(last, sign * toe, base, start ? -run : 0),
            u / 1.75,
            w / 1.75,
            0,
            slope,
            gravel,
          )
        railSection(web, cap, last, b, sign * rail, l)
        if (bridge) {
          const guard = sign * (rail - 0.185)
          extrusion(
            web,
            last,
            b,
            guard,
            -0.045,
            guard - sign * 0.054,
            -0.045,
            0,
            1,
            new Color(0x635247),
          )
          extrusion(web, last, b, guard, -0.045, guard, -0.12, 0, 1, new Color(0x746659))
        }
      }
      if (
        track.structure === 'ground' &&
        layout.lanes &&
        field.at(t.origin.x, t.origin.z, field.lane) > 0.5
      ) {
        crossing(planks, sample(middle), profile, w - u)
        hasCrossing = true
      }
      // The two legs initially share ties. Compare positions directly so the small
      // jitter either side of a grid boundary can never skip a whole sleeper.
      const joint =
        junction(track.a) && middle < 7
          ? track.a
          : junction(track.b) && length - middle < 7
            ? track.b
            : undefined
      const prior = joint ? switchTies.get(joint) : undefined
      if (!prior?.some((p) => p.distanceTo(t.origin) < profile.tieSpacing * 0.65)) {
        if (joint) {
          if (prior) prior.push(t.origin)
          else switchTies.set(joint, [t.origin])
        }
        const tie = timber
          ? new Color(0xfafeea).multiplyScalar((0.53 + rng() * 0.98) * l)
          : new Color(0xffebd6).multiplyScalar((0.58 + rng() * 0.39) * l)
        const tieLength = joint ? profile.switchTie : profile.tie
        const skew = timber ? ((rng() - 0.5) * PI) / 180 : 0
        const rotation = timber
          ? t.rotation.clone().multiply(new Quaternion().setFromAxisAngle(Y, skew))
          : t.rotation
        const offset = (rng() - 0.5) * 0.055
        sleepers.put(
          at(t, offset, timber ? -0.253 : -0.213 + lift * 0.23),
          timber ? 0.229 : 0.211,
          timber ? 0.17 : 0.138,
          tieLength,
          tie,
          rotation,
        )
        for (const k of [-1, 1]) {
          if (spikes) {
            // The plate bears on the tie at -168 mm and meets the foot at -149 mm.
            const shift = k * rail * skew
            clips.put(
              at(t, k * rail, -0.1585, shift),
              0.195,
              0.019,
              0.33,
              new Color(dark).multiplyScalar(l),
              rotation,
            )
            for (const delta of [-0.087, 0.087])
              spikes.put(
                at(t, k * rail + delta, -0.13, shift),
                0.048,
                0.038,
                0.056,
                new Color(0x8f8073).multiplyScalar(l),
                rotation,
              )
            continue
          }
          clips.put(
            at(t, k * rail, -0.145),
            0.209,
            0.031,
            0.28,
            new Color(dark).multiplyScalar(l),
            t.rotation,
          )
          for (const delta of [-0.103, 0.103])
            clips.put(
              at(t, k * rail + delta, -0.117),
              0.072,
              0.058,
              0.043,
              new Color(rust).multiplyScalar(l),
              t.rotation,
            )
        }
      }
      last = b
    }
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
    ).name = 'Ballast'
    // A bright glint on the rail head is essential at the viewing distance of a model.
    cap.mount(root, { roughness: 0.24, metalness: 0.62 }, false).name = 'Rail heads'
    web.mount(root, { roughness: 0.67, metalness: 0.34 }, false)
    const tie = new BoxGeometry()
    const uv = tie.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.65, uv.getX(i) * 0.093)
    sleepers.mount(root, timber ? timberFinish(maps) : material({ map: maps.oak }), false, tie).name =
      'Ties'
    if (hasCrossing)
      planks.mount(root, material({ map: maps.oak }), false, tie).name = 'Crossing planks'
    const iron = material({ metalness: 0.53, roughness: 0.57 })
    const fastenings = clips.mount(root, iron, false, bedded(new BoxGeometry()))
    fastenings.name = 'Fastenings'
    if (spikes) {
      const heads = spikes.mount(root, iron, false, bedded(new CylinderGeometry(0.5, 0.34, 1, 6)))
      heads.name = 'Spike heads'
      if (uneven) {
        const detail = new TrackDetail()
        detail.batch(fastenings, 128, 0.33)
        detail.batch(heads, 256, 0.056)
        root.add(detail)
      }
    }
    metal.mount(root, material({ metalness: 0.42, roughness: 0.61 }))
    if (electrified) wires.mount(root, material({ metalness: 0.4, roughness: 0.4 }), false)
  }
  return root
}
