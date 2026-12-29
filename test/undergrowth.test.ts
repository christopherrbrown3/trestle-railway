import assert from 'node:assert/strict'
import test from 'node:test'
import { BackSide, type Material, Matrix4, Mesh, Texture, Vector3 } from 'three'
import { RailGraph } from '../src/rail/index.ts'
import { crest, shoulder } from '../src/view/ballast.ts'
import { Bedrock, STEEP } from '../src/view/bedrock.ts'
import { topography } from '../src/view/landscape.ts'
import type { Maps } from '../src/view/materials.ts'
import { cellsOf, Heap, type Kit } from '../src/view/scatter.ts'
import { undergrowth } from '../src/view/undergrowth.ts'
import { Ways } from '../src/view/ways.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'

const maps = Object.fromEntries(
  ['grass', 'scrub', 'rock', 'rock-n', 'oak', 'ballast', 'ballast-n', 'alps'].map((name) => [
    name,
    new Texture(),
  ]),
) as Maps
const NAMES = ['Sedge', 'Grass', 'Tuft', 'Seedhead', 'Fern', 'Bramble', 'Leaves', 'Sticks', 'Stones']
const kit: Kit = {
  models: NAMES.map((name) => ({
    name,
    size: new Vector3(1, 1, 1),
    levels: [{ start: 0, count: 3 }],
  })),
  position: new Float32Array(9),
  normal: new Int8Array(12),
  color: new Uint8Array(12),
  index: new Uint16Array(3),
}

const layout = laurelgap()
const graph = new RailGraph(layout.network)
const field = new Field(layout, graph)
const { profile } = field
const ways = new Ways(field, graph)
const rock = new Bedrock(field, ways)
const earth = topography(field, maps)
let current = field
const scatter = undergrowth(() => current, earth, rock, ways, kit, maps, {
  seconds: { value: 0 },
  lines: { value: 1000 },
})
const { style } = scatter
const duff = earth.surface.geometry.getAttribute('duff')
/** Spread the same depth of litter over the whole board. */
function litter(depth: number) {
  for (let i = 0; i < duff.count; i++) duff.setXY(i, depth, 0)
}

type Plant = {
  name: string
  x: number
  y: number
  z: number
  up: Vector3
  reach: number
  matrix: Matrix4
}
function read(heap: Heap): Plant[] {
  const { values, count } = heap
  const stride = count ? values.length / count : 0
  return Array.from({ length: count }, (_, i) => {
    const v = values.slice(i * stride, (i + 1) * stride)
    const matrix = new Matrix4().fromArray(v)
    const up = new Vector3(0, 1, 0).transformDirection(matrix)
    return { name: NAMES[v[16]], x: v[12], y: v[13], z: v[14], up, reach: v[17], matrix }
  })
}
/** What grows in some of the cells of the board, far and near. */
function grow(every: number) {
  const far = new Heap(),
    near = new Heap()
  for (const [i, [x, z]] of [...cellsOf(layout.width, layout.depth, style.cell)].entries()) {
    if (i % every) continue
    style.lay(x, z, style.cell, far)
    style.close?.lay(x, z, style.cell, near)
  }
  return { far: read(far), near: read(near) }
}
const share = (plants: Plant[], name: string) =>
  plants.filter((p) => p.name === name).length / plants.length

litter(0)
const open = grow(7)
litter(0.95)
const wooded = grow(7)

test('broomsedge and dry grass hold the open ground, ferns and leaves the forest floor', () => {
  assert.ok(open.far.length > 4000, `${open.far.length} plants`)
  assert.ok(share(open.far, 'Sedge') + share(open.far, 'Grass') > 0.8)
  assert.ok(share(open.far, 'Sedge') > 0.2)
  assert.equal(share(wooded.far, 'Sedge'), 0)
  assert.ok(share(wooded.far, 'Fern') > 3 * share(open.far, 'Fern'))
  assert.ok(share(wooded.near, 'Leaves') > 2 * share(open.near, 'Leaves'))
  // The litter hides what is under it, so the forest floor is far barer than a clearing.
  assert.ok(wooded.far.length < 0.45 * open.far.length)
  // Broomsedge stands in drifts, with thin places between.
  const cells = new Map<string, number>()
  for (const p of open.far.filter((q) => q.name === 'Sedge')) {
    const key = `${Math.floor(p.x / 16)},${Math.floor(p.z / 16)}`
    cells.set(key, (cells.get(key) ?? 0) + 1)
  }
  const counts = [...cells.values()].sort((a, b) => a - b)
  const [thin, thick] = [0.15, 0.9].map((q) => counts[Math.floor(q * counts.length)])
  assert.ok(thick > 3 * thin, `${thin} in a thin cell, ${thick} in a thick one`)
})

test('patches of sward close over a hillside and follow the lie of the land', () => {
  const sward = open.far.filter((p) => p.name === 'Sedge' || p.name === 'Grass')
  // Nearly every open spot of the cells that were laid has a patch close enough to cover it.
  const cells = new Map<string, Plant[]>()
  for (const p of sward) {
    const key = `${Math.floor(p.x / 16)},${Math.floor(p.z / 16)}`
    cells.set(key, [...(cells.get(key) ?? []), p])
  }
  let spots = 0,
    covered = 0
  for (const [key, patches] of cells) {
    // The neighbours of a laid cell catch a few patches that stand on its edge.
    if (patches.length < 40) continue
    const [i, j] = key.split(',').map(Number)
    for (let x = i * 16 + 2; x < i * 16 + 15; x += 1.9)
      for (let z = j * 16 + 2; z < j * 16 + 15; z += 1.9) {
        const y = field.at(x, z)
        if (y < 1 || field.slope(x, z) > 0.5 || ways.gap(x, y, z) < 8) continue
        if (field.at(x, z, field.lane) || field.at(x, z, field.site)) continue
        spots++
        if (patches.some((p) => Math.hypot(p.x - x, p.z - z) < 1)) covered++
      }
  }
  assert.ok(spots > 500 && covered > 0.93 * spots, `${covered} of ${spots}`)
  const root = new Vector3()
  let steep = 0,
    parted = 0
  for (const p of sward) {
    // Blades grow straight up whatever the slope.
    assert.ok(p.up.y > 0.999)
    if (field.slope(p.x, p.z) < 0.4) continue
    steep++
    // Its roots lie on the ground out to the rim of the patch, but for a few on a sharp brow.
    const worst = Math.max(
      ...[0, 1, 2, 3].map((k) => {
        root.set(Math.cos(k * 1.57) * 0.5, 0, Math.sin(k * 1.57) * 0.5).applyMatrix4(p.matrix)
        return Math.abs(root.y - field.at(root.x, root.z))
      }),
    )
    if (worst > 0.2) parted++
    assert.ok(worst < 0.6, `${worst} m at ${p.x}, ${p.z}`)
  }
  assert.ok(parted < 0.03 * steep, `${parted} of ${steep} leave the ground`)
  assert.ok(steep > 200, `${steep} patches on a slope`)
  // They stay clear of ballast and buildings by half a patch. Single tufts fill the margin.
  for (const p of sward) {
    assert.ok(ways.gap(p.x, p.y, p.z) > profile.ballastToe + 0.7)
    assert.ok(field.at(p.x, p.z, field.lane) < 0.05)
  }
  const near = open.near.filter((p) => p.name === 'Tuft')
  assert.ok(near.some((p) => ways.gap(p.x, p.y, p.z) < profile.ballastToe + 0.7))
})

test('nothing grows on the ballast, a lane, a building site, in the river or on bare rock', () => {
  /** Whether a plant roots on top of one of the ledges near it. */
  const onLedge = ({ x, y, z }: Plant) => {
    const cell = (v: number) => Math.floor(v / 16) * 16
    const near = [-4, 4].flatMap((dx) =>
      [-4, 4].flatMap((dz) => rock.blocks(cell(x + dx), cell(z + dz), 16)),
    )
    return near.some(
      (b) =>
        Math.abs(b.y + b.height - 0.03 - y) < 1e-6 &&
        Math.hypot(b.x - x, b.z - z) < b.width / 2 + b.bench,
    )
  }
  let ledges = 0
  for (const p of [...open.far, ...open.near, ...wooded.far, ...wooded.near]) {
    if (p.name === 'Stones') continue
    const ground = field.at(p.x, p.z)
    assert.ok(ways.gap(p.x, p.y, p.z) > profile.ballastToe, `${p.name} on the ballast`)
    assert.ok(ground > 0.2 || p.y > 0.5, `${p.name} in the river`)
    if (Math.abs(p.y - ground) < 0.05 && field.slope(p.x, p.z) < STEEP) {
      assert.ok(field.at(p.x, p.z, field.lane) <= 0.07)
      assert.ok(field.at(p.x, p.z, field.site) < 0.6)
      continue
    }
    // Where a face is bare, only the benches of the rock hold any soil.
    assert.ok(onLedge(p), `${p.name} hangs in the air at ${p.x}, ${p.y}, ${p.z}`)
    ledges++
  }
  assert.ok(ledges > 40, `${ledges} plants on the ledges`)
})

test('loose stones lie on the shoulder of the ballast and thin out past its foot', () => {
  const stones = open.near.filter((p) => p.name === 'Stones')
  assert.ok(stones.length > 200, `${stones.length}`)
  assert.equal(share(open.far, 'Stones'), 0, 'they are too small to matter far off')
  let shoulders = 0,
    tipped = 0
  for (const p of stones) {
    const ground = field.at(p.x, p.z)
    const spot = ways.beside(p.x, ground, p.z)
    assert.ok(spot && spot.across >= profile.ballastTop && spot.across <= profile.ballastToe + 1.3)
    const line = shoulder(profile, spot.x, spot.z, spot.side, 1)
    assert.ok(Math.abs(p.y - Math.max(ground, spot.y + crest(line, spot.across))) < 1e-6)
    if (spot.across > profile.ballastToe - 0.2) continue
    shoulders++
    // They lie on the slope, tipped away from the track unless the ground beside it is higher.
    const away = (p.x - spot.x) * p.up.x + (p.z - spot.z) * p.up.z
    assert.ok(away > -1e-6 && p.up.y > 0.6)
    if (p.up.y < 0.97) tipped++
  }
  assert.ok(shoulders > stones.length * 0.3)
  assert.ok(tipped > shoulders * 0.8, `${tipped} of ${shoulders} lie on the slope`)
})

test('the undergrowth is laid afresh when the litter, the lanes or the buildings change', () => {
  const before = style.stamp?.()
  assert.equal(style.stamp?.(), before, 'and only then')
  earth.shade(field)
  assert.notEqual(style.stamp?.(), before)
  // An edit replaces the field. The planting reads whichever one the table holds now.
  const [x, z] = [...cellsOf(layout.width, layout.depth, style.cell)].find(([a, b]) => {
    const heap = new Heap()
    style.lay(a, b, style.cell, heap)
    return heap.count > 40
  }) as number[]
  const street = structuredClone(layout)
  street.lanes = [
    {
      width: 60,
      points: [
        [x - 40, z + 8],
        [x + 56, z + 8],
      ],
    },
  ]
  current = new Field(street, graph)
  const heap = new Heap()
  style.lay(x, z, style.cell, heap)
  assert.equal(heap.count, 0, 'nothing grows in the street')
  current = field
})

test('what grows casts from a named side, so its shadow needs no program of its own', () => {
  const casting: Mesh[] = []
  scatter.traverse((o) => {
    if (o instanceof Mesh && o.castShadow) casting.push(o)
  })
  assert.ok(casting.length > 0)
  for (const { material } of casting) assert.equal((material as Material).shadowSide, BackSide)
})
