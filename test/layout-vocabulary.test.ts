import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { SCENERY } from '../src/editor/scenery.ts'
import { encodeLayout, FORMAT_1, LayoutError, PIECE_COST, parseLayout } from '../src/library/index.ts'
import { offered, preview } from '../src/preview.ts'
import { BRIDGE_STYLES, GAUGES, STOCK, type Vehicle } from '../src/rail/types.ts'
import { boardSummary } from '../src/ui/collection-model.ts'
import { KINDS, LOCOMOTIVES, ROSTER } from '../src/ui/consist-model.ts'
import { villageFootprints } from '../src/village/index.ts'
import { elevation } from '../src/world/elevation.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import { LANDS, type Landscape, type Layout, objects } from '../src/world/types.ts'

// The expansion registers every new id at once, hidden from production builds until it opens.
// Dev builds, `vite --mode e2e` builds and these tests see everything.

const VEHICLES = Object.keys(STOCK) as Vehicle[]
const LAND_IDS = Object.keys(LANDS) as Landscape[]
const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/** The keys of one object literal in a source file, for registries in modules Node cannot load. */
function rows(path: string, opening: string) {
  const text = source(path)
  const start = text.indexOf(opening)
  assert.ok(start >= 0, `${opening} in ${path}`)
  const body = text.slice(start + opening.length, text.indexOf('\n}', start))
  return [...body.matchAll(/^ {2}([a-z]+):/gm)].map((m) => m[1])
}

function refused(layout: Layout, pattern: RegExp) {
  assert.throws(
    () => parseLayout(JSON.stringify(layout), false),
    (error: unknown) => {
      assert.ok(error instanceof LayoutError, `Expected LayoutError, got ${error}`)
      assert.match(error.message, pattern)
      return true
    },
  )
}

test('Node tests see every id, and production builds offer exactly what 1.1.2 offered', () => {
  assert.equal(preview, true)
  assert.deepEqual(KINDS, VEHICLES)
  assert.deepEqual(
    offered(VEHICLES, (v) => STOCK[v].ready, false),
    FORMAT_1.vehicles,
  )
  assert.deepEqual(
    offered([...objects], (k) => SCENERY[k].ready, false),
    FORMAT_1.kinds,
  )
  assert.deepEqual(
    offered(LAND_IDS, (l) => LANDS[l].ready, false),
    FORMAT_1.lands,
  )
  assert.deepEqual(
    offered(Object.keys(GAUGES), (g) => GAUGES[g as keyof typeof GAUGES].ready, false),
    ['metre'],
  )
  assert.deepEqual(
    offered(Object.keys(BRIDGE_STYLES), (s) => BRIDGE_STYLES[s as 'arch'].ready, false),
    ['arch'],
  )
  // Production leads are the two Swiss locomotives, as in 1.1.2.
  assert.deepEqual(
    offered(LOCOMOTIVES, (v) => STOCK[v].ready, false),
    ['electric', 'diesel'],
  )
})

test('a production build refuses a layout that uses anything not ready, naming it', () => {
  const yard = (): Layout => {
    const layout = emptyLayout('Yard')
    layout.network = {
      nodes: [
        { id: 'w', x: -150, y: 5.51, z: 0 },
        { id: 'e', x: 150, y: 5.51, z: 0 },
      ],
      tracks: [{ id: 'main', a: 'w', b: 'e', structure: 'ground' }],
      switches: {},
    }
    layout.trains = [
      {
        id: 'local',
        name: 'Local',
        vehicles: ['northern', 'northerntender'],
        color: '#6f2a20',
        cursor: { track: 'main', s: 120, dir: 1 },
        speed: 0,
        throttle: 0,
        direction: 1,
        brake: true,
        lights: true,
      },
    ]
    return { ...layout, version: 2 }
  }
  const text = encodeLayout(yard())
  assert.equal(parseLayout(text).trains[0].vehicles[0], 'northern', 'dev builds open it')
  refused(
    yard(),
    /^layout\.trains\[0\]\.vehicles\[0\] "northern" is not available in this version of Trestle\.$/,
  )
  const swiss = (change: (layout: Layout) => void) => {
    const layout = yard()
    layout.trains[0].vehicles = ['electric', 'coach']
    change(layout)
    return layout
  }
  // A format 2 file that uses nothing new opens in production.
  assert.equal(parseLayout(JSON.stringify(swiss(() => {})), false).version, 2)
  refused(
    swiss((l) => (l.trains[0].vehicles = ['electric', 'daycoach'])),
    /^layout\.trains\[0\]\.vehicles\[1\] "daycoach" is not available in this version of Trestle\.$/,
  )
  refused(
    swiss((l) => Object.assign(l, { land: 'appalachian' })),
    /^layout\.land "appalachian" is not available in this version of Trestle\.$/,
  )
  refused(
    swiss((l) => Object.assign(l, { gauge: 'standard' })),
    /^layout\.gauge "standard" is not available in this version of Trestle\.$/,
  )
  refused(
    swiss((l) => Object.assign(l.network.tracks[0], { structure: 'bridge', style: 'steel' })),
    /^layout\.network\.tracks\[0\]\.style "steel" is not available in this version of Trestle\.$/,
  )
  refused(
    swiss((l) =>
      l.pieces.push({ id: 'p', kind: 'tipple', x: 0, z: 40, yaw: 0, scale: 1, lift: 0, seed: 1 }),
    ),
    /^layout\.pieces\[0\]\.kind "tipple" is not available in this version of Trestle\.$/,
  )
  // What is ready stays open: the metre gauge and an explicit arch.
  const ready = swiss((l) => {
    l.gauge = 'metre'
    Object.assign(l.network.tracks[0], { structure: 'bridge', style: 'arch' })
  })
  assert.equal(parseLayout(JSON.stringify(ready), false).gauge, 'metre')
  // Choices listed in production messages leave out what is not ready.
  refused(
    swiss((l) => (l.trains[0].vehicles = ['coach', 'electric'])),
    /must be a locomotive \(electric or diesel\), not "coach"/,
  )
})

test('every id 1.1.2 knows is ready and every new id waits for its expansion', () => {
  for (const v of VEHICLES) assert.equal(STOCK[v].ready, FORMAT_1.vehicles.includes(v), v)
  for (const k of objects) assert.equal(SCENERY[k].ready, FORMAT_1.kinds.includes(k), k)
  for (const l of LAND_IDS) assert.equal(LANDS[l].ready, FORMAT_1.lands.includes(l), l)
  assert.equal(GAUGES.metre.ready, true)
  assert.equal(GAUGES.standard.ready, false)
  assert.equal(BRIDGE_STYLES.arch.ready, true)
  assert.equal(BRIDGE_STYLES.steel.ready || BRIDGE_STYLES.timber.ready, false)
  // The frozen format 1 vocabulary cannot change at run time.
  assert.ok(Object.isFrozen(FORMAT_1))
  for (const list of Object.values(FORMAT_1)) assert.ok(Object.isFrozen(list))
})

test('every id is lower case letters, and new kinds follow the 1.1.2 kinds in plate order', () => {
  const ids = [
    ...VEHICLES,
    ...objects,
    ...LAND_IDS,
    ...Object.keys(GAUGES),
    ...Object.keys(BRIDGE_STYLES),
    ...Object.values(SCENERY).map((info) => info.theme),
  ]
  for (const id of ids) assert.match(id, /^[a-z]+$/)
  assert.deepEqual(objects.slice(0, FORMAT_1.kinds.length), FORMAT_1.kinds)
  assert.equal(objects.length, FORMAT_1.kinds.length + 15)
  assert.equal(VEHICLES.length, FORMAT_1.vehicles.length + 7)
})

test('every registry has a row for every kind and every vehicle', () => {
  const marks = rows('src/ui/editor.ts', 'const MARKS: Record<Kind, IconNode> = {')
  const plural = rows('src/ui/editor.ts', 'const PLURAL: Record<Vehicle, string> = {')
  assert.deepEqual([...marks].sort(), [...objects].sort())
  assert.deepEqual([...plural].sort(), [...VEHICLES].sort())
  for (const kind of objects) {
    const info = SCENERY[kind]
    assert.ok(info.label && info.height > 0 && info.clear > 0, kind)
    assert.equal(typeof info.ready, 'boolean', kind)
    assert.ok(['alpine', 'appalachian', 'shared'].includes(info.theme), kind)
    // Village kinds take their size from the generator's footprint.
    if (Object.hasOwn(villageFootprints, kind)) {
      const { width, depth, height } = villageFootprints[kind as keyof typeof villageFootprints]
      assert.deepEqual([info.half, info.height], [[width / 2, depth / 2], height], kind)
    }
  }
  // Every Appalachian building and detail stands in as a box, except the instanced coal pile.
  for (const kind of objects.filter((k) => !FORMAT_1.kinds.includes(k))) {
    const built = SCENERY[kind].group !== 'trees' && kind !== 'coalpile'
    assert.equal(Object.hasOwn(villageFootprints, kind), built, kind)
    assert.equal(SCENERY[kind].theme, 'appalachian', kind)
    if (built) assert.ok((PIECE_COST[kind] ?? 0) > 0, `${kind} counts toward the budget`)
  }
  for (const v of VEHICLES) {
    const row = STOCK[v]
    assert.ok(ROSTER[v].noun && ROSTER[v].number && /^#[0-9a-f]{6}$/.test(ROSTER[v].livery), v)
    assert.ok(['metre', 'standard'].includes(row.gauge), v)
    assert.ok(['locomotive', 'tender', 'car'].includes(row.role), v)
    if (row.tender) assert.equal(STOCK[row.tender].role, 'tender', v)
    if (row.model) assert.ok(Object.hasOwn(STOCK, row.model), v)
    if (row.role === 'locomotive') assert.ok(row.voice, `${v} has a voice`)
  }
  for (const v of VEHICLES.filter((v) => STOCK[v].role === 'tender'))
    assert.equal(VEHICLES.filter((e) => STOCK[e].tender === v).length, 1, `${v} has one engine`)
})

test('Laurel Gap is a standard-gauge board on Appalachian land, written as format 2', () => {
  const layout = laurelgap()
  assert.equal(layout.version, 2)
  assert.deepEqual(
    [layout.land, layout.gauge, layout.width, layout.depth],
    ['appalachian', 'standard', 600, 420],
  )
  assert.ok(encodeLayout(layout).startsWith('{"version":2,'))
  assert.deepEqual(parseLayout(encodeLayout(layout)), layout)
  // Appalachian land is Laurel Gap's valley: the river below the water table, ridges above it.
  assert.ok(elevation(-38, 110, 'appalachian') < 0 && elevation(-290, -150, 'appalachian') > 40)
  assert.equal(
    boardSummary(layout),
    `Appalachian board 600 × 420 m · ${layout.network.tracks.length} tracks · 2 trains`,
  )
  // Production builds refuse it until L2 opens it, at the first piece of the expansion they meet.
  refused(
    layout,
    /^layout\.network\.tracks\[\d+\]\.style "steel" is not available in this version of Trestle\.$/,
  )
  refused(
    { ...layout, network: { nodes: [], tracks: [], switches: {} }, trains: [], pieces: [] },
    /^layout\.land "appalachian" is not available in this version of Trestle\.$/,
  )
  // The built-in Swiss layouts keep their format 1 literal.
  assert.equal(lichtensee().version, 1)
})
