import {
  AdditiveBlending,
  type Group,
  type Material,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  type MeshStandardMaterial,
  type Object3D,
  Sprite,
  SpriteMaterial,
  type Texture,
  Vector3,
} from 'three'
import { GAUGES, type Gauge, type Point, STOCK, type Train, type Vehicle } from '../rail/types.ts'
import { Bundle, bundle, Rigging } from './bundle.ts'
import { AmericanCab, FIRELIT } from './cab.ts'
import {
  dress,
  type Firelight,
  firelight,
  SERIAL_STEP,
  SERIALS,
  shadowRig,
  type Through,
  warpChassis,
} from './finish.ts'
import { gltf } from './loader.ts'
import { soft } from './soft.ts'
import { SteamGear, type Warp, warpZ } from './steam.ts'

export { type Warp, warpZ }

type Pivot = { position: Point; tangent: Point }

/**
 * One model file shared by every car that draws it. A base file with middle and far levels
 * has a detail file beside it with the full level (plan 2.7.1). That file loads only when the
 * level picker asks for it, and once it arrives every car of the model grafts it.
 */
type Source = {
  model: string
  asset: Promise<Group>
  merge: (scene: Group) => Group
  references: number
  cars: Set<VehicleModel>
  /** Settles once the detail file has arrived or failed, if it was ever asked for. */
  detail?: Promise<void>
  /** The detail file's scene, once it has arrived. */
  full?: Group
}
const sources = new Map<string, Source>()
const origins = new WeakMap<VehicleModel, Source>()
/** Detail files load one at a time across the whole app. */
let fetching = false

/** Share geometry between vehicles, including concurrent requests for the same model. */
export async function loadVehicle(kind: Vehicle): Promise<VehicleModel> {
  // A vehicle that shares another's model, such as the empty hopper, loads that file.
  const model = STOCK[kind].model ?? kind
  // The American stock draws each finish of a car once. The five Swiss models stay as they are.
  const merge = (scene: Group) => (STOCK[kind].gauge === 'standard' ? bundle(scene) : scene)
  let entry = sources.get(model)
  if (!entry) {
    const url = `${import.meta.env.BASE_URL}stock/${model}.glb`
    const asset = gltf.loadAsync(url).then(({ scene }) => merge(scene))
    entry = { model, asset, merge, references: 0, cars: new Set() }
    sources.set(model, entry)
  }
  const source = entry
  source.references++
  let car: VehicleModel | undefined
  const release = () => {
    if (car) source.cars.delete(car)
    if (--source.references === 0) {
      sources.delete(model)
      source.asset.then(disposeSource, () => {})
      source.detail?.then(() => source.full && disposeSource(source.full))
    }
  }
  try {
    car = new VehicleModel(kind, await source.asset, release)
  } catch (error) {
    release()
    throw error
  }
  source.cars.add(car)
  origins.set(car, source)
  if (source.full) car.graft(source.full)
  return car
}

/** Whether this car's model has a full level that could still be fetched for it. */
export function needsDetail(car: VehicleModel) {
  const source = origins.get(car)
  return !!source && !source.detail && car.levelled && !car.levels().includes('full')
}

/** A detail file not here after this long is given up, so it cannot hold up the others. */
export const DETAIL_TIMEOUT = 120_000

/** Settle as `promise` does, or reject if `ms` milliseconds pass first. */
export function deadline<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms)
  })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}

/**
 * Fetch the full level of this car's model, unless another detail file is already loading.
 * Every car of the model grafts it on arrival. If it fails, the middle level stays and the
 * console says so: a detail file is an improvement, never a reason to stop the railway. One
 * that stalls is given up after `DETAIL_TIMEOUT`, so the next model's file can load.
 */
export function fetchDetail(car: VehicleModel) {
  const source = origins.get(car)
  if (fetching || !source || !needsDetail(car)) return false
  fetching = true
  const file = `${source.model}-detail.glb`
  const request = gltf.loadAsync(`${import.meta.env.BASE_URL}stock/${file}`)
  source.detail = deadline(Promise.all([source.asset, request]), DETAIL_TIMEOUT, file)
    .then(([base, { scene }]) => {
      // The last car of this model left while its detail file was on the way.
      if (sources.get(source.model) !== source) return disposeSource(scene)
      // Validate the whole graft before any car takes it, so no car switches part by part.
      const pivots = graftable(base, source.merge(scene))
      if (pivots) throw new Error(`${pivots} has no pivot in ${source.model}.glb`)
      source.full = scene
      upgrade(base, scene)
      for (const item of source.cars) item.graft(scene)
    })
    .catch((error: unknown) => {
      console.warn(`The full level of ${source.model} is unavailable; the middle level stays.`, error)
      // A file given up on, or refused by the graft, may still arrive; nothing will use it.
      request.then(
        ({ scene }) => source.full !== scene && disposeSource(scene),
        () => {},
      )
    })
    .finally(() => {
      fetching = false
    })
  return true
}

/** Every texture slot a stock material may fill. */
const SLOTS = [
  'map',
  'normalMap',
  'emissiveMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
] as const

function texturesOf(material: MeshStandardMaterial) {
  return SLOTS.flatMap((slot) => {
    const texture = material[slot]
    return texture ? [texture] : []
  })
}

/**
 * A map's atlas and the UV set it reads. Three gives a map read through a second UV set its
 * own texture, as the passenger cars' lit interiors are.
 */
const slotKey = (texture: Texture) => `${texture.name}:${texture.channel}`

/** The maps of a detail file by atlas and UV set: the full-size copies of the base atlases. */
const fullMaps = new WeakMap<Group, Map<string, Texture>>()
function mapsOf(detail: Group) {
  let found = fullMaps.get(detail)
  if (!found) {
    found = new Map()
    detail.traverse((item) => {
      if (!(item instanceof Mesh)) return
      for (const texture of texturesOf(item.material))
        if (texture.name) found?.set(slotKey(texture), texture)
    })
    fullMaps.set(detail, found)
  }
  return found
}

/**
 * Let every level sample the detail file's full-size maps in place of the base file's
 * half-size copies, so shading does not jump when a car changes level (plan 2.7.2). Returns
 * the copies it replaced.
 */
function sharpen(root: Object3D, detail: Group) {
  const maps = mapsOf(detail)
  const replaced = new Set<Texture>()
  root.traverse((item) => {
    if (!(item instanceof Mesh)) return
    const material = item.material as MeshStandardMaterial
    for (const slot of SLOTS) {
      const texture = material[slot]
      const full = texture && maps.get(slotKey(texture))
      if (!texture || !full || full === texture) continue
      material[slot] = full
      material.needsUpdate = true
      replaced.add(texture)
    }
  })
  return replaced
}

/** The base file and every car of it sample the full-size maps; the half-size copies go. */
function upgrade(base: Group, detail: Group) {
  const replaced = sharpen(base, detail)
  for (const texture of replaced) texture.dispose()
}

/** The first pivot a detail mesh hangs from or rides that the base file lacks, if any. */
function graftable(base: Object3D, detail: Group) {
  let missing: string | undefined
  detail.traverse((item) => {
    if (missing || !(item instanceof Mesh)) return
    const pivots = item instanceof Bundle ? item.details.parts : []
    for (const pivot of [item.parent?.name ?? '', ...pivots])
      if (!pivot || !base.getObjectByName(pivot)) missing ??= pivot || item.name
  })
  return missing
}

function disposeSource(root: Group) {
  const materials = new Set<MeshStandardMaterial>()
  const geometries = new Set<Mesh['geometry']>()
  root.traverse((item) => {
    if (item instanceof Mesh) {
      materials.add(item.material)
      geometries.add(item.geometry)
    }
  })
  const maps = new Set([...materials].flatMap(texturesOf))
  for (const map of maps) {
    map.dispose()
    if (typeof ImageBitmap !== 'undefined' && map.image instanceof ImageBitmap) map.image.close()
  }
  for (const material of materials) material.dispose()
  for (const geometry of geometries) geometry.dispose()
}

function requireNode(root: Object3D, name: string) {
  const node = root.getObjectByName(name)
  if (!node) throw new Error(`Missing stock pivot ${name}`)
  return node
}

const axis = new Vector3()
const right = new Vector3()
const up = new Vector3()
const basis = new Matrix4()
const rest = new Vector3()

/** The farthest the warp moves any vertex, between the narrowest and widest gauges. */
const gauges = Object.values(GAUGES).map((profile) => profile.gauge)
const REACH = (Math.max(...gauges) - Math.min(...gauges)) / 2

/** The axle, driver and truck wheelsets that roll with travel. */
const ROLLING = /^(?:(?:Front|Rear|Pilot|Trailing)Axle[A-C]|Driver\d+)$/
/** Detail levels, finest first. Middle and far meshes end in `_Mid` and `_Far` (plan 2.7.1). */
export const LEVELS = ['full', 'middle', 'far'] as const
export type Level = (typeof LEVELS)[number]
const levelOf = (name: string): Level =>
  name.endsWith('_Mid') ? 'middle' : name.endsWith('_Far') ? 'far' : 'full'
/** What a car costs the scene at one level: triangles and mesh draw calls (plan 2.7.3). */
export type Cost = { triangles: number; calls: number }
/** Finishes each car paints or lights for itself, on every level. */
const OWN = ['Enamel', 'Interior', 'Instruments', 'Firebox']

/** The model whose sheet is the dirt on its livery, not a tint of it (`worn` in `finish.ts`). */
const WORN = 'hopper'

/** Keep the vehicle upright in a curve and pitch it on a grade. */
function face(object: Object3D, tangent: Point) {
  axis.copy(tangent).normalize()
  right.set(-axis.z, 0, axis.x).normalize()
  up.crossVectors(right, axis)
  object.quaternion.setFromRotationMatrix(basis.makeBasis(axis, up, right))
}

const jewels = {
  R: 0xff270a,
  '0': 0xff9d0e,
  V: 0x2bef78,
  BAT: 0x40dba2,
  LAMP: 0xffb839,
  P: 0xff270c,
} as const

type Controls = Pick<Train, 'direction' | 'speed' | 'throttle' | 'brake' | 'lights'>

/** The drawing planes in the Blender model put each moving part on a local axis. */
class CabPanel {
  private brake: Object3D
  private air: Object3D
  private parking: Object3D
  private lighting: Object3D
  private lamps: Record<string, MeshStandardMaterial> = {}
  private pressure?: number
  constructor(body: Object3D) {
    this.brake = requireNode(body, 'BrakeGauge_Instruments')
    this.air = requireNode(body, 'AirGauge_Instruments')
    this.parking = requireNode(body, 'ToggleP_Alloy')
    this.lighting = requireNode(body, 'ToggleL_Alloy')
    for (const [key, tint] of Object.entries(jewels)) {
      const bulb = requireNode(body, `Pilot${key}_PilotLights`) as Mesh
      const paint = (bulb.material as MeshStandardMaterial).clone()
      paint.emissive.setHex(tint)
      // A frosted dome is thickest at the rim. Let the centre glow through.
      paint.onBeforeCompile = (program) => {
        program.fragmentShader = program.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           totalEmissiveRadiance *= .063 + 1.16*pow(max(0.,dot(normal,normalize(vViewPosition))),3.4);`,
        )
      }
      paint.emissiveIntensity = 0
      bulb.material = paint
      this.lamps[key] = paint
    }
  }
  update(train: Controls, dt: number) {
    const { direction, brake, lights, throttle, speed } = train
    const slowing = speed * direction < -0.02
    const demand = brake ? 1 : slowing ? 0.71 : 0
    // Indicate service effort with a short fill/release lag. The running model
    // controls braking independently of this visual pressure approximation.
    const old = this.pressure ?? demand
    this.pressure = demand + (old - demand) * Math.exp(-dt * (demand > old ? 4.6 : 2.8))
    const angle = (bars: number) => Math.PI * (0.75 - bars * 0.25)
    this.brake.rotation.z = angle(4.75 * this.pressure)
    this.air.rotation.z = angle(5.36 - 0.91 * this.pressure)
    this.parking.rotation.x = brake ? -0.99 : 0.99
    this.lighting.rotation.x = lights ? -0.99 : 0.99
    const idle = brake || throttle === 0
    this.lamps.R.emissiveIntensity = !idle && direction === -1 ? 2.2 : 0
    this.lamps['0'].emissiveIntensity = idle ? 1.6 : 0
    this.lamps.V.emissiveIntensity = !idle && direction === 1 ? 1.65 : 0
    this.lamps.BAT.emissiveIntensity = 0.45
    this.lamps.LAMP.emissiveIntensity = lights ? 1.3 : 0
    this.lamps.P.emissiveIntensity = brake ? 2.2 : 0
  }
  dispose() {
    for (const paint of Object.values(this.lamps)) paint.dispose()
  }
}

/** An extra guided truck: its pivot node and its rest place along the body. */
type Truck = { node: Object3D; x: number }

export class VehicleModel {
  readonly root: Group
  readonly body: Object3D
  readonly eye: Object3D
  readonly kind: Vehicle
  private readonly front: Object3D
  private readonly rear: Object3D
  private readonly trucks: Truck[]
  private readonly axles: Object3D[]
  private readonly gear?: SteamGear
  /** This car's own copy of each source material it paints, lights or warps. */
  private readonly copies = new Map<Material, MeshStandardMaterial>()
  private readonly mine = new Set<Material>()
  /** This car's copies by finish. A finish has one copy for each file and level that has it. */
  private readonly finishes = new Map<string, MeshStandardMaterial[]>()
  private readonly meshes: Record<Level, Mesh[]> = { full: [], middle: [], far: [] }
  private readonly known = new Set<Mesh>()
  private readonly costs = new Map<Level, Cost>()
  private readonly grafted = new Set<Group>()
  private shown?: Level
  private wanted: Level = 'full'
  private color?: string
  private readonly shadow: MeshDepthMaterial
  /** Where the parts of each bundled file are, and the material that casts them all. */
  private readonly rigs = new Map<
    readonly string[],
    { rigging: Rigging; shadow: MeshDepthMaterial }
  >()
  private readonly gaugeWarp = { value: new Vector3(1, 0, 0.5) }
  private readonly flares = new Map<string, Sprite[]>()
  private readonly needle: Object3D | undefined
  private readonly passengers: Object3D[]
  /** Which running number of its sheet a hopper wears. */
  private readonly serial = { value: 0 }
  private glow?: SpriteMaterial
  private readonly release: () => void
  private readonly powered: boolean
  /** An American engine's cab, whose dials and lining light up through their paint (T8). */
  private readonly american: boolean
  /** The fire that lights a steam engine at night. */
  private readonly fire?: Firelight
  private readonly panel?: CabPanel
  /** The American cabs: miles an hour, psi, and on a steam engine its fire (T8). */
  private readonly cab?: AmericanCab
  private disposed = false

  constructor(kind: Vehicle, source: Group, release: () => void = () => {}) {
    const row = STOCK[kind]
    this.kind = kind
    this.release = release
    this.powered = row.role === 'locomotive'
    if (this.powered && row.voice === 'steam') this.fire = firelight()
    this.root = source.clone()
    this.body = requireNode(this.root, 'Body')
    this.eye = requireNode(this.body, 'Eye')
    // The Swiss km/h needle is the mesh; an American cab turns its gauge pivots itself.
    this.american = this.powered && AmericanCab.fits(this.body)
    this.needle = this.american ? undefined : this.body.getObjectByName('Speedometer_Instruments')
    this.passengers = this.body.children.filter((node) => node.name.startsWith('Passengers'))
    this.front = requireNode(this.root, 'FrontBogie')
    this.rear = requireNode(this.root, 'RearBogie')
    // Pilot and trailing trucks follow their own points on the track, matched by rest place.
    this.trucks = (row.trucks ?? []).map((x) => {
      const node = this.root.children.find(
        (item) =>
          item !== this.body &&
          item !== this.front &&
          item !== this.rear &&
          Math.abs(item.position.x - x) < 0.05,
      )
      if (!node) throw new Error(`Missing stock truck at ${x} m`)
      return { node, x }
    })
    this.axles = []
    this.root.traverse((item) => {
      if (ROLLING.test(item.name)) this.axles.push(item)
    })
    // The steam rig carries its drivers in the frame; the bogie rig needs both wheelsets.
    if (SteamGear.fits(this.root)) this.gear = new SteamGear(this.root)
    else
      for (const name of ['FrontAxleA', 'FrontAxleB', 'RearAxleA', 'RearAxleB'])
        requireNode(this.root, name)
    if (row.load === false) requireNode(this.body, 'Load').visible = false
    // Each car warps its own running gear to its layout's rails, in light and in shadow.
    this.shadow = new MeshDepthMaterial()
    this.shadow.userData.gaugeWarp = this.gaugeWarp
    this.shadow.onBeforeCompile = warpChassis
    // Three.js places the pivots just before it draws, so the bundled parts follow them there.
    const place = this.root.updateMatrixWorld
    this.root.updateMatrixWorld = (force) => {
      place.call(this.root, force)
      this.rigs.get(this.riding)?.rigging.update()
    }
    this.root.traverse((item) => {
      if (item instanceof Mesh) this.adopt(item)
    })
    // Only the Swiss cabs carry the jewelled panel. T8 drives the American cabs.
    if (this.body.getObjectByName('ToggleP_Alloy')) this.panel = new CabPanel(this.body)
    else if (this.american)
      this.cab = new AmericanCab(this.body, (finish) => this.paints(finish), this.fire)
    // A headlamp halo sits on each lamp marker the model has; L and R are optional.
    for (const end of ['Front', 'Rear']) {
      const lights = ['L', 'R', 'T'].flatMap((suffix) => {
        const lamp = this.body.getObjectByName(`${end}Lamp${suffix}`)
        if (!lamp) return []
        this.glow ??= new SpriteMaterial({
          map: soft('halo'),
          color: 0xffc472,
          transparent: true,
          opacity: 0.65,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
        const sprite = new Sprite(this.glow)
        sprite.scale.setScalar(suffix === 'T' ? 0.88 : 1.16)
        lamp.add(sprite)
        return [sprite]
      })
      this.flares.set(end, lights)
    }
    this.setLevel('full')
    this.setGauge(row.gauge)
    this.setSpeed(0)
    this.setPassengers(0)
    this.setLights(false)
    this.setInterior(0.35)
  }

  /**
   * Give a mesh under one of this car's pivots the car's own finishes: its cloned livery,
   * lamps and interior, and the running gear warped to its layout's rails in light and in
   * shadow. The constructor dresses the file's meshes; a detail level grafted onto the
   * pivots later is dressed the same way, so every level follows the rails.
   */
  adopt(item: Mesh) {
    if (!this.known.has(item)) {
      // Count it in its level, and draw it only if that level is the one drawn now.
      const level = levelOf(item.name)
      this.known.add(item)
      this.meshes[level].push(item)
      this.costs.delete(level)
      if (this.shown) item.visible = level === this.shown
    }
    const material = item.material as MeshStandardMaterial
    // A mesh adopted twice already wears this car's copy.
    if (this.mine.has(material)) return
    const finish = material.name
    const bundled = item instanceof Bundle ? item.details : undefined
    if (finish === 'Glass' || finish === 'DialGlass') {
      material.depthWrite = false
      material.envMapIntensity = 1.45
    } else {
      item.castShadow = !bundled || !!bundled.casts
      item.receiveShadow = true
    }
    if (bundled) {
      const { rigging, shadow } = this.rig(bundled.parts)
      item.customDepthMaterial = shadow
      item.material = this.copy(material, rigging)
      return
    }
    if (finish === 'Chassis' && material.userData.gaugeWarp !== this.gaugeWarp) {
      item.material = this.copy(material)
      item.customDepthMaterial = this.shadow
      // Culling reads the unwarped geometry, so widen its bounds by the warp's reach once.
      const { geometry } = item
      if (!geometry.userData.warpReach) {
        geometry.computeBoundingSphere()
        if (geometry.boundingSphere) geometry.boundingSphere.radius += REACH
        geometry.userData.warpReach = REACH
      }
    }
    // A steam engine's fire lights its own body and gear at night, so it owns those finishes too.
    const firelit = this.fire && (FIRELIT as readonly string[]).includes(finish)
    if (OWN.includes(finish) || firelit || finish.endsWith('Lights'))
      item.material = this.copy(material)
    else if (finish !== 'Chassis' && !finish.endsWith('Glass')) this.dress(material)
  }

  /** The rigging of one file's bundled parts, made once. */
  private rig(parts: readonly string[]) {
    let rig = this.rigs.get(parts)
    if (!rig) {
      const rigging = new Rigging(
        this.body,
        parts.map((name) => requireNode(this.root, name)),
      )
      const shadow = new MeshDepthMaterial()
      Object.assign(shadow.userData, { gaugeWarp: this.gaugeWarp, pose: rigging.pose })
      shadow.onBeforeCompile = shadowRig
      rig = { rigging, shadow }
      this.rigs.set(parts, rig)
    }
    return rig
  }

  /** The parts of the level drawn now, if it is bundled. */
  private get riding() {
    const [mesh] = this.meshes[this.level]
    return mesh instanceof Bundle ? mesh.details.parts : []
  }

  /**
   * This car's copy of a source material, made once. Copies are kept per source rather than
   * per finish, because two files or levels may bind different maps under one finish name:
   * the hopper's far body has no maps, and the full lettering is geometry with no atlas.
   */
  private copy(material: MeshStandardMaterial, rigging?: Rigging) {
    let own = this.copies.get(material)
    if (own) return own
    own = material.clone()
    if (own.name === 'Chassis') {
      own.userData.gaugeWarp = this.gaugeWarp
      own.onBeforeCompile = warpChassis
    }
    this.dress(own, rigging)
    if (own.name === 'Enamel' && this.color) own.color.set(this.color)
    this.copies.set(material, own)
    this.mine.add(own)
    this.finishes.set(own.name, [...(this.finishes.get(own.name) ?? []), own])
    return own
  }

  /**
   * Dress an American finish that needs the patch in `finish.ts`: running gear, an engine's
   * own paint by its fire, and a cab's dials and lining. A finish with no map joins them. The
   * gear and the lamps have none either, so without this a train would need both the patched
   * program and the plain one for its mapless parts. The mapped ones stay plain, as scenery
   * from the same finishes is (plan 5.2).
   */
  private dress(material: MeshStandardMaterial, rigging?: Rigging) {
    if (STOCK[this.kind].gauge !== 'standard') return
    const { name, map } = material
    const { gaugeWarp } = material.userData
    const fire = (FIRELIT as readonly string[]).includes(name) ? this.fire : undefined
    let through: Through | undefined
    if (this.american && (name === 'Instruments' || name === 'Interior')) through = 'paint'
    const pose = rigging?.pose
    let worn: Through | undefined
    if (name === 'Enamel' && (STOCK[this.kind].model ?? this.kind) === WORN)
      worn = map ? 'map' : 'paint'
    if (pose && !name.endsWith('Glass')) {
      // A finish with no map reads plain white, and lettering that glows through its own map
      // reads it once, so all of them share one program.
      if (map && material.emissiveMap === map) {
        material.emissiveMap = null
        through = 'map'
      }
      material.map ??= soft('halo')
    }
    if (pose || gaugeWarp || fire || through || worn || !map)
      dress(material, { fire, gaugeWarp, through, pose, worn, serial: worn && this.serial })
  }

  /** Every copy of one finish this car has made, across its files and levels. */
  private paints(finish: string) {
    return this.finishes.get(finish) ?? []
  }

  /**
   * Graft a detail file's full level onto this car's pivots (plan 2.7.1). The detail file
   * repeats the pivot tree, so each full mesh hangs under the pivot of the same name and
   * moves with the poses, the steam gear and the warp like every other level. The car then
   * samples the full-size maps on every level, and draws the full level if it was asked for.
   */
  graft(detail: Group) {
    if (this.grafted.has(detail)) return
    const pairs: [Mesh, Object3D][] = []
    detail.traverse((item) => {
      if (!(item instanceof Mesh)) return
      pairs.push([item, requireNode(this.root, item.parent?.name ?? '')])
    })
    this.grafted.add(detail)
    for (const [item, pivot] of pairs) {
      const copy = item.clone()
      pivot.add(copy)
      this.adopt(copy)
    }
    sharpen(this.root, detail)
    // The middle level stood in for a full level that has now arrived.
    this.setLevel(this.wanted)
  }

  /** The lateral warp this car's running gear follows on its layout (plan 2.5). */
  get warp(): Warp {
    const { x, y, z } = this.gaugeWarp.value
    return { scale: x, shift: y, half: z }
  }

  /**
   * Follow the rails of a layout of this gauge. The model is never rebuilt: the `Chassis`
   * material and its shadow stretch the running gear inside the built gauge and move the
   * rest out rigidly, and the rods and valve gear move with them.
   */
  setGauge(gauge: Gauge) {
    const built = GAUGES[STOCK[this.kind].gauge].gauge
    const rails = GAUGES[gauge].gauge
    this.gaugeWarp.value.set(rails / built, (rails - built) / 2, built / 2)
    this.gear?.pose(this.warp)
  }

  /** Detail levels this car has loaded, finest first. */
  levels(): Level[] {
    return LEVELS.filter((level) => this.meshes[level].length > 0)
  }

  /** Whether this car's file has middle and far levels, and so a detail file beside it. */
  get levelled() {
    return this.meshes.middle.length > 0 || this.meshes.far.length > 0
  }

  /** The packed model already has one shadow draw, driven by the same pivots as the paint. */
  get bundledShadows() {
    return this.rigs.size > 0
  }

  /** The level this car draws now. */
  get level(): Level {
    return this.shown ?? this.resolve(this.wanted)
  }

  /** The level drawn when this one is asked for: itself, or the finest one loaded. */
  resolve(level: Level): Level {
    if (this.meshes[level].length) return level
    return this.levels()[0] ?? 'full'
  }

  /**
   * Draw one detail level, or the finest one loaded when this one is not. Every level hangs
   * its meshes under the same pivots, so the poses move them all, and the whole car switches
   * at once. A single-level file draws its one level at any setting, and the middle level
   * stands in for a full level that has not arrived.
   */
  setLevel(level: Level) {
    this.wanted = level
    const shown = this.resolve(level)
    if (shown === this.shown) return
    this.shown = shown
    for (const each of LEVELS) for (const mesh of this.meshes[each]) mesh.visible = each === shown
  }

  /**
   * Triangles and draw calls of a level as drawn, before the shadow pass doubles them. Only
   * meshes under visible pivots count, so a coach counts one seating group (plan 2.7.3).
   */
  cost(level: Level): Cost {
    const shown = this.resolve(level)
    let cost = this.costs.get(shown)
    if (cost) return cost
    cost = { triangles: 0, calls: 0 }
    for (const mesh of this.meshes[shown]) {
      let open = true
      for (let node = mesh.parent; node && node !== this.root; node = node.parent)
        open &&= node.visible
      if (!open) continue
      const { index, attributes, drawRange } = mesh.geometry
      const all = index ? index.count : attributes.position.count
      cost.triangles += Math.min(all, drawRange.count) / 3
      cost.calls++
    }
    this.costs.set(shown, cost)
    return cost
  }

  /**
   * Pivot samples are oriented toward the nose, even in reverse. Use signed total travel.
   * `trucks` are the extra truck samples of `trainPoses`, in `STOCK` order; without them
   * the extra trucks ride rigidly under the body.
   */
  pose(front: Pivot, rear: Pivot, distance: number, trucks: readonly Pivot[] = []) {
    this.front.position.copy(front.position)
    this.rear.position.copy(rear.position)
    face(this.front, front.tangent)
    face(this.rear, rear.tangent)
    this.body.position.lerpVectors(this.rear.position, this.front.position, 0.5)
    face(this.body, axis.subVectors(this.front.position, this.rear.position))
    for (const [i, { node, x }] of this.trucks.entries()) {
      const sample = trucks[i]
      if (sample) {
        node.position.copy(sample.position)
        face(node, sample.tangent)
      } else {
        node.position
          .copy(this.body.position)
          .add(rest.set(x, 0, 0).applyQuaternion(this.body.quaternion))
        node.quaternion.copy(this.body.quaternion)
      }
    }
    for (const axle of this.axles) axle.rotation.z = -distance / axle.position.y
    this.gear?.pose(this.warp)
  }

  /** A 270-degree, 0–90 km/h dial. Reverse running still shows absolute speed. */
  setSpeed(speedMps: number) {
    if (!this.needle) return
    const fraction = Math.min(1, (Math.abs(speedMps) * 3.6) / 90)
    this.needle.rotation.z = Math.PI * (0.75 - 1.5 * fraction)
  }

  /** Follow the driver's controls: the cab panel, and a steam engine's reverser. */
  setControls(train: Controls, dt: number) {
    if (this.gear?.reverse(train.direction, dt)) this.gear.pose(this.warp)
    this.panel?.update(train, dt)
    this.cab?.update(train, dt)
  }

  /** Select a stable seating arrangement by carriage index, and a hopper's running number. */
  setPassengers(index: number) {
    // The first car behind the engine is the first of its number, 3001.
    this.serial.value = ((index + SERIALS - 1) % SERIALS) * SERIAL_STEP
    for (const group of this.passengers) {
      group.visible = group.name === (index % 2 === 0 ? 'PassengersA' : 'PassengersB')
    }
    this.costs.clear()
  }

  setColor(color: string) {
    this.color = color
    for (const paint of this.paints('Enamel')) paint.color.set(color)
  }

  setLights(enabled: boolean, direction: 1 | -1 = 1, tail = this.powered, lead = this.powered) {
    for (const end of ['Front', 'Rear']) {
      const outside = end === 'Front' ? lead : tail
      const head = direction === 1 ? end === 'Front' : end === 'Rear'
      const active = enabled && outside && (head || !lead || !tail)
      for (const lamps of this.paints(`${end}Lights`)) {
        lamps.emissive.setHex(head ? 0xffdda0 : 0xff1809)
        lamps.emissiveIntensity = active ? (head ? 5.5 : 2.9) : 0
      }
      for (const sprite of this.flares.get(end) ?? []) sprite.visible = active && head
    }
  }

  /** Daylight to evening illumination, independent of the headlight switch. */
  setInterior(level: number) {
    const amount = Math.max(0, Math.min(level, 1))
    for (const bulbs of this.paints('CeilingLights')) {
      bulbs.emissive.setHex(0xffcf84)
      bulbs.emissiveIntensity = 2.5 * amount
    }
    for (const instruments of this.paints('Instruments')) {
      instruments.emissive.setHex(0xffd495)
      instruments.emissiveIntensity = 0.14 + 0.29 * amount
    }
    for (const interior of this.paints('Interior')) {
      interior.emissive.setHex(0xffbd76)
      interior.emissiveIntensity = 1.85 * amount
    }
    // The American cabs light their dials and lining through their own colours.
    this.cab?.setNight(amount)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.root.removeFromParent()
    this.panel?.dispose()
    this.cab?.dispose()
    this.glow?.dispose()
    for (const material of this.copies.values()) material.dispose()
    this.shadow.dispose()
    for (const { shadow } of this.rigs.values()) shadow.dispose()
    this.release()
  }
}
