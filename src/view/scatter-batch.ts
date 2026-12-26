import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  type Material,
} from 'three'
import type { Kit } from './scatter.ts'

type Part = { mesh: InstancedMesh; first: number; vertices: number; pose: number }
const VERTICES = 65_535
const CORNERS = 6 * VERTICES

/** A bounded batch of the smaller draws of one kit. Larger runs keep hardware instancing. */
export class ScatterBatch {
  readonly meshes: InstancedMesh[]
  private readonly position = new BufferAttribute(new Float32Array(VERTICES * 3), 3)
  private readonly normal = new BufferAttribute(new Int8Array(VERTICES * 4), 4, true)
  private readonly color = new BufferAttribute(new Uint8Array(VERTICES * 4), 4, true)
  private readonly transforms = new BufferAttribute(new Float32Array(VERTICES * 16), 16)
  private readonly index = new BufferAttribute(new Uint16Array(CORNERS), 1)
  private readonly parts: Part[] = []

  constructor(material: Material, order: number) {
    const { position, normal, color, transforms, index } = this
    for (const attribute of [position, normal, color, transforms, index])
      attribute.setUsage(DynamicDrawUsage)
    this.meshes = [true, false].map((castShadow) => {
      const geometry = new BufferGeometry()
        .setAttribute('position', position)
        .setAttribute('normal', normal)
        .setAttribute('color', color)
        // Three binds the geometry's attribute ahead of the mesh's attribute. The single
        // instance thus reads a matrix per vertex, using the kit's existing shaders in both passes.
        .setAttribute('instanceMatrix', transforms)
        .setIndex(index)
      const mesh = new InstancedMesh(geometry, material, 1)
      mesh.castShadow = castShadow
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.renderOrder = order
      mesh.count = 0
      mesh.visible = false
      mesh.raycast = () => {}
      return mesh
    })
  }

  add(mesh: InstancedMesh, kit: Kit, pose: number) {
    const { start, count } = mesh.geometry.drawRange
    if (!count) return
    let first = Infinity
    let last = 0
    for (let i = start; i < start + count; i++) {
      first = Math.min(first, kit.index[i])
      last = Math.max(last, kit.index[i])
    }
    this.parts.push({ mesh, first, vertices: last - first + 1, pose })
  }

  /** Keep the same triangles, transforms and order within each pass. */
  draw(kit: Kit, matrix: Float32Array) {
    let vertices = 0
    let corners = 0
    const selected = new Set<Part>()
    const active = this.parts.filter(({ mesh }) => mesh.count > 0)
    for (const part of [...active].sort(
      (a, b) => a.vertices * a.mesh.count - b.vertices * b.mesh.count,
    )) {
      const count = part.mesh.count
      const next = vertices + part.vertices * count
      const end = corners + part.mesh.geometry.drawRange.count * count
      if (next > VERTICES || end > CORNERS) continue
      selected.add(part)
      vertices = next
      corners = end
    }

    vertices = corners = 0
    for (const batch of this.meshes) {
      const begin = corners
      for (const part of active) {
        const { mesh, first, vertices: size, pose } = part
        if (mesh.castShadow !== batch.castShadow || !selected.has(part)) continue
        const { start, count } = mesh.geometry.drawRange
        const positions = kit.position.subarray(first * 3, (first + size) * 3)
        const normals = kit.normal.subarray(first * 4, (first + size) * 4)
        const colors = kit.color.subarray(first * 4, (first + size) * 4)
        for (let i = 0; i < mesh.count; i++) {
          const transform = matrix.subarray(pose + i * 16, pose + (i + 1) * 16)
          this.position.array.set(positions, vertices * 3)
          this.normal.array.set(normals, vertices * 4)
          this.color.array.set(colors, vertices * 4)
          const begin = vertices * 16
          const end = (vertices + size) * 16
          const transforms = this.transforms.array
          transforms.set(transform, begin)
          for (let step = 16; begin + step < end; step *= 2)
            transforms.copyWithin(begin + step, begin, Math.min(begin + step, end - step))
          for (let k = 0; k < count; k++)
            this.index.array[corners++] = vertices + kit.index[start + k] - first
          vertices += size
        }
        mesh.count = 0
        mesh.visible = false
      }
      batch.geometry.setDrawRange(begin, corners - begin)
      batch.count = Number(corners > begin)
      batch.visible = batch.count > 0
    }
    if (!corners) return
    for (const attribute of [this.position, this.normal, this.color, this.transforms, this.index]) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, attribute === this.index ? corners : vertices * attribute.itemSize)
      attribute.needsUpdate = true
    }
  }
}
