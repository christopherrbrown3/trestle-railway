import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh } from 'three'
import { SERIAL_STEP, SERIALS } from '../src/stock/finish.ts'
import { stockFile } from './fixtures/glb.ts'

// The running-number uniform shifts individual vertices. A single corner in the wrong
// slot would drag its whole triangle through the lettering as the car number advances.
async function serialFaces(file: string, name: string) {
  const body = (await stockFile(file)).getObjectByName(name)
  assert.ok(body instanceof Mesh)
  const { index, attributes } = body.geometry
  const { position, uv } = attributes
  assert.ok(index && uv)
  const faces = []
  const low = [0, 0]
  let numbers = 0
  for (let i = 0; i < index.count; i += 3) {
    const points = [0, 1, 2].map((j) => {
      const k = index.getX(i + j)
      return [position.getX(k), position.getY(k), position.getZ(k), uv.getX(k), uv.getY(k)]
    })
    // The serial window of finish.ts, in full-resolution texels.
    const moving = points.filter(
      ([, , , u, v]) => Math.abs(u * 1024 - 399) < 52 && Math.abs(v * 1024 - 718) < 42,
    )
    if (!moving.length) continue
    assert.equal(moving.length, 3, `${name} has a split triangle`)
    for (const [, , , u] of moving) assert.ok(u + (SERIALS - 1) * SERIAL_STEP < 1)
    if (moving[0][1] > 2.1) {
      numbers++
      continue
    }
    for (const [x, y, z] of moving) {
      assert.ok(y > 1.3 && y < 2.1 && Math.abs(x) < 3, 'low and clear of the railway stencils')
      assert.ok(Math.abs(Math.abs(z) - 1.471) < 0.0005, 'on the outside face of the sheet')
    }
    low[moving[0][2] > 0 ? 0 : 1]++
    faces.push(...moving.map((p) => p.join(',')))
  }
  assert.equal(numbers, 8, 'last digit on both sides and both ends')
  assert.deepEqual(low, [4, 4], 'two small sections of sheet on each side')
  return faces.sort()
}

test('both hopper sides keep their marks in register with the number through a detail change', async () => {
  const middle = await serialFaces('hopper.glb', 'Body_Enamel_Mid')
  const full = await serialFaces('hopper-detail.glb', 'Body_Enamel')
  assert.deepEqual(full, middle)
})
