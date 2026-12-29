import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DoubleSide,
  type Group,
  InstancedMesh,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  Texture,
} from 'three'
import { RailGraph } from '../src/rail/index.ts'
import { Bedrock } from '../src/view/bedrock.ts'
import { type Parts, type Piece, set, shades } from '../src/view/bridges/kit.ts'
import { roadbed, structures } from '../src/view/engineering.ts'
import type { Maps } from '../src/view/materials.ts'
import { v } from '../src/view/parts.ts'
import { cellsOf, type Kit } from '../src/view/scatter.ts'
import { SHADOWS } from '../src/view/silhouettes.ts'
import { Ways } from '../src/view/ways.ts'
import { frontAt, topAt } from '../src/world/abutment.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { kitOf } from './fixtures/kits.ts'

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

/** The corners of the farthest level of every part that shows from anywhere. */
const farthest = (kit: Kit, pieces: readonly Piece[]) =>
  pieces
    .filter((p) => p.reach === Infinity)
    .reduce((n, p) => n + (kit.models.find((m) => m.name === p.model)?.levels.at(-1)?.count ?? 0), 0)

test('timber and stone show from as far as any view stands back, on Economy and upright phones', async () => {
  const { parts } = build(laurelgap())
  for (const name of ['trestle', 'abutment'] as const) {
    const pieces = parts[name]
    const kit = await kitOf(name)
    const scatter = set(name, kit, pieces, new MeshStandardMaterial(), [15, 65])
    const lasting = farthest(kit, pieces)
    assert.ok(lasting > 500)
    for (const [away, aspect, fov, detail] of [
      [639, 1.6, 46, 1],
      [639, 1.6, 46, 0.6],
      [1300, 0.5, 46, 1],
      [1300, 0.46, 46, 0.6],
    ]) {
      const camera = new PerspectiveCamera(fov, aspect, 1, 5000)
      camera.position.set(0, away * 0.6, away * 0.8)
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld()
      scatter.detail = detail
      scatter.update(camera)
      let shown = 0
      for (const o of scatter.children)
        if (o instanceof InstancedMesh && o.visible) shown += o.count * o.geometry.drawRange.count
      assert.equal(shown, lasting, `${name} from ${away} m at detail ${detail}`)
    }
  }
})

test('a set casts one still shadow of its farthest level and draws none of it', async () => {
  const { parts } = build(laurelgap())
  const kit = await kitOf('trestle')
  const group = shades('shadow', kit, parts.trestle)
  let corners = 0
  for (const mesh of group.children as Mesh[]) {
    assert.ok(mesh.castShadow)
    assert.equal(mesh.layers.mask, 1 << SHADOWS)
    corners += mesh.geometry.index?.count ?? 0
  }
  assert.equal(corners, farthest(kit, parts.trestle))
  assert.ok(corners / 3 < 10_000, `${corners / 3} triangles`)
  assert.ok(group.children.length <= 4, 'a draw for each cell')
})

test('neither the bank nor a ledge runs over the masonry of an abutment', () => {
  const layout = laurelgap()
  const { parts, field, graph } = build(layout)
  const heads = parts.abutment.filter((p) => p.model === 'Abutment')
  const spot = ({ at, turn }: Piece, side: number, out: number) =>
    v(side, 0, out).applyQuaternion(turn).add(at)
  for (const head of heads)
    for (let side = -7; side <= 7; side += 0.5) {
      const behind = spot(head, side, frontAt(side) - 1.3)
      if (Math.abs(side) > 3.9)
        assert.ok(
          field.at(behind.x, behind.z) < head.at.y + topAt(side) + 0.26,
          `the bank stands over the wing at ${side}`,
        )
      const ahead = spot(head, side, frontAt(side) + 0.6)
      assert.ok(
        field.at(ahead.x, ahead.z) < head.at.y + topAt(side) - 2,
        `the bank hides the wall at ${side}`,
      )
    }
  const ways = new Ways(field, graph)
  const rock = new Bedrock(field, ways)
  for (const [x, z] of cellsOf(layout.width, layout.depth, 16))
    for (const b of rock.blocks(x, z, 16))
      for (const along of [-0.5, -0.25, 0, 0.25, 0.5])
        for (const back of [0, 0.5, 1]) {
          const c = Math.cos(b.yaw),
            s = Math.sin(b.yaw)
          const px = b.x + c * along * b.width - s * back * b.depth,
            pz = b.z - s * along * b.width - c * back * b.depth
          assert.ok(ways.built(px, b.y, pz) > 0.1, `a ledge in a bridge at ${px}, ${pz}`)
        }
})

test('open sheets cast from both faces through a mesh that shares its shadow program with the rest', () => {
  const layout = laurelgap()
  const some = layout.network.tracks.filter((t) => t.style === 'steel')
  some[0].style = 'timber'
  const { root } = build(layout)
  for (const name of ['Steel trestles', 'Timber trestles']) {
    const model = root.getObjectByName(name) as Mesh
    const shade = root.getObjectByName(`${name} in shadow`) as Mesh
    assert.equal(shade.parent, model, 'it comes and goes with the model')
    assert.equal(shade.layers.mask, 1 << SHADOWS)
    assert.deepEqual([model.castShadow, shade.castShadow], [false, true])
    assert.equal(shade.geometry.attributes.position, model.geometry.attributes.position)
    const from = Array.from(model.geometry.index?.array ?? [])
    const both = from.flatMap((a, i) =>
      i % 3 ? [] : [a, from[i + 1], from[i + 2], a, from[i + 2], from[i + 1]],
    )
    assert.ok(from.length > 0)
    assert.deepEqual(Array.from(shade.geometry.index?.array ?? []), both)
  }
  // Either of these makes three.js compile the shadow's program once more (plan 5.2).
  root.traverse((o) => {
    if (!(o instanceof Mesh) || !o.castShadow) return
    assert.ok(o.geometry.attributes.normal, `${o.name} has normals`)
    assert.notEqual((o.material as Material).side, DoubleSide, `${o.name} casts from one side`)
  })
})
