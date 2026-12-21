import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LOD,
  Quaternion,
  type Vector3,
} from 'three'
import { EPS } from '../../rail/geometry.ts'
import type { Field } from '../../world/field.ts'
import { cos, max, min, PI, random, sin } from '../../world/math.ts'
import type { roadbed } from '../engineering.ts'
import type { Maps } from '../materials.ts'
import { addMesh, at, Batch, type Frame, material, v, Y } from '../parts.ts'

type Guide = ReturnType<typeof roadbed>
const sides = [-1, 1]
const step = 4.6
const seat = -1.25
const post = 0.34
const plank = 0.076
const creosote = new Color(0x3e3229)
const bleached = new Color(0x6b5a46)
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
// U marks cut ends and concrete, negative V the staves and water.
function finish(maps: Maps) {
  const wood = material({ map: maps.oak, vertexColors: true, roughness: 0.91, side: DoubleSide })
  wood.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 timberPoint;\n'
    shader.uniforms.aggregate = { value: maps.rock }
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntimberPoint = position;',
      )
    shader.fragmentShader =
      'uniform sampler2D aggregate;\n' +
      varying +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      vec2 uvWood = vMapUv;
      float grain = texture2D(map, uvWood).r;
      float wash = texture2D(map, vec2(timberPoint.y*.061, dot(timberPoint.xz,vec2(.51,.69)))).r;
      float value = clamp(6.2*grain + 2.1*wash, .37, 1.65);
      if (uvWood.x < -8.) {
        vec2 face = vec2(timberPoint.x + timberPoint.z*.87, timberPoint.y);
        value = .45 + texture2D(aggregate,face*.48).g * 2.5 + wash*1.7;
      } else if (uvWood.x < 0.) {
        vec2 d = uvWood + vec2(2.,0.);
        float r = length(d) + grain*.07;
        float rings = sin(390.*r) * (1.-smoothstep(.004,.013,fwidth(r)));
        float check = abs(d.x + .4*d.y + grain*.026);
        value *= (1. + .22*rings) * (.45 + .55*smoothstep(.001,.006,check));
      } else if (uvWood.y < -4.) {
        value = .72;
      } else if (uvWood.y < -1.) {
        float split = abs(fract(uvWood.y * 20. + .5) - .5);
        value *= .39 + .61*smoothstep(.012,.052,split);
      }
      diffuseColor.rgb *= value * vec3(1.16,1.46,1.75);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nif(vMapUv.y < -4.) roughnessFactor=.16;',
        )
  }
  return wood
}

// One fastener per brace/post joint. A broad cast washer under a square
// head, with a bright chamfer against the dark shank. Local +Z points out.
function fastener() {
  const g = new Sections()
  const ring = (n: number, r: number, z: number, lift: number, color: number) => {
    const start = g.count
    for (let i = 0; i < n; i++) {
      const a = PI / 4 - (i * 2 * PI) / n
      const p = v(cos(a) * r, sin(a) * r, z)
      g.vertex(
        p,
        v(cos(a), sin(a), lift).normalize(),
        new Color(color),
        0.45 + 2 * p.x,
        0.12 + 2 * p.y,
      )
    }
    return start
  }
  const foot = ring(12, 0.06, -0.006, 0, 0x33241d)
  const washer = ring(12, 0.056, 0.014, 4, 0x797570)
  g.join(foot, washer, 12)
  g.lid(washer, 12, true)
  const base = ring(4, 0.039, 0.012, 0, 0x342a24)
  const shoulder = ring(4, 0.039, 0.041, 0, 0x65534a)
  const head = ring(4, 0.032, 0.048, 10, 0x999897)
  g.join(base, shoulder, 4)
  g.join(shoulder, head, 4)
  g.lid(head, 4, true)
  return g.geometry()
}

type Kit = { main: Lumber; bolts: Batch; field: Field }

// An open, hooped fire barrel. Vary the cut of the staves, recess the water
// below the lip and carry the bands proud of the belly.
function barrel(wood: Lumber, t: Frame, z: number) {
  const n = 20
  const centre = at(t, z, -0.47)
  const axis = along(t)
  const stave = Array.from({ length: n }, () =>
    new Color(0x765539).multiplyScalar(0.7 + wood.rng() * 0.6),
  )
  const circle = (r: number, y: number, metal?: number, top = false) => {
    const start = wood.count
    for (let j = 0; j <= n; j++) {
      const a = (2 * PI * j) / n
      const out = axis.clone().multiplyScalar(cos(a)).addScaledVector(t.side, sin(a))
      const p = offset(offset(centre, out, r), Y, y)
      wood.vertex(
        p,
        top ? Y : out,
        metal ? new Color(metal) : stave[j % n],
        y * 0.5,
        j / n - (metal ? 0 : 3),
      )
    }
    return start
  }
  const foot = circle(0.272, 0)
  const belly = circle(0.318, 0.36)
  const rim = circle(0.28, 0.77)
  const inside = circle(0.251, 0.77, 0xb08f6b, true)
  const wet = circle(0.251, 0.713, 0x392c23)
  wood.join(foot, belly, n, true)
  wood.join(belly, rim, n, true)
  wood.join(rim, inside, n, true)
  wood.join(inside, wet, n, true)
  const water = wood.count
  for (let i = 0; i < n; i++) {
    const a = (2 * PI * i) / n
    const p = offset(offset(offset(centre, Y, 0.714), axis, 0.252 * cos(a)), t.side, 0.252 * sin(a))
    wood.vertex(p, Y, new Color(0x4b5856), 0, -5)
  }
  wood.lid(water, n, true)
  for (const [r, y] of [
    [0.292, 0.073],
    [0.32, 0.29],
    [0.312, 0.545],
    [0.297, 0.696],
  ]) {
    const low = circle(r, y, 0x332f2f)
    const high = circle(r, y + 0.04, 0x534c46)
    wood.join(circle(r - 0.022, y - 0.005, 0x423d39), low, n, true)
    wood.join(low, high, n, true)
    wood.join(high, circle(r - 0.022, y + 0.046, 0x8e8170, true), n, true)
  }
}

// The ties, plates, running rails and inner guards belong to buildRail().
// The tray catches the ballast toe (−565 ± 9 mm). Outside it are timber
// curbs, a five-board walk and a two-rail fence beyond the loading gauge.
function deck({ main, field }: Kit, guide: Guide, stations: number[]) {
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
    main.beam(at(t, fence, -0.89), at(t, fence, 0.635), t.side, along(t), 0.128, 0.128)
  }
  for (const y of [0.07, 0.55]) run(fence - 0.085, y, 0.071, 0.118)
  if (guide.length >= 9) {
    const count = Math.ceil(guide.length / 33)
    for (let i = 0; i < count; i++) {
      const s = ((i + 0.5) * guide.length) / count
      barrel(main, guide.sample(s), toe + 1.1)
    }
  }
}

// On a bank the downhill support can be several metres taller than its
// neighbour. Use a battered concrete plinth there, a mud sill on the flat.
function footing(main: Lumber, p: Vector3, x: Vector3, z: Vector3, h: number) {
  if (h < 1.05) {
    const centre = offset(p, Y, -h / 2 + 0.01)
    main.beam(offset(centre, x, -0.49), offset(centre, x, 0.49), z, Y, 0.72, h)
    return
  }
  const ring = (d: number, inset: number, tint: number) => {
    const start = main.count
    for (const [i, j] of [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ]) {
      const q = offset(offset(p, x, i * (0.49 - inset)), z, j * (0.36 - inset))
      const normal = x.clone().multiplyScalar(i).addScaledVector(z, j)
      if (d < 0) normal.addScaledVector(Y, 5)
      main.vertex(offset(q, Y, -d), normal.normalize(), new Color(tint), -10)
    }
    return start
  }
  const base = ring(h, 0, 0x443b30)
  const rim = ring(0.032, 0.065, 0x978a79)
  const top = ring(-0.01, 0.106, 0xbbb2a1)
  main.join(base, rim, 4)
  main.join(rim, top, 4)
  main.lid(top, 4, true)
}

function bent({ main, bolts, field }: Kit, t: Frame) {
  const x = along(t),
    z = t.side
  const cap = at(t, 0, seat)
  const outer = (d: number) => field.profile.ballastTop + 0.33 + 0.135 * d
  const inner = field.profile.gauge / 2
  const point = (s: number, d: number) => offset(offset(cap, z, s), Y, -d)
  const leg = (k: number, d: number) => point(k * outer(d), d)
  const cross = (d: number, w: number, h: number) =>
    main.beam(point(-w, d), point(w, d), x, Y, post + 0.024, h)
  const toe = field.profile.ballastToe
  main.beam(point(-toe - 0.27, 0.15), point(toe + 1.72, 0.15), x, Y, post + 0.024, 0.34)

  // Seat the sill above the uphill edge, even though spreading the posts
  // changes which part of the bank they land on. Sink each individual
  // footing below its downhill edge. On very high imported tracks carry
  // the excess on the foundations rather than stretching the timber frame.
  const height = t.origin.y - max(0, field.at(t.origin.x, t.origin.z))
  const bases = (d: number) => [-outer(d), -inner, inner, outer(d)]
  const terrain = (p: Vector3) => {
    const heights = [field.at(p.x, p.z)]
    for (const a of sides)
      for (const b of sides) {
        const q = offset(offset(p, x, 0.49 * a), z, 0.36 * b)
        heights.push(field.at(q.x, q.z))
      }
    return heights
  }
  let lo = 0,
    hi = 25 + seat - 0.21
  for (let i = 0; i < 13; i++) {
    const mid = (lo + hi) / 2
    const ground = max(0, ...bases(mid).flatMap((s) => terrain(point(s, mid))))
    if (cap.y - mid > ground + 0.21) lo = mid
    else hi = mid
  }
  const depth = lo < 1.05 ? 0.32 : lo
  for (const s of bases(depth)) {
    const p = point(s, depth)
    const h = max(0.58, p.y - min(...terrain(p)) + 0.54)
    footing(main, p, x, z, h)
  }
  if (depth <= 0.32) return
  if (depth > 2.3) {
    const start = leg(1, 1.69),
      end = point(toe + 1.28, 0.23)
    main.beam(start, end, x, end.clone().sub(start).cross(x).normalize(), 0.18, 0.2, false)
  }
  cross(depth - 0.165, outer(depth) + 0.35, 0.33)
  const stacked = height > 12 + EPS && depth > 2.4
  if (stacked) {
    cross(depth / 2 - 0.15, outer(depth / 2) + 0.38, 0.3)
    cross(depth / 2 + 0.15, outer(depth / 2) + 0.32, 0.3)
  }
  const stories = stacked ? 2 : 1
  for (let floor = 0; floor < stories; floor++) {
    const a = (depth * floor) / stories + 0.275
    const b = (depth * (floor + 1)) / stories - 0.275
    for (const k of sides) {
      main.beam(leg(k, b), leg(k, a), z, x, post, post, false, 0.59)
      main.beam(point(k * inner, b), point(k * inner, a), z, x, post, post, false, 0.59)
    }
    if (b - a < 0.88) continue
    const panels = b - a > 6 ? 2 : 1
    for (const k of sides) {
      const out = x.clone().multiplyScalar(k)
      const face = (p: Vector3) => offset(p, out, (post + plank) / 2 - 0.002)
      const rotation = new Quaternion().setFromUnitVectors(v(0, 0, 1), out)
      if (panels === 2) {
        const d = (a + b) / 2,
          wide = outer(d) + 0.145
        main.beam(face(point(-wide, d)), face(point(wide, d)), x, Y, plank, 0.23)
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
        const across = dir.clone().cross(out)
        main.beam(offset(start, dir, -0.17), offset(end, dir, 0.17), out, across, plank, 0.25)
        for (const s of [outer(low), inner, -inner, -outer(high)]) {
          const f = (outer(low) - s) / (outer(low) + outer(high))
          const p = start.clone().lerp(end, f)
          const turn = new Quaternion().setFromAxisAngle(out, (main.rng() - 0.5) * 0.52)
          bolts.put(offset(p, out, plank / 2), 1, 1, 1, 0xffffff, turn.multiply(rotation))
        }
      }
    }
  }
  return { depth, leg, z }
}

// Longitudinal girts tie the frames together. Brace every third bay
// diagonally, keeping the light showing through the intermediate bays.
type Bent = ReturnType<typeof bent>
function link(main: Lumber, bents: Bent[]) {
  for (const k of sides) {
    const end = (frame: NonNullable<Bent>, f: number, reach: number) =>
      offset(frame.leg(k, 0.55 + (frame.depth - 1.11) * f), frame.z, k * reach)
    for (const f of [1, 0.5]) {
      let run: Cut[] = []
      for (const b of bents) {
        if (b && b.depth >= (f === 1 ? 2 : 8)) run.push({ p: end(b, f, 0.2), side: b.z, up: Y })
        else {
          if (run.length > 1) main.run(run, 0.101, 0.204)
          run = []
        }
      }
      if (run.length > 1) main.run(run, 0.101, 0.204)
    }
    for (let i = 3; i < bents.length; i += 3) {
      const a = bents[i - 1],
        b = bents[i]
      if (!a || !b || min(a.depth, b.depth) < 2) continue
      const levels = min(a.depth, b.depth) >= 8 ? 2 : 1
      const out = a.z.clone().add(b.z).normalize()
      for (let j = 0; j < levels; j++) {
        const p = end(a, j / levels, -0.19),
          q = end(b, (j + 1) / levels, -0.19)
        const up = q.clone().sub(p).cross(out).normalize()
        main.beam(p, q, out, up, 0.094, 0.217)
      }
    }
  }
}

export function timberBridges(root: Group, guides: Guide[], field: Field, maps: Maps) {
  const kit: Kit = { main: new Lumber(field.layout.seed), bolts: new Batch(), field }
  const bolt = fastener()
  const iron = material({
    vertexColors: true,
    metalness: 0.32,
    roughness: 0.59,
    map: maps.rock,
    side: DoubleSide,
  })
  iron.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      'diffuseColor.rgb *= .51 + 3.4*texture2D(map,vMapUv).g;',
    )
  }
  const detail = () => {
    const fittings = new Group()
    const mesh = kit.bolts.mount(fittings, iron, false, bolt)
    if (!mesh.count) return
    mesh.name = 'Timber bolts'
    mesh.computeBoundingSphere()
    const sphere = mesh.boundingSphere
    if (!sphere) return
    const lod = new LOD()
    lod.position.copy(sphere.center)
    fittings.position.copy(sphere.center).negate()
    lod.addLevel(fittings, 0)
    lod.addLevel(new Group(), sphere.radius + 28, 0.1)
    root.add(lod)
  }
  for (const guide of guides) {
    // Keep complete 15-foot bays. Split the remainder between the approaches.
    const count = max(1, Math.floor(guide.length / step))
    const inset = (guide.length - step * (count - 1)) / 2
    const stations = Array.from({ length: count }, (_, i) => inset + i * step)
    deck(kit, guide, stations)
    const bents = stations.map((s, i) => {
      const support = bent(kit, guide.sample(s))
      if ((i + 1) % 8 === 0 || i + 1 === count) detail()
      return support
    })
    link(kit.main, bents)
  }
  addMesh(root, kit.main.geometry(), finish(maps)).name = 'Timber trestles'
}
