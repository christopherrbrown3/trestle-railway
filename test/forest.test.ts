import assert from 'node:assert/strict'
import test from 'node:test'
import { clusterGeometry } from '../src/view/forest.ts'

/** The forest grows every broadleaf shrub from one of these three geometries. */
const SHRUB_GEOMETRIES = [3, 4, 5]

test('a broadleaf shrub keeps its lowest leaf on the ground', () => {
  for (const index of SHRUB_GEOMETRIES) {
    const geometry = clusterGeometry(index, true, true)
    const position = geometry.getAttribute('position')
    let lowest = Infinity
    for (let i = 0; i < position.count; i++) lowest = Math.min(lowest, position.getY(i))
    // The forest plants a shrub straight on the grade and scales it by
    // h = 0.21 × (0.8 … 1.24) × scale, so check the whole size band the
    // Lichtensee and Wintertal rows can produce.
    for (const scale of [0.29, 0.62, 1.23, 1.25]) {
      for (const jitter of [0.8, 1.24]) {
        const placed = lowest * 0.21 * jitter * scale
        assert.ok(Math.abs(placed) <= 0.1, `geometry ${index}: lowest leaf at ${placed} m`)
      }
    }
  }
})
