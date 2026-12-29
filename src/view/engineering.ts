import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  type Material,
  Vector2,
  Vector3,
} from 'three'
import type { Track } from '../rail/types.ts'
import type { Alignment, Field } from '../world/field.ts'
import { clamp, cos, max, min, mix, noise, PI, random, sin, smooth } from '../world/math.ts'
import { basis, Parts, sheets } from './bridges/kit.ts'
import { steelBridges } from './bridges/steel.ts'
import { timberBridges } from './bridges/timber.ts'
import type { Maps } from './materials.ts'
import { addMesh, at, Batch, type Frame, frame, material, Surface } from './parts.ts'

export function roadbed(graph: Alignment, track: Track) {
  const length = graph.length(track.id)
  const sample = (s: number, dir: 1 | -1 = 1) => {
    const { position, tangent } = graph.sample({ track: track.id, s: clamp(s, 0, length), dir })
    return frame(position, tangent)
  }
  return { length, sample }
}
type Guide = ReturnType<typeof roadbed>
class Works {
  readonly bank = new Backfill()
  readonly ashlar = new Surface()
  readonly interior = new Surface()
  readonly trim = new Surface()
  readonly coping = new Batch()
  readonly iron = new Batch()
  readonly lamps = new Batch()
  readonly rng = random(700)
  mount(maps: Maps, winter: boolean, ground?: Material) {
    const root = new Group()
    this.bank.mount(root, maps, winter, ground)
    const stone = {
      map: maps.masonry,
      normalMap: maps['masonry-n'],
      normalScale: new Vector2(0.9, 0.9),
    }
    if (this.ashlar.count) {
      const facade = this.ashlar.mount(root, stone)
      sheets(facade)
      // Break bond every second course. Broad mineral streaks catch the weather
      // independently of the block grid and carry down from the parapet.
      const m = facade.material
      if ('normalMap' in m) {
        m.onBeforeCompile = (s) => {
          s.uniforms.dirt = { value: maps.rock }
          s.vertexShader = `varying vec3 rockPoint;\n${s.vertexShader.replace(
            '#include <begin_vertex>',
            `
          #include <begin_vertex>
          rockPoint=position;
        `,
          )}`
          s.fragmentShader = `uniform sampler2D dirt; varying vec3 rockPoint;\n${s.fragmentShader
            .replace(
              '#include <map_fragment>',
              `
            vec2 bond=vMapUv;
            bond.x+=mod(floor(bond.y*7.),2.)*.07143;
            vec2 streak=vec2(rockPoint.x+rockPoint.z*.72,rockPoint.y*.32)*.104;
            vec3 rust=texture2D(dirt,streak).rgb;
            vec3 weather=vec3(.68,.68,.71)+rust*2.4;
            diffuseColor.rgb*=texture2D(map,bond).rgb*weather;
          `,
            )
            .replace(
              '#include <normal_fragment_maps>',
              `
            vec3 mapN=texture2D(normalMap,bond).xyz*2.-1.;
            mapN.xy*=normalScale;
            normal=normalize(tbn*mapN);
          `,
            )}`
        }
      }
    }
    if (this.interior.count) sheets(this.interior.mount(root, stone))
    if (this.trim.count) sheets(this.trim.mount(root, { map: maps.rock, color: 0xffffff }))
    if (this.ashlar.count || this.interior.count) {
      this.coping.mount(root, material({ roughness: 0.92 }))
      this.iron.mount(root, material({ metalness: 0.56, roughness: 0.5 }))
      this.lamps.mount(
        root,
        material({ color: 0xffcb8e, emissive: 0xffbc67, emissiveIntensity: 2.5 }),
        false,
      )
    }
    return root
  }
}
/** The coded masonry of a tunnel mouth, which a modelled portal takes the place of. */
export type Mouths = { masonry: Group; frames: Frame[] }
/**
 * Bridges and tunnels. On Appalachian land the hill above a tunnel mouth is drawn with `ground`,
 * the board's own soil and rock, and the mouths of standard-gauge bores are kept apart in
 * `userData.mouths` for the sandstone portal that src/view/dressing.ts brings. What the bridges want
 * of Blender's parts is left in `userData.parts` for src/view/bridges/kit.ts.
 */
export function structures(field: Field, graph: Alignment, maps: Maps, ground?: Material) {
  const kit = new Works()
  const fronts = ground && field.layout.gauge === 'standard' ? new Works() : kit
  const frames: Frame[] = []
  const steel: Guide[] = []
  const timber: Guide[] = []
  for (const track of field.layout.network.tracks) {
    if (track.structure === 'bridge') {
      const guide = roadbed(graph, track)
      if (track.style === 'steel') steel.push(guide)
      else if (track.style === 'timber') timber.push(guide)
      else viaduct(kit, guide, field)
    }
    if (track.structure === 'tunnel') frames.push(...bore(kit, fronts, roadbed(graph, track), field))
  }
  const root = kit.mount(maps, field.layout.land === 'winter', ground)
  if (fronts !== kit && frames.length) {
    const masonry = fronts.mount(maps, false)
    root.add(masonry)
    root.userData.mouths = { masonry, frames } satisfies Mouths
  }
  const parts = new Parts()
  root.userData.parts = parts
  // Sandstone is cut for the deck of a standard-gauge bridge.
  const sandstone = ground && field.layout.gauge === 'standard' ? parts : undefined
  if (steel.length) steelBridges(root, steel, field, maps, sandstone)
  if (timber.length) timberBridges(root, timber, field, maps, parts)
  if (ground) bumpers(parts, field, graph)
  return root
}

/** An American bumping post behind the last tie of every track that ends in the open. */
function bumpers(parts: Parts, field: Field, graph: Alignment) {
  const { tracks } = field.layout.network
  for (const track of tracks) {
    if (track.structure === 'tunnel') continue
    const { sample, length } = roadbed(graph, track)
    for (const [id, end] of [
      [track.a, sample(0)],
      [track.b, sample(length, -1)],
    ] as const) {
      if (tracks.some((t) => t !== track && (t.a === id || t.b === id))) continue
      const { origin, ahead, side, up } = end
      const wide = field.profile.gauge / 1.435
      const turn = basis(side.clone().negate(), up, ahead)
      parts.put('trestle', 'Bumper', origin, turn, new Vector3(wide, 1, 1))
    }
  }
}

function viaduct(kit: Works, guide: Guide, field: Field) {
  const { ashlar, trim, coping, iron, rng } = kit
  const { length, sample } = guide
  const count = max(1, Math.round(length / 16.5))
  const span = length / count
  // The railings sit just inboard of the masonry. Keep their feet outside the clearance.
  const half = field.profile.clear + 0.14
  const pier = min(1.47, span * 0.19)
  const radius = span * 0.5 - pier
  const crown = -2.48
  const cy = crown - radius
  const edge = -0.85
  const repeats = 4.3,
    course = 2.12
  for (let k = 0; k < count; k++) {
    const center = (k + 0.5) * span
    const segments = max(8, Math.ceil(radius * 3.8))
    const arch = (angle: number, r = radius) => {
      const s = center - r * cos(angle),
        y = cy + r * sin(angle)
      return { s, y, t: sample(s) }
    }
    // Extrados, soffit and the individually inset voussoirs.
    for (let j = 0; j < segments; j++) {
      const angle = (j * PI) / segments,
        next = ((j + 1) * PI) / segments
      const a = arch(angle),
        b = arch(next)
      const u = (angle * radius) / course,
        w = (next * radius) / course
      kit.interior.face(
        at(a.t, -half, a.y),
        at(b.t, -half, b.y),
        at(b.t, half, b.y),
        at(a.t, half, a.y),
        u,
        w,
        0,
        1.3,
        0x877b6a,
      )
      const bevel = min(0.66, pier * 0.65)
      const low = arch(angle + 0.002, radius - 0.07),
        high = arch(next - 0.002, radius - 0.07)
      const left = arch(angle + 0.002, radius + bevel),
        right = arch(next - 0.002, radius + bevel)
      const shade = new Color(0xf4e9d4).multiplyScalar(1.14 + rng() * 0.63)
      for (const side of [-half, half]) {
        ashlar.face(
          at(a.t, side, a.y),
          at(b.t, side, b.y),
          at(b.t, side, edge),
          at(a.t, side, edge),
          a.s / repeats,
          b.s / repeats,
          a.y / course,
          edge / course,
          0xfff7eb,
          b.y / course,
          edge / course,
        )
        const offset = side * 1.056
        trim.face(
          at(low.t, offset, low.y),
          at(high.t, offset, high.y),
          at(right.t, offset, right.y),
          at(left.t, offset, left.y),
          u,
          w,
          0,
          0.34,
          shade,
        )
        trim.face(
          at(low.t, offset, low.y),
          at(high.t, offset, high.y),
          at(high.t, side, high.y),
          at(low.t, side, low.y),
          u,
          w,
          0.34,
          0.48,
          0xada38a,
        )
        trim.face(
          at(left.t, offset, left.y),
          at(right.t, offset, right.y),
          at(right.t, side, right.y),
          at(left.t, side, left.y),
          u,
          w,
          0.48,
          0.57,
          0xcec4b1,
        )
      }
    }
  }
  for (let k = 0; k <= count; k++) {
    const s = k * span
    const mid = sample(s)
    const a = sample(max(0, s - pier)),
      b = sample(min(length, s + pier))
    const base = min(field.at(mid.origin.x, mid.origin.z) - mid.origin.y - 4, cy - 1.6)
    const foot = min(-1, base)
    const fade = clamp((cy - foot) / 32, 0.04, 0.22)
    const width = half + fade * 3.3
    for (const side of [-1, 1]) {
      const f = side * half
      ashlar.face(
        at(a, f, cy),
        at(b, f, cy),
        at(b, f, edge),
        at(a, f, edge),
        (s - pier) / repeats,
        (s + pier) / repeats,
        cy / course,
        edge / course,
        0xf4eee8,
      )
      const left = at(a, side * width, foot, -fade * 2),
        right = at(b, side * width, foot, fade * 2)
      ashlar.face(
        left,
        right,
        at(b, f, cy),
        at(a, f, cy),
        0,
        (2 * pier) / repeats,
        foot / course,
        cy / course,
        0xe8dfd4,
      )
      const t = side > 0 ? b : a
      ashlar.face(
        at(t, -width, foot, side * fade * 2),
        at(t, width, foot, side * fade * 2),
        at(t, half, cy),
        at(t, -half, cy),
        0,
        1,
        foot / course,
        cy / course,
        0xd1cbbf,
      )
    }
    coping.put(at(mid, 0, cy - 0.25), pier * 2 + 0.28, 0.42, 2 * half + 0.48, 0x999183, mid.rotation)
    coping.put(at(mid, 0, cy - 0.55), pier * 2 + 0.11, 0.18, 2 * half + 0.24, 0x797367, mid.rotation)
    for (const sign of [-1, 1])
      coping.put(at(mid, sign * half, -0.66), 1.17, 0.65, 0.48, 0xb3a793, mid.rotation)
  }
  // Capstones and riveted iron handrails follow the actual curve, not a chord.
  const n = Math.ceil(length / 2.4)
  for (let j = 0; j < n; j++) {
    const a = sample((j * length) / n),
      b = sample(((j + 1) * length) / n)
    const t = sample(((j + 0.5) * length) / n)
    const len = length / n
    coping.put(at(t, 0, -0.69), len * 1.08, 0.43, 2 * half + 0.38, 0x796e61, t.rotation)
    for (const side of [-1, 1]) {
      const x = side * (half - 0.04)
      coping.put(at(t, x, -0.36), len * 1.045, 0.29, 0.49, 0xa39d8e, t.rotation)
      coping.put(at(t, x, -0.181), len * 1.044, 0.11, 0.54, 0xc3baab, t.rotation)
      coping.put(at(t, x, -0.87), len * 0.34, 0.34, 0.42, 0x918878, t.rotation)
      const c = 0x344141
      iron.put(at(a, x, 0.41), 0.068, 1.08, 0.068, c, a.rotation)
      iron.put(at(a, x, -0.07), 0.135, 0.14, 0.135, c, a.rotation)
      for (const h of [0.23, 0.59, 0.96])
        iron.bar(at(a, x, h), at(b, x, h), h > 0.9 ? 0.061 : 0.032, c)
    }
  }
}

function bore(kit: Works, fronts: Works, guide: Guide, field: Field) {
  const { sample, length } = guide
  const n = Math.ceil(length / 2)
  const r = field.profile.clear + 0.71,
    h = 3.16
  const contour: [number, number][] = [[-r, -0.62]]
  for (let j = 0; j <= 20; j++) contour.push([-r * cos((j * PI) / 20), h + r * sin((j * PI) / 20)])
  contour.push([r, -0.62])
  for (let i = 0; i < n; i++) {
    const t = (i * length) / n,
      w = ((i + 1) * length) / n
    const a = sample(t),
      b = sample(w)
    const light = 0.04 + 0.37 * smooth(24, 0, min(t, length - w)) + 0.075 * (i % 6 === 0 ? 1 : 0)
    const color = new Color(0x948375).multiplyScalar(light)
    let u = 0
    for (let j = 0; j < contour.length - 1; j++) {
      const [x, y] = contour[j],
        [z, k] = contour[j + 1]
      const step = Math.hypot(z - x, k - y)
      kit.interior.face(
        at(a, x, y),
        at(b, x, y),
        at(b, z, k),
        at(a, z, k),
        t / 4,
        w / 4,
        u / 3,
        (u + step) / 3,
        color,
      )
      u += step
    }
    kit.interior.face(
      at(a, r, -0.52),
      at(b, r, -0.52),
      at(b, -r, -0.52),
      at(a, -r, -0.52),
      t / 4,
      w / 4,
      0,
      1,
      color,
    )
    for (const sign of [-1, 1]) {
      kit.iron.bar(at(a, sign * (r - 0.11), 1), at(b, sign * (r - 0.11), 1), 0.083, 0x312c28)
      // The first pair would stand in the stones of a modelled portal.
      if (i % 6 === 0 && (fronts === kit || (i > 0 && length - t > 3)))
        kit.lamps.put(at(a, sign * (r - 0.12), 3.35), 0.48, 0.1, 0.12, 0xffffff, a.rotation)
    }
  }
  const mouths = [sample(0), sample(length, -1)]
  for (const mouth of mouths) {
    portal(fronts, mouth, field, r - 0.08, h)
    kit.bank.fill(mouth, field, PARAPET)
  }
  return mouths
}
/** Height of the masonry over a tunnel mouth, where the hill behind it begins. */
const PARAPET = 8.5
function portal(kit: Works, t: Frame, field: Field, r: number, h: number) {
  const { ashlar, trim, coping, rng } = kit
  const top = PARAPET
  const face = (x: number, y: number, z = -0.72) => at(t, x, y, z)
  // The cut terrain drops grid cells beside the opening. Carry the floor
  // under that seam so there is no gap between the ballast and the jambs.
  kit.interior.face(
    face(-r, -0.52, 0),
    face(r, -0.52, 0),
    face(r, -0.6, -1.8),
    face(-r, -0.6, -1.8),
    0,
    1,
    0,
    0.4,
    0x53493c,
  )
  // Dress the jambs and parapet in the same stone as the voussoirs. Each
  // block takes its own patch of the rock texture, with a small mortar gap.
  function stone(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    shade: number,
  ) {
    const left = x - width / 2,
      right = x + width / 2,
      low = y - height / 2,
      high = y + height / 2
    const front = z - depth / 2,
      back = z + depth / 2
    const a = face(left, low, front),
      b = face(right, low, front),
      c = face(right, high, front),
      d = face(left, high, front)
    const e = face(left, low, back),
      f = face(right, low, back),
      g = face(right, high, back),
      h = face(left, high, back)
    const u = x * 0.23 - y * 0.14,
      w = u + width * 0.18,
      v = y * 0.16 + x * 0.06
    const tint = new Color(0xfff1dc).multiplyScalar(shade)
    trim.face(a, b, c, d, u, w, v, v + height * 0.18, tint)
    trim.face(b, f, g, c, w, w + depth * 0.18, v, v + height * 0.18, tint)
    trim.face(e, a, d, h, u - depth * 0.18, u, v, v + height * 0.18, tint)
    trim.face(d, c, g, h, u, w, v + height * 0.18, v + (height + depth) * 0.18, tint)
    trim.face(e, f, b, a, u, w, v - depth * 0.18, v, tint)
    trim.face(f, e, h, g, w, u, v, v + height * 0.18, tint)
  }
  for (const k of [-1, 1]) {
    const x = r * k,
      w = k * 5.8
    ashlar.face(face(x, -2), face(w, -2), face(w, top), face(x, top), x / 4, w / 4, -0.86, top / 2.32)
    ashlar.face(
      face(w, -1),
      at(t, k * 7.5, -1, 4),
      at(t, k * 7.5, 11, 4),
      face(w, top),
      0,
      1,
      -0.42,
      top / 2.32,
    )
    ashlar.face(face(x, -1), face(x, h), face(x, h, 1.6), face(x, -1, 1.6), 0, 1, 0, 1, 0x776e5f)
    for (let j = -2; j < 6; j++)
      stone(k * (r + 0.34), j * 0.53 + 0.23, -0.74, 0.76, 0.51, 0.56, 1.55 + rng() * 0.48)
    stone(k * (r + 0.36), h, -0.81, 0.93, 0.18, 0.72, 2)
  }
  const point = (theta: number, rad: number, z: number) =>
    face(-cos(theta) * rad, h + sin(theta) * rad, z)
  for (let j = 0; j < 21; j++) {
    const i = (j * PI) / 21,
      o = ((j + 1) * PI) / 21
    const a = -cos(i) * r,
      b = -cos(o) * r,
      ya = h + sin(i) * r,
      yb = h + sin(o) * r
    ashlar.face(
      face(a, ya),
      face(b, yb),
      face(b, top),
      face(a, top),
      a / 4,
      b / 4,
      ya / 2.32,
      top / 2.32,
      0xffffff,
      yb / 2.32,
      top / 2.32,
    )
    ashlar.face(face(a, ya), face(b, yb), face(b, yb, 2), face(a, ya, 2), i, o, 0, 1, 0x6d6155)
    const extra = j === 10 ? 0.97 : 0.77
    const lo = i + 0.004,
      hi = o - 0.004
    trim.face(
      point(lo, r - 0.045, -1.05),
      point(hi, r - 0.045, -1.05),
      point(hi, r + extra, -1.05),
      point(lo, r + extra, -1.05),
      i,
      o,
      0.12,
      0.4,
      new Color(0xfff1dc).multiplyScalar(1.43 + rng() * 0.6),
    )
    trim.face(
      point(lo, r - 0.045, -1.05),
      point(hi, r - 0.045, -1.05),
      point(hi, r, -0.72),
      point(lo, r, -0.72),
      i,
      o,
      0.4,
      0.47,
      0x988777,
    )
  }
  // Individual capstones and receding masonry at the shoulders leave the
  // crown readable when the camera crests the hill on an outward trip.
  for (let i = -7; i <= 7; i++) {
    const shade = 1.38 + rng() * 0.55
    const height = 0.33 + rng() * 0.046
    stone(i * 0.8, top + 0.06, -0.68, 0.776, height, 1.14, shade)
    if (field.layout.land === 'winter') {
      const crest = Math.abs(i) > 5 ? 0.68 : 0.06 + height / 2
      const depth = 0.095 + 0.065 * noise(i * 0.53, t.origin.z)
      coping.put(
        at(t, i * 0.8, top + crest + depth / 2 - 0.01, -0.64),
        1.15,
        depth,
        0.796,
        0xdbe6ed,
        t.rotation,
      )
    }
    if (Math.abs(i) > 5) {
      stone(i * 0.8, top + 0.4, -0.68, 0.775, 0.39, 1.16, shade)
      stone(i * 0.8, top + 0.63, -0.68, 0.798, 0.1, 1.31, 1.98)
    }
  }
  stone(0, top - 0.48, -0.67, 11.72, 0.24, 0.53, 1.26)
  stone(0, 7.46, -0.77, 1.88, 0.68, 0.22, 1.14)
}

/** One continuous, smooth-shaded apron per mouth, batched across all bores.
 * The wing walls set the edge profile. The back sinks into the actual hillside. */
class Backfill {
  private positions: number[] = []
  private uv: number[] = []
  private indices: number[] = []
  fill(t: Frame, field: Field, top: number) {
    const steps = 30,
      rows = 15
    for (let j = 0; j <= rows; j++) {
      const z = -0.4 + j * 0.52
      const shoulder = clamp((z + 0.72) / 4.72)
      for (let i = 0; i <= steps; i++) {
        const q = (i - steps / 2) / (steps / 2 - 2)
        const x =
          clamp(q, -1, 1) * (5.8 + 1.7 * shoulder) +
          (q - clamp(q, -1, 1)) * (0.12 + 6.8 * smooth(0, 3, z))
        const inner = smooth(1, 0.68, Math.abs(q))
        const p = at(t, x, top, z)
        const drift = noise(p.x * 0.47, p.z * 0.47)
        const chips = noise(p.x * 1.31, p.z * 1.31)
        // A pair of broken shale beds under turf. Seat the shoulders in the
        // masonry until they disappear into the cut, even on a sloping bore.
        const bed = z + drift * 0.72 + x * 0.087
        const shelves = 0.49 * smooth(1.3, 1.85, bed) + 0.53 * smooth(3, 3.52, bed)
        const ripple = smooth(-0.4, 1, z) * (drift * 0.72 + chips * 0.23 + shelves)
        const crown = 0.45 * (z + 0.4) + ripple
        const rise = mix(shoulder * 2.5 + 0.16 * smooth(0, 1.5, z), crown, inner)
        const ground = clamp(field.at(p.x, p.z) - p.y - 0.55, -1.1, rise + 2)
        const feather = max(
          smooth(4 + inner * (-1 + 0.8 * drift), 7, z),
          smooth(1, 1.15, Math.abs(q)),
        )
        p.addScaledVector(t.up, mix(rise, ground, feather))
        const k = this.positions.length / 3
        this.positions.push(p.x, p.y, p.z)
        this.uv.push(p.x * 0.16, p.z * 0.16)
        if (i && j) {
          const a = k - steps - 2
          this.indices.push(a, a + 1, k, a, k, k - 1)
        }
      }
    }
  }
  mount(root: Group, maps: Maps, winter: boolean, ground?: Material) {
    if (!this.indices.length) return
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    if (ground) {
      // What the board's ground reads at every point: plain hillside under a thin litter.
      const n = this.positions.length / 3
      const all = (...values: number[]) =>
        new Float32BufferAttribute(
          Array.from({ length: n * values.length }, (_, i) => values[i % values.length]),
          values.length,
        )
      geometry.setAttribute('color', all(1, 1, 1))
      geometry.setAttribute('pavement', all(0))
      geometry.setAttribute('ground', all(0.5, 0, 0))
      geometry.setAttribute('duff', all(0.5, 0))
      addMesh(root, geometry, ground)
      return
    }
    const bank = material({
      side: DoubleSide,
      roughness: 0.98,
      map: maps.rock,
      normalMap: maps['rock-n'],
      normalScale: new Vector2(0.58, 0.58),
    })
    bank.onBeforeCompile = (s) => {
      s.uniforms.grass = { value: maps.grass }
      s.uniforms.winter = { value: winter ? 1 : 0 }
      s.vertexShader =
        'varying float slope;\n' +
        s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nslope=normal.y;')
      s.fragmentShader =
        'varying float slope; uniform sampler2D grass; uniform float winter;\n' +
        s.fragmentShader.replace(
          '#include <map_fragment>',
          `
        vec3 shale=texture2D(map,vMapUv).rgb*vec3(1.08,1.08,1.10);
        vec3 turf=texture2D(grass,vMapUv*1.35).rgb;
        vec3 cover=mix(turf*vec3(.77,.80,.59),vec3(.70,.79,.87)*(.8+turf.g*.36),winter);
        float exposed=slope+(.27*shale.g+.29*turf.g-.12);
        diffuseColor.rgb*=mix(shale,cover,smoothstep(.72-.32*winter,.96-.08*winter,exposed));
      `,
        )
    }
    addMesh(root, geometry, bank)
  }
}
