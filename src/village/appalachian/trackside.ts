import {
  AdditiveBlending,
  type BufferGeometry,
  type Camera,
  Color,
  Frustum,
  Group,
  InstancedMesh,
  LOD,
  MathUtils,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Quaternion,
  ShaderChunk,
  Sphere,
  Sprite,
  SpriteMaterial,
  type Texture,
  Vector3,
} from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { FLARE, soft } from '../../stock/soft.ts'
import type { Patch } from '../../view/lamplight.ts'
import type { VillagePlacement } from '../index.ts'
import { Paints, Workshop } from '../workshop.ts'
import { crossbuck } from './crossbuck.ts'
import { mailcart } from './mailcart.ts'
import { signal } from './signal.ts'
import { tank } from './tank.ts'

// The water tank, signal, crossing sign and mail cart are modelled in Blender
// (tools/scenery/trackside) and share one packed file, one material and one shader program.
// Every copy of a piece is one instance, so a yard full of them costs a few draws. The full
// level and the sharper maps sit in a second file that loads once the camera comes near on a
// device that may show it.

const models = {
  tank: { pivot: 'Tank', standIn: tank },
  signal: { pivot: 'Signal', standIn: signal },
  crossbuck: { pivot: 'Crossbuck', standIn: crossbuck },
  mailcart: { pivot: 'Mailcart', standIn: mailcart },
} as const
export type TracksideKind = keyof typeof models
export type TracksidePlacement = VillagePlacement & { kind: TracksideKind }
export const isTrackside = (p: VillagePlacement): p is TracksidePlacement =>
  Object.hasOwn(models, p.kind)

/** Device pixels per metre from which a piece shows its full and its middle level. */
export const DENSITY = { full: 24, middle: 5 }

/**
 * A family of models that share a pair of files, one sheet of finishes and one material. The
 * trackside pieces are one. The buildings of the town are another (town.ts).
 */
export type Kit = {
  /** Its name in the scene. */
  name: string
  /** The base file in public/village. The full level is in the one with `-detail` after it. */
  file: string
  models: Partial<
    Record<
      VillagePlacement['kind'],
      {
        /** Its node in the file, or one for each variant. The placement's seed picks among them. */
        pivot: string | readonly string[]
        standIn: (b: Workshop) => void
      }
    >
  >
  /** Contact shade on the ground in each piece's own frame, and the light its lamps throw. */
  ground: Partial<Record<VillagePlacement['kind'], (b: Workshop) => void>>
  /** Half the level ground a kind is given, which its contact shade must not run off. */
  pads?: Partial<Record<VillagePlacement['kind'], readonly [number, number]>>
  finish: (
    source: MeshStandardMaterial,
    night: Clock,
    at: { value: Vector3 },
    lit: Clock,
  ) => MeshStandardMaterial
  /** The colours a placement brings to its paint and its lamps. */
  character: (
    p: VillagePlacement,
    pieces: readonly VillagePlacement[],
  ) => { paint: Color; aspect: Color }
  /** Which of a kind's variants a placement is, where its seed alone does not say. */
  variant?: (p: VillagePlacement, pieces: readonly VillagePlacement[]) => number
  /** Work done once on a file that has arrived. */
  prepare?: (scene: Group) => Group
  /** How much of its own radius a piece stands nearer than its middle. */
  bulk: number
  /** What shines on its surroundings after dark, in a piece's own frame, for kits whose file says. */
  glows?: (mesh: Mesh) => Patch[]
  /** Triangles all the pieces at full detail may add up to. The nearest are served first. */
  full: number
}

/** A piece moves finer at this many times a threshold, and coarser at the threshold over it. */
const HYSTERESIS = 1.1
/** Triangles all the pieces at full detail may add up to. The nearest are served first. */
export const FULL_TRIANGLES = 260_000
/** A work light burns from late dusk, as the lamps of the tipple do. */
const lampLight = (night: number) => Math.max(0, Math.min(1, (night - 0.25) / 0.75))

type Shader = Parameters<MeshStandardMaterial['onBeforeCompile']>[0]
export type Clock = { value: number }
type Pair = [number, number]

/**
 * A hoop or a bolt across the valley covers only part of a pixel. Read its paint, shade and
 * normal inside that part. The middle of the pixel can lie beyond the end of its strip, where
 * the sheet holds something else, and would show as a bright speck.
 */
export function readInside(s: Shader) {
  for (const name of ['uv_pars', 'color_pars', 'normal_pars'] as const) {
    const inside = (stage: 'vertex' | 'fragment') =>
      ShaderChunk[`${name}_${stage}`].replaceAll('varying ', 'centroid varying ')
    s.vertexShader = s.vertexShader.replace(`#include <${name}_vertex>`, inside('vertex'))
    s.fragmentShader = s.fragmentShader.replace(`#include <${name}_fragment>`, inside('fragment'))
  }
}

/** What the upper signal head shows, by seed. The lower one stays at stop. */
const aspects = { clear: new Color(0.1, 1.15, 0.52), approach: new Color(1.35, 0.58, 0.07) }
const glsl = ({ r, g, b }: Color) => `vec3(${[r, g, b].map((x) => x.toFixed(3))})`

/**
 * The one finish of all four pieces. Two bits of the vertex alpha say what a surface is: bare,
 * painted, a lamp, or a lamp in the placement's colour. The other six hold how openly it lies in
 * sight of the tank's work lamp at `lampAt`, whose light is worked out here for each pixel. On a
 * lamp the vertex colour is data: light by day, light by night and the grey of the unlit glass.
 * The instance colour is the shade of the paint, with 2 more in red where the signal shows
 * approach. `lampLit` is how much of the lamp's light is worked out here, none where the film
 * lays it over the picture (src/view/lamplight.ts).
 */
export function weathered(
  source: MeshStandardMaterial,
  night: Clock,
  lampAt: { value: Vector3 },
  lampLit: Clock = night,
) {
  const m = source.clone()
  m.metalnessMap = null
  m.onBeforeCompile = (s: Shader) => {
    readInside(s)
    Object.assign(s.uniforms, { lampNight: night, lampLit, lampAt })
    s.vertexShader = `
      uniform float lampNight, lampLit;
      uniform vec3 lampAt;
      centroid varying vec4 vLamp;
      ${s.vertexShader}`.replace(
      '#include <color_vertex>',
      `
      float code = floor(color.a * 255. + .5);
      float kind = floor(code / 64.);
      vec3 own = vec3(1.);
      vec3 aspect = vec3(1.);
      vec3 toLamp = lampAt - position;
      #ifdef USE_INSTANCING
        toLamp = mat3(instanceMatrix) * toLamp / length(instanceMatrix[0].xyz);
      #endif
      #ifdef USE_INSTANCING_COLOR
        float caution = step(2., instanceColor.r);
        own = vec3(instanceColor.r - 2. * caution, instanceColor.gb);
        aspect = mix(${glsl(aspects.clear)}, ${glsl(aspects.approach)}, caution);
      #endif
      if (kind > 1.) {
        vColor = vec4(color.bbb, 1.);
        vLamp = vec4(mix(vec3(1.), aspect, kind - 2.) * (5.5 * mix(color.r, color.g, lampNight)), 2.);
      } else {
        vColor = vec4(color.rgb * mix(vec3(1.), own, kind), 1.);
        vLamp = vec4(mat3(modelViewMatrix) * toLamp, (code - 64. * kind) / 63. * lampLit);
      }
      `,
    )
    s.fragmentShader = `centroid varying vec4 vLamp;\n${s.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        `
        bool glass = vLamp.a > 1.5;
        vec3 sheet = diffuseColor.rgb;
        diffuseColor.rgb = glass ? vColor.rgb : sheet * vColor.rgb;
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        if (glass) totalEmissiveRadiance += sheet * vLamp.rgb;
        else if (vLamp.a > 0.) {
          // A bulb under a shade, 7 m of reach, on the grain and the arrises of the wood.
          float away = length(vLamp.xyz);
          vec3 way = vLamp.xyz / away;
          float light = 3.2 / (1. + pow2(away / 1.1)) * pow2(saturate(1. - pow2(away / 7.)));
          light *= saturate((dot(way, viewMatrix[1].xyz) - .05) / .45) * saturate(dot(normal, way));
          light *= vLamp.a;
          totalEmissiveRadiance +=
            diffuseColor.rgb * vec3(2.6, 1.48, .62) * min(light / (1. + .35 * light), 1.);
        }
        `,
      )
  }
  m.customProgramCacheKey = () => 'trackside'
  return m
}

/**
 * What each lamp marker of the models throws into the night air: the width of its halo from
 * 10 m and from 60 m, how far to its side it still shows (cosines from the beam, none to all),
 * and its colour. The upper head takes the aspect of its placement.
 */
const lamps: Record<string, { width: Pair; open: Pair; light?: Color }> = {
  TankLamp: { width: [1.8, 2.4], open: [-0.1, 0.45], light: new Color(0.8, 0.34, 0.08) },
  // Close up the glow keeps inside the black disc behind the lens.
  SignalUpper: { width: [0.95, 2], open: [0.45, 0.95] },
  SignalLower: { width: [0.95, 2], open: [0.45, 0.95], light: new Color(0.75, 0.05, 0.02) },
}

type Halo = { sprite: Sprite; at: Vector3; aim: Vector3; scale: number; width: Pair; open: Pair }

/**
 * A soft glow around every lamp of the table after dark, set like the locomotives' headlamp
 * halos so they share a shader program. Only those that shine toward the camera are drawn.
 */
function hang(scene: Group, items: Item[]) {
  const group = new Group()
  group.name = 'Trackside halos'
  const list: Halo[] = []
  for (const { model, matrix, aspect } of items) {
    for (const mark of scene.getObjectByName(model)?.children ?? []) {
      const lamp = lamps[mark.name]
      if (!lamp) continue
      const sprite = new Sprite(
        new SpriteMaterial({
          map: soft('flare'),
          color: (lamp.light ?? aspect).clone().multiplyScalar(lamp.light ? FLARE : FLARE / 2),
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      sprite.name = mark.name
      sprite.visible = false
      group.add(sprite)
      const at = mark.position.clone().applyMatrix4(matrix)
      // Where the lamp hangs, for the light it throws around it (src/view/lamplight.ts). The halo
      // itself moves toward every camera.
      sprite.userData.lamp = at
      list.push({
        sprite,
        at,
        aim: new Vector3(0, 0, 1).applyQuaternion(mark.quaternion).transformDirection(matrix),
        scale: matrix.getMaxScaleOnAxis(),
        width: lamp.width,
        open: lamp.open,
      })
    }
  }
  const way = new Vector3()
  return {
    group,
    /** Before each picture: how much of every lamp this camera looks into. */
    face(eye: Vector3, night: number) {
      for (const { sprite, at, aim, scale, width, open } of list) {
        const far = way.subVectors(eye, at).length()
        const seen = night * MathUtils.smoothstep(way.dot(aim) / far, ...open)
        sprite.visible = seen > 0.004
        if (!sprite.visible) continue
        sprite.material.opacity = seen
        // Nearer the eye than the lamp's own hood, at the same size in the picture.
        const ahead = Math.min(0.5, 0.6 / far)
        sprite.position.copy(at).addScaledVector(way, ahead)
        const size = scale * MathUtils.lerp(...width, MathUtils.smoothstep(far, 10, 60))
        sprite.scale.setScalar(size * (1 - ahead))
        sprite.updateMatrixWorld()
      }
    },
    dispose() {
      group.removeFromParent()
      for (const { sprite } of list) sprite.material.dispose()
    },
  }
}

type Level = 'full' | 'middle' | 'far'
const suffix = { full: '', middle: '_Mid', far: '_Far' } as const
function pivotOf(kit: Kit, p: VillagePlacement, pieces: readonly VillagePlacement[]) {
  const pivot = kit.models[p.kind]?.pivot ?? p.kind
  if (typeof pivot === 'string') return pivot
  return pivot[(kit.variant?.(p, pieces) ?? Math.abs(Math.floor(p.seed ?? 1))) % pivot.length]
}

function part(scene: Group, kit: Kit, model: string, level: Level) {
  const mesh = scene.getObjectByName(`${model}_Satin${suffix[level]}`)
  if (!(mesh instanceof Mesh)) throw new Error(`The ${kit.file} file has no ${level} ${model}`)
  return mesh as Mesh<BufferGeometry, MeshStandardMaterial>
}

function release(root: Group) {
  const maps = new Set<Texture>()
  root.traverse((m) => {
    if (!(m instanceof Mesh)) return
    m.geometry.dispose()
    for (const key of ['map', 'normalMap', 'roughnessMap'] as const) {
      const map = m.material[key]
      if (map) maps.add(map)
    }
    m.material.dispose()
  })
  for (const map of maps) {
    map.dispose()
    if (typeof ImageBitmap !== 'undefined' && map.image instanceof ImageBitmap) map.image.close()
  }
}

// One promise for each file across overlapping table edits. Villages share its buffers and
// maps, and the last one to leave frees them, even when a file is still on its way.
type Source = {
  base: Promise<Group>
  detail?: Promise<Group>
  /** The close detail once it is here, so an edited table shows it from its first picture. */
  fine?: Group
  users: number
}
const sources = new WeakMap<GLTFLoader, Map<string, Source>>()
const fetchFile = (loader: GLTFLoader, kit: Kit, name = kit.file) =>
  loader
    .loadAsync(`${import.meta.env?.BASE_URL ?? './'}village/${name}.glb`)
    .then(({ scene }) => kit.prepare?.(scene) ?? scene)

function acquire(loader: GLTFLoader, kit: Kit) {
  const held = sources.get(loader) ?? new Map<string, Source>()
  sources.set(loader, held)
  let source = held.get(kit.file)
  if (!source) {
    source = { base: fetchFile(loader, kit), users: 0 }
    held.set(kit.file, source)
    source.base.catch(() => held.delete(kit.file))
  }
  source.users++
  return source
}

function leave(loader: GLTFLoader, kit: Kit, source: Source) {
  if (--source.users > 0) return
  for (const file of [source.base, source.detail]) {
    file?.then(
      (scene) => {
        if (source.users) return
        const held = sources.get(loader)
        if (held?.get(kit.file) === source) held.delete(kit.file)
        release(scene)
      },
      () => {},
    )
  }
}

/** Repeatable small differences between two pieces of the same kind. */
function character({ kind, seed = 1 }: VillagePlacement) {
  let state = Math.imul(0x9e3779b9, seed + kind.length * 7919) >>> 0
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  random()
  const light = 0.93 + 0.14 * random()
  const warm = 0.045 * (random() - 0.5)
  return {
    paint: new Color(light * (1 + warm), light, light * (1 - 1.5 * warm)),
    // Clear or approach over a red marker, so a decorative signal never holds a train.
    aspect: random() < 0.68 ? aspects.clear : aspects.approach,
  }
}

type Item = {
  /** The node it is drawn from. */
  model: string
  matrix: Matrix4
  center: Vector3
  radius: number
  paint: Color
  aspect: Color
  level: Level
  near: number
}

export function mountKit(
  root: Group,
  pieces: VillagePlacement[],
  loader: GLTFLoader,
  paints: Paints,
  kit: Kit = trackside,
) {
  // Soft contact below each piece and the pool of the tank's lamp stay for good, in the
  // village's own finishes. The stand-ins leave with theirs once the models arrive.
  const ground = new Group()
  const temporary = new Group()
  const plain = new Paints()
  const decals = new Workshop(false)
  const standIns = new Workshop(false)
  for (const p of pieces) {
    const { kind, x, y, z, yaw = 0, scale = 1, seed = 1 } = p
    const shade = () => kit.ground[kind]?.(decals)
    const pad = kit.pads?.[kind]
    decals.at(x, y, z, yaw, () => (pad ? decals.onPad(...pad, shade) : shade()), 0, 0, scale)
    standIns.reseed(seed)
    standIns.at(x, y, z, yaw, () => kit.models[kind]?.standIn(standIns), 0, 0, scale)
  }
  const marks = decals.finish()
  const blocks = standIns.finish()
  decals.mount(ground, paints, marks)
  standIns.mount(temporary, plain, blocks)
  root.add(ground, temporary)
  const clear = () => {
    temporary.removeFromParent()
    temporary.clear()
    for (const g of blocks.values()) g.dispose()
    blocks.clear()
    plain.dispose()
  }

  const source = acquire(loader, kit)
  const night = { value: 0 }
  const lit = { value: 0 }
  const lampAt = { value: new Vector3() }
  const lod = new LOD()
  lod.name = kit.name
  const batches = new Map<string, InstancedMesh>()
  const items: Item[] = []
  let finish: MeshStandardMaterial | undefined
  let halos: ReturnType<typeof hang> | undefined
  let disposed = false
  let sharp = false
  let pixels = 0
  let allowed = false
  let pictures = 0
  let dirty = true

  // One mesh for each kind and level holds every copy that shows it.
  const stock = (scene: Group, level: Level) => {
    for (const model of new Set(items.map((item) => item.model))) {
      const mesh = part(scene, kit, model, level)
      finish ??= kit.finish(mesh.material, night, lampAt, lit)
      const count = items.filter((item) => item.model === model).length
      const copies = new InstancedMesh(mesh.geometry, finish, count)
      copies.name = `${model}_Satin_${level}`
      copies.castShadow = true
      copies.receiveShadow = true
      copies.count = 0
      copies.visible = false
      lod.add(copies)
      batches.set(`${model}/${level}`, copies)
    }
  }

  const colour = new Color()
  const place = () => {
    dirty = false
    for (const mesh of batches.values()) mesh.count = 0
    for (const item of items) {
      const mesh = batches.get(`${item.model}/${item.level}`)
      if (!mesh) continue
      colour.copy(item.paint)
      if (item.aspect === aspects.approach) colour.r += 2
      mesh.setMatrixAt(mesh.count, item.matrix)
      mesh.setColorAt(mesh.count++, colour)
    }
    for (const mesh of batches.values()) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.boundingSphere = null
    }
  }

  const graft = (scene: Group) => {
    stock(scene, 'full')
    // The full-size maps serve every level from now on, and the small ones leave the GPU.
    const [item] = items
    const fine = item && part(scene, kit, item.model, 'full').material
    if (finish && fine?.map) {
      const { map, normalMap, roughnessMap } = fine
      for (const small of [finish.map, finish.normalMap, finish.roughnessMap]) small?.dispose()
      finish.map = map
      finish.normalMap = normalMap
      finish.roughnessMap = roughnessMap
    }
    sharp = true
  }
  const sharpen = () => {
    const file = source.detail ?? fetchFile(loader, kit, `${kit.file}-detail`)
    source.detail = file
    return file.then(
      (scene) => {
        source.fine = scene
        if (!disposed) graft(scene)
      },
      (error) => {
        // The middle level stays on this table. The next one may ask again.
        if (source.detail === file) source.detail = undefined
        if (!disposed) console.warn(`Close ${kit.file} detail unavailable`, error)
      },
    )
  }

  const frustum = new Frustum()
  const clip = new Matrix4()
  const bounds = new Sphere()
  let asked: Promise<void> | undefined
  const update = (camera: Camera) => {
    const p = camera.projectionMatrix.elements
    // The mirrored camera of the water keeps the picks of the picture it belongs to.
    if ((p[2] || p[6]) && !dirty) return
    frustum.setFromProjectionMatrix(
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const scale = (p[5] * (pixels || 1000)) / 2
    let budget = kit.full
    for (const item of items) {
      const away = camera.position.distanceTo(item.center) - kit.bulk * item.radius
      item.near = scale / Math.max(0.5, away)
      bounds.set(item.center, item.radius)
      if (!frustum.intersectsSphere(bounds)) item.near = 0
    }
    for (const item of [...items].sort((a, b) => b.near - a.near)) {
      const { near, level } = item
      const over = (limit: number, held: boolean) =>
        near >= (held ? limit / HYSTERESIS : limit * HYSTERESIS)
      const cost = (batches.get(`${item.model}/full`)?.geometry.index?.count ?? 0) / 3
      let next: Level = over(DENSITY.middle, level !== 'far') ? 'middle' : 'far'
      if (allowed && sharp && over(DENSITY.full, level === 'full') && cost <= budget) {
        next = 'full'
        budget -= cost
      }
      if (next !== level) {
        item.level = next
        dirty = true
      }
      // Fetch the close detail on the way in, after this board's first picture.
      if (!asked && !sharp && allowed && pictures > 1 && near > DENSITY.full / 2) asked = sharpen()
    }
    if (dirty) place()
    halos?.face(camera.position, night.value)
  }
  // Three asks a level-of-detail group to choose before each picture and its shadows.
  lod.update = update

  const ready = source.base
    .then((scene) => {
      if (disposed) return
      const lamp = scene.getObjectByName('TankLamp')
      if (lamp) lampAt.value.copy(lamp.position)
      const at = new Vector3()
      const turn = new Quaternion()
      const turned = new Matrix4()
      const up = new Vector3(0, 1, 0)
      for (const p of pieces) {
        const { x, y, z, yaw = 0, scale = 1 } = p
        const model = pivotOf(kit, p, pieces)
        const { geometry } = part(scene, kit, model, 'middle')
        geometry.boundingSphere ?? geometry.computeBoundingSphere()
        const sphere = geometry.boundingSphere ?? new Sphere()
        const matrix = new Matrix4().compose(
          at.set(x, y, z),
          turn.setFromAxisAngle(up, yaw),
          new Vector3(scale, scale, scale),
        )
        items.push({
          model,
          matrix,
          center: sphere.center.clone().applyMatrix4(matrix),
          radius: sphere.radius * scale,
          ...kit.character(p, pieces),
          level: 'middle',
          near: 0,
        })
      }
      // Read by src/view/lamplight.ts once the village stands.
      lod.userData.glows = items.flatMap(({ model, matrix }) =>
        (kit.glows?.(part(scene, kit, model, 'middle')) ?? []).map(({ at, area, aim, half }) => ({
          at: at.applyMatrix4(matrix),
          area,
          aim: aim.lengthSq() ? aim.transformDirection(matrix) : aim,
          half: half.applyMatrix4(turned.extractRotation(matrix)),
        })),
      )
      stock(scene, 'middle')
      stock(scene, 'far')
      if (source.fine) graft(source.fine)
      place()
      clear()
      root.add(lod)
      halos = hang(scene, items)
      root.add(halos.group)
    })
    .catch(async (error) => {
      if (!disposed) console.warn(`${kit.name} models unavailable`, error)
      await Promise.all(plain.pending)
    })

  return {
    ready,
    setNight(blend: number, painted = true) {
      night.value = lampLight(blend)
      lit.value = painted ? night.value : 0
    },
    /** Once a picture: the height of the drawing buffer, and whether close detail is allowed. */
    setDetail(height: number, full: boolean) {
      pixels = height
      allowed = full
      pictures++
    },
    /** Resolves once no close detail is on its way, for a capture that must not miss it. */
    settled: () => asked ?? Promise.resolve(),
    dispose() {
      if (disposed) return
      disposed = true
      clear()
      for (const g of marks.values()) g.dispose()
      ground.removeFromParent()
      ground.clear()
      lod.removeFromParent()
      halos?.dispose()
      for (const mesh of batches.values()) mesh.dispose()
      lod.clear()
      batches.clear()
      finish?.dispose()
      leave(loader, kit, source)
    },
  }
}

/** Contact shade on the ground in each piece's own frame, and the light its lamp throws. */
const shadows: Record<TracksideKind, (b: Workshop) => void> = {
  tank(b) {
    b.spot(0, -0.6, 8.6, 8.6)
    b.spot(1.05, 2.3, 5.4, 4.8, true)
  },
  signal(b) {
    b.spot(0, 0, 1.6, 1.4)
    b.spot(0.8, -0.1, 1.2, 1)
  },
  crossbuck(b) {
    b.spot(0, 0, 0.9, 0.9)
  },
  mailcart(b) {
    b.spot(0, 0, 2.5, 1.4)
    for (const x of [-0.67, 0.66]) for (const z of [-0.385, 0.385]) b.spot(x, z, 0.46, 0.16)
  },
}

const trackside: Kit = {
  name: 'Trackside',
  file: 'trackside',
  models,
  ground: shadows,
  finish: weathered,
  character,
  bulk: 0,
  full: FULL_TRIANGLES,
}
