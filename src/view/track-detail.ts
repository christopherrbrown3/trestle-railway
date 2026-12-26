import { Box3, type Camera, Frustum, type InstancedMesh, LOD, Matrix4 } from 'three'

type Span = { first: number; end: number; bounds: Box3 }

/** Keep one draw per finish while omitting stretches of hardware entirely outside the view. */
export class TrackDetail extends LOD {
  private readonly frustum = new Frustum()
  private readonly clip = new Matrix4()
  private readonly parts: {
    mesh: InstancedMesh
    spans: Span[]
    matrix: Float32Array
    colour: Float32Array
    picks: boolean[]
  }[] = []

  batch(mesh: InstancedMesh, perSpan: number) {
    const { geometry, instanceMatrix, instanceColor } = mesh
    if (!instanceColor || mesh.count <= perSpan) return
    geometry.computeBoundingBox()
    const local = geometry.boundingBox as Box3
    const matrix = new Matrix4()
    const bounds = new Box3()
    const spans: Span[] = []
    // Instances arrive in order along the alignment, so neighbours usually share a small box.
    for (let first = 0; first < mesh.count; first += perSpan) {
      const end = Math.min(first + perSpan, mesh.count)
      const span = new Box3()
      for (let i = first; i < end; i++) {
        mesh.getMatrixAt(i, matrix)
        span.union(bounds.copy(local).applyMatrix4(matrix))
      }
      spans.push({ first, end, bounds: span })
    }
    this.parts.push({
      mesh,
      spans,
      matrix: new Float32Array(instanceMatrix.array),
      colour: new Float32Array(instanceColor.array),
      picks: spans.map(() => true),
    })
    mesh.frustumCulled = false
    this.add(mesh)
  }

  override update(camera: Camera) {
    // The river omits this hardware. Its oblique mirror must not reseat the main view's rows.
    const projection = camera.projectionMatrix
    if (projection.elements[2] || projection.elements[6]) return
    this.frustum.setFromProjectionMatrix(
      this.clip.multiplyMatrices(projection, camera.matrixWorldInverse).multiply(this.matrixWorld),
    )
    for (const { mesh, spans, matrix, colour, picks } of this.parts) {
      let changed = false
      for (const [i, span] of spans.entries()) {
        const shown = this.frustum.intersectsBox(span.bounds)
        changed ||= picks[i] !== shown
        picks[i] = shown
      }
      if (!changed) continue
      const positions = mesh.instanceMatrix
      const shades = mesh.instanceColor
      if (!shades) continue
      let count = 0
      for (const [i, { first, end }] of spans.entries()) {
        if (!picks[i]) continue
        positions.array.set(matrix.subarray(first * 16, end * 16), count * 16)
        shades.array.set(colour.subarray(first * 3, end * 3), count * 3)
        count += end - first
      }
      mesh.count = count
      for (const data of [positions, shades]) {
        data.clearUpdateRanges()
        if (!count) continue
        data.addUpdateRange(0, count * data.itemSize)
        data.needsUpdate = true
      }
    }
  }
}
