import {
  BufferAttribute,
  BufferGeometry,
  type InterleavedBufferAttribute,
  type Mesh,
  type MeshStandardMaterial,
  NoColorSpace,
  type Object3D,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// The files of the Appalachian woods, as tools/woodland packs them. All models of a level share
// one mesh and all pictures lie on three sheets, for every buffer and every texture costs the
// graphics card, whether it is large or small.

/** The part of a mesh that shows one model: its first index, and how many there are. */
export type Cut = { start: number; count: number }
/** Models after one another in one mesh. */
export type Shelf = { mesh: BufferGeometry; cuts: Map<string, Cut> }
/** Pictures on one texture, and where each lies: left, top, width and height as shares of it. */
export type Sheet = { map: Texture; places: Record<string, readonly number[]> }

/** The way from a point of one picture to the same point of another, as a scale and a shift. */
export function beside({ places }: Sheet, one: string, other: string) {
  const from = places[one]
  const to = places[other]
  const [x, y] = [to[2] / from[2], to[3] / from[3]]
  return new Vector4(x, y, to[0] - from[0] * x, to[1] - from[1] * y)
}

/** One tree's place on the sheet of far trees, and the box its pictures were taken of. */
export type View = {
  /** Middle height, half width and half height of the tree in metres. */
  box: Vector3
  /** Empty border of one picture, as a share of its width and height. */
  inset: Vector2
  /** Left, top, width and height of the tree's sixty-four pictures on the sheet. */
  frame: Vector4
  /** Left and top of their relief, which has half the size. */
  relief: Vector2
}
/** The stones. Colour is stored as its square root, with the open sky above each point in alpha. */
export type Quarry = Record<'near' | 'far', Shelf> & { sheet: Sheet }
export type Kit = {
  /** Named WebGL chunks shipped alongside the models on layouts that need them. */
  glsl: Record<string, string>
  /** The far level of every plant. */
  views: Map<string, View>
  /** The middle level, limbs and boughs. */
  middle: Shelf
  pictures: Sheet
  stone: Quarry
  /** The near level, once its file has arrived. */
  detail?: Record<'leaves' | 'wood', Shelf> & { sheet: Sheet }
  /** Tables that show the kit. The last one to go frees its maps on the graphics card. */
  users: number
}

/** The names of a file's attributes, and the ones the shaders use. */
const FIELDS = {
  position: 'position',
  normal: 'normal',
  uv: 'uv',
  uv1: 'corner',
  _along: 'along',
  color: 'tone',
}
type Numbers = Float32Array | Uint8Array | Int8Array | Uint16Array | Int16Array

/** An attribute with nothing between its numbers, which stay packed as they are. */
function loose(from: BufferAttribute | InterleavedBufferAttribute) {
  if (!('data' in from)) return from
  const { data, offset, itemSize, count, normalized } = from
  const to = new (data.array.constructor as new (length: number) => Numbers)(count * itemSize)
  for (let i = 0; i < count; i++)
    for (let k = 0; k < itemSize; k++) to[i * itemSize + k] = data.array[i * data.stride + offset + k]
  return new BufferAttribute(to, itemSize, normalized)
}

/** The mesh of a level, in metres, and where each model lies in it. */
function shelve(root: Object3D, level: string): Shelf {
  const { geometry, matrixWorld, userData } = found(root, level)
  const mesh = new BufferGeometry()
  for (const [old, name] of Object.entries(FIELDS)) {
    const from = geometry.getAttribute(old)
    if (!from) continue
    if (name !== 'position') {
      mesh.setAttribute(name, loose(from))
      continue
    }
    const p = new Vector3()
    const to = new Float32Array(from.count * 3)
    for (let i = 0; i < from.count; i++)
      p.fromBufferAttribute(from, i)
        .applyMatrix4(matrixWorld)
        .toArray(to, i * 3)
    mesh.setAttribute(name, new BufferAttribute(to, 3))
  }
  mesh.setIndex(geometry.index)
  const cuts = new Map<string, Cut>()
  for (const [name, [start, count]] of Object.entries<number[]>(userData.cuts))
    cuts.set(name, { start, count })
  return { mesh, cuts }
}
function found(root: Object3D, level: string): Mesh {
  const mesh = root.getObjectByName(level) as Mesh | undefined
  if (!mesh?.isMesh) throw new Error(`The woods have no ${level}`)
  return mesh
}

/** Sheets hold measurements, so nothing may convert them on the way to the shader. */
function sheet(root: Object3D, level: string): Sheet {
  const { map } = found(root, level).material as MeshStandardMaterial
  if (!map) throw new Error(`The woods are missing the sheet of ${level}`)
  map.colorSpace = NoColorSpace
  map.needsUpdate = true
  return { map, places: root.userData.places[map.name] }
}

/** Read the parsed base file: the middle and far level of every plant, and the stones. */
function readKit(scene: Object3D, shader: string): Kit {
  const glsl: Record<string, string> = {}
  const chunks = shader.split(/^#pragma chunk (\w+)$/m)
  for (let i = 1; i < chunks.length; i += 2) glsl[chunks[i]] = chunks[i + 1]
  if (!glsl.shadow) throw new Error('Incomplete woodland shader')
  scene.updateMatrixWorld(true)
  const views = new Map<string, View>()
  scene.traverse(({ name, userData: facts }) => {
    if (!facts.frame) return
    views.set(name.replace(/_far$/, ''), {
      box: new Vector3(facts.middle, facts.wide, facts.tall),
      inset: new Vector2().fromArray(facts.inset),
      frame: new Vector4().fromArray(facts.frame),
      relief: new Vector2().fromArray(facts.relief),
    })
  })
  return {
    glsl,
    views,
    middle: shelve(scene, 'tree_middle'),
    pictures: sheet(scene, 'tree_middle'),
    stone: {
      near: shelve(scene, 'stone_near'),
      far: shelve(scene, 'stone_far'),
      sheet: sheet(scene, 'stone_near'),
    },
    users: 0,
  }
}
/** Add the parsed detail file, the near level of every plant. */
export function readDetail(kit: Kit, scene: Object3D) {
  scene.updateMatrixWorld(true)
  kit.detail = {
    leaves: shelve(scene, 'leaves_near'),
    wood: shelve(scene, 'wood_near'),
    sheet: sheet(scene, 'leaves_near'),
  }
}

// One download for the whole app, shared by every table and kept while it is open.
type Source = { base: Promise<Kit>; detail?: Promise<void> }
const sources = new WeakMap<GLTFLoader, Source>()
const url = (file: string) => `${import.meta.env?.BASE_URL ?? './'}woodland/${file}`
export function fetchKit(loader: GLTFLoader) {
  let source = sources.get(loader)
  if (!source) {
    const shader = new URL('../../tools/woodland/foliage.glsl.txt', import.meta.url)
    const chunks = fetch(loader.manager.resolveURL(shader.href)).then((response) => {
      if (!response.ok) throw new Error('Missing woodland shader')
      return response.text()
    })
    source = {
      base: Promise.all([loader.loadAsync(url('woodland.glb')), chunks]).then(([{ scene }, text]) =>
        readKit(scene, text),
      ),
    }
    sources.set(loader, source)
    source.base.catch(() => sources.delete(loader))
  }
  return source
}
export function fetchDetail(loader: GLTFLoader, source: Source, kit: Kit) {
  if (source.detail) return source.detail
  source.detail = loader
    .loadAsync(url('woodland-detail.glb'))
    .then(({ scene }) => readDetail(kit, scene))
  source.detail.catch(() => {
    source.detail = undefined
  })
  return source.detail
}

/** Buffers for one table. They go when it is cleared, and the arrays in them stay in the kit. */
export function buffers({ mesh }: Shelf) {
  const g = new BufferGeometry()
  for (const [name, { array, itemSize, normalized }] of Object.entries(mesh.attributes))
    g.setAttribute(name, new BufferAttribute(array, itemSize, normalized))
  if (mesh.index) g.setIndex(new BufferAttribute(mesh.index.array, 1))
  return g
}
/** Let a mesh draw a cut of a shelf from the buffers it shares with the others. */
export function share<T extends BufferGeometry>(to: T, from: BufferGeometry, cut?: Cut): T {
  for (const [name, attribute] of Object.entries(from.attributes)) to.setAttribute(name, attribute)
  to.setIndex(from.index)
  if (cut) to.setDrawRange(cut.start, cut.count)
  return to
}

function put(source: string, chunk: string, code: string) {
  const mark = `#include <${chunk}>`
  if (!source.includes(mark)) throw new Error(`three.js no longer has ${chunk}`)
  return source.replace(mark, code)
}
/** Put code in the place of three.js's own, by the names of its shader chunks. */
export function patch(source: string, chunks: Record<string, string>) {
  return Object.entries(chunks).reduce((s, [chunk, code]) => put(s, chunk, code), source)
}
