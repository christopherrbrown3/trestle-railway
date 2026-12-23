import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, type Mesh, Raycaster, Texture, Vector3 } from 'three'
import { RailGraph, type Structure } from '../src/rail/index.ts'
import { crest, shoulder } from '../src/view/ballast.ts'
import type { Maps } from '../src/view/materials.ts'
import { buildRail } from '../src/view/track.ts'
import { Ways } from '../src/view/ways.ts'
import { Field } from '../src/world/field.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Landscape } from '../src/world/types.ts'

const maps = {
  oak: new Texture(),
  ballast: new Texture(),
  'ballast-n': new Texture(),
} as Maps

/** Ground, a bridge and ground again in one straight line, or any other row of structures. */
function line(land: Landscape, structures: Structure[] = ['ground']) {
  const layout = emptyLayout()
  layout.gauge = 'standard'
  layout.land = land
  const n = structures.length
  layout.network.nodes = Array.from({ length: n + 1 }, (_, i) => ({
    id: `n${i}`,
    x: (i - n / 2) * 40,
    y: 16,
    z: 0,
  }))
  layout.network.tracks = structures.map((structure, i) => ({
    id: `t${i}`,
    a: `n${i}`,
    b: `n${i + 1}`,
    structure,
  }))
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const root = buildRail(field, graph, maps)
  const ballast = root.getObjectByName('Ballast') as Mesh
  return { layout, graph, field, ballast, position: ballast.geometry.getAttribute('position') }
}
const down = new Vector3(0, -1, 0)

test('Appalachian ballast has an uneven foot that always runs into the ground', () => {
  const { field, position, ballast } = line('appalachian')
  const { ballastTop: top, ballastToe: toe } = field.profile
  const feet: number[] = []
  for (let i = 0; i < position.count; i++) {
    const across = Math.abs(position.getZ(i)),
      y = position.getY(i) - 16
    // Beyond the last tie the bed ramps down to the ground.
    if (Math.abs(position.getX(i)) > 20.001) continue
    // Nothing stands above the tie tops, which lie at -168 mm.
    if (across < top - 0.2) assert.ok(y < -0.175 && y > -0.23, `${y} at ${across}`)
    if (across > toe + 0.2) feet.push(across)
  }
  assert.ok(Math.max(...feet) - Math.min(...feet) > 0.15, 'the foot wanders')
  // The last point of every section lies below the level ground beside the track.
  const box = new Box3().setFromObject(ballast)
  assert.ok(box.min.y < 16 - 0.65)
  // Light falls on it from above, whichever way the track was laid.
  const normal = ballast.geometry.getAttribute('normal')
  for (let i = 0; i < normal.count; i++) assert.ok(normal.getY(i) > 0.3, `${normal.getY(i)}`)
})

test('on a bridge the ballast keeps inside its tray and meets the open line without a step', () => {
  const { field, position } = line('appalachian', ['ground', 'bridge', 'ground'])
  const { ballastToe: toe } = field.profile
  for (let i = 0; i < position.count; i++)
    if (Math.abs(position.getX(i)) <= 20.001) {
      assert.ok(Math.abs(position.getZ(i)) < toe + 1e-4)
      assert.ok(position.getY(i) - 16 > -0.566)
    }
})

test('a stone laid on the shoulder lies on the ballast that is drawn there', () => {
  const { field, graph, ballast } = line('appalachian')
  const ways = new Ways(field, graph)
  const { ballastTop: top } = field.profile
  const ray = new Raycaster()
  let worst = 0
  for (let x = -17.3; x < 17; x += 0.73)
    for (const side of [-1, 1])
      for (const across of [top + 0.1, top + 0.3, top + 0.5]) {
        const spot = ways.beside(x, 15.5, side * across)
        assert.ok(spot)
        assert.ok(Math.abs(spot.across - across) < 1e-6 && Math.abs(spot.x - x) < 1e-6)
        const laid = spot.y + crest(shoulder(field.profile, spot.x, spot.z, spot.side, 1), across)
        ray.set(new Vector3(x, 20, side * across), down)
        const [hit] = ray.intersectObject(ballast)
        worst = Math.max(worst, Math.abs(hit.point.y - laid))
      }
  assert.ok(worst < 0.04, `${worst} m off`)
  // Under a bridge and beside a tunnel there is no ballast to lie on.
  const deck = line('appalachian', ['bridge', 'tunnel'])
  const other = new Ways(deck.field, deck.graph)
  assert.equal(other.beside(-20, 4, 2), undefined)
  assert.equal(other.beside(20, 15.5, 2), undefined)
})

test('coal darkens the ballast under a tipple, and every other land keeps its plain bed', () => {
  const layout = line('appalachian').layout
  layout.pieces.push({
    id: 'tipple',
    kind: 'tipple',
    x: 0,
    z: 0,
    yaw: 0,
    scale: 1,
    lift: 0,
    seed: 1,
  })
  const graph = new RailGraph(layout.network)
  const ballast = buildRail(new Field(layout, graph), graph, maps).getObjectByName('Ballast') as Mesh
  const { position, color } = ballast.geometry.attributes
  const tone = (lo: number, hi: number) => {
    let sum = 0,
      n = 0
    for (let i = 0; i < position.count; i++) {
      const x = Math.abs(position.getX(i))
      if (x < lo || x > hi) continue
      sum += color.getX(i)
      n++
    }
    return sum / n
  }
  assert.ok(tone(0, 5) < 0.7 * tone(15, 20))
  for (const land of ['alpine', 'plain', 'winter'] as const) {
    const { field, position: plain } = line(land)
    const across = new Set(
      Array.from({ length: plain.count }, (_, i) => Math.abs(plain.getZ(i)).toFixed(4)),
    )
    assert.deepEqual(
      [...across].sort(),
      [field.profile.ballastTop, field.profile.ballastToe].map((v) => v.toFixed(4)),
    )
  }
})
