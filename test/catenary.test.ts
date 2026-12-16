import assert from 'node:assert/strict'
import test from 'node:test'
import { addRail, type RailSpot } from '../src/build/rail-tools.ts'
import { type Network, RailGraph } from '../src/rail/index.ts'
import { roadbed } from '../src/view/engineering.ts'
import { at } from '../src/view/parts.ts'
import { MAST_CLEARANCE, mastSides } from '../src/view/track.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'

const free = (x: number, z: number, y = 5.51): RailSpot => ({
  kind: 'free',
  point: { x, y, z },
})

/** Every mast's foot and the nearest point on any centre line within its height. */
function masts(network: Network) {
  const graph = new RailGraph(network)
  const line = network.tracks.flatMap((track) => {
    const { sample, length } = roadbed(graph, track)
    return Array.from({ length: Math.ceil(length / 0.1) + 1 }, (_, i) =>
      sample(Math.min(length, i * 0.1)).origin.clone(),
    )
  })
  const sides = mastSides(network, graph)
  return network.tracks.flatMap((track) => {
    const { sample, length } = roadbed(graph, track)
    const row = sides.get(track.id) ?? []
    return row.flatMap((side, i) => {
      if (side == null) return []
      const foot = at(sample((length * i) / row.length), side)
      const gap = Math.min(
        ...line
          .filter((p) => Math.abs(p.y - foot.y) < 6.5)
          .map((p) => Math.hypot(p.x - foot.x, p.z - foot.z)),
      )
      return [{ track: track.id, side, gap }]
    })
  })
}

test('Lichtensee masts stand clear of every line, including the station loop', () => {
  const all = masts(lichtensee().network)
  // The two masts where the loop leaves and rejoins the platform road used to stand on it.
  for (const mast of all)
    assert.ok(
      mast.gap >= MAST_CLEARANCE - 0.05,
      `${mast.track} mast stands ${mast.gap.toFixed(2)} m from a line`,
    )
  assert.ok(all.length >= 52, `only ${all.length} masts`)
  assert.ok(all.filter((m) => m.side > 0).length <= 4, 'most masts stay on the left')
  for (const id of ['entry', 'exit'])
    assert.ok(
      all.some((m) => m.track === id && m.side > 0),
      `${id} keeps its mast, moved across`,
    )
})

test('built parallel lines put masts on their open sides and leave the middle bare', () => {
  const world = emptyLayout()
  for (const z of [-3, 0, 3]) addRail(world, free(-60, z), free(60, z))
  const all = masts(world.network)
  for (const mast of all) assert.ok(mast.gap >= MAST_CLEARANCE - 0.05, `gap ${mast.gap}`)
  const [south, middle, north] = world.network.tracks.map((t) => all.filter((m) => m.track === t.id))
  assert.equal(middle.length, 0, 'no room for a mast between two close lines')
  assert.ok(south.length > 0 && north.length > 0)
  // The outer lines face away from each other, so their masts sit on opposite sides.
  assert.notEqual(Math.sign(south[0].side), Math.sign(north[0].side))
})
