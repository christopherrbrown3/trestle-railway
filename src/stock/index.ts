import {
  AdditiveBlending,
  DataTexture,
  type Group,
  LinearFilter,
  type Material,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  type MeshStandardMaterial,
  type Object3D,
  Sprite,
  SpriteMaterial,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GAUGES, type Gauge, type Point, STOCK, type Train, type Vehicle } from '../rail/types.ts'
import { AmericanCab } from './cab.ts'
import { SteamGear, type Warp, warpZ } from './steam.ts'

export { type Warp, warpZ }

type Pivot = { position: Point; tangent: Point }
const loader = new GLTFLoader()
const sources = new Map<Vehicle, { asset: Promise<Group>; references: number }>()

/** Share geometry between vehicles, including concurrent requests for the same model. */
export async function loadVehicle(kind: Vehicle): Promise<VehicleModel> {
  // A vehicle that shares another's model, such as the empty hopper, loads that file.
  const model = STOCK[kind].model ?? kind
  let entry = sources.get(model)
  if (!entry) {
    const url = `${import.meta.env.BASE_URL}stock/${model}.glb`
    entry = { asset: loader.loadAsync(url).then(({ scene }) => scene), references: 0 }
    sources.set(model, entry)
  }
  entry.references++
  const release = () => {
    if (--entry.references === 0) {
      sources.delete(model)
      entry.asset.then(disposeSource, () => {})
    }
  }
  try {
    return new VehicleModel(kind, await entry.asset, release)
  } catch (error) {
    release()
    throw error
  }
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
  const maps = new Set([...materials].flatMap((material) => [material.map, material.emissiveMap]))
  for (const map of maps) {
    map?.dispose()
    if (typeof ImageBitmap !== 'undefined' && map?.image instanceof ImageBitmap) map.image.close()
  }
  for (const material of materials) material.dispose()
  for (const geometry of geometries) geometry.dispose()
}

function requireNode(root: Object3D, name: string) {
  const node = root.getObjectByName(name)
  if (!node) throw new Error(`Missing stock pivot ${name}`)
  return node
}

function halo() {
  const size = 64
  const pixels = new Uint8Array(size * size * 4).fill(255)
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5) / size - 0.5
    const y = (Math.floor(i / size) + 0.5) / size - 0.5
    pixels[4 * i + 3] = Math.round(255 * Math.max(0, 1 - 2 * Math.hypot(x, y)) ** 3)
  }
  const texture = new DataTexture(pixels, size, size)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

const axis = new Vector3()
const right = new Vector3()
const up = new Vector3()
const basis = new Matrix4()
const rest = new Vector3()

/** Inside the built gauge z stretches, beyond it everything moves out rigidly (plan 2.5). */
const WARP_VERTEX = /* glsl */ `#include <begin_vertex>
transformed.z = abs(transformed.z) <= gaugeWarp.z
  ? transformed.z * gaugeWarp.x
  : transformed.z + sign(transformed.z) * gaugeWarp.y;`

/**
 * One function for every warped material, so they share one program per variant and only
 * the uniform differs between cars. Three calls it with the material as `this`.
 */
function warpChassis(this: Material, shader: WebGLProgramParametersWithUniforms) {
  shader.uniforms.gaugeWarp = this.userData.gaugeWarp
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform vec3 gaugeWarp;')
    .replace('#include <begin_vertex>', WARP_VERTEX)
}

/** The farthest the warp moves any vertex, between the narrowest and widest gauges. */
const gauges = Object.values(GAUGES).map((profile) => profile.gauge)
const REACH = (Math.max(...gauges) - Math.min(...gauges)) / 2

/** The axle, driver and truck wheelsets that roll with travel. */
const ROLLING = /^(?:(?:Front|Rear|Pilot|Trailing)Axle[A-C]|Driver\d+)$/
/** Detail levels, finest first. Middle and far meshes end in `_Mid` and `_Far` (plan 2.7.1). */
const LEVELS = ['full', 'middle', 'far'] as const
export type Level = (typeof LEVELS)[number]
const levelOf = (name: string): Level =>
  name.endsWith('_Mid') ? 'middle' : name.endsWith('_Far') ? 'far' : 'full'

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
  private readonly finishes = new Map<string, MeshStandardMaterial>()
  private readonly chassis = new Map<Material, MeshStandardMaterial>()
  private readonly shadow: MeshDepthMaterial
  private readonly gaugeWarp = { value: new Vector3(1, 0, 0.5) }
  private readonly flares = new Map<string, Sprite[]>()
  private readonly needle: Object3D | undefined
  private readonly passengers: Object3D[]
  private glow?: SpriteMaterial
  private readonly release: () => void
  private readonly powered: boolean
  private readonly panel?: CabPanel
  /** The American cabs: miles an hour, psi, and on a steam engine its fire (T8). */
  private readonly cab?: AmericanCab
  private disposed = false

  constructor(kind: Vehicle, source: Group, release: () => void = () => {}) {
    const row = STOCK[kind]
    this.kind = kind
    this.release = release
    this.powered = row.role === 'locomotive'
    this.root = source.clone()
    this.body = requireNode(this.root, 'Body')
    this.eye = requireNode(this.body, 'Eye')
    // The Swiss km/h needle is the mesh; an American cab turns its gauge pivots itself.
    const american = this.powered && AmericanCab.fits(this.body)
    this.needle = american ? undefined : this.body.getObjectByName('Speedometer_Instruments')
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
    this.root.traverse((item) => {
      if (item instanceof Mesh) this.adopt(item)
    })
    // Only the Swiss cabs carry the jewelled panel. T8 drives the American cabs.
    if (this.body.getObjectByName('ToggleP_Alloy')) this.panel = new CabPanel(this.body)
    else if (american)
      this.cab = new AmericanCab(this.body, row.voice === 'steam', (finish) => {
        const paint = this.finishes.get(finish)
        return paint ? [paint] : []
      })
    // A headlamp halo sits on each lamp marker the model has; L and R are optional.
    for (const end of ['Front', 'Rear']) {
      const lights = ['L', 'R', 'T'].flatMap((suffix) => {
        const lamp = this.body.getObjectByName(`${end}Lamp${suffix}`)
        if (!lamp) return []
        this.glow ??= new SpriteMaterial({
          map: halo(),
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
    const material = item.material as MeshStandardMaterial
    const finish = material.name
    if (finish === 'Glass' || finish === 'DialGlass') {
      material.depthWrite = false
      material.envMapIntensity = 1.45
    } else {
      item.castShadow = true
      item.receiveShadow = true
    }
    if (finish === 'Chassis' && material.userData.gaugeWarp !== this.gaugeWarp) {
      let warped = this.chassis.get(material)
      if (!warped) {
        warped = material.clone()
        warped.userData.gaugeWarp = this.gaugeWarp
        warped.onBeforeCompile = warpChassis
        this.chassis.set(material, warped)
      }
      item.material = warped
      item.customDepthMaterial = this.shadow
      // Culling reads the unwarped geometry, so widen its bounds by the warp's reach once.
      const { geometry } = item
      if (!geometry.userData.warpReach) {
        geometry.computeBoundingSphere()
        if (geometry.boundingSphere) geometry.boundingSphere.radius += REACH
        geometry.userData.warpReach = REACH
      }
    }
    if (
      ['Enamel', 'Interior', 'Instruments', 'Firebox'].includes(finish) ||
      finish.endsWith('Lights')
    ) {
      const own = this.finishes.get(finish) ?? material.clone()
      item.material = own
      this.finishes.set(finish, own)
    }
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

  /** Detail levels this model's file carries, finest first. */
  levels(): Level[] {
    const found = new Set<Level>()
    this.root.traverse((item) => {
      if (item instanceof Mesh) found.add(levelOf(item.name))
    })
    return LEVELS.filter((level) => found.has(level))
  }

  /**
   * Draw one detail level, or the finest one loaded when this one is not. Every level hangs
   * its meshes under the same pivots, so the poses move them all; a single-level file draws
   * its one level at any setting.
   */
  setLevel(level: Level) {
    const levels = this.levels()
    const shown = levels.includes(level) ? level : (levels[0] ?? 'full')
    this.root.traverse((item) => {
      if (item instanceof Mesh) item.visible = levelOf(item.name) === shown
    })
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

  setControls(train: Controls, dt: number) {
    this.panel?.update(train, dt)
    this.cab?.update(train, dt)
  }

  /** Select a stable seating arrangement by carriage index. */
  setPassengers(index: number) {
    for (const group of this.passengers) {
      group.visible = group.name === (index % 2 === 0 ? 'PassengersA' : 'PassengersB')
    }
  }

  setColor(color: string) {
    this.finishes.get('Enamel')?.color.set(color)
  }

  setLights(enabled: boolean, direction: 1 | -1 = 1, tail = this.powered, lead = this.powered) {
    for (const end of ['Front', 'Rear']) {
      const outside = end === 'Front' ? lead : tail
      const head = direction === 1 ? end === 'Front' : end === 'Rear'
      const active = enabled && outside && (head || !lead || !tail)
      const lamps = this.finishes.get(`${end}Lights`)
      if (lamps) {
        lamps.emissive.setHex(head ? 0xffdda0 : 0xff1809)
        lamps.emissiveIntensity = active ? (head ? 5.5 : 2.9) : 0
      }
      for (const sprite of this.flares.get(end) ?? []) sprite.visible = active && head
    }
  }

  /** Daylight to evening illumination, independent of the headlight switch. */
  setInterior(level: number) {
    const amount = Math.max(0, Math.min(level, 1))
    this.cab?.setNight(amount)
    const bulbs = this.finishes.get('CeilingLights')
    if (bulbs) {
      bulbs.emissive.setHex(0xffcf84)
      bulbs.emissiveIntensity = 2.5 * amount
    }
    const instruments = this.finishes.get('Instruments')
    if (instruments) {
      instruments.emissive.setHex(0xffd495)
      instruments.emissiveIntensity = 0.14 + 0.29 * amount
    }
    const interior = this.finishes.get('Interior')
    if (interior) {
      interior.emissive.setHex(0xffbd76)
      interior.emissiveIntensity = 1.85 * amount
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.root.removeFromParent()
    this.panel?.dispose()
    this.cab?.dispose()
    this.glow?.map?.dispose()
    this.glow?.dispose()
    for (const material of this.finishes.values()) material.dispose()
    for (const material of this.chassis.values()) material.dispose()
    this.shadow.dispose()
    this.release()
  }
}
