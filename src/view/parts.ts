import {
  BoxGeometry,
  BufferGeometry,
  Color,
  type ColorRepresentation,
  DoubleSide,
  Float32BufferAttribute,
  type Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three'
import type { Point } from '../rail/types.ts'

export const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
export const asV = (p: Point) => v(p.x, p.y, p.z)
export const X = v(1),
  Y = v(0, 1)
export const material = (params: MeshStandardMaterialParameters = {}) =>
  new MeshStandardMaterial({ roughness: 0.85, ...params })

export function addMesh(
  root: Group,
  geometry: BufferGeometry,
  mat: Material,
  cast = true,
  receive = true,
) {
  const model = new Mesh(geometry, mat)
  model.castShadow = cast
  model.receiveShadow = receive
  root.add(model)
  return model
}
export function release(group: Object3D) {
  const surfaces = new Set<BufferGeometry>()
  const paints = new Set<Material>()
  group.traverse((o) => {
    if (o instanceof InstancedMesh) o.dispose()
    if (o instanceof Mesh) {
      surfaces.add(o.geometry)
      if (Array.isArray(o.material)) for (const m of o.material) paints.add(m)
      else paints.add(o.material)
    }
  })
  for (const g of surfaces) g.dispose()
  for (const m of paints) m.dispose()
  group.removeFromParent()
}
export type Frame = {
  origin: Vector3
  ahead: Vector3
  up: Vector3
  side: Vector3
  rotation: Quaternion
}
export function frame(position: Point, tangent: Point): Frame {
  const origin = asV(position)
  const ahead = asV(tangent).normalize()
  const side = v().crossVectors(ahead, Y).normalize()
  const up = v().crossVectors(side, ahead)
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(ahead, up, side))
  return { origin, ahead, side, up, rotation }
}
/** Points relative to an alignment. Horizontal offsets are positive to the right. */
export function at(t: Frame, lateral = 0, height = 0, longitudinal = 0) {
  return t.origin
    .clone()
    .addScaledVector(t.side, lateral)
    .addScaledVector(t.up, height)
    .addScaledVector(t.ahead, longitudinal)
}

/** Collect small repeated parts by material and upload exactly once. */
export class Batch {
  private matrices: Matrix4[] = []
  private colors: Color[] = []
  put(
    pos: Vector3,
    x: number,
    y: number,
    z: number,
    color: ColorRepresentation,
    rotation?: Quaternion,
  ) {
    this.matrices.push(new Matrix4().compose(pos, rotation ?? new Quaternion(), v(x, y, z)))
    this.colors.push(new Color(color))
  }
  bar(a: Vector3, b: Vector3, width: number, color: ColorRepresentation, depth = width) {
    const delta = v().subVectors(b, a),
      len = delta.length()
    if (len < 1e-5) return
    this.put(
      a.clone().lerp(b, 0.5),
      len,
      width,
      depth,
      color,
      new Quaternion().setFromUnitVectors(X, delta.normalize()),
    )
  }
  mount(
    root: Group,
    mat: Material,
    cast = true,
    geometry: BufferGeometry = new BoxGeometry(),
    receive = true,
  ) {
    const mesh = new InstancedMesh(geometry, mat, this.matrices.length)
    for (let i = 0; i < this.matrices.length; i++) {
      mesh.setMatrixAt(i, this.matrices[i])
      mesh.setColorAt(i, this.colors[i])
    }
    mesh.castShadow = cast
    mesh.receiveShadow = receive
    // With nothing to colour, an empty batch would still compile a program of its own.
    mesh.visible = this.matrices.length > 0
    root.add(mesh)
    this.matrices = []
    this.colors = []
    return mesh
  }
}

/** Indexed, independent textured faces with UVs in material repeats. */
export class Surface {
  private xyz: number[] = []
  private uv: number[] = []
  private tint: number[] = []
  private indices: number[] = []
  face(
    a: Vector3,
    b: Vector3,
    c: Vector3,
    d: Vector3,
    u = 0,
    w = 1,
    l = 0,
    h = 1,
    color: ColorRepresentation = 0xffffff,
    top = l,
    topEnd = h,
  ) {
    const base = this.xyz.length / 3,
      t = new Color(color)
    this.xyz.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z)
    this.uv.push(u, l, w, top, w, topEnd, u, h)
    for (let i = 0; i < 4; i++) this.tint.push(t.r, t.g, t.b)
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  /** A grid of points, row by row, that share their corners, so light runs smoothly across it. */
  sheet(rows: { at: Vector3; u: number; v: number; color: Color }[][]) {
    const base = this.xyz.length / 3,
      n = rows[0].length
    for (const { at, u, v, color } of rows.flat()) {
      this.xyz.push(at.x, at.y, at.z)
      this.uv.push(u, v)
      this.tint.push(color.r, color.g, color.b)
    }
    for (let j = 1; j < rows.length; j++)
      for (let i = 1; i < n; i++) {
        const d = base + j * n + i,
          b = d - n
        this.indices.push(b - 1, b, d, b - 1, d, d - 1)
      }
  }
  get count() {
    return this.indices.length / 6
  }
  geometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new Float32BufferAttribute(this.tint, 3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
  mount(root: Group, params: MeshStandardMaterialParameters = {}, cast = true, receive = true) {
    return addMesh(
      root,
      this.geometry(),
      material({ side: DoubleSide, vertexColors: true, ...params }),
      cast,
      receive,
    )
  }
}
