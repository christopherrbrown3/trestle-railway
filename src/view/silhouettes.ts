import {
  BufferGeometry,
  type Camera,
  type Frustum,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  type Object3D,
  Sphere,
  Uint32BufferAttribute,
  Vector3,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three'
import { STOCK } from '../rail/types.ts'
import type { Level, VehicleModel } from '../stock/index.ts'

// The trains' shadows on Appalachian land. Every rod, wheel and finish of a car is a mesh of its
// own, some fifty on a steam engine, and the shadow map drew each of them a second time. It only
// has to know where the faces are. So here a car casts its whole shadow as one mesh in which every
// vertex knows the pivot it rides on: the same triangles in the same places for one draw call
// (plan 5.2). Glass casts none, as before.

/** The layer that only the sun's shadow map draws. */
export const SHADOWS = 1
/** The most pivots one car may move. Every WebGL2 device has room for their three rows each. */
export const PIVOTS = 56
/** Added to the pivot's number of running gear, which moves out to the rails of the layout. */
export const GEAR = 64

type Part = Mesh<BufferGeometry, Material>
/** Meshes that leave their shadow to the silhouette of their car. */
const relieved = new WeakSet<Mesh>()
/** One mesh for each level of a model, shared by its cars and freed with the model. */
const merged = new Map<string, BufferGeometry>()

/** What casts a shadow in the level a car draws now. */
function casters(car: VehicleModel) {
  const parts: Part[] = []
  car.root.traverse((item) => {
    if (item instanceof Mesh && item.visible && (item.castShadow || relieved.has(item)))
      parts.push(item)
  })
  return parts
}

const carriers = (parts: readonly Part[]) => [
  ...new Set(parts.map((part) => part.parent as Object3D)),
]

/** Lay the faces of a level into one mesh, each vertex with the number of its pivot. */
function merge(parts: readonly Part[], pivots: readonly Object3D[]) {
  const key = parts.map(({ geometry }) => geometry.id).join()
  const known = merged.get(key)
  if (known) return known
  if (pivots.length > PIVOTS) throw new Error(`One shadow cannot follow ${pivots.length} pivots`)
  let vertices = 0,
    corners = 0
  for (const { geometry } of parts) {
    const { count } = geometry.attributes.position
    vertices += count
    corners += geometry.index?.count ?? count
  }
  const rows = new Float32Array(vertices * 4),
    index = new Uint32Array(corners)
  let row = 0,
    corner = 0
  for (const part of parts) {
    const { geometry, material, matrix, parent } = part
    const { position } = geometry.attributes
    part.updateMatrix()
    const first = row / 4
    const pivot = pivots.indexOf(parent as Object3D) + (material.name === 'Chassis' ? GEAR : 0)
    const m = matrix.elements
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i)
      rows[row++] = m[0] * x + m[4] * y + m[8] * z + m[12]
      rows[row++] = m[1] * x + m[5] * y + m[9] * z + m[13]
      rows[row++] = m[2] * x + m[6] * y + m[10] * z + m[14]
      rows[row++] = pivot
    }
    const order = geometry.index?.array
    const count = order?.length ?? position.count
    for (let i = 0; i < count; i++) index[corner++] = first + (order ? order[i] : i)
  }
  const data = new InterleavedBuffer(rows, 4)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new InterleavedBufferAttribute(data, 3, 0))
  geometry.setAttribute('pivot', new InterleavedBufferAttribute(data, 1, 3))
  geometry.setIndex(new Uint32BufferAttribute(index, 1))
  merged.set(key, geometry)
  const source = parts[0].geometry
  const free = () => {
    source.removeEventListener('dispose', free)
    merged.delete(key)
    geometry.dispose()
  }
  source.addEventListener('dispose', free)
  return geometry
}

/** Move running gear out to the rails as `warpChassis` does, then every vertex with its pivot. */
function ride(this: Material, shader: WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, this.userData.uniforms)
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      attribute float pivot;
      uniform vec4 pivots[${PIVOTS * 3}];
      uniform vec3 gaugeWarp;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      int at=int(pivot+.5);
      if(at>=${GEAR}){
        at-=${GEAR};
        transformed.z=abs(transformed.z)<=gaugeWarp.z
          ?transformed.z*gaugeWarp.x
          :transformed.z+sign(transformed.z)*gaugeWarp.y;
      }
      vec4 rest=vec4(transformed,1.);
      transformed=vec3(dot(pivots[at*3],rest),dot(pivots[at*3+1],rest),dot(pivots[at*3+2],rest));`,
    )
}

/** The camera never sees this layer, but the shadow map asks each caster for its finish. */
const unseen = new MeshBasicMaterial()
const empty = new BufferGeometry()
const sphere = new Sphere()
const seat = new Matrix4()

/** One car in the shadow map. */
export class Silhouette extends Mesh {
  readonly car: VehicleModel
  /** Three rows for each pivot, from its own space to the sun's view. */
  readonly rows = new Float32Array(PIVOTS * 12)
  private readonly gaugeWarp = { value: new Vector3() }
  private pivots: Object3D[] = []
  private level?: Level
  constructor(car: VehicleModel) {
    super(empty, unseen)
    this.name = `Shadow of ${car.kind}`
    this.car = car
    this.castShadow = true
    this.layers.set(SHADOWS)
    const depth = new MeshDepthMaterial()
    depth.userData.uniforms = { pivots: { value: this.rows }, gaugeWarp: this.gaugeWarp }
    depth.onBeforeCompile = ride
    this.customDepthMaterial = depth
  }

  /** Cast the shadow of the level the car draws now, in place of that level's own meshes. */
  follow() {
    const { car } = this
    if (this.level === car.level) return
    this.level = car.level
    const parts = casters(car)
    this.pivots = carriers(parts)
    this.geometry = parts.length ? merge(parts, this.pivots) : empty
    for (const part of parts) {
      part.castShadow = false
      relieved.add(part)
    }
  }

  override intersectsFrustum(frustum: Frustum) {
    const { body, kind } = this.car
    sphere.center.setFromMatrixPosition(body.matrixWorld)
    sphere.radius = STOCK[kind].length / 2 + 4
    return frustum.intersectsSphere(sphere)
  }

  /** Where every pivot is now. Whatever hangs on a hidden one shrinks to a point. */
  override onBeforeShadow(_: WebGLRenderer, __: Object3D, ___: Camera, sun: Camera) {
    const { rows, pivots, car } = this
    rows.fill(0)
    for (const [i, pivot] of pivots.entries()) {
      let node: Object3D | null = pivot
      while (node?.visible && node !== car.root) node = node.parent
      if (!node?.visible) continue
      const { elements } = seat.multiplyMatrices(sun.matrixWorldInverse, pivot.matrixWorld)
      for (let k = 0; k < 12; k++) rows[i * 12 + k] = elements[(k >> 2) + (k & 3) * 4]
    }
    const { scale, shift, half } = car.warp
    this.gaugeWarp.value.set(scale, shift, half)
    // The rows already lead to the sun's view.
    this.modelViewMatrix.identity()
  }

  override dispose() {
    super.dispose()
    this.removeFromParent()
    ;(this.customDepthMaterial as Material).dispose()
  }
}

/** The shadows of all the cars on a table. */
export class Silhouettes {
  readonly root = new Group()
  private readonly all: Silhouette[]
  constructor(cars: readonly VehicleModel[]) {
    this.root.name = 'Train shadows'
    // The legacy silhouette cannot read a Bundle's pivot tags or shadow ranges.
    this.all = cars.filter((car) => !car.bundledShadows).map((car) => new Silhouette(car))
    if (this.all.length) this.root.add(...this.all)
  }
  /** Once the cars have picked their levels for this picture. */
  follow() {
    for (const each of this.all) each.follow()
  }
  /** Before the table lets go of what is left on it: the shapes belong to the models. */
  dispose() {
    this.root.removeFromParent()
    for (const each of this.all) each.dispose()
  }
}
