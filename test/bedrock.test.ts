import assert from 'node:assert/strict'
import test from 'node:test'
import { SCENERY } from '../src/editor/scenery.ts'
import { RailGraph } from '../src/rail/index.ts'
import { Bedrock, type Block, band, STEEP } from '../src/view/bedrock.ts'
import { strata } from '../src/view/landscape.ts'
import { cellsOf } from '../src/view/scatter.ts'
import { Ways } from '../src/view/ways.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'

const layout = laurelgap()
const graph = new RailGraph(layout.network)
const field = new Field(layout, graph)
const { profile } = field
const ways = new Ways(field, graph)
const rock = new Bedrock(field, ways)
const cells = [...cellsOf(layout.width, layout.depth, 16)]
const blocks = cells.flatMap(([x, z]) => rock.blocks(x, z, 16))
const fallen = cells.flatMap(([x, z]) => rock.fallen(x, z, 16))

/** Points across the front of a block and back into the hill. */
function footprint({ x, z, yaw, width, depth }: Block, reach = depth) {
  const points: { x: number; z: number; back: number }[] = []
  for (const along of [-0.5, 0, 0.5])
    for (const back of [0, reach / 2, reach])
      points.push({
        x: x + Math.cos(yaw) * along * width - Math.sin(yaw) * back,
        z: z - Math.sin(yaw) * along * width - Math.cos(yaw) * back,
        back,
      })
  return points
}

const built = layout.pieces.filter(
  (p) => SCENERY[p.kind].group !== 'trees' && field.at(p.x, p.z, field.site) > 0,
)
/** Metres to the nearest building. */
function walls(x: number, z: number) {
  let near = Infinity
  for (const p of built) {
    const dx = x - p.x,
      dz = z - p.z
    if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw),
      [w, d] = SCENERY[p.kind].half
    const across = Math.max(0, Math.abs(c * dx - s * dz) - w * p.scale),
      out = Math.max(0, Math.abs(s * dx + c * dz) - d * p.scale)
    near = Math.min(near, Math.hypot(across, out))
  }
  return near
}

test('every ledge lies on the bed the ground is painted with', () => {
  assert.ok(blocks.length > 4500, `${blocks.length} ledges`)
  const beds = strata(layout.seed)
  let seated = 0
  for (const b of blocks) {
    const match = beds.filter((k, i) =>
      [k.top, beds[i + 1]?.top, beds[i + 2]?.top].some(
        (top) => Math.abs(top - k.bottom - b.height) < 0.05,
      ),
    )
    assert.ok(match.length, `one to three beds ${b.height} m thick`)
    // Its foot, where it comes out of the hill, is at the bottom of a bed.
    const push = 0.6
    const level = band(b.x - Math.sin(b.yaw) * push, b.y + 0.02, b.z - Math.cos(b.yaw) * push)
    if (match.some((k) => Math.abs(k.bottom - level) < 0.22)) seated++
  }
  assert.ok(seated / blocks.length > 0.85, `${seated} of ${blocks.length} seated`)
})

test('a face is made of long and short blocks and stands back in benches, not steps', () => {
  const open = blocks.filter((b) => b.bench > 0.9).length / blocks.length
  assert.ok(open > 0.1 && open < 0.5, `${open} of the ledges carry a bench`)
  const shut = blocks.filter((b) => b.bench < 0.35).length / blocks.length
  assert.ok(shut > 0.3, `${shut} stand flush under the next`)
  const widths = blocks.map((b) => b.width).sort((a, b) => a - b)
  assert.ok(widths[Math.floor(widths.length * 0.9)] > 1.5 * widths[Math.floor(widths.length * 0.1)])
})

test('the long north and east cuts mix bare faces with thin fractured beds', () => {
  const north = blocks.filter((b) => b.z < -130 && b.x > -160 && b.x < -45)
  const east = blocks.filter((b) => b.x > 228 && b.z < 0 && b.z > -110)
  for (const cut of [north, east]) {
    assert.ok(cut.filter((b) => b.width > 4.5).length > cut.length * 0.1, 'broad faces')
    assert.ok(cut.filter((b) => b.height < 0.6).length > cut.length * 0.1, 'thin beds')
    assert.ok(cut.filter((b) => b.height > 1.7).length > cut.length * 0.06, 'joined faces')
  }
  // The camera's Crags index searches eight metres, including 1.2 m of elbow room.
  for (const b of blocks) assert.ok(Math.hypot(b.width / 2, b.depth) + 1.2 < 8)
})

test('no rock reaches into the way of a train, a street, a building site or a tunnel', () => {
  let beside = 0
  for (const b of blocks) {
    const top = b.y + b.height
    for (const p of footprint(b, 0)) {
      const rail = ways.gap(p.x, b.y, p.z, top)
      if (rail < 1000) beside++
      assert.ok(rail > profile.clear + 0.4, `${rail} m from the rail at ${p.x}, ${p.z}`)
    }
    // Its face stands clear of every building. The rest of it lies back in the hill.
    for (const p of footprint(b, 0))
      assert.ok(walls(p.x, p.z) > 0.6, `${walls(p.x, p.z)} m from a wall at ${p.x}, ${p.z}`)
    for (const p of footprint(b, 0))
      assert.ok(field.at(p.x, p.z, field.lane) < 0.3, `on a street at ${p.x}, ${p.z}`)
    for (const p of footprint(b)) {
      const bore = ways.gap(p.x, b.y, p.z, top, true)
      assert.ok(bore > profile.clear + 0.6, `${bore} m from the bore at ${p.x}, ${p.z}`)
    }
  }
  assert.ok(beside > 300, 'the cuts are faced with rock right beside the track')
  // Nor does a ledge stick through the masonry a steel bridge ends on. It may stand in front of it.
  const steel = layout.network.tracks.find((t) => t.id === 'viaduct')
  assert.ok(steel?.style === 'steel')
  const length = graph.length('viaduct')
  for (const s of [2.45, length - 2.45]) {
    const { x, y, z } = graph.sample({ track: 'viaduct', s, dir: 1 }).position
    assert.ok(ways.built(x, y - 3, z) < 0.5, 'the ways know the abutment')
    for (const b of blocks)
      for (const p of footprint(b))
        assert.ok(ways.built(p.x, b.y, p.z) > 0.1, `a ledge in the abutment at ${p.x}`)
  }
})

test('the hill over a tunnel and the gorge under the viaduct keep their rock', () => {
  const crossing = (kind: string) => {
    const track = layout.network.tracks.find((t) => t.structure === kind)
    assert.ok(track)
    return graph.sample({ track: track.id, s: graph.length(track.id) / 2, dir: 1 }).position
  }
  // Field.rail counts both as beside the track. The ways know the rail is far above or below.
  const under = crossing('bridge'),
    over = crossing('tunnel')
  assert.ok(field.at(under.x, under.z, field.rail) < 1)
  assert.equal(ways.gap(under.x, field.at(under.x, under.z), under.z), 1000)
  assert.equal(ways.gap(over.x, field.at(over.x, over.z), over.z), 1000)
  assert.ok(ways.gap(over.x, over.y, over.z) < 1)
  assert.ok(blocks.some((b) => field.at(b.x, b.z, field.rail) < profile.clear))
})

test('stone falls to the foot of a face and stays off the track, lanes and sites', () => {
  assert.ok(fallen.length > 800, `${fallen.length}`)
  for (const f of fallen) {
    assert.ok(field.slope(f.x, f.z) < STEEP)
    const rail = ways.gap(f.x, f.y, f.z)
    assert.ok(rail > profile.ballastToe + 0.3)
    if (f.dice > 0.66) assert.ok(rail > profile.clear + 0.6, 'a block clears the train')
    assert.ok(field.at(f.x, f.z, field.lane) <= 0.05 && field.at(f.x, f.z, field.site) <= 0.05)
  }
})

test('a cell holds the same rock whatever was looked at before it', () => {
  const [x, z] = cells.find(([a, b]) => rock.blocks(a, b, 16).length > 20) as number[]
  const fresh = new Bedrock(field, ways)
  assert.deepEqual(fresh.blocks(x, z, 16), rock.blocks(x, z, 16))
  assert.deepEqual(fresh.fallen(x, z, 16), rock.fallen(x, z, 16))
})

test('no ledge juts out over thin air', () => {
  /** Whether the ground or a lower block comes up to within a step of the height. */
  const held = (b: Block, x: number, z: number) =>
    field.at(x, z) >= b.y - 0.35 ||
    blocks.some((o) => {
      if (o.y >= b.y - 0.1 || o.y + o.height < b.y - 0.35) return false
      const dx = x - o.x,
        dz = z - o.z,
        c = Math.cos(o.yaw),
        s = Math.sin(o.yaw)
      const back = -(dx * s + dz * c)
      return Math.abs(dx * c - dz * s) <= o.width / 2 + 0.05 && back >= -0.1 && back <= o.depth
    })
  const hanging = blocks.filter((b) => {
    const under = [-0.35, 0, 0.35].filter((along) =>
      held(
        b,
        b.x + Math.cos(b.yaw) * along * b.width - Math.sin(b.yaw) * 0.25,
        b.z - Math.sin(b.yaw) * along * b.width - Math.cos(b.yaw) * 0.25,
      ),
    )
    return under.length < 2
  })
  assert.equal(hanging.length, 0, `${hanging.length} of ${blocks.length} hang`)
})
