import {
  BufferAttribute,
  BufferGeometry,
  Color,
  type Group,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Vector3,
} from 'three'
import { clearings } from '../../world/field.ts'
import type { VillagePlacement } from '../index.ts'
import { bench } from '../props.ts'
import type { Workshop } from '../workshop.ts'
import { camphouse } from './camphouse.ts'
import { chapel } from './chapel.ts'
import { depot } from './depot.ts'
import { store } from './store.ts'
import { type Clock, type Kit, readInside } from './trackside.ts'

// The buildings of Laurel Gap are modelled in Blender (tools/scenery/town) and share one sheet
// of finishes and one material. A building is a shell and parts: a window, a bracket, a bay of
// canopy. The file holds each part once and says where its copies stand. They are put together
// here when the file arrives, so a whole building is one draw.

const models = {
  depot: { pivot: 'Depot', standIn: depot },
  camphouse: {
    // The last three are the same houses without their yards.
    pivot: ['HouseA', 'HouseB', 'HouseC', 'HouseABare', 'HouseBBare', 'HouseCBare'],
    standIn: camphouse,
  },
  store: { pivot: 'Store', standIn: store },
  chapel: { pivot: 'Chapel', standIn: chapel },
  // The seat on the depot's platform, by itself.
  bench: { pivot: 'Seat', standIn: bench },
} as const
export type TownKind = keyof typeof models
/** A bench is shared with other lands, whose own is drawn in code, so it is asked for by name. */
export const isTown = (p: VillagePlacement, appalachian = false) =>
  Object.hasOwn(models, p.kind) && (appalachian || p.kind !== 'bench')

/** A part's name, where a copy stands, its turn, its share of the light and what its windows show. */
type Copy = [name: string, x: number, y: number, z: number, yaw: number, shade: number, room: number]
/** What glows after dark: its middle, the way it faces (0, 0 for a bulb), half its width and its area. */
export type Glow = [
  x: number,
  y: number,
  z: number,
  fx: number,
  fz: number,
  half: number,
  area: number,
]

/** Rooms in the sheet, side by side, and their width in it. A copy whose room is above these is lit. */
const ROOMS = 4
const ROOM = 480 / 2048 / ROOMS
/** Vertex alpha from here up marks a window (docs/village.md). */
const GLASS = 192

/** Steps of the file's shades to a byte, and of its places on the sheet to the whole of it. */
const TINT = 255 / 63
const TEXELS = 4096

/** Where a part lies in its building's mesh: its first point, points, first corner and corners. */
type Span = [name: string, points: number, count: number, corners: number, length: number]

/** Put the copies of a building's parts, its shell among them, into one mesh. */
function assemble({ geometry, matrix }: Mesh, spans: Span[], copies: Copy[]) {
  // Small whole numbers, as tools/scenery/town/pack.mjs explains.
  const { position: p, _facing: q, _shade: c, _spot: t } = geometry.attributes
  const corners = geometry.index
  const parts = new Map(spans.map((span) => [span[0], span]))
  const sum = (k: 2 | 4) => copies.reduce((n, [name]) => n + (parts.get(name)?.[k] ?? 0), 0)
  const points = sum(2)
  const position = new Float32Array(points * 3)
  const normal = new Int16Array(points * 3)
  const color = new Uint8Array(points * 4)
  const uv = new Uint16Array(points * 2)
  const index = new Uint32Array(sum(4))
  const v = new Vector3()
  const move = new Matrix4()
  let base = 0
  let next = 0
  for (const [n, [name, x, y, z, yaw, shade, room]] of copies.entries()) {
    const span = parts.get(name)
    if (!span) continue
    const [, from, count, first, length] = span
    move.makeRotationY(yaw).setPosition(x, y, z)
    // The file keeps positions as small integers, scaled by their node.
    const place = move.clone().multiply(matrix)
    for (let j = 0; j < count; j++) {
      const i = from + j
      const k = base + j
      v.fromBufferAttribute(p, i)
        .applyMatrix4(place)
        .toArray(position, k * 3)
      v.fromBufferAttribute(q, i).transformDirection(move)
      normal.set([v.x * 32767, v.y * 32767, v.z * 32767], k * 3)
      const alpha = c.getW(i) * 64
      if (alpha >= GLASS)
        color.set([room < ROOMS ? 0 : 255, c.getY(i) * TINT * shade, (n * 97) % 256, alpha], k * 4)
      else {
        const lamp = alpha >= 128 ? TINT : TINT * shade
        color.set(
          [c.getX(i), c.getY(i), c.getZ(i)].map((s) => Math.min(255, s * lamp)),
          k * 4,
        )
        color[k * 4 + 3] = alpha
      }
      uv[k * 2] = (t.getX(i) / TEXELS + (alpha >= GLASS ? (room % ROOMS) * ROOM : 0)) * 65535
      uv[k * 2 + 1] = (t.getY(i) / TEXELS) * 65535
    }
    for (let i = 0; corners && i < length; i++) index[next++] = base + corners.getX(first + i) - from
    base += count
  }
  const whole = new BufferGeometry()
  whole.setAttribute('position', new BufferAttribute(position, 3))
  whole.setAttribute('normal', new BufferAttribute(normal, 3, true))
  whole.setAttribute('color', new BufferAttribute(color, 4, true))
  whole.setAttribute('uv', new BufferAttribute(uv, 2, true))
  whole.setIndex(new BufferAttribute(index, 1))
  whole.computeBoundingSphere()
  return whole
}

/** What stands in the yard of a house and not against its walls. */
const YARD = new Set(['rails', 'privy', 'wash'])

/** Turn a file of shells and parts into one with a whole mesh for each building, variant and level. */
export function assembleTown(scene: Group) {
  scene.updateMatrixWorld(true)
  const heads: Mesh[] = []
  scene.traverse((o) => {
    if (o instanceof Mesh && typeof o.userData.places === 'string') heads.push(o)
  })
  for (const head of heads) {
    const { parts, places, lights = '{}' } = head.userData
    const [, , level] = head.name.split('_')
    const glows = JSON.parse(lights)
    const spans: Span[] = JSON.parse(parts)
    const variants = Object.entries<Copy[]>(JSON.parse(places))
    // The depot's bench also stands alone, turned about the middle of its feet.
    if (head.parent?.name === 'Depot' && spans.some(([name]) => name === 'seat'))
      variants.push(['Seat', [['seat', 0, 0, -0.135, 0, 1, 0]]])
    const stand = (variant: string, geometry: BufferGeometry, lights: string) => {
      const mesh = new Mesh(geometry, head.material)
      mesh.name = `${variant}_Satin${level ? `_${level}` : ''}`
      mesh.userData.lights = glows[lights]
      head.parent?.add(mesh)
    }
    for (const [variant, copies] of variants) {
      // The yard comes last, so the house alone is the first part of the same points.
      const [own, yard] = [false, true].map((out) => copies.filter(([n]) => YARD.has(n) === out))
      const whole = assemble(head, spans, [...own, ...yard])
      stand(variant, whole, variant)
      if (!yard.length || !whole.index) continue
      const bare = new BufferGeometry()
      for (const [key, value] of Object.entries(whole.attributes)) bare.setAttribute(key, value)
      const corners = new Map(spans.map(([name, , , , length]) => [name, length]))
      const end = own.reduce((n, [name]) => n + (corners.get(name) ?? 0), 0)
      bare.setIndex(new BufferAttribute(whole.index.array.slice(0, end), 1))
      bare.boundingSphere = whole.boundingSphere
      stand(`${variant}Bare`, bare, variant)
    }
    head.removeFromParent()
    head.geometry.dispose()
  }
  return scene
}

/**
 * The one finish of every building. Vertex alpha says what a surface is, as on the trackside
 * pieces: bare, painted in the placement's colour, a lamp or a window. A window shows a dim
 * room, mirrors the sky over a ragged line of trees, and glows where someone is home.
 */
export function townFinish(source: MeshStandardMaterial, night: Clock) {
  const m = source.clone()
  m.name = 'Town'
  m.metalnessMap = null
  // The loader finds no normals or colours of the usual names on the parts, and sets these otherwise.
  m.flatShading = false
  m.vertexColors = true
  m.onBeforeCompile = (s) => {
    readInside(s)
    s.uniforms.lampNight = night
    s.vertexShader = `centroid varying vec4 vLamp;\n${s.vertexShader}`.replace(
      '#include <color_vertex>',
      `
      float kind = floor(floor(color.a * 255. + .5) / 64.);
      vec3 own = vec3(1.);
      #ifdef USE_INSTANCING_COLOR
        own = instanceColor;
      #endif
      vColor = vec4(kind > 2. ? color.ggg : kind > 1. ? color.bbb : color.rgb * mix(vec3(1.), own, kind), 1.);
      vLamp = vec4(color.rgb, kind);
      `,
    )
    s.fragmentShader = `uniform float lampNight;\ncentroid varying vec4 vLamp;\n${s.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        `
        bool glass = vLamp.a > 2.5;
        bool bulb = vLamp.a > 1.5 && !glass;
        vec3 sheet = diffuseColor.rgb;
        diffuseColor.rgb = bulb ? vColor.rgb : sheet * vColor.rgb * (glass ? .6 : 1.);
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        const vec3 tungsten = vec3(1., .56, .22);
        if (bulb) totalEmissiveRadiance += vec3(1., .6, .25) * 3.2 * mix(vLamp.r, vLamp.g, lampNight);
        // Lamplight in the room and through the curtains.
        if (glass) {
          // One lamp hangs in the middle of each room, so its corners stay dim.
          vec2 room = vec2(fract((vMapUv.x * 2048. - 1024.) / 120.), (vMapUv.y * 2048. - 1800.) / 240.);
          room -= vec2(.32 + .36 * vLamp.b, .34);
          float pool = .30 + 1.15 * exp(-5. * dot(room, room));
          totalEmissiveRadiance += (sheet * 2.3 + .10) * pool * tungsten * vLamp.r * lampNight;
        }
        `,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `
        #include <lights_physical_fragment>
        if (glass) {
          vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
          float round_ = atan(r.z, r.x) + vLamp.b * 1.7;
          float wood = .13 + .05 * sin(round_ * 5.) + .03 * sin(round_ * 13. + 1.) + .016 * sin(round_ * 37.);
          float sky = smoothstep(wood - .035, wood + .035, r.y);
          material.specularColor = mix(vec3(.12, .088, .055), vec3(.24), sky);
          material.specularF90 = mix(.3, 1., sky);
          material.specularColorBlended = material.specularColor;
        } else {
          // Old paint and brick do not flash at a low sun, so signs stay legible against it.
          material.roughness = max(material.roughness, .74);
          material.specularF90 = .15;
        }
        `,
      )
      .replace(
        '#include <lights_fragment_end>',
        `
        #include <lights_fragment_end>
        // Raking sun on old glass. Roll off the direct glint towards gold before
        // the lens spreads it, leaving the reflected sky and lit rooms alone. The
        // sheets were blown and flattened by hand, so the gold ripples down each pane.
        if (glass) {
          vec3 sun = reflectedLight.directSpecular;
          vec2 pane = vMapUv * 2048.;
          float limit = (.44 + .2 * vLamp.b)
            * (.8 + .3 * sin(pane.y * .045 + 2. * sin(pane.x * .035 + vLamp.b * 19.)));
          reflectedLight.directSpecular = sun * vec3(1., .72, .4) * (limit / (limit + sun.r));
        }
        `,
      )
  }
  m.customProgramCacheKey = () => 'town'
  return m
}

/** Railroad colours of the time for the woodwork of a depot. */
const TRIM = [0x405b49, 0x6e4a35, 0x3f5c58, 0x7a6a44].map((c) => new Color(c))
const white = new Color(1, 1, 1)
/** The paints a coal company bought by the barrel, faded by its own smoke. */
const SIDING = [0xe0b26e, 0x9db18a, 0xeee3c6, 0x86a3ae, 0xb0584a, 0xc2ad8c].map((c) => new Color(c))
export const SIDINGS = SIDING.length
/** White lead, a little different every time it was mixed. */
const LEAD = [0xffffff, 0xf6f3e8, 0xeff2f0].map((c) => new Color(c))
/** Oiled slats, over the brown the bench is painted in the file. */
const SLATS = new Color(0xb9a58c)
/** Houses this near each other never share a colour, and next-door ones never a roof, in metres. */
const NEAR = { colour: 26, roof: 17 }

type Look = { colour: number; roof: number }
const chosen = new WeakMap<readonly VillagePlacement[], Map<VillagePlacement, Look>>()
/** Colour and roof for every house of a table: its seed's choice, unless a neighbour has it already. */
export function houses(pieces: readonly VillagePlacement[]) {
  let looks = chosen.get(pieces)
  if (looks) return looks
  looks = new Map()
  for (const p of pieces) {
    if (p.kind !== 'camphouse') continue
    const seed = Math.abs(Math.floor(p.seed ?? 1))
    const pick = (key: keyof Look, count: number) => {
      const taken = new Set<number>()
      for (const [q, look] of looks as Map<VillagePlacement, Look>)
        if (Math.hypot(p.x - q.x, p.z - q.z) < NEAR[key]) taken.add(look[key])
      let k = 0
      while (k < count - 1 && taken.has((seed + k) % count)) k++
      return (seed + k) % count
    }
    looks.set(p, { colour: pick('colour', SIDING.length), roof: pick('roof', 3) })
  }
  chosen.set(pieces, looks)
  return looks
}

export const town: Kit = {
  name: 'Town',
  file: 'town',
  models,
  ground: {
    depot(b: Workshop) {
      b.spot(0, 3.95, 32, 3.8)
      for (let j = -4; j <= 4; j++) b.spot(j * 3.6 + 1.06, 5.7, 4.9, 4.2, true)
    },
    // Tight under the sills and round the stones. The baked shade does the rest.
    camphouse(b: Workshop) {
      b.spot(0, 0, 7.4, 7.2)
      b.spot(0, 4.1, 7, 3.2)
    },
    store(b: Workshop) {
      b.spot(0, 0, 8.4, 10.4)
      b.spot(0, 5.7, 8.3, 3.4)
    },
    bench(b: Workshop) {
      b.spot(0, 0, 2.9, 1.2)
    },
    chapel(b: Workshop) {
      b.spot(0, 0, 7.9, 11.4)
      b.spot(0, 6.6, 4, 5)
    },
  },
  pads: clearings,
  finish: townFinish,
  character: (p, pieces) => {
    const house = houses(pieces).get(p)
    const seed = Math.abs(Math.floor(p.seed ?? 1) - 1)
    const [own] =
      house !== undefined
        ? [SIDING[house.colour]]
        : p.kind === 'bench'
          ? [SLATS]
          : [p.kind === 'chapel' ? LEAD[seed % 3] : TRIM[seed % 4]]
    return { paint: own.clone(), aspect: white }
  },
  variant: (p, pieces) => (houses(pieces).get(p)?.roof ?? 0) + (p.bare ? 3 : 0),
  prepare: assembleTown,
  glows: (mesh) =>
    ((mesh.userData.lights ?? []) as Glow[]).map(([x, y, z, fx, fz, half, area]) => ({
      at: new Vector3(x, y, z),
      area,
      aim: new Vector3(fx, 0, fz),
      half: new Vector3(-fz, 0, fx).multiplyScalar(half),
    })),
  bulk: 0.6,
  full: 420_000,
}
