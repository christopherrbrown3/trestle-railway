import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DataTexture,
  Euler,
  Float32BufferAttribute,
  type Group,
  Int16BufferAttribute,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Uint16BufferAttribute,
  Vector3,
} from 'three'

export type Point = [number, number, number]
export type Patch = [number, number, number, number]
export const halfTurn = Math.PI
export const rightAngle = Math.PI / 2
export const sides = [-1, 1] as const
export const iron = 0x363c38
export const brass = 0xcaa86b
export const oak = 0x86543b
export const dark = 0x513c32
export const bone = 0xe8dcc0

// Width and height of a repeating sample in metres. Named prints and windows use atlas UVs.
const period = {
  lime: [4, 4],
  fir: [3.8, 1.85],
  granite: [3.6, 3],
  tiles: [3.2, 3.15],
  flags: [3, 3.2],
  glass: [1, 1],
  prints: [1, 1],
  metal: [1, 1],
  matt: [1, 1],
  bulb: [1, 1],
  shadow: [1, 1],
  glow: [1, 1],
}
export type Finish = keyof typeof period

export function tint(rgb: number, factor: number) {
  const channel = (n: number) => Math.min(255, Math.round(factor * ((rgb >> n) & 255)))
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

// During an edit the old board stays on screen until its successor has
// loaded. Share image sources and GPU allocations across this overlap.
type Print = { map: Texture; ready: Promise<void>; users: number }
const prints = new Map<string, Print>()
function acquire(name: string, relief: boolean) {
  const current = prints.get(name)
  if (current) {
    current.users++
    return current
  }
  const path = `${import.meta.env.BASE_URL}village/${name}.webp`
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  const map = new TextureLoader().load(
    path,
    () => resolve(),
    undefined,
    () => {
      console.warn('Village texture unavailable', path)
      resolve()
    },
  )
  map.name = `village/${name}`
  if (!relief) map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  if (!['rooms', 'prints', 'winter-prints', 'glass'].includes(name))
    map.wrapS = map.wrapT = RepeatWrapping
  const result = { map, ready: promise, users: 1 }
  prints.set(name, result)
  return result
}

export class Paints {
  materials = new Map<Finish, MeshStandardMaterial | MeshBasicMaterial>()
  private samples = new Map<string, Print>()
  pending: Promise<void>[] = []
  private falloff?: DataTexture

  // One soft radial mask for miniature contact shadows and the small pools under lamps.
  private spot() {
    if (this.falloff) return this.falloff
    const bytes = new Uint8Array(64 * 64 * 4).fill(255)
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const r = Math.hypot(x - 31.5, y - 31.5) / 31
        bytes[4 * (64 * y + x) + 3] = Math.round(255 * Math.max(0, 1 - r * r) ** 3)
      }
    const map = new DataTexture(bytes, 64, 64)
    map.minFilter = map.magFilter = LinearFilter
    map.needsUpdate = true
    this.falloff = map
    return map
  }

  private texture(name: string, relief = false) {
    if (typeof document === 'undefined') return null
    let sample = this.samples.get(name)
    if (!sample) {
      sample = acquire(name, relief)
      this.samples.set(name, sample)
      this.pending.push(sample.ready)
    }
    return sample.map
  }

  material(key: Finish, winter: boolean) {
    const existing = this.materials.get(key)
    if (existing) return existing
    if (key === 'shadow' || key === 'glow') {
      const shade = key === 'shadow'
      const m = new MeshBasicMaterial({
        name: `village/${key}`,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        map: this.spot(),
        opacity: shade ? 0.64 : 0,
        blending: shade ? NormalBlending : AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
      m.visible = shade
      this.materials.set(key, m)
      return m
    }
    const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.84 })
    m.name = `village/${key}`
    switch (key) {
      case 'metal':
        m.roughness = 0.38
        m.metalness = 0.47
        break
      case 'bulb':
        m.emissive.setHex(winter ? 0xff8534 : 0xffb060)
        m.emissiveIntensity = 0.14
        break
      case 'matt':
        break
      case 'glass':
        m.map = this.texture(key)
        m.emissiveMap = this.texture('rooms')
        m.emissive.setHex(0xffedd0)
        m.emissiveIntensity = 0
        m.metalness = 0.18
        m.roughness = 0.23
        break
      default:
        m.map = this.texture(winter && key === 'prints' ? 'winter-prints' : key)
        if (key === 'prints') {
          m.emissiveMap = m.map
          m.emissive.setHex(0xffedcf)
          m.emissiveIntensity = 0
        }
        if (key === 'granite' || key === 'tiles' || key === 'flags') {
          m.bumpMap = this.texture(`${key}-relief`, true)
          m.bumpScale = key === 'flags' ? 0.009 : 0.027
        }
    }
    this.materials.set(key, m)
    return m
  }

  setNight(blend: number) {
    const amount = Math.min(1, Math.max(0, blend))
    const glass = this.materials.get('glass')
    const bulb = this.materials.get('bulb')
    const prints = this.materials.get('prints')
    const glow = this.materials.get('glow')
    if (glow) {
      glow.opacity = 0.39 * amount
      glow.visible = amount > 0
    }
    if (prints instanceof MeshStandardMaterial) prints.emissiveIntensity = amount * 0.36
    if (glass instanceof MeshStandardMaterial) glass.emissiveIntensity = amount * 1.14
    if (bulb instanceof MeshStandardMaterial) bulb.emissiveIntensity = 0.14 + amount * 3.4
  }

  dispose() {
    for (const m of this.materials.values()) m.dispose()
    for (const [name, sample] of this.samples) {
      if (--sample.users === 0) {
        prints.delete(name)
        sample.map.dispose()
      }
    }
    this.falloff?.dispose()
    this.falloff = undefined
    this.materials.clear()
    this.samples.clear()
    this.pending.length = 0
  }
}

// Append directly to indexed buffers. A window frame and its hundreds of neighbours
// share a draw, even when their colour, orientation, dimensions and texture phase differ.
class Batch {
  vertices: number[] = []
  normals: number[] = []
  colors: number[] = []
  uv: number[] = []
  indices: number[] = []

  geometry() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.vertices, 3))
    geometry.setAttribute('normal', new Int16BufferAttribute(this.normals, 3, true))
    geometry.setAttribute('color', new Uint16BufferAttribute(this.colors, 3, true))
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    geometry.setIndex(this.indices)
    geometry.computeBoundingSphere()
    return geometry
  }
}

const X = new Vector3(1, 0, 0)
const white = 0xffffff

export class Workshop {
  private frame = new Matrix4()
  private bins = new Map<Finish, Batch>()
  private colors = new Map<number, Color>()
  private point = new Vector3()
  private normal = new Vector3()
  private edge = new Vector3()
  private seed = 0
  readonly winter: boolean

  constructor(winter: boolean) {
    this.winter = winter
  }

  reseed(seed: number) {
    this.seed = Math.imul(0x9e3779b9, seed) >>> 0
    this.random()
    this.random()
  }

  random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  pick<T>(values: readonly T[]): T {
    return values[Math.floor(this.random() * values.length)]
  }

  private inFrame(mat: Matrix4, build: () => void) {
    const outer = this.frame
    this.frame = outer.clone().multiply(mat)
    build()
    this.frame = outer
  }

  at(
    x: number,
    y: number,
    z: number,
    yaw: number,
    build: () => void,
    pitch = 0,
    roll = 0,
    scale = 1,
  ) {
    const local = new Matrix4().makeRotationFromEuler(new Euler(pitch, yaw, roll, 'YXZ'))
    if (scale !== 1) local.scale(new Vector3(scale, scale, scale))
    this.inFrame(local.setPosition(x, y, z), build)
  }

  face(
    f: Finish,
    col: number,
    a: Point,
    b: Point,
    c: Point,
    d?: Point,
    patch?: Patch | [...Patch, number, number],
    bottom = 1,
    top = 1,
  ) {
    let batch = this.bins.get(f)
    if (!batch) {
      batch = new Batch()
      this.bins.set(f, batch)
    }
    let paint = this.colors.get(col)
    if (!paint) {
      paint = new Color(col)
      this.colors.set(col, paint)
    }
    const e = this.edge.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const n = this.normal.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])
    const [w, h] = period[f]
    const [u0, v0, u1, v1] = patch ?? [
      0,
      0,
      e.length() / w,
      Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / h,
    ]
    n.crossVectors(e, n).transformDirection(this.frame)
    const index = batch.vertices.length / 3
    const count = d ? 4 : 3
    const points = [a, b, c, d]
    for (let i = 0; i < count; i++) {
      const p = points[i] as Point
      const q = this.point.set(...p).applyMatrix4(this.frame)
      batch.vertices.push(q.x, q.y, q.z)
      // Keep metre positions and UVs at full precision. Normalized 16-bit channels
      // preserve dark linear wood colours and fine specular changes on copper.
      batch.normals.push(Math.round(n.x * 32767), Math.round(n.y * 32767), Math.round(n.z * 32767))
      const ao = i < 2 ? bottom : top
      batch.colors.push(
        Math.round(Math.min(1, paint.r * ao) * 65535),
        Math.round(Math.min(1, paint.g * ao) * 65535),
        Math.round(Math.min(1, paint.b * ao) * 65535),
      )
      if (patch?.length === 6) batch.uv.push(patch[i * 2], patch[i * 2 + 1])
      else batch.uv.push(i === 1 || i === 2 ? u1 : u0, i >= 2 ? v1 : v0)
    }
    batch.indices.push(index, index + 1, index + 2)
    if (d) batch.indices.push(index, index + 2, index + 3)
  }

  panel(
    f: Finish,
    col: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    patch?: Patch,
    bottom = 1,
    top = 1,
  ) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2
    this.face(f, col, [l, b, z], [r, b, z], [r, t, z], [l, t, z], patch, bottom, top)
  }

  // Applied joinery sits flush on another face. Its back and buried ends are never visible.
  trim(f: Finish, col: number, x: number, y: number, z: number, w: number, h: number, depth: number) {
    this.box(f, col, x, y, z, w, h, depth, true)
  }

  box(
    f: Finish,
    col: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    depth: number,
    trim = false,
  ) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      o = z + depth / 2,
      i = z - depth / 2
    const grain = f === 'fir' ? this.random() : 0
    const patch: Patch | undefined =
      f === 'fir' ? [grain, grain, grain + w / 3.8, grain + h / 1.85] : undefined
    this.face(f, col, [l, b, o], [r, b, o], [r, t, o], [l, t, o], patch)
    if (!trim) this.face(f, col, [r, b, i], [l, b, i], [l, t, i], [r, t, i], patch)
    if (!trim || h > w) {
      this.face(f, col, [r, b, o], [r, b, i], [r, t, i], [r, t, o])
      this.face(f, col, [l, b, i], [l, b, o], [l, t, o], [l, t, i])
    }
    if (!trim || w >= h) {
      this.face(f, col, [l, t, o], [r, t, o], [r, t, i], [l, t, i])
      this.face(f, col, [l, b, i], [r, b, i], [r, b, o], [l, b, o], undefined, 0.68, 0.68)
    }
  }

  beam(f: Finish, col: number, a: Point, b: Point, height: number, depth = height) {
    const axis = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const length = axis.length()
    const mat = new Matrix4().makeRotationFromQuaternion(
      new Quaternion().setFromUnitVectors(X, axis.normalize()),
    )
    mat.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    this.inFrame(mat, () => this.box(f, col, 0, 0, 0, length, height, depth))
  }

  // A turned part around local Y, specified as successive [elevation, radius] pairs.
  turn(
    f: Finish,
    col: number,
    x: number,
    y: number,
    z: number,
    profile: [number, number][],
    steps = 10,
    aspect = 1,
  ) {
    const ring = (j: number, r: number, dy: number): Point => {
      const a = (j / steps) * Math.PI * 2
      return [x + Math.sin(a) * r, y + dy, z + Math.cos(a) * r * aspect]
    }
    for (let i = 1; i < profile.length; i++) {
      const [a, r] = profile[i - 1],
        [b, s] = profile[i]
      for (let j = 0; j < steps; j++) {
        const p = ring(j, r, a),
          q = ring(j + 1, r, a),
          u = ring(j + 1, s, b),
          v = ring(j, s, b)
        if (r === 0) this.face(f, col, p, u, v)
        else if (s === 0) this.face(f, col, p, q, u)
        else this.face(f, col, p, q, u, v)
      }
    }
  }

  post(f: Finish, col: number, x: number, y: number, z: number, h: number, r: number, steps = 10) {
    this.turn(
      f,
      col,
      x,
      y,
      z,
      [
        [0, 0],
        [0, r],
        [h, r],
        [h, 0],
      ],
      steps,
    )
  }

  glass(x: number, y: number, z: number, w: number, h: number, slot = this.pick([0, 1, 2, 3])) {
    this.panel('glass', white, x, y, z, w, h, [
      slot / 4 + 0.003,
      0.004,
      (slot + 1) / 4 - 0.003,
      0.996,
    ])
  }

  spot(x: number, z: number, w: number, d: number, glow = false) {
    this.at(
      x,
      glow ? 0.009 : 0.006,
      z,
      0,
      () =>
        this.panel(glow ? 'glow' : 'shadow', glow ? 0xe49a54 : 0x221e17, 0, 0, 0, w, d, [0, 0, 1, 1]),
      -rightAngle,
    )
  }

  finish() {
    const batch = new Map<Finish, BufferGeometry>()
    for (const [key, bin] of this.bins) batch.set(key, bin.geometry())
    this.bins.clear()
    return batch
  }
  mount(group: Group, paints: Paints, batch: Map<Finish, BufferGeometry>) {
    for (const [key, geometry] of batch) {
      const mesh = new Mesh(geometry, paints.material(key, this.winter))
      mesh.name = mesh.material.name
      const decal = key === 'shadow' || key === 'glow'
      if (decal) mesh.renderOrder = key === 'shadow' ? 2 : 3
      mesh.castShadow = !decal && key !== 'bulb' && key !== 'glass' && key !== 'prints'
      mesh.receiveShadow = !decal
      group.add(mesh)
    }
  }
}
