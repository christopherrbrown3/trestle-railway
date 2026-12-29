import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  type Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  type Vector3,
} from 'three'
import { EPS } from '../../rail/geometry.ts'
import type { Field } from '../../world/field.ts'
import { max, min, random } from '../../world/math.ts'
import type { roadbed } from '../engineering.ts'
import type { Maps } from '../materials.ts'
import { addMesh, at, type Frame, material, v, Y } from '../parts.ts'
import { basis, type Parts, sheets } from './kit.ts'

type Guide = ReturnType<typeof roadbed>
const sides = [-1, 1]
const step = 4.6
const seat = -1.25
const post = 0.34
const plank = 0.076
const creosote = new Color(0x74614d)
const bleached = new Color(0x8c7e68)
const offset = (p: Vector3, axis: Vector3, d: number) => p.clone().addScaledVector(axis, d)
const along = (t: Frame) => v().crossVectors(Y, t.side)

// Indexed sections. Share edges along the grain, including on curves, and
// give the end of a cut timber its own flat normal and end grain.
class Sections {
  private xyz: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private uv: number[] = []
  private indices: number[] = []
  vertex(p: Vector3, n: Vector3, tint: Color, u = 0, w = 0) {
    this.xyz.push(p.x, p.y, p.z)
    this.normals.push(n.x, n.y, n.z)
    this.colors.push(tint.r, tint.g, tint.b)
    this.uv.push(u, w)
  }
  get count() {
    return this.xyz.length / 3
  }
  join(a: number, b: number, n: number, seam = false) {
    for (let i = 0; i < n; i++) {
      const j = seam ? i + 1 : (i + 1) % n
      this.indices.push(a + i, b + i, b + j, a + i, b + j, a + j)
    }
  }
  lid(a: number, n: number, reverse = false) {
    for (let i = 1; i < n - 1; i++) {
      if (reverse) this.indices.push(a, a + i + 1, a + i)
      else this.indices.push(a, a + i, a + i + 1)
    }
  }
  geometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.indices)
    return g
  }
}

type Cut = { p: Vector3; side: Vector3; up: Vector3; shade?: number }
class Lumber extends Sections {
  readonly rng: () => number
  constructor(seed: number) {
    super()
    this.rng = random(seed)
  }
  run(cuts: Cut[], width: number, height: number, closed = true) {
    const w = width / 2,
      h = height / 2
    const c = min(0.026, w * 0.36, h * 0.36)
    const patch = this.rng(),
      tint = 0.81 + this.rng() * 0.42
    let u = patch,
      prev = 0
    for (const [i, { p, side, up, shade = 1 }] of cuts.entries()) {
      const first = i === 0,
        last = i === cuts.length - 1
      if (!first) u += p.distanceTo(cuts[i - 1].p) / 3.7
      const axis = cuts[last ? i : i + 1].p.clone().sub(cuts[first ? i : i - 1].p)
      // Plumb end cuts on the raking posts, square cuts on the diagonals.
      const right = v().crossVectors(axis, up).normalize()
      const z = right.dot(side) < 0 ? side.clone().negate() : side
      const top = v().crossVectors(z, axis).normalize()
      const corners = [
        [w, -h + c],
        [w, h - c],
        [w - c, h],
        [-w + c, h],
        [-w, h - c],
        [-w, -h + c],
        [-w + c, -h],
        [w - c, -h],
      ].map(([x, y]) => offset(offset(p, z, x), up, y))
      const start = this.count
      const normals = [right, top, right.clone().negate(), top.clone().negate()]
      const edges = [0, 2 * h, 2 * (h + w), 4 * h + 2 * w, 4 * (h + w)]
      for (const [j, q] of corners.entries()) {
        const n = normals[j >> 1]
        const color = creosote.clone().lerp(bleached, max(0, n.y) ** 2)
        color.multiplyScalar(tint * shade * (1 + min(0, n.y) * 0.35))
        this.vertex(q, n, color, u, patch + edges[(j + 1) >> 1] / 1.26)
      }
      if (!first) this.join(prev, start, 8)
      prev = start
      if (closed && (first || last)) {
        const n = v()
          .crossVectors(up, z)
          .multiplyScalar(first ? -1 : 1)
        const end = this.count
        const color = creosote
          .clone()
          .lerp(bleached, 0.42)
          .multiplyScalar(tint * shade)
        for (const q of first ? corners : corners.reverse()) {
          const delta = q.clone().sub(p)
          this.vertex(q, n, color, -2 + delta.dot(z) + patch * 0.06, delta.dot(up))
        }
        this.lid(end, 8)
      }
    }
  }
  beam(
    a: Vector3,
    b: Vector3,
    side: Vector3,
    up: Vector3,
    w: number,
    h: number,
    closed = true,
    base = 1,
  ) {
    this.run(
      [
        { p: a, side, up, shade: base },
        { p: b, side, up },
      ],
      w,
      h,
      closed,
    )
  }
}

// Keep the grain aligned to the long dimension of each board. Use the
// red channel of the existing oak scan as a neutral value map. Rain marks
// run down the assembled bridge independently of the saw cuts. Negative
// U marks cut ends.
function finish(maps: Maps) {
  const wood = material({ map: maps.oak, vertexColors: true, roughness: 0.91, side: DoubleSide })
  wood.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 timberPoint;\n'
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntimberPoint = position;',
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 uvWood = vMapUv;
      float grain = texture2D(map, uvWood).r;
      float wash = texture2D(map, vec2(timberPoint.y*.061, dot(timberPoint.xz,vec2(.51,.69)))).r;
      float value = clamp(6.2*grain + 2.1*wash, .37, 1.65);
      if (uvWood.x < 0.) {
        vec2 d = uvWood + vec2(2.,0.);
        float r = length(d) + grain*.07;
        float rings = sin(390.*r) * (1.-smoothstep(.004,.013,fwidth(r)));
        float check = abs(d.x + .4*d.y + grain*.026);
        value *= (1. + .22*rings) * (.45 + .55*smoothstep(.001,.006,check));
      }
      diffuseColor.rgb *= value * vec3(1.3,1.4,1.5);`,
      )
  }
  return wood
}

type Kit = { main: Lumber; parts: Parts; field: Field }

// The ties, plates, running rails and inner guards belong to buildRail().
// The tray catches the ballast toe (−565 ± 9 mm). Outside it are timber
// curbs, a five-board walk and a two-rail fence beyond the loading gauge.
function deck({ main, parts, field }: Kit, guide: Guide, stations: number[]) {
  const { ballastToe: toe, ballastTop, gauge } = field.profile
  const fence = toe + 1.58
  const cuts: Frame[] = []
  const ends = [0, ...stations, guide.length]
  for (let i = 1; i < ends.length; i++) {
    const a = ends[i - 1],
      b = ends[i]
    cuts.push(guide.sample(a), guide.sample((a + b) / 2))
  }
  cuts.push(guide.sample(guide.length))
  const run = (z: number, y: number, w: number, h: number) =>
    main.run(
      cuts.map((t) => ({ p: at(t, z, y), side: t.side, up: t.up })),
      w,
      h,
    )
  run(0, -0.63, 2 * toe + 0.42, 0.18)
  for (const k of sides) {
    run(k * (toe + 0.07), -0.407, 0.23, 0.27)
    for (const s of sides) run((k * gauge) / 2 + s * 0.16, -0.98, 0.27, 0.55)
    run(k * (ballastTop + 0.33), -0.99, 0.255, 0.54)
  }
  // Outriggers run right out to the edge stringer under the walkway.
  run(fence - 0.13, -0.985, 0.21, 0.55)
  for (let j = 0; j < 5; j++) run(toe + 0.342 + j * 0.265, -0.505, 0.257, 0.09)
  for (const t of cuts) {
    main.beam(at(t, toe + 0.14, -0.63), at(t, fence - 0.04, -0.63), t.ahead, t.up, 0.17, 0.172)
    parts.put('trestle', 'Stake', at(t, fence, -0.13), basis(Y, along(t).negate(), t.side))
  }
  for (const y of [0.07, 0.55]) run(fence - 0.085, y, 0.071, 0.118)
  if (guide.length >= 9) {
    const count = Math.ceil(guide.length / 33)
    for (let i = 0; i < count; i++) {
      const s = ((i + 0.5) * guide.length) / count
      const t = guide.sample(s)
      const turn = basis(Y, along(t).negate(), t.side)
      parts.put('trestle', 'Barrel', at(t, toe + 1.1, -0.46), turn)
    }
  }
}

/** Bents of one storey reach this far down before they are framed in two. */
const STOREY = 12
/** Half the thickness of the wall under a bent, half its length as modelled, and a course of it. */
const WALL = { deep: 0.55, half: 3.2, course: 0.52 }

/**
 * A dwarf wall of sandstone under the sill. It is as long as the bent is wide at its foot, and goes
 * down a course at a time until the lowest ground beside it covers its foot.
 */
function footing({ parts }: Kit, top: Vector3, t: Frame, half: number, low: number) {
  const x = along(t)
  const deep = max(WALL.course, top.y - low)
  const n = min(12, Math.ceil(deep / WALL.course))
  const tall = max(1, deep / (n * WALL.course))
  for (let i = 0; i < n; i++) {
    // Turn every second course, so its joints break those above.
    const way = i % 2 ? 1 : -1
    const turn = basis(t.side.clone().multiplyScalar(way), Y, x.clone().multiplyScalar(-way))
    const spread = 1 + 0.035 * i
    parts.put(
      'abutment',
      'Footing',
      offset(top, Y, -i * WALL.course * tall),
      turn,
      v((half / WALL.half) * (1 + 0.012 * i), tall, spread),
    )
  }
}

function bent(kit: Kit, t: Frame) {
  const { parts, field } = kit
  const x = along(t),
    z = t.side
  const cap = at(t, 0, seat)
  const outer = (d: number) => field.profile.ballastTop + 0.33 + 0.135 * d
  const inner = field.profile.gauge / 2
  const point = (s: number, d: number) => offset(offset(cap, z, s), Y, -d)
  const leg = (k: number, d: number) => point(k * outer(d), d)
  const cross = (d: number, w: number, h: number) =>
    parts.stick('Cap', point(-w, d), point(w, d), Y, h / 0.34)
  const toe = field.profile.ballastToe
  parts.stick('Cap', point(-toe - 0.27, 0.15), point(toe + 1.72, 0.15), Y)

  // Seat the sill above the uphill edge, even though spreading the posts changes which part of the
  // bank the wall lands on. Sink the wall below its downhill edge. On very high imported tracks
  // carry the excess on the foundations rather than stretching the timber frame.
  const height = t.origin.y - max(0, field.at(t.origin.x, t.origin.z))
  const wide = (d: number) => outer(d) + 0.6
  const terrain = (d: number, spread = 1) =>
    [-1, -0.5, 0, 0.5, 1].flatMap((s) =>
      sides.map((a) => {
        const q = offset(point(s * wide(d) * spread, d), x, a * WALL.deep * spread)
        return field.at(q.x, q.z)
      }),
    )
  let lo = 0,
    hi = 25 + seat - 0.21
  for (let i = 0; i < 13; i++) {
    const mid = (lo + hi) / 2
    if (cap.y - mid > max(0, ...terrain(mid)) + 0.21) lo = mid
    else hi = mid
  }
  const depth = lo < 1.05 ? 0.32 : lo
  footing(
    kit,
    point(0, depth - 0.01),
    t,
    wide(depth),
    min(...terrain(depth), ...terrain(depth, 1.4)) - 0.3,
  )
  if (depth <= 0.32) return
  if (depth > 2.3) parts.stick('Girt', leg(1, 1.69), point(toe + 1.28, 0.23), x)
  cross(depth - 0.165, outer(depth) + 0.35, 0.33)
  const stacked = height > STOREY + EPS && depth > 2.4
  if (stacked) {
    cross(depth / 2 - 0.15, outer(depth / 2) + 0.38, 0.3)
    cross(depth / 2 + 0.15, outer(depth / 2) + 0.32, 0.3)
  }
  const stories = stacked ? 2 : 1
  for (let floor = 0; floor < stories; floor++) {
    const a = (depth * floor) / stories + 0.3
    const b = (depth * (floor + 1)) / stories - 0.3
    for (const k of sides) {
      parts.stick('Post', leg(k, b), leg(k, a), x)
      parts.stick('Post', point(k * inner, b), point(k * inner, a), x)
    }
    if (b - a < 0.88) continue
    const panels = b - a > 6 ? 2 : 1
    for (const k of sides) {
      const out = x.clone().multiplyScalar(k)
      const face = (p: Vector3) => offset(p, out, (post + plank) / 2 - 0.002)
      const right = v().crossVectors(Y, out)
      if (panels === 2) {
        const d = (a + b) / 2,
          w = outer(d) + 0.145
        parts.stick('Brace', face(point(-w, d)), face(point(w, d)), Y)
      }
      // One diagonal on each face, bolted through every post it crosses.
      // Leave wood beyond the last washer at either end of the plank.
      for (let i = 0; i < panels; i++) {
        const margin = min(0.36, (b - a) / 4)
        const high = a + ((b - a) * i) / panels + margin
        const low = a + ((b - a) * (i + 1)) / panels - margin
        const start = face(leg(k, low)),
          end = face(leg(-k, high))
        const dir = end.clone().sub(start).normalize()
        parts.stick(
          'Brace',
          offset(start, dir, -0.17),
          offset(end, dir, 0.17),
          dir.clone().cross(out),
        )
        for (const s of [outer(low), inner, -inner, -outer(high)]) {
          const p = start.clone().lerp(end, (outer(low) - s) / (outer(low) + outer(high)))
          const turn = basis(right, Y, out)
          turn.multiply(new Quaternion().setFromAxisAngle(v(0, 0, 1), kit.main.rng() * 6.28))
          parts.put('trestle', 'Bolt', offset(p, out, plank / 2), turn, v(1, 1, 1), 40)
        }
      }
    }
  }
  return { depth, leg, z }
}

/** How far below the caps the girts run that tie the bents together, one line above another. */
const GIRTS = [4.3, 8.6, 12.9, 17.2, 21.5]

// Girts run level with the deck, a timber to each bay, and lap past each other at the bents. Every
// third bay is braced on the diagonal, and light shows through the bays between.
type Bent = ReturnType<typeof bent>
function link({ parts }: Kit, bents: Bent[]) {
  for (let i = 1; i < bents.length; i++) {
    const a = bents[i - 1],
      b = bents[i]
    if (!a || !b) continue
    const depth = min(a.depth, b.depth)
    for (const k of sides) {
      const spot = (frame: NonNullable<Bent>, d: number, reach: number) =>
        offset(frame.leg(k, d), frame.z, k * reach)
      const lap = 0.225 + 0.1 * (i % 2)
      for (const d of GIRTS) {
        if (d > depth - 0.9) break
        const p = spot(a, d, lap),
          q = spot(b, d, lap)
        const dir = q.clone().sub(p).normalize()
        parts.stick('Girt', offset(p, dir, -0.24), offset(q, dir, 0.24), Y)
      }
      if (i % 3 || depth < 2) continue
      for (let top = 0.55; top < depth - 1.4; top += GIRTS[0]) {
        const foot = min(top + GIRTS[0] - 0.5, depth - 0.55)
        const p = spot(a, top, -0.21),
          q = spot(b, foot, -0.21)
        parts.stick('Girt', p, q, a.z.clone().cross(q.clone().sub(p)).normalize())
      }
    }
  }
}

export function timberBridges(root: Group, guides: Guide[], field: Field, maps: Maps, parts: Parts) {
  const kit: Kit = { main: new Lumber(field.layout.seed), parts, field }
  for (const guide of guides) {
    // Keep complete 15-foot bays. Split the remainder between the approaches.
    const count = max(1, Math.floor(guide.length / step))
    const inset = (guide.length - step * (count - 1)) / 2
    const stations = Array.from({ length: count }, (_, i) => inset + i * step)
    deck(kit, guide, stations)
    link(
      kit,
      stations.map((s) => bent(kit, guide.sample(s))),
    )
  }
  const timber = addMesh(root, kit.main.geometry(), finish(maps))
  timber.name = 'Timber trestles'
  sheets(timber)
  wade(root, parts)
}

/**
 * The river looks for what stands in it once, among whole meshes, and the modelled footings change
 * with the camera. Blocks of their size that are never drawn tell it where to foam.
 */
function wade(root: Group, parts: Parts) {
  const wet = parts.abutment.filter(
    ({ model, at, scale }) => model === 'Footing' && at.y > 0 && at.y - WALL.course * scale.y <= 0,
  )
  if (!wet.length) return
  const block = new BoxGeometry(2 * WALL.half, WALL.course, 2 * WALL.deep)
  block.translate(0, -WALL.course / 2, 0)
  const blocks = new InstancedMesh(block, new MeshBasicMaterial(), wet.length)
  for (const [i, { at, turn, scale }] of wet.entries())
    blocks.setMatrixAt(i, new Matrix4().compose(at, turn, scale))
  blocks.name = 'Footings in the river'
  blocks.visible = false
  root.add(blocks)
}
