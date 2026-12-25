import {
  type BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  type Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Quaternion,
  Sphere,
  Uint8BufferAttribute,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
  Vector3,
} from 'three'
import { MAX_PARTS } from './finish.ts'

// A vehicle file hangs one mesh for each finish under every moving part, so a Northern at full
// detail is 53 draws, and 50 more for its shadow. Bundling draws each finish of a level once.
// All of a level's meshes share one set of buffers, every vertex names the pivot it rides, and
// the vertex shader moves it by that pivot's pose (`finish.ts`). The whole car casts its shadow
// in one more draw. The pivots stay the only thing the runtime drives, and the shape, the
// finishes and the maps stay as the file has them.

/** Pivots a car shows or hides as a whole. Their finishes keep draws of their own. */
const TOGGLED = /^(?:Passengers[AB]|Load)$/
/** Added to a vertex's part when it is running gear, which its shadow warps to the rails. */
export const GEAR = 64

type Source = BufferAttribute | InterleavedBufferAttribute
/** A run of the level's index that casts a shadow, and the toggled pivot it hangs from. */
type Cast = { tag: string; start: number; end: number }
type Details = { parts: readonly string[]; range: [number, number]; casts?: Cast[] }

/** One finish of one level of a car, with all the parts that wear it. */
export class Bundle extends Mesh<BufferGeometry, MeshStandardMaterial> {
  /** The pivots its vertices ride, the range it draws, and what it casts for the whole level. */
  get details() {
    return this.geometry.userData as Details
  }
  /** One mesh of each level casts for all of them: the range of every part now shown. */
  override onBeforeShadow() {
    let start = Infinity
    let end = 0
    for (const cast of this.details.casts ?? []) {
      if (cast.tag && !this.parent?.children.find((node) => node.name === cast.tag)?.visible) continue
      start = Math.min(start, cast.start)
      end = Math.max(end, cast.end)
    }
    this.geometry.setDrawRange(start, end - start)
  }
  override onAfterShadow() {
    this.geometry.setDrawRange(...this.details.range)
  }
}

const levelOf = (name: string) => /_(?:Mid|Far)$/.exec(name)?.[0] ?? ''
const glass = (mesh: Mesh) => (mesh.material as MeshStandardMaterial).name.endsWith('Glass')
const tagOf = (mesh: Mesh) => (TOGGLED.test(mesh.parent?.name ?? '') ? mesh.parent?.name : '') ?? ''
/** Glass casts nothing. One seating group lies on each side of what every car shows, or a load. */
const rank = (mesh: Mesh) => (glass(mesh) ? 0 : ({ '': 2, PassengersB: 1 }[tagOf(mesh)] ?? 3))
/** How many UV sets a mesh is missing. The meshes with most come first in the buffers. */
const bare = ({ geometry }: Mesh) =>
  'uv1' in geometry.attributes ? 0 : 'uv' in geometry.attributes ? 1 : 2

/** Copy an attribute's raw values, as the file quantized them, into a wider row of `target`. */
function pour(source: Source, target: { [i: number]: number }, size: number, first: number) {
  const packed = source as InterleavedBufferAttribute
  const [stride, offset] = packed.data ? [packed.data.stride, packed.offset] : [source.itemSize, 0]
  const { array, count, itemSize } = source
  for (let i = 0; i < count; i++)
    for (let c = 0; c < itemSize; c++) target[(first + i) * size + c] = array[i * stride + offset + c]
}

function join(meshes: Mesh[], suffix: string, body: Object3D, parts: string[]) {
  // Each mesh's place in the shared buffers, and in the index in draw order.
  const firsts = new Map<Mesh, number>()
  let vertices = 0
  const reach = [0, 0]
  for (const mesh of [...meshes].sort((a, b) => bare(a) - bare(b))) {
    firsts.set(mesh, vertices)
    vertices += mesh.geometry.attributes.position.count
    for (const set of [0, 1]) if (bare(mesh) <= 1 - set) reach[set] = vertices
  }
  const position = new Float32Array(vertices * 3)
  const normal = new Int8Array(vertices * 4)
  const color = new Uint8Array(vertices * 4)
  const uvs = reach.map((count) => new Float32Array(count * 2))
  const bounds = new Sphere()
  const pivot = new Matrix4()
  const inverse = body.matrixWorld.clone().invert()
  for (const [mesh, first] of firsts) {
    const { attributes, boundingSphere } = mesh.geometry
    const { name } = mesh.parent as Object3D
    if (attributes.normal.array.BYTES_PER_ELEMENT + attributes.color.array.BYTES_PER_ELEMENT !== 2)
      throw new Error(`${mesh.name} is not packed stock`)
    pour(attributes.position, position, 3, first)
    pour(attributes.normal, normal, 4, first)
    pour(attributes.color, color, 4, first)
    if (attributes.uv) pour(attributes.uv, uvs[0], 2, first)
    if (attributes.uv1) pour(attributes.uv1, uvs[1], 2, first)
    let part = parts.indexOf(name)
    if (part < 0) part = parts.push(name) - 1
    if (part >= MAX_PARTS) throw new Error(`${mesh.name} is one moving part too many`)
    // The spare byte beside each normal says which part the vertex rides.
    const gear = (mesh.material as MeshStandardMaterial).name === 'Chassis' ? GEAR : 0
    for (let i = 0; i < attributes.position.count; i++) normal[(first + i) * 4 + 3] = part + gear
    if (!boundingSphere) mesh.geometry.computeBoundingSphere()
    const sphere = (mesh.geometry.boundingSphere as Sphere).clone()
    bounds.union(sphere.applyMatrix4(pivot.multiplyMatrices(inverse, mesh.matrixWorld)))
  }
  // Room for the rods' throw, the trucks' swing on a curve and the warp to another gauge.
  bounds.radius += 1

  const packed = new InterleavedBuffer(normal, 4)
  const shared = {
    position: new Float32BufferAttribute(position, 3),
    normal: new InterleavedBufferAttribute(packed, 3, 0, true),
    rig: new InterleavedBufferAttribute(packed, 1, 3),
    color: new Uint8BufferAttribute(color, 4, true),
  }
  const [uv, uv1] = uvs.map((array) => new Float32BufferAttribute(array, 2))
  const finishes = [...new Set(meshes.map((mesh) => mesh.material))]
  const order = (mesh: Mesh) => rank(mesh) * 100 + finishes.indexOf(mesh.material)
  const drawn = [...meshes].sort((a, b) => order(a) - order(b))
  const total = drawn.reduce((sum, { geometry }) => sum + (geometry.index?.count ?? 0), 0)
  const Index = vertices > 65535 ? Uint32BufferAttribute : Uint16BufferAttribute
  const index = new Index(total, 1)
  const casts: Cast[] = []
  const bundles = new Map<number, Bundle>()
  let start = 0
  for (const mesh of drawn) {
    const own = mesh.geometry.index as BufferAttribute
    const first = firsts.get(mesh) ?? 0
    for (let i = 0; i < own.count; i++) index.array[start + i] = first + own.array[i]
    const end = start + own.count
    const tag = tagOf(mesh)
    const last = casts.at(-1)
    if (glass(mesh)) {
      // Drawn after everything else, and never in the shadow.
    } else if (last?.tag === tag) last.end = end
    else casts.push({ tag, start, end })
    let bundle = bundles.get(order(mesh))
    if (!bundle) {
      const geometry = new BufferGeometry()
      for (const [name, attribute] of Object.entries(shared)) geometry.setAttribute(name, attribute)
      if (bare(mesh) < 2) geometry.setAttribute('uv', uv)
      if (bare(mesh) < 1) geometry.setAttribute('uv1', uv1)
      geometry.setIndex(index)
      geometry.boundingSphere = bounds.clone()
      geometry.userData = { parts, range: [start, 0] } satisfies Details
      bundle = new Bundle(geometry, mesh.material as MeshStandardMaterial)
      bundle.name = `${tag || 'Body'}_${bundle.material.name}${suffix}`
      bundles.set(order(mesh), bundle)
      ;(tag ? (mesh.parent as Object3D) : body).add(bundle)
    }
    const { range } = bundle.details
    range[1] = end - range[0]
    bundle.geometry.setDrawRange(...range)
    start = end
  }
  // The shadow needs no map, and a finish without one keeps it to a single shader program.
  const solid = [...bundles.values()].filter((item) => item.parent === body && !glass(item))
  const caster = solid.find((item) => !item.material.map) ?? solid[0]
  caster.details.casts = casts
}

/** Merge every level of a vehicle file into one draw for each finish. Its pivots stay. */
export function bundle(scene: Group) {
  const body = scene.getObjectByName('Body')
  if (!body) throw new Error('Missing stock pivot Body')
  scene.updateMatrixWorld(true)
  const levels = new Map<string, Mesh[]>()
  scene.traverse((item) => {
    if (!(item instanceof Mesh)) return
    const level = levelOf(item.name)
    levels.set(level, [...(levels.get(level) ?? []), item])
  })
  const parts = ['Body']
  for (const [suffix, meshes] of levels) {
    join(meshes, suffix, body, parts)
    for (const mesh of meshes) mesh.removeFromParent()
  }
  return scene
}

const spin = new Quaternion()
const home = new Quaternion()
const spot = new Vector3()

/** Where every part of one car is now, in the frame of its body, for the vertex shader. */
export class Rigging {
  /** Two rows a part: its rotation, then its place and its stretch along y. */
  readonly pose = { value: new Float32Array(MAX_PARTS * 8) }
  private readonly nodes: Object3D[]
  private readonly body: Object3D
  constructor(body: Object3D, nodes: Object3D[]) {
    this.body = body
    this.nodes = nodes
    this.update()
  }
  update() {
    const { body } = this
    home.copy(body.quaternion).invert()
    for (const [i, node] of this.nodes.entries()) {
      spin.identity()
      spot.set(0, 0, 0)
      let at: Object3D | null = node
      for (; at?.parent && at !== body; at = at.parent) {
        spot.applyQuaternion(at.quaternion).add(at.position)
        spin.premultiply(at.quaternion)
      }
      // A truck stands beside the body, not under it.
      if (at !== body) {
        spot.sub(body.position).applyQuaternion(home)
        spin.premultiply(home)
      }
      spin.toArray(this.pose.value, i * 8)
      spot.toArray(this.pose.value, i * 8 + 4)
      // Only the water in the boiler's gauge glass changes its size.
      this.pose.value[i * 8 + 7] = node.scale.y
    }
  }
}
