import assert from 'node:assert/strict'
import test from 'node:test'
import { RailGraph } from '../src/rail/index.ts'
import { Riverbed } from '../src/view/riverbed.ts'
import { cellsOf } from '../src/view/scatter.ts'
import { Ways } from '../src/view/ways.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'

const layout = laurelgap()
const graph = new RailGraph(layout.network)
const field = new Field(layout, graph)
const ways = new Ways(field, graph)
const bed = new Riverbed(field, ways)
const cells = [...cellsOf(layout.width, layout.depth, 16)]
const cobbles = cells.flatMap(([x, z]) => bed.cobbles(x, z, 16))

test('boulders stand in the shallows of the river, deep in their bed and out of the water', () => {
  assert.ok(bed.boulders.length > 90 && bed.boulders.length < 420, `${bed.boulders.length}`)
  for (const b of bed.boulders) {
    const ground = field.at(b.x, b.z)
    assert.ok(ground < 0.8, `one stands on land ${ground} m above the river`)
    assert.ok(b.y < ground - 0.03, 'its foot is buried')
    assert.ok(b.y + 0.85 * b.size > 0.15, 'its top breaks the surface')
    assert.ok(ways.gap(b.x, b.y, b.z, b.y + b.size) > field.profile.clear + b.size - 1e-9)
  }
  // Not spread evenly: some reaches run rough and others lie quiet.
  const crowd = cells.map(([x, z]) => bed.within(x, z, 16).length).filter((n) => n)
  assert.ok(Math.max(...crowd) >= 6 && crowd.filter((n) => n <= 2).length > crowd.length * 0.2)
  assert.equal(
    crowd.reduce((a, b) => a + b, 0),
    bed.boulders.length,
    'every boulder lies in one cell',
  )
})

test('cobbles pave the bars along the edge of the water', () => {
  assert.ok(cobbles.length > 300, `${cobbles.length}`)
  const heights = cobbles.map((c) => field.at(c.x, c.z)).sort((a, b) => a - b)
  assert.ok(heights[0] > -0.8 && heights[heights.length - 1] < 0.8)
  const [low, high] = [0.1, 0.9].map((q) => heights[Math.floor(q * heights.length)])
  assert.ok(low > -0.6 && high < 0.65, `most lie between ${low} and ${high}`)
  for (const c of cobbles) assert.ok(field.at(c.x, c.z, field.site) <= 0.1)
})

test('a riverbed is the same every time it is laid out', () => {
  const again = new Riverbed(field, ways)
  assert.deepEqual(again.boulders, bed.boulders)
  const [x, z] = cells.find(([a, b]) => bed.cobbles(a, b, 16).length > 3) as number[]
  assert.deepEqual(again.cobbles(x, z, 16), bed.cobbles(x, z, 16))
})
