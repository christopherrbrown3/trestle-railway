import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DataTexture,
  Euler,
  Float32BufferAttribute,
  type Group,
  ImageLoader,
  Int16BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Quaternion,
  RepeatWrapping,
  ShaderChunk,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Uint16BufferAttribute,
  Vector3,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { soft } from '../stock/soft.ts'
import { SHADOWS } from '../view/silhouettes.ts'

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

const casts = (key: Finish) =>
  key !== 'shadow' &&
  key !== 'glow' &&
  key !== 'bulb' &&
  key !== 'glass' &&
  key !== 'panes' &&
  key !== 'prints'

/** The opaque faces of a neighbourhood share one draw in the sun's depth map. */
export function blockShadow(batch: ReadonlyMap<Finish, BufferGeometry>) {
  const faces = []
  for (const [finish, geometry] of batch)
    if (casts(finish))
      faces.push(
        new BufferGeometry()
          .setAttribute('position', geometry.getAttribute('position'))
          // Keep the stock depth program used by the original village meshes.
          .setAttribute('normal', geometry.getAttribute('normal'))
          .setIndex(geometry.index),
      )
  return faces.length > 1 ? mergeGeometries(faces) : null
}

// Width and height of a repeating sample in metres. Named prints and windows use atlas UVs.
const period = {
  lime: [4, 4],
  fir: [3.8, 1.85],
  granite: [3.6, 3],
  tiles: [3.2, 3.15],
  flags: [3, 3.2],
  brick: [3.52, 3.52],
  clapboard: [4.8, 2.56],
  timber: [3.6, 1.8],
  tin: [4, 4],
  signs: [1, 1],
  panes: [1, 1],
  glass: [1, 1],
  prints: [1, 1],
  metal: [1, 1],
  matt: [1, 1],
  bulb: [1, 1],
  shadow: [1, 1],
  glow: [1, 1],
}
export type Finish = keyof typeof period

// Pixel rectangles from the upper left of the Appalachian sign painter's sheet.
const signs = {
  coal: [0, 0, 1536, 200],
  store: [0, 200, 1536, 162],
  depot: [0, 362, 1024, 194],
  open: [1024, 362, 512, 194],
  railroad: [0, 556, 1024, 126],
  crossing: [0, 682, 1024, 126],
  freight: [0, 808, 512, 108],
  tickets: [512, 808, 512, 108],
  road: [0, 916, 1024, 108],
  chapel: [1024, 556, 512, 468],
} as const

export function lettering(id: keyof typeof signs): Patch {
  const [x, y, w, h] = signs[id]
  return [(x + 4) / 1536, 1 - (y + h - 4) / 1024, (x + w - 4) / 1536, 1 - (y + 4) / 1024]
}

export function tint(rgb: number, factor: number) {
  const channel = (n: number) => Math.min(255, Math.round(factor * ((rgb >> n) & 255)))
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

// During an edit the old board stays on screen until its successor has
// loaded. Share image sources and GPU allocations across this overlap.
type Print = { map: Texture; ready: Promise<void>; users: number }
const prints = new Map<string, Print>()
const pathOf = (name: string) => `${import.meta.env.BASE_URL}village/${name}.webp`

/**
 * Relief is one grey height, so four finishes share the channels of one sheet. The tiles of the
 * Swiss roofs, which rarely meet the Appalachian finishes, keep a sheet of their own.
 */
const reliefs = { brick: [0, 0], granite: [0, 1], flags: [0, 2], tin: [0, 3], tiles: [1, 0] } as const
type Relief = keyof typeof reliefs
/** The widest relief map. A smaller one is drawn up to it. */
const RELIEF = 768
type Sheet = Print & { heights: Uint8Array; parts: Map<number, Promise<void>> }

function acquireSheet(index: number): Sheet {
  const name = `relief-${index}`
  const current = prints.get(name) as Sheet | undefined
  if (current) {
    current.users++
    return current
  }
  const heights = new Uint8Array(RELIEF * RELIEF * 4)
  const map = new DataTexture(heights, RELIEF, RELIEF)
  map.name = `village/${name}`
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.flipY = true
  map.anisotropy = 4
  const sheet = { map, heights, parts: new Map(), ready: Promise.resolve(), users: 1 }
  prints.set(name, sheet)
  return sheet
}

/** Draw one finish's relief into its channel of the sheet, once. */
function emboss(sheet: Sheet, finish: Relief, part: number) {
  let ready = sheet.parts.get(part)
  if (ready) return ready
  const path = pathOf(`${finish}-relief`)
  ready = new ImageLoader().loadAsync(path).then(
    (image) => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = RELIEF
      const pen = canvas.getContext('2d', { willReadFrequently: true })
      if (!pen) return
      pen.imageSmoothingQuality = 'high'
      pen.drawImage(image, 0, 0, RELIEF, RELIEF)
      const { data } = pen.getImageData(0, 0, RELIEF, RELIEF)
      for (let i = 0; i < data.length; i += 4) sheet.heights[i + part] = data[i]
      sheet.map.needsUpdate = true
    },
    () => console.warn('Village texture unavailable', path),
  )
  sheet.parts.set(part, ready)
  return ready
}

/** Read a finish's bumps from its own channel. One patch, so one program for every relief. */
function readRelief(this: Material, shader: WebGLProgramParametersWithUniforms) {
  shader.uniforms.reliefPart = { value: this.userData.reliefPart }
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <bumpmap_pars_fragment>',
    `uniform vec4 reliefPart;\n${ShaderChunk.bumpmap_pars_fragment.replace(
      /(texture2D\( bumpMap, [^)]+\))\.x/g,
      'dot( $1, reliefPart )',
    )}`,
  )
}

function acquire(name: string) {
  const current = prints.get(name)
  if (current) {
    current.users++
    return current
  }
  const path = pathOf(name)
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
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  if (!['rooms', 'prints', 'winter-prints', 'glass', 'signs', 'panes'].includes(name))
    map.wrapS = map.wrapT = RepeatWrapping
  const result = { map, ready: promise, users: 1 }
  prints.set(name, result)
  return result
}

export class Paints {
  materials = new Map<Finish, MeshStandardMaterial | MeshBasicMaterial>()
  shadow?: MeshBasicMaterial
  private samples = new Map<string, Print>()
  pending: Promise<void>[] = []

  /** Give a material the bumps of its finish. */
  private relief(m: MeshStandardMaterial, finish: Relief) {
    if (typeof document === 'undefined') return null
    const [index, part] = reliefs[finish]
    const name = `relief-${index}`
    const sheet = (this.samples.get(name) as Sheet | undefined) ?? acquireSheet(index)
    this.samples.set(name, sheet)
    this.pending.push(emboss(sheet, finish, part))
    m.userData.reliefPart = new Vector4().setComponent(part, 1)
    m.onBeforeCompile = readRelief
    return sheet.map
  }

  private texture(name: string) {
    if (typeof document === 'undefined') return null
    let sample = this.samples.get(name)
    if (!sample) {
      sample = acquire(name)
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
        map: soft('pool'),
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
      case 'tin':
        m.map = this.texture(key)
        m.roughness = 0.62
        m.metalness = 0.32
        m.bumpMap = this.relief(m, key)
        m.bumpScale = 0.014
        break
      case 'glass':
      case 'panes':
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
        if (key === 'brick' || key === 'granite' || key === 'tiles' || key === 'flags') {
          m.bumpMap = this.relief(m, key)
          m.bumpScale = key === 'flags' ? 0.009 : 0.027
        }
    }
    this.materials.set(key, m)
    return m
  }

  /** 0 where the film lays the light of the lamps over the picture and needs no painted pools. */
  pools = 1

  setNight(blend: number) {
    const amount = Math.min(1, Math.max(0, blend))
    const glass = this.materials.get('glass')
    const panes = this.materials.get('panes')
    const bulb = this.materials.get('bulb')
    const prints = this.materials.get('prints')
    const glow = this.materials.get('glow')
    if (glow) {
      glow.opacity = 0.39 * amount
      glow.visible = amount * this.pools > 0
    }
    if (prints instanceof MeshStandardMaterial) prints.emissiveIntensity = amount * 0.36
    if (glass instanceof MeshStandardMaterial) glass.emissiveIntensity = amount * 1.14
    // At the Appalachian opening hour the sky is warm but the lamps in the rooms are off.
    if (panes instanceof MeshStandardMaterial) {
      panes.emissiveIntensity = Math.max(0, amount - 0.25) * 1.38
      // An unlit window has only the night to give back.
      panes.color.setScalar(1 - 0.85 * Math.min(1, Math.max(0, amount - 0.25) / 0.6))
    }
    if (bulb instanceof MeshStandardMaterial) bulb.emissiveIntensity = 0.14 + amount * 3.4
  }

  dispose() {
    this.shadow?.dispose()
    for (const m of this.materials.values()) m.dispose()
    for (const [name, sample] of this.samples) {
      if (--sample.users === 0) {
        prints.delete(name)
        sample.map.dispose()
      }
    }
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
  private pad?: { inverse: Matrix4; w: number; d: number }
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

  // A dressed length along X, with a 22 mm chamfer, continuous grain and
  // darker undersides. Omit the end grain for tenons buried in other pieces.
  dressed(
    f: 'timber' | 'lime' | 'tin',
    col: number,
    x: number,
    y: number,
    z: number,
    length: number,
    height: number,
    depth: number,
    ends = true,
  ) {
    const h = height / 2,
      d = depth / 2
    const cut = Math.min(0.022, h * 0.45, d * 0.45)
    const profile = [
      [-h + cut, d],
      [h - cut, d],
      [h, d - cut],
      [h, -d + cut],
      [h - cut, -d],
      [-h + cut, -d],
      [-h, -d + cut],
      [-h, d - cut],
    ]
    const end = (s: number) =>
      profile.map(([dy, dz]): Point => [x + (s * length) / 2, y + dy, z + dz])
    const left = end(-1),
      right = end(1)
    const u = this.random()
    let v = this.random()
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8
      const next = v + Math.hypot(left[j][1] - left[i][1], left[j][2] - left[i][2]) / period[f][1]
      const shade = i === 6 ? 0.5 : i === 5 || i === 7 ? 0.76 : 1
      this.face(
        f,
        col,
        left[i],
        right[i],
        right[j],
        left[j],
        [u, v, u + length / period[f][0], next],
        shade,
        shade,
      )
      v = next
    }
    if (!ends) return
    for (const ring of [left, right.reverse()]) {
      this.face(f, col, ring[0], ring[1], ring[4], ring[5])
      this.face(f, col, ring[1], ring[2], ring[3], ring[4])
      this.face(f, col, ring[5], ring[6], ring[7], ring[0])
    }
  }

  // A lap projects from the wall at its butt. Return under each board
  // closes the joint when viewed from below. Keep stains aligned up the wall.
  clapboards(col: number, width: number, base: number, eave: number) {
    const rows = Math.ceil((eave - base) / 0.16)
    const step = (eave - base) / rows
    const u = this.random(),
      v = Math.floor(this.random() * 16)
    const x = width / 2
    for (let i = 0; i < rows; i++) {
      const y = base + step * i
      const t = (i + v) / 16
      const shade = Math.min(1, 0.54 + 0.15 * i, 0.4 + 0.12 * (rows - i))
      const paint = tint(col, 0.955 + this.random() * 0.07)
      this.face(
        'clapboard',
        paint,
        [-x, y, 0.026],
        [x, y, 0.026],
        [x, y + step, 0],
        [-x, y + step, 0],
        [u, t, u + width / period.clapboard[0], t + 1 / 16],
        shade,
        shade * 0.83,
      )
      this.face(
        'timber',
        paint,
        [-x, y, 0],
        [x, y, 0],
        [x, y, 0.026],
        [-x, y, 0.026],
        undefined,
        0.39,
        0.5,
      )
    }
  }

  // Tin from the local ridge down towards +Z. Sample whole pans across
  // the width so each standing seam casts a shadow on the folded edge.
  tinRoof(col: number, width: number, run: number, drop: number) {
    const length = Math.hypot(run, drop)
    const n = Math.ceil(width / 0.5)
    this.at(
      0,
      0,
      0,
      0,
      () => {
        this.box('timber', 0x776554, 0, -0.058, length / 2, width - 0.04, 0.11, length)
        const phase = Math.floor(this.random() * 8) / 8
        const x = width / 2
        this.face(
          'tin',
          col,
          [-x, 0, length],
          [x, 0, length],
          [x, 0, 0],
          [-x, 0, 0],
          [phase, 0, phase + n / 8, length / 4],
          0.89,
          1,
        )
        for (let i = 0; i <= n; i++) {
          const sx = -x + (i * width) / n
          this.box('tin', col, sx, 0.012, length / 2, 0.026, 0.048, length + 0.012)
        }
        this.dressed('tin', col, 0, -0.037, length, width + 0.04, 0.092, 0.055)
      },
      Math.atan2(drop, run),
    )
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
    if (f === 'timber' && h > w) {
      this.at(x, y, z, 0, () => this.box(f, col, 0, 0, 0, h, w, depth, trim), 0, rightAngle)
      return
    }
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      o = z + depth / 2,
      i = z - depth / 2
    const wood = f === 'fir' || f === 'timber'
    const grain = wood ? this.random() : 0
    const patch: Patch | undefined = wood
      ? [grain, grain, grain + w / period[f][0], grain + h / period[f][1]]
      : undefined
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

  glass(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    slot = this.pick([0, 1, 2, 3]),
    finish: 'glass' | 'panes' = 'glass',
  ) {
    this.panel(finish, white, x, y, z, w, h, [slot / 4 + 0.003, 0.004, (slot + 1) / 4 - 0.003, 0.996])
  }

  // Ground decals on a cut terrace must fade out before its downhill lip.
  // Work in the building frame, even for spots inside a nested porch frame.
  onPad(w: number, d: number, build: () => void) {
    this.pad = { inverse: this.frame.clone().invert(), w, d }
    build()
    this.pad = undefined
  }

  spot(x: number, z: number, w: number, d: number, glow = false) {
    if (this.pad) {
      const local = this.pad.inverse.clone().multiply(this.frame)
      const p = this.point.set(x, 0, z).applyMatrix4(local)
      if (Math.abs(p.y) < 0.001) {
        const m = local.elements
        const rx = Math.abs(m[0]) * w + Math.abs(m[8]) * d
        const rz = Math.abs(m[2]) * w + Math.abs(m[10]) * d
        const fit = Math.min(
          1,
          (2 * (this.pad.w - Math.abs(p.x))) / rx,
          (2 * (this.pad.d - Math.abs(p.z))) / rz,
        )
        if (fit <= 0) return
        w *= fit
        d *= fit
      }
    }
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
  mount(group: Group, paints: Paints, batch: Map<Finish, BufferGeometry>, shadow?: BufferGeometry) {
    for (const [key, geometry] of batch) {
      const mesh = new Mesh(geometry, paints.material(key, this.winter))
      mesh.name = mesh.material.name
      const decal = key === 'shadow' || key === 'glow'
      if (decal) mesh.renderOrder = key === 'shadow' ? 2 : 3
      mesh.castShadow = !shadow && casts(key)
      mesh.receiveShadow = !decal
      group.add(mesh)
    }
    if (shadow) {
      paints.shadow ??= new MeshBasicMaterial()
      const caster = new Mesh(shadow, paints.shadow)
      caster.name = 'Village block shadow'
      caster.layers.set(SHADOWS)
      caster.castShadow = true
      group.add(caster)
    }
  }
}
