import {
  AdditiveBlending,
  DataTexture,
  type Group,
  LinearFilter,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Point, Vehicle } from '../rail/types.ts'

type Pivot = { position: Point; tangent: Point }
const loader = new GLTFLoader()
const sources = new Map<Vehicle, { asset: Promise<Group>; references: number }>()

/** Share geometry between vehicles, including concurrent requests for the same model. */
export async function loadVehicle(kind: Vehicle): Promise<VehicleModel> {
  let entry = sources.get(kind)
  if (!entry) {
    const url = `${import.meta.env.BASE_URL}stock/${kind}.glb`
    entry = { asset: loader.loadAsync(url).then(({ scene }) => scene), references: 0 }
    sources.set(kind, entry)
  }
  entry.references++
  const release = () => {
    if (--entry.references === 0) {
      sources.delete(kind)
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

/** Keep the vehicle upright in a curve and pitch it on a grade. */
function face(object: Object3D, tangent: Point) {
  axis.copy(tangent).normalize()
  right.set(-axis.z, 0, axis.x).normalize()
  up.crossVectors(right, axis)
  object.quaternion.setFromRotationMatrix(basis.makeBasis(axis, up, right))
}

export class VehicleModel {
  readonly root: Group
  readonly body: Object3D
  readonly eye: Object3D
  private readonly front: Object3D
  private readonly rear: Object3D
  private readonly axles: Object3D[]
  private readonly finishes = new Map<string, MeshStandardMaterial>()
  private readonly flares = new Map<string, Sprite[]>()
  private readonly needle: Object3D | undefined
  private readonly passengers: Object3D[]
  private readonly glow?: SpriteMaterial
  private readonly release: () => void
  private readonly powered: boolean
  private disposed = false

  constructor(kind: Vehicle, source: Group, release: () => void = () => {}) {
    this.release = release
    this.powered = kind === 'electric' || kind === 'diesel'
    if (this.powered)
      this.glow = new SpriteMaterial({
        map: halo(),
        color: 0xffc472,
        transparent: true,
        opacity: 0.65,
        blending: AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    this.root = source.clone()
    this.body = requireNode(this.root, 'Body')
    this.eye = requireNode(this.body, 'Eye')
    this.needle = this.body.getObjectByName('Speedometer_Instruments')
    this.passengers = this.body.children.filter((node) => node.name.startsWith('Passengers'))
    this.front = requireNode(this.root, 'FrontBogie')
    this.rear = requireNode(this.root, 'RearBogie')
    this.axles = ['FrontAxleA', 'FrontAxleB', 'RearAxleA', 'RearAxleB'].map((name) =>
      requireNode(this.root, name),
    )
    this.root.traverse((item) => {
      if (!(item instanceof Mesh)) return
      const finish = item.material.name
      if (finish === 'Glass' || finish === 'DialGlass') {
        item.material.depthWrite = false
        item.material.envMapIntensity = 1.45
      } else {
        item.castShadow = true
        item.receiveShadow = true
      }
      if (['Enamel', 'Interior', 'Instruments'].includes(finish) || finish.endsWith('Lights')) {
        item.material = this.finishes.get(finish) ?? item.material.clone()
        this.finishes.set(finish, item.material)
      }
    })
    if (this.powered) {
      for (const end of ['Front', 'Rear']) {
        const lights = ['L', 'R', 'T'].map((suffix) => {
          const lamp = requireNode(this.body, `${end}Lamp${suffix}`)
          const sprite = new Sprite(this.glow)
          sprite.scale.setScalar(suffix === 'T' ? 0.88 : 1.16)
          lamp.add(sprite)
          return sprite
        })
        this.flares.set(end, lights)
      }
    }
    this.setSpeed(0)
    this.setPassengers(0)
    this.setLights(false)
    this.setInterior(0.35)
  }

  /** Pivot samples are oriented toward the nose, even in reverse. Use signed total travel. */
  pose(front: Pivot, rear: Pivot, distance: number) {
    this.front.position.copy(front.position)
    this.rear.position.copy(rear.position)
    face(this.front, front.tangent)
    face(this.rear, rear.tangent)
    this.body.position.lerpVectors(this.rear.position, this.front.position, 0.5)
    face(this.body, axis.subVectors(this.front.position, this.rear.position))
    for (const axle of this.axles) axle.rotation.z = -distance / axle.position.y
  }

  /** A 270-degree, 0–90 km/h dial. Reverse running still shows absolute speed. */
  setSpeed(speedMps: number) {
    if (!this.needle) return
    const fraction = Math.min(1, (Math.abs(speedMps) * 3.6) / 90)
    this.needle.rotation.z = Math.PI * (0.75 - 1.5 * fraction)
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

  setLights(enabled: boolean, direction: 1 | -1 = 1, tail = false) {
    for (const end of ['Front', 'Rear']) {
      const head = end === (direction === 1 ? 'Front' : 'Rear')
      const active = enabled && (this.powered ? head : tail && end === 'Rear')
      const lamps = this.finishes.get(`${end}Lights`)
      if (lamps) {
        lamps.emissive.setHex(this.powered ? 0xffdda0 : 0xff1809)
        lamps.emissiveIntensity = active ? (this.powered ? 5.5 : 2.9) : 0
      }
      for (const sprite of this.flares.get(end) ?? []) sprite.visible = active
    }
  }

  /** Daylight to evening illumination, independent of the headlight switch. */
  setInterior(level: number) {
    const amount = Math.max(0, Math.min(level, 1))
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
    this.glow?.map?.dispose()
    this.glow?.dispose()
    for (const material of this.finishes.values()) material.dispose()
    this.release()
  }
}
