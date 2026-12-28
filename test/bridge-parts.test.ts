import assert from 'node:assert/strict'
import test from 'node:test'
import { type Group, InstancedMesh, MeshStandardMaterial, type Object3D, Texture } from 'three'
import { RailGraph } from '../src/rail/index.ts'
import type { Parts } from '../src/view/bridges/kit.ts'
import { roadbed, structures } from '../src/view/engineering.ts'
import type { Maps } from '../src/view/materials.ts'
import { v } from '../src/view/parts.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'

// What the spans of a layout ask of the parts modelled in Blender (src/view/bridges/kit.ts).

const maps = Object.fromEntries(
  ['rock', 'masonry', 'masonry-n', 'oak', 'ballast', 'ballast-n'].map((name) => [
    name,
    new Texture(),
  ]),
) as Maps
function build(layout: Layout) {
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const earth = layout.land === 'appalachian' ? new MeshStandardMaterial() : undefined
  const root: Group = structures(field, graph, maps, earth)
  return { root, field, graph, parts: root.userData.parts as Parts }
}
const count = (root: Object3D, name: string) => (root.getObjectByName(name) ? 1 : 0)

test('a bumping post closes every open end in Appalachia, square to the rails and facing the train', () => {
  const layout = laurelgap()
  const { parts, graph } = build(layout)
  const { tracks } = layout.network
  const ends = tracks.flatMap((track) => {
    const open = (id: string) => !tracks.some((t) => t !== track && (t.a === id || t.b === id))
    const { sample, length } = roadbed(graph, track)
    return [...(open(track.a) ? [sample(0)] : []), ...(open(track.b) ? [sample(length, -1)] : [])]
  })
  assert.ok(ends.length > 0)
  const posts = parts.trestle.filter((p) => p.model === 'Bumper')
  assert.equal(posts.length, ends.length)
  for (const [i, { at, turn }] of posts.entries()) {
    assert.ok(at.distanceTo(ends[i].origin) < 1e-6)
    const out = v(0, 0, 1).applyQuaternion(turn)
    assert.ok(Math.abs(Math.abs(out.dot(ends[i].ahead)) - 1) < 1e-6)
    assert.ok(v(0, 1, 0).applyQuaternion(turn).y > 0.99)
  }
  const alpine = build(lichtensee()).parts
  assert.equal(alpine.trestle.length + alpine.abutment.length, 0, 'other land keeps its own stop')
})

test('sandstone abutments carry the steel bridges of Laurel Gap down into the bank', () => {
  const layout = laurelgap()
  const { root, parts, field } = build(layout)
  const steel = layout.network.tracks.filter((t) => t.structure === 'bridge' && t.style === 'steel')
  const heads = parts.abutment.filter((p) => p.model === 'Abutment')
  assert.equal(heads.length, 2 * steel.length)
  for (const head of heads) {
    const lifts = parts.abutment.filter(
      (p) => p.model.startsWith('Lift') && Math.hypot(p.at.x - head.at.x, p.at.z - head.at.z) < 0.01,
    )
    // Each lift starts where the masonry above it ends, and the last one is in the ground.
    lifts.sort((a, b) => b.at.y - a.at.y)
    for (const [i, lift] of lifts.entries())
      assert.ok(Math.abs(head.at.y - 6.3 - 3 * i - lift.at.y) < 1e-6)
    const foot = head.at.y - 6.3 - 3 * lifts.length
    const out = v(0, 0, 1).applyQuaternion(head.turn).multiplyScalar(1.2).add(head.at)
    assert.ok(foot < field.at(out.x, out.z), `${foot} stands clear of the bank`)
  }
  // The concrete is only there until the sandstone has loaded.
  assert.equal(count(root, 'Concrete abutments'), 1)
  assert.equal(parts.concrete, root.getObjectByName('Concrete abutments'))
})

test('steel bridges on other land keep their concrete in one draw', () => {
  const layout = laurelgap()
  layout.land = 'winter'
  const { root, parts } = build(layout)
  assert.equal(parts.abutment.filter((p) => p.model !== 'Footing').length, 0)
  assert.equal(count(root, 'Concrete abutments'), 0)
  assert.equal(count(root, 'Steel trestles'), 1)
})

test('footings that stand in a river leave their outline for its foam, and are never drawn', () => {
  const layout = laurelgap()
  for (const track of layout.network.tracks) if (track.style === 'steel') track.style = 'timber'
  const { root, parts } = build(layout)
  const wet = parts.abutment.filter(
    (p) => p.model === 'Footing' && p.at.y > 0 && p.at.y - 0.52 * p.scale.y <= 0,
  )
  assert.ok(wet.length > 0)
  const blocks = root.getObjectByName('Footings in the river')
  assert.ok(blocks instanceof InstancedMesh)
  assert.equal(blocks.count, wet.length)
  assert.equal(blocks.visible, false)
})
