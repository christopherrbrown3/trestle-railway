import { Color, Group, Vector2 } from 'three'
import type { Track } from '../rail/types.ts'
import type { Alignment, Field } from '../world/field.ts'
import { clamp, cos, max, min, PI, random, sin, smooth } from '../world/math.ts'
import type { Maps } from './materials.ts'
import { at, Batch, type Frame, frame, material, Surface } from './parts.ts'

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
  readonly ashlar = new Surface()
  readonly interior = new Surface()
  readonly trim = new Surface()
  readonly coping = new Batch()
  readonly iron = new Batch()
  readonly lamps = new Batch()
  readonly rng = random(700)
  mount(maps: Maps) {
    const root = new Group()
    const stone = {
      map: maps.masonry,
      normalMap: maps['masonry-n'],
      normalScale: new Vector2(0.9, 0.9),
    }
    if (this.ashlar.count) {
      const facade = this.ashlar.mount(root, stone)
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
    if (this.interior.count) this.interior.mount(root, stone)
    if (this.trim.count) this.trim.mount(root, { map: maps.rock, color: 0xffffff })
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
export function structures(field: Field, graph: Alignment, maps: Maps) {
  const kit = new Works()
  for (const track of field.layout.network.tracks) {
    if (track.structure === 'bridge') viaduct(kit, roadbed(graph, track), field)
    if (track.structure === 'tunnel') bore(kit, roadbed(graph, track))
  }
  return kit.mount(maps)
}

function viaduct(kit: Works, guide: Guide, field: Field) {
  const { ashlar, trim, coping, iron, rng } = kit
  const { length, sample } = guide
  const count = max(1, Math.round(length / 16.5))
  const span = length / count
  const half = 2.12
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
    coping.put(at(mid, 0, cy - 0.25), pier * 2 + 0.28, 0.42, 4.72, 0x999183, mid.rotation)
    coping.put(at(mid, 0, cy - 0.55), pier * 2 + 0.11, 0.18, 4.48, 0x797367, mid.rotation)
    for (const sign of [-1, 1])
      coping.put(at(mid, sign * 2.12, -0.66), 1.17, 0.65, 0.48, 0xb3a793, mid.rotation)
  }
  // Capstones and riveted iron handrails follow the actual curve, not a chord.
  const n = Math.ceil(length / 2.4)
  for (let j = 0; j < n; j++) {
    const a = sample((j * length) / n),
      b = sample(((j + 1) * length) / n)
    const t = sample(((j + 0.5) * length) / n)
    const len = length / n
    coping.put(at(t, 0, -0.69), len * 1.08, 0.43, 4.62, 0x796e61, t.rotation)
    for (const side of [-1, 1]) {
      const x = side * 2.08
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

function bore(kit: Works, guide: Guide) {
  const { sample, length } = guide
  const n = Math.ceil(length / 2)
  const r = 2.91,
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
      kit.iron.bar(at(a, sign * 2.8, 1), at(b, sign * 2.8, 1), 0.083, 0x312c28)
      if (i % 6 === 0) kit.lamps.put(at(a, sign * 2.79, 3.35), 0.48, 0.1, 0.12, 0xffffff, a.rotation)
    }
  }
  portal(kit, sample(0))
  portal(kit, sample(length, -1))
}
function portal(kit: Works, t: Frame) {
  const { ashlar, trim, coping, rng } = kit
  const top = 8.5,
    h = 3.16,
    r = 2.83
  const face = (x: number, y: number, z = -0.72) => at(t, x, y, z)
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
      coping.put(
        at(t, k * (r + 0.34), j * 0.53 + 0.23, -0.74),
        0.56,
        0.51,
        0.76,
        new Color(0xb5afa0).multiplyScalar(0.82 + rng() * 0.25),
        t.rotation,
      )
    coping.put(at(t, k * (r + 0.36), h, -0.81), 0.72, 0.18, 0.93, 0x958b7b, t.rotation)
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
  ashlar.face(face(-5.8, top), face(5.8, top), face(5.8, top, 5.4), face(-5.8, top, 5.4), 0, 2, 0, 2)
  // Individual capstones and receding masonry at the shoulders leave the
  // crown readable when the camera crests the hill on an outward trip.
  for (let i = -7; i <= 7; i++) {
    const col = new Color(0x928675).multiplyScalar(0.8 + rng() * 0.36)
    coping.put(at(t, i * 0.8, top + 0.06, -0.68), 1.14, 0.33 + rng() * 0.046, 0.776, col, t.rotation)
    if (Math.abs(i) > 5) {
      coping.put(at(t, i * 0.8, top + 0.4, -0.68), 1.16, 0.39, 0.775, col, t.rotation)
      coping.put(at(t, i * 0.8, top + 0.63, -0.68), 1.31, 0.1, 0.812, 0x968976, t.rotation)
    }
  }
  coping.put(at(t, 0, top - 0.48, -0.67), 0.53, 0.24, 11.72, 0x746755, t.rotation)
  coping.put(at(t, 0, 7.46, -0.77), 0.22, 0.68, 1.88, 0x675e51, t.rotation)
}
