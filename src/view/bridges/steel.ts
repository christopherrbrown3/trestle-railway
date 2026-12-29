import { Color, DoubleSide, Float32BufferAttribute, Group, LOD, Mesh, type Vector3 } from 'three'
import { EPS } from '../../rail/geometry.ts'
import { bearingAt, frontAt } from '../../world/abutment.ts'
import type { Field } from '../../world/field.ts'
import { clamp, max, min, random } from '../../world/math.ts'
import type { roadbed } from '../engineering.ts'
import type { Maps } from '../materials.ts'
import { addMesh, at, type Frame, material, Surface, v, Y } from '../parts.ts'
import { basis, type Parts, sheets } from './kit.ts'

type Guide = ReturnType<typeof roadbed>
type Span = { a: number; b: number; tall: boolean }
type Kit = {
  main: Plates
  close: Plates
  /** Concrete under the ends, kept apart where sandstone takes its place. */
  ends: Plates
  field: Field
  rng: () => number
}
const sides = [-1, 1]
const offset = (p: Vector3, axis: Vector3, d: number) => p.clone().addScaledVector(axis, d)
const along = (t: Frame) => v().crossVectors(Y, t.side)
const iron = 0x565e62
const edge = 0x706d66
const dark = 0x3e4447
const paint = (rng: () => number) =>
  new Color(iron).lerp(new Color(0x80523d), rng() ** 3 * 0.32).multiplyScalar(0.84 + rng() * 0.32)

// Give the finish the size of each plate in metres. UV zero is the lower left.
// Positive sizes carry rivet rows, negative ones mark cast concrete.
class Plates extends Surface {
  private sizes: number[] = []
  private shade: number[] = []
  plate(
    a: Vector3,
    b: Vector3,
    c: Vector3,
    d: Vector3,
    tint: Color | number,
    finish: 'plain' | 'rivets' | 'concrete' = 'plain',
    bottom = 1,
    top = 1,
  ) {
    this.face(a, b, c, d, 0, 1, 0, 1, tint)
    const sign = finish === 'rivets' ? 1 : finish === 'concrete' ? -1 : 0
    const w = sign * a.distanceTo(b),
      h = sign * a.distanceTo(d)
    for (let i = 0; i < 4; i++) this.sizes.push(w, h)
    this.shade.push(bottom, bottom, top, top)
  }
  override geometry() {
    const g = super.geometry()
    g.setAttribute('plateSize', new Float32BufferAttribute(this.sizes, 2))
    const c = g.getAttribute('color')
    for (let i = 0; i < c.count; i++) {
      const k = this.shade[i]
      c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k)
    }
    return g
  }
}

// Reuse the greyscale channel of the local rock scan for pitting and vertical
// runs. Resolve the rivet crowns at arm's length, filtering them out before
// they break up into sparkling subpixel dots. No per-bridge texture allocations.
function finish(maps: Maps) {
  const mat = material({
    side: DoubleSide,
    vertexColors: true,
    map: maps.rock,
    roughness: 0.74,
    metalness: 0.11,
  })
  mat.onBeforeCompile = (shader) => {
    const varying = 'varying vec2 plate; varying vec3 point;\n'
    shader.vertexShader =
      'attribute vec2 plateSize;\n' +
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nplate = plateSize; point = position;',
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 grain = vec2(point.x + point.z * .81, point.y + point.z * .29);
      float pit = texture2D(map, grain * .39).g;
      float run = texture2D(map, vec2(grain.x * .64, point.y * .056)).g;
      diffuseColor.rgb *= .77 + min(.51, pit * 1.7 + run * 1.15);
      if (plate.x < 0.) {
        float damp = 1. - smoothstep(.11, .25, point.y + .33 * pit);
        float stain = smoothstep(.08, .24, run + pit*.35) * (.24 + .61*vMapUv.y);
        diffuseColor.rgb *= mix(vec3(1.), vec3(.51,.39,.29), stain) * (1. - .47 * damp);
      } else if (plate.x > 0.) {
        vec2 margin = min(plate * .23, vec2(.068));
        vec2 pitch = max(plate - 2.*margin, vec2(.01));
        pitch /= max(vec2(1.), floor(pitch / .135 + .5));
        vec2 p = vMapUv * plate;
        vec2 rim = min(p, plate-p);
        vec2 dist = mod(p - margin + pitch*.5, pitch) - pitch*.5;
        vec2 delta = abs(dist);
        float r = min(length(vec2(delta.x, rim.y-margin.y)), length(vec2(rim.x-margin.x, delta.y)));
        float px = max(fwidth(p.x), fwidth(p.y));
        float rust = smoothstep(.052, .225, run + .62 * pit);
        float drip = 1. - smoothstep(.008, .046 + px, delta.x);
        float stain = rust * (.28 + .72*drip) * smoothstep(.29, .96, vMapUv.y);
        stain += rust * .49 * (1. - smoothstep(.03, .21, rim.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.32,.091,.025), min(.8,stain));
        diffuseColor.rgb *= .69 + .31*smoothstep(0., .13, min(rim.x,rim.y));
        float head = 1. - smoothstep(.016 - px*.5, .021 + px*.5, r);
        float halo = 1. - smoothstep(.019, .035 + px, r);
        float crown = 1.16 + 1.37 * clamp((dist.y - dist.x*.5)*65., -1., 1.);
        diffuseColor.rgb *= 1. + (head*crown - .67*halo) * (1.-smoothstep(.012,.065,px));
      }`,
      )
  }
  return mat
}

// A rolled angle or channel, with the return flanges turned into the frame.
function member(
  set: Plates,
  a: Vector3,
  b: Vector3,
  out: Vector3,
  width: number,
  depth: number,
  tint: Color | number,
  channel = false,
) {
  const across = b.clone().sub(a).cross(out).normalize()
  const left = offset(a, across, -width / 2),
    right = offset(b, across, -width / 2)
  const high = offset(a, across, width / 2),
    end = offset(b, across, width / 2)
  set.plate(left, right, end, high, tint, channel ? 'rivets' : 'plain', 0.75)
  set.plate(high, end, offset(end, out, -depth), offset(high, out, -depth), edge, 'plain', 1, 0.58)
  if (channel) set.plate(left, right, offset(right, out, -depth), offset(left, out, -depth), dark)
}

const seat = -2.76
const tray = -0.54
const girderBase = (overTower: boolean) => (overTower ? -2.23 : -2.58)
const girder = (field: Field) => field.profile.ballastTop + 0.14

/** Lay out complete 1:2 tower/girder repeats. Only the two approach spans
 * shorten when a particular track length cannot fit whole repeats. */
function spans({ length, sample }: Guide, field: Field): Span[] {
  const high = (t: Frame) => t.origin.y - max(0, field.at(t.origin.x, t.origin.z)) >= 8 - EPS
  // Aim for a 10.5 m tower plus a 21 m girder, adding a tower if a
  // 24 m girder at the start and 36 m repeats would still be too short.
  const n = max(Math.ceil((length - 24) / 36), Math.round((length - 21) / 31.5))
  const short = clamp(length / (3 * n + 2), 9, 12)
  const start = (length - (3 * n - 2) * short) / 2
  const towers = Array.from({ length: n }, (_, i) => {
    const a = start + 3 * i * short,
      b = a + short
    return { a, b, tall: high(sample(a)) && high(sample(b)) }
  })
  if (!towers.some((t) => t.tall)) {
    const count = Math.ceil(length / 24)
    return Array.from({ length: count }, (_, i) => ({
      a: (i * length) / count,
      b: ((i + 1) * length) / count,
      tall: false,
    }))
  }
  const result: Span[] = []
  let s = 0
  for (const tower of towers) {
    result.push({ a: s, b: tower.a, tall: false }, tower)
    s = tower.b
  }
  result.push({ a: s, b: length, tall: false })
  return result
}

// The track renderer already carries the ties, plates, running and guard
// rails. Catch the ballast toe (−565 ± 9 mm) on the inside of this trough.
function deck({ main, close, field, rng }: Kit, guide: Guide, { a, b, tall }: Span) {
  const web = girder(field),
    rim = field.profile.clear + 0.35
  const floor = -0.76
  const bottom = girderBase(tall)
  const count = Math.ceil((b - a) / 2.12)
  const tint = paint(rng)
  let p = guide.sample(a)
  let cross = p
  for (let i = 1; i <= count; i++) {
    const q = guide.sample(a + ((b - a) * i) / count)
    const strip = (
      set: Plates,
      z: number,
      y: number,
      w: number,
      h: number,
      color: Color | number,
      rivets = false,
    ) =>
      set.plate(
        at(p, z, y),
        at(q, z, y),
        at(q, w, h),
        at(p, w, h),
        color,
        rivets ? 'rivets' : 'plain',
      )
    strip(main, -rim, tray, rim, tray, edge)
    strip(main, -rim, floor, rim, floor, dark)
    for (const k of sides) {
      const z = k * web,
        r = k * rim
      // Ballast pan, turned-up edge, posts and two pipe rails outside clearance.
      strip(main, r, floor, r, tray, iron, true)
      strip(close, r, tray, r - k * 0.08, tray + 0.04, edge)
      const f = r - k * 0.12
      const post = (t: Frame) =>
        member(
          main,
          at(t, f + k * 0.032, tray),
          at(t, f + k * 0.032, 0.78),
          t.side.clone().multiplyScalar(k),
          0.074,
          0.069,
          iron,
        )
      post(p)
      if (i === count && b === guide.length) post(q)
      const curb = k * (field.profile.ballastToe + 0.045)
      strip(close, curb, tray, curb, tray + 0.15, iron, true)
      strip(close, curb, tray + 0.15, curb + k * 0.075, tray + 0.15, edge)
      for (const h of [0.27, 0.75]) {
        strip(main, f, h - 0.028, f, h + 0.028, iron)
        strip(main, f, h + 0.028, f - k * 0.056, h + 0.028, edge)
      }
      strip(main, z, bottom, z, floor, tint, true)
      // Paired plate girders with broad flange plates and a rolled outside edge.
      for (const [y, sign] of [
        [bottom, 1],
        [floor, -1],
      ]) {
        if (y === bottom) strip(main, z - k * 0.25, y, z + k * 0.25, y, iron)
        strip(close, z - k * 0.25, y, z - k * 0.25, y + sign * 0.09, iron)
        strip(close, z - k * 0.25, y + sign * 0.09, z, y + sign * 0.09, dark)
        strip(main, z + k * 0.25, y, z + k * 0.25, y + sign * 0.065, edge)
        strip(close, z + k * 0.25, y + sign * 0.065, z + k * 0.22, y + sign * 0.09, edge)
        strip(close, z + k * 0.22, y + sign * 0.09, z, y + sign * 0.09, iron, true)
      }
      // Angle stiffeners. At the joint two end stiffeners flank the bearings.
      const stiffener = (t: Frame, x: number) => {
        const corner = (y: number, d: number) => at(t, z + k * d, y, x)
        main.plate(
          corner(bottom, 0),
          corner(bottom, 0.21),
          corner(floor, 0.21),
          corner(floor, 0),
          iron,
          'plain',
          0.65,
          0.78,
        )
        member(
          close,
          at(t, z + k * 0.21, bottom, x),
          at(t, z + k * 0.21, floor, x),
          t.side.clone().multiplyScalar(k),
          0.095,
          0.025,
          edge,
          true,
        )
      }
      if (i === 1) stiffener(p, min(0.17, (b - a) / 4))
      stiffener(q, i === count ? -min(0.17, (b - a) / 4) : 0)
      // Floor beams, knee braces under the sidewalk and lateral cross bracing.
      member(close, at(p, z, floor - 0.67), at(p, r - k * 0.09, floor), p.ahead, 0.13, 0.09, iron)
      if (i % 2 === 0 || i === count) {
        member(
          main,
          at(cross, z, bottom + 0.22 + k * 0.055),
          at(q, -z, bottom + 0.22 + k * 0.055),
          Y,
          0.145,
          0.085,
          iron,
        )
      }
    }
    if (i % 2 === 0) cross = q
    member(main, at(p, -web, floor - 0.25), at(p, web, floor - 0.25), p.ahead, 0.39, 0.14, iron, true)
    p = q
  }
}

// Tapered pedestal with a chamfer around its cap. Sink the bottom past
// the downhill edge, even on a cut or where the river covers the footing.
function pedestal(
  { main, field, rng }: Kit,
  t: Frame,
  centre: Vector3,
  width: number,
  depth: number,
  cap?: number,
) {
  const x = along(t),
    z = t.side
  const ring = (spread: number, dy: number) =>
    [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ].map(([i, j]) =>
      offset(offset(offset(centre, x, i * (width / 2 + spread)), z, j * (depth / 2 + spread)), Y, dy),
    )
  const top = ring(-0.045, 0),
    lip = ring(0, -0.045)
  const base = ring(cap ? -0.05 : 0.21, 0)
  const low = cap
    ? centre.y - cap
    : min(centre.y - 0.7, ...base.map((p) => field.at(p.x, p.z) - 0.85))
  for (const p of base) p.y = low
  const color = new Color(0xc4bdb0).multiplyScalar(0.85 + 0.27 * rng())
  main.plate(top[0], top[1], top[2], top[3], color)
  if (cap) main.plate(base[3], base[2], base[1], base[0], 0x686860)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    main.plate(base[i], base[j], lip[j], lip[i], color, 'concrete', 0.36, 0.94)
    main.plate(lip[i], lip[j], top[j], top[i], 0xcac3b3)
  }
}

// Short closed plates for the bearing stack and the anchor shoes.
function block(
  set: Plates,
  p: Vector3,
  x: Vector3,
  z: Vector3,
  width: number,
  depth: number,
  height: number,
  tint: number,
) {
  const corner = (i: number, j: number, top = false) =>
    offset(offset(offset(p, x, (i * width) / 2), z, (j * depth) / 2), Y, top ? height : 0)
  for (const k of sides) {
    set.plate(
      corner(-k, k),
      corner(k, k),
      corner(k, k, true),
      corner(-k, k, true),
      tint,
      height > 0.1 ? 'rivets' : 'plain',
      0.63,
    )
    set.plate(
      corner(k, k),
      corner(k, -k),
      corner(k, -k, true),
      corner(k, k, true),
      tint,
      'plain',
      0.62,
    )
  }
  set.plate(corner(1, 1, true), corner(1, -1, true), corner(-1, -1, true), corner(-1, 1, true), edge)
}

// A deeper shoe carries the shallower girder over a tower. Both shoes
// land on one horizontal sole plate even when the alignment is graded.
function bearing({ main, field }: Kit, t: Frame, towerEnd: number) {
  const x = along(t)
  for (const k of sides) {
    const p = at(t, k * girder(field), seat)
    block(main, offset(p, Y, -0.12), x, t.side, 0.88, 0.8, 0.12, dark)
    for (const side of sides) {
      const height = girderBase(side === towerEnd) - seat
      const shoe = offset(p, x, side * 0.182)
      block(main, shoe, x, t.side, 0.285, 0.52, height - 0.036, iron)
      block(main, offset(shoe, Y, height - 0.036), x, t.side, 0.328, 0.59, 0.067, edge)
    }
  }
}

function pier(kit: Kit, t: Frame, abutment: boolean) {
  if (abutment) kit = { ...kit, main: kit.ends }
  const top = at(t, 0, seat - 0.12)
  const width = abutment ? 2.25 : 1.35,
    depth = 2 * girder(kit.field) + 1.36
  pedestal(kit, t, offset(top, Y, -0.395), width, depth)
  pedestal(kit, t, top, width + 0.46, depth + 0.44, 0.41)
}

function leg(t: Frame, k: number, end: number, field: Field) {
  const x = along(t),
    z = t.side
  const head = at(t, k * girder(field), seat - 0.07)
  const slope = x
    .clone()
    .multiplyScalar(0.037 * end)
    .addScaledVector(z, k * 0.145)
  // Intersect the battered leg with the bank, leaving room for a concrete
  // shoulder above both the high side of the footing and the waterline.
  const bottom = (d: number) => offset(head, slope, d)
  const clear = (d: number) => {
    const p = bottom(d)
    let h = 0
    for (const i of sides)
      for (const j of sides) {
        const q = offset(offset(p, x, i * 0.58), z, j * 0.58)
        h = max(h, field.at(q.x, q.z))
      }
    return head.y - d - h - 0.89
  }
  let lo = 0,
    hi = max(1, head.y)
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2
    if (clear(mid) > 0) lo = mid
    else hi = mid
  }
  lo = max(1.8, lo)
  const foot = bottom(lo)
  foot.y -= lo
  return { head, foot, x, z, t }
}

type Leg = ReturnType<typeof leg>
const joint = (height: number, i: number, n: number) => 0.48 + ((height - 0.77) * i) / n

// The leg channels, battens and gussets share the same leaned coordinate
// system. Keep the bearing faces horizontal, even on a grade.
function column(kit: Kit, post: Leg, panels: number) {
  const { main, close, rng } = kit
  const { head, foot, x, z, t } = post
  const color = paint(rng)
  const h = head.y - foot.y
  const point = (dx: number, dz: number, y: number) =>
    offset(offset(foot.clone().lerp(head, y / h), x, dx), z, dz)
  for (const k of sides) {
    const flange = (
      a: number,
      b: number,
      c: number,
      d: number,
      tint: Color | number,
      bolts = false,
    ) =>
      main.plate(
        point(a, b, 0),
        point(c, d, 0),
        point(c, d, h),
        point(a, b, h),
        tint,
        bolts ? 'rivets' : 'plain',
        0.68,
      )
    // Each C section has a web and two chamfered returns.
    flange(0.32 * k, 0.23 * k, 0.32 * k, -0.23 * k, color, true)
    for (const side of sides) {
      flange(0.32 * k, 0.23 * side, 0.295 * k, 0.255 * side, edge)
      flange(0.295 * k, 0.255 * side, 0.15 * k, 0.255 * side, color)
    }
    const batten = (lo: number, hi: number, wide: boolean) => {
      const r = wide ? 0.35 : 0.295,
        d = k * (wide ? 0.272 : 0.265)
      close.plate(
        point(-r, d, lo),
        point(r, d, lo),
        point(r, d, hi),
        point(-r, d, hi),
        edge,
        'rivets',
        0.72,
      )
      close.plate(
        point(-r, d, hi),
        point(r, d, hi),
        point(r, 0.24 * k, hi),
        point(-r, 0.24 * k, hi),
        iron,
      )
      if (wide)
        close.plate(
          point(k * 0.335, -0.31, lo),
          point(k * 0.335, 0.31, lo),
          point(k * 0.335, 0.31, hi),
          point(k * 0.335, -0.31, hi),
          iron,
          'rivets',
        )
    }
    const step = (h - 0.77) / panels
    for (let i = 0; i <= panels; i++) {
      const level = joint(h, i, panels)
      batten(level - 0.415, min(h, level + 0.415), true)
      if (i === panels) break
      const count = clamp(Math.round(step / 1.13), 1, 14)
      for (let j = 1; j < count; j++) {
        const y = level + (step * j) / count
        batten(y - 0.118, y + 0.118, false)
      }
    }
  }
  const base = offset(foot, Y, -0.14)
  pedestal(kit, t, base, 1.51, 1.36)
  block(main, base, x, z, 1.14, 0.98, 0.154, iron)
  for (const k of sides)
    for (const side of sides) {
      const anchor = point(0.455 * k, 0.365 * side, 0.014)
      block(close, anchor, x, z, 0.095, 0.095, 0.076, dark)
      // Taper the triangular stiffener down to the sole plate.
      close.plate(
        point(k * 0.32, side * 0.17, 0.014),
        point(k * 0.51, side * 0.17, 0.014),
        point(k * 0.51, side * 0.17, 0.072),
        point(k * 0.32, side * 0.17, 0.51),
        edge,
      )
    }
}

function tower(kit: Kit, a: Frame, b: Frame) {
  const { main, field, rng } = kit
  const posts = [
    leg(a, -1, -1, field),
    leg(b, -1, 1, field),
    leg(b, 1, 1, field),
    leg(a, 1, -1, field),
  ]
  const heights = posts.map((p) => p.head.y - p.foot.y)
  // Bound the work even for imported layouts with extreme elevations.
  const panels = clamp(
    Math.round(max(...heights) / 5.8),
    1,
    min(10, Math.floor(min(...heights) - 0.77)),
  )
  for (const p of posts) column(kit, p, panels)
  // Each joint on a sloping bank belongs to two faces. Interpolate along
  // the actual leg so the bracing lands on that joint on both faces.
  const tier = (i: number) =>
    posts.map(({ foot, head }) => {
      const h = head.y - foot.y
      return foot.clone().lerp(head, joint(h, i, panels) / h)
    })
  let lower = tier(0)
  for (let i = 0; i <= panels; i++) {
    const upper = tier(i)
    for (let j = 0; j < 4; j++) {
      const next = (j + 1) % 4
      const a = upper[j],
        b = upper[next]
      const out = b.clone().sub(a).cross(Y).normalize().negate()
      const beam = (p: Vector3, q: Vector3, shift: number, width: number, channel = false) =>
        member(
          main,
          offset(p, out, shift),
          offset(q, out, shift),
          out,
          width,
          channel ? 0.16 : 0.091,
          paint(rng),
          channel,
        )
      beam(a, b, 0.16, i === panels ? 0.52 : 0.32, true)
      if (i > 0) {
        beam(lower[j], b, 0.09, 0.19)
        beam(a, lower[next], -0.025, 0.19)
      }
    }
    lower = upper
  }
}

/** How deep the modelled abutment goes, how much each lift adds, and where it meets the ground. */
const ABUTMENT = { base: 6.3, lift: 3 }
const FEET = [-7.3, -5.6, -3.8, 0, 3.8, 5.6, 7.3].map((side) => [side, frontAt(side) + 0.3])
/** Sandstone under the end of a bridge, looking out along it, with as many lifts as the bank asks. */
function abutment(parts: Parts, t: Frame, field: Field) {
  const x = along(t)
  const turn = basis(t.side.clone().negate(), Y, x)
  parts.put('abutment', 'Abutment', t.origin, turn)
  const low = min(
    ...FEET.map(([side, out]) => {
      const p = offset(offset(t.origin, t.side, side), x, out)
      return field.at(p.x, p.z)
    }),
  )
  const n = clamp(Math.ceil((t.origin.y - low + 0.5 - ABUTMENT.base) / ABUTMENT.lift), 0, 40)
  for (let i = 0; i < n; i++)
    parts.put(
      'abutment',
      i % 2 ? 'LiftB' : 'LiftA',
      offset(t.origin, Y, -ABUTMENT.base - i * ABUTMENT.lift),
      turn,
    )
}

export function steelBridges(root: Group, guides: Guide[], field: Field, maps: Maps, parts?: Parts) {
  const main = new Plates()
  const ends = parts ? new Plates() : main
  const kit: Kit = { main, close: new Plates(), ends, field, rng: random(field.layout.seed) }
  const mat = finish(maps)
  // Batch the load-bearing silhouette across the layout. Batten plates,
  // gussets and flange returns drop out by section, not by whole bridge.
  const detail = () => {
    const mesh = new Mesh(kit.close.geometry(), mat)
    mesh.name = 'Steel fittings'
    mesh.receiveShadow = true
    mesh.geometry.computeBoundingSphere()
    const sphere = mesh.geometry.boundingSphere
    if (!sphere) return
    const lod = new LOD()
    lod.position.copy(sphere.center)
    mesh.position.copy(sphere.center).negate()
    lod.addLevel(mesh, 0)
    lod.addLevel(new Group(), sphere.radius + 48, 0.1)
    root.add(lod)
    kit.close = new Plates()
  }
  for (const guide of guides) {
    const inset = bearingAt(guide.length)
    let previousTower = false,
      start = 0
    for (const span of spans(guide, field)) {
      const { a, b, tall } = span
      const support = guide.sample(a === 0 ? inset : a)
      deck(kit, guide, span)
      if (tall) tower(kit, support, guide.sample(b))
      else if (!previousTower) pier(kit, support, a === 0)
      bearing(kit, support, tall ? 1 : previousTower ? -1 : 0)
      previousTower = tall
      if (b - start >= 40 && guide.length - b >= 12) {
        detail()
        start = b
      }
    }
    const end = guide.sample(guide.length - inset)
    pier(kit, end, true)
    bearing(kit, end, 0)
    if (parts)
      for (const t of [guide.sample(inset), guide.sample(guide.length - inset, -1)])
        abutment(parts, t, field)
    detail()
  }
  const steel = addMesh(root, kit.main.geometry(), mat)
  steel.name = 'Steel trestles'
  sheets(steel)
  if (!parts) return
  const concrete = new Group()
  concrete.name = 'Concrete abutments'
  sheets(addMesh(concrete, ends.geometry(), finish(maps)))
  root.add(concrete)
  parts.concrete = concrete
}
