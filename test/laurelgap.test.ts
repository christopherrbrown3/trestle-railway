import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { SCENERY, siteProblem } from '../src/editor/scenery.ts'
import {
  assertRenderBudget,
  BRIDGE_COST,
  PIECE_COST,
  STRUCTURE_COST,
  validateLayout,
} from '../src/library/layout.ts'
import {
  canPlaceTrain,
  type Point,
  RailGraph,
  setSwitch,
  stepTrains,
  type Train,
  trainPoses,
} from '../src/rail/index.ts'
import { planting } from '../src/view/planting.ts'
import { villageFootprints } from '../src/village/index.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import type { Layout } from '../src/world/types.ts'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const TREES = ['oak', 'maple', 'poplar', 'pine', 'birch'] as const

/** Every track a train can reach from its cursor with the points as they stand. */
function circuit(graph: RailGraph, train: Train) {
  const seen: string[] = []
  let leg = { track: train.cursor.track, dir: train.cursor.dir }
  while (!seen.includes(leg.track)) {
    seen.push(leg.track)
    const next = graph.next(leg, 1)
    if (!next) break
    leg = next
  }
  return seen
}

/** Walk every track at 1 m steps, measuring the worst grade and tightest radius on each. */
function survey(layout: Layout, graph: RailGraph, ids: readonly string[]) {
  let grade = 0,
    radius = Number.POSITIVE_INFINITY
  for (const id of ids) {
    const length = graph.length(id)
    const n = Math.ceil(length)
    let prev = graph.sample({ track: id, s: 0, dir: 1 })
    for (let k = 1; k <= n; k++) {
      const here = graph.sample({ track: id, s: (length * k) / n, dir: 1 })
      const t = here.tangent
      grade = Math.max(grade, Math.abs(t.y) / Math.hypot(t.x, t.z))
      const turn = Math.abs(
        Math.atan2(
          prev.tangent.x * t.z - prev.tangent.z * t.x,
          prev.tangent.x * t.x + prev.tangent.z * t.z,
        ),
      )
      const run = Math.hypot(here.position.x - prev.position.x, here.position.z - prev.position.z)
      if (turn > 1e-9) radius = Math.min(radius, run / turn)
      prev = here
    }
  }
  assert.ok(ids.every((id) => layout.network.tracks.some((t) => t.id === id)))
  return { grade, radius }
}

test('Laurel Gap is a standard-gauge Appalachian board, written as format 2 and kept as plain data', () => {
  const layout = laurelgap()
  assert.deepEqual(
    [layout.version, layout.land, layout.gauge, layout.width, layout.depth],
    [2, 'appalachian', 'standard', 600, 420],
  )
  assert.deepEqual(validateLayout(structuredClone(layout)), layout)
  assert.deepEqual(laurelgap(), layout)
  assert.deepEqual(JSON.parse(JSON.stringify(layout)), layout)
  assert.equal(new Set(layout.pieces.map((p) => p.id)).size, layout.pieces.length)
  assert.equal(new Set(layout.network.nodes.map((n) => n.id)).size, layout.network.nodes.length)
  layout.pieces.pop()
  layout.trains[0].throttle = 1
  assert.notDeepEqual(laurelgap(), layout)
})

test('the passenger and coal loops keep continuous bearings, gentle grades and broad curves', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const [passenger, coal] = layout.trains
  const outer = circuit(graph, passenger),
    inner = circuit(graph, coal)
  // The loops never share a track, so the two trains can never meet.
  assert.equal(outer.filter((id) => inner.includes(id)).length, 0)
  const lap = (ids: string[]) => ids.reduce((n, id) => n + graph.length(id), 0)
  assert.ok(Math.abs(lap(outer) - 1500) < 80, `passenger loop ${lap(outer)} m`)
  assert.ok(Math.abs(lap(inner) - 1200) < 60, `coal loop ${lap(inner)} m`)
  const loops = survey(layout, graph, [...outer, ...inner])
  assert.ok(loops.grade <= 0.02, `loop grade ${loops.grade}`)
  assert.ok(loops.radius >= 60 - 0.05, `loop radius ${loops.radius}`)
  const branch = layout.network.tracks
    .map((t) => t.id)
    .filter((id) => !outer.includes(id) && !inner.includes(id))
  assert.ok(branch.length >= 3)
  const spur = survey(layout, graph, branch)
  assert.ok(spur.grade <= 0.035, `branch grade ${spur.grade}`)
  assert.ok(spur.radius >= 45 - 0.05, `branch radius ${spur.radius}`)
  // Every joint carries the same position and bearing, including through the points both ways.
  for (const [node, via] of [
    ['tipple-switch', layout.network.switches['tipple-switch']],
    ['tipple-switch', 'tipple-branch'],
  ]) {
    assert.ok(setSwitch(graph, [], node, via))
    for (const track of layout.network.tracks) {
      for (const dir of [-1, 1] as const) {
        const leg = { track: track.id, dir }
        const next = graph.next(leg, 1)
        if (!next) continue
        const before = graph.sample({ ...leg, s: dir === 1 ? graph.length(track.id) : 0 })
        const after = graph.sample({ ...next, s: next.dir === 1 ? 0 : graph.length(next.track) })
        assert.ok(distance(before.position, after.position) < 1e-5, track.id)
        assert.ok(distance(before.tangent, after.tangent) < 1e-5, track.id)
      }
    }
  }
})

test('both trains open moving and lap their own loops together in either direction', {
  timeout: 120_000,
}, () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const [passenger, coal] = layout.trains
  assert.ok(layout.trains.every((t) => t.speed > 0 && t.throttle > 0 && !t.brake))
  assert.ok(layout.trains.every((t) => canPlaceTrain(graph, t, layout.trains)))
  const outer = circuit(graph, passenger),
    inner = circuit(graph, coal)
  for (const dir of [1, -1] as const) {
    const trains = structuredClone(layout.trains)
    for (const t of trains) {
      t.direction = dir
      t.speed = 0
      t.throttle = 0.5
    }
    const seen = trains.map(() => new Set<string>())
    const start = trains.map((t) => ({ ...t.cursor }))
    // Five simulated minutes take each train round its loop at least once.
    const prev = trains.map((t) => trainPoses(graph, t))
    for (let second = 0; second < 330; second++) {
      stepTrains(graph, trains, 1)
      trains.forEach((t, i) => {
        seen[i].add(t.cursor.track)
        if (second > 20) assert.ok(Math.abs(t.speed) > 1, `${t.id} stalled at ${second}s`)
        const poses = trainPoses(graph, t)
        for (const [k, pose] of poses.entries()) {
          assert.ok(distance(prev[i][k].position, pose.position) <= 11.5)
          assert.ok(Math.abs(pose.position.y - prev[i][k].position.y) < 0.25)
        }
        prev[i] = poses
      })
    }
    assert.deepEqual(new Set(outer), seen[0])
    assert.deepEqual(new Set(inner), seen[1])
    assert.ok(trains.every((t, i) => t.cursor.dir === start[i].dir))
  }
})

test('the coal train runs up the branch over the trestle to the tipple siding and back', {
  timeout: 60_000,
}, () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const coal = layout.trains[1]
  layout.trains = [coal]
  const main = layout.network.switches['tipple-switch']
  // Leaving the narrows eastward, the points lead up the hollow.
  assert.ok(setSwitch(graph, layout.trains, 'tipple-switch', 'tipple-branch'))
  coal.throttle = 0.4
  const route = new Set<string>()
  for (let second = 0; second < 150; second++) {
    stepTrains(graph, layout.trains, 1)
    route.add(coal.cursor.track)
  }
  assert.equal(coal.speed, 0, 'stopped at the buffer')
  assert.ok(route.has('hollow-trestle'))
  const nose = trainPoses(graph, coal)[0].position
  const stop = graph.network.nodes.find((n) => n.id === 'tipple-stop')
  assert.ok(stop && Math.hypot(nose.x - stop.x, nose.z - stop.z) < 15)
  // Hoppers stand under the tipple on the level siding.
  const tipple = layout.pieces.find((p) => p.kind === 'tipple')
  assert.ok(tipple)
  const under = trainPoses(graph, coal).some(
    (pose) => Math.hypot(pose.position.x - tipple.x, pose.position.z - tipple.z) < 6,
  )
  assert.ok(under, 'a hopper stands under the tipple')
  // Reverse down the branch, set the points for the loop and carry on round.
  coal.direction = -1
  for (let second = 0; second < 140; second++) stepTrains(graph, layout.trains, 1)
  assert.ok(setSwitch(graph, layout.trains, 'tipple-switch', main))
  coal.direction = 1
  for (let second = 0; second < 120; second++) {
    stepTrains(graph, layout.trains, 1)
    assert.notEqual(coal.speed === 0 && second > 10, true, `stalled at ${second}s`)
  }
  assert.ok(!['tipple-branch', 'hollow-trestle', 'tipple-siding'].includes(coal.cursor.track))
})

test('the viaduct, girders, trestle and tunnel meet the plan, with water under every river bridge', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const track = (id: string) => {
    const t = layout.network.tracks.find((t) => t.id === id)
    assert.ok(t, id)
    return t
  }
  const middle = (id: string, offset = 0) =>
    graph.sample({ track: id, s: graph.length(id) / 2 + offset, dir: 1 }).position
  // The steel trestle viaduct: 200 to 240 m, its deck about 30 m over the river.
  assert.deepEqual([track('viaduct').structure, track('viaduct').style], ['bridge', 'steel'])
  const span = graph.length('viaduct')
  assert.ok(span >= 200 && span <= 240, `viaduct ${span} m`)
  const deck = middle('viaduct')
  assert.ok(deck.y >= 27 && deck.y <= 32)
  assert.ok(field.at(deck.x, deck.z) < 0, 'water under the viaduct')
  // The passenger train opens on the viaduct.
  for (const pose of trainPoses(graph, layout.trains[0])) {
    const hit = graph.nearest(pose.position)
    assert.equal(hit?.cursor.track, 'viaduct')
  }
  // The gorge camera of the look guide (section 4) sees all of the engine and tender by then.
  const lens = new PerspectiveCamera(38, 1.6)
  lens.position.set(-37.9, 12, 180)
  lens.lookAt(-37.9, 23, 110)
  lens.updateMatrixWorld()
  for (const { front, rear } of trainPoses(graph, layout.trains[0]).slice(0, 2))
    for (const { position: p } of [front, rear]) {
      const seen = new Vector3(p.x, p.y, p.z).project(lens)
      assert.ok(Math.abs(seen.x) < 0.9 && Math.abs(seen.y) < 0.9, `at ${seen.x}`)
    }
  // The coal loop's short deck girder crosses the river 8 m or more below and upstream of the deck.
  assert.deepEqual([track('narrows').structure, track('narrows').style], ['bridge', 'steel'])
  const girder = middle('narrows')
  assert.ok(graph.length('narrows') <= 24 && deck.y - girder.y > 15)
  assert.ok(Math.abs(girder.x - deck.x) < 40 && deck.z - girder.z > 20 && deck.z - girder.z < 60)
  for (const id of ['narrows', 'falls-girder', 'mill-girder']) {
    const p = middle(id)
    assert.ok(field.at(p.x, p.z) < 0, `water under ${id}`)
  }
  // The timber trestle on the branch: 60 to 90 m long and 10 to 14 m high.
  assert.deepEqual(
    [track('hollow-trestle').structure, track('hollow-trestle').style],
    ['bridge', 'timber'],
  )
  const trestle = graph.length('hollow-trestle')
  assert.ok(trestle >= 60 && trestle <= 90, `trestle ${trestle} m`)
  let tallest = 0
  for (let s = 0; s <= trestle; s += 1) {
    const p = graph.sample({ track: 'hollow-trestle', s, dir: 1 }).position
    tallest = Math.max(tallest, p.y - Math.max(0, field.at(p.x, p.z)))
  }
  assert.ok(tallest >= 10 && tallest <= 14, `trestle ${tallest} m high`)
  // The ridge tunnel is at least 120 m long with solid cover over its middle.
  assert.equal(track('hemlock-tunnel').structure, 'tunnel')
  const bore = graph.length('hemlock-tunnel')
  assert.ok(bore >= 120)
  for (let s = -(bore / 2 - 20); s <= bore / 2 - 20; s++) {
    const p = middle('hemlock-tunnel', s)
    assert.ok(field.at(p.x, p.z) > p.y + 6.5, `tunnel cover at ${s}`)
  }
  // Sandstone cuts: the deepest stands more than 12 m above the formation.
  let deepest = 0
  for (const t of layout.network.tracks.filter((t) => t.structure === 'ground')) {
    const length = graph.length(t.id)
    for (let s = 0; s < length; s += 2) {
      const { position: p, tangent: d } = graph.sample({ track: t.id, s, dir: 1 })
      for (const k of [-12, 12])
        deepest = Math.max(deepest, field.at(p.x - d.z * k, p.z + d.x * k) - p.y)
    }
  }
  assert.ok(deepest > 12, `deepest cut ${deepest} m`)
})

test('the double track runs past the depot at 5 m centres, level, and both trains fit beside it', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const depot = layout.pieces.find((p) => p.kind === 'depot')
  assert.ok(depot && depot.x > 4 && depot.x < 114)
  // At 23 points along the 110 m from x = 4 to the far end, each line lies on one of its two
  // double-track pieces, 5 m from the other line and at the same height.
  const on = (ids: string[], x: number, z: number) =>
    ids
      .map((id) => graph.nearestOnTrack(id, { x, y: 0, z }, true))
      .reduce((a, b) => (a.distance <= b.distance ? a : b))
  let samples = 0
  for (let k = 0; k <= 22; k++) {
    const x = 4 + (k * 109.9) / 22
    const main = on(['depot-main', 'depot-main-2'], x, -150)
    const coal = on(['depot-coal', 'depot-coal-2'], x, -145)
    assert.ok(main.distance < 0.01 && coal.distance < 0.01, `double track at x = ${x}`)
    assert.ok(
      Math.abs(Math.hypot(main.position.x - coal.position.x, main.position.z - coal.position.z) - 5) <
        1e-6,
      `5 m centres at x = ${x}`,
    )
    assert.ok(Math.abs(main.position.y - coal.position.y) < 1e-6, `level at x = ${x}`)
    samples++
  }
  assert.equal(samples, 23)
  // Stand both trains abreast at the depot: they fit without touching.
  const trains = structuredClone(layout.trains)
  trains[0].cursor = { track: 'depot-main-2', s: 10, dir: 1 }
  trains[1].cursor = { track: 'depot-coal-2', s: 10, dir: 1 }
  assert.ok(trains.every((t) => canPlaceTrain(graph, t, trains)))
  stepTrains(graph, trains, 5)
})

test('the town stands on level terraces clear of the line, under the plan budget', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const count = (kind: string) => layout.pieces.filter((p) => p.kind === kind).length
  assert.ok(count('camphouse') >= 10 && count('camphouse') <= 14)
  for (const kind of ['depot', 'store', 'chapel', 'tipple', 'tank', 'mailcart'])
    assert.equal(count(kind), 1, kind)
  assert.ok(count('signal') >= 2 && count('crossbuck') >= 2 && count('coalpile') >= 3)
  // Houses, store and chapel each stand on a level pad.
  for (const p of layout.pieces.filter((p) => ['camphouse', 'store', 'chapel'].includes(p.kind))) {
    const [w, d] = SCENERY[p.kind].half
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw)
    const level = field.at(p.x, p.z)
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        const u = (w * 0.9 * i) / 4,
          v = (d * 0.9 * j) / 4
        const x = p.x + u * c + v * s,
          z = p.z - u * s + v * c
        assert.ok(Math.abs(field.at(x, z) - level) < 0.05, `${p.id} pad`)
      }
    }
  }
  // The terraces step up the town hill, across the double track from the depot and its houses. The
  // watchman lives apart from them, below the viaduct.
  const levels = [
    ...new Set(
      layout.pieces
        .filter((p) => p.kind === 'camphouse' && p.z > -140 && p.z < 60)
        .map((p) => Math.round(field.at(p.x, p.z))),
    ),
  ]
  assert.ok(levels.length >= 3)
  assert.ok(Math.max(...levels) - Math.min(...levels) > 6)
  // Buildings and details keep the clearance the editor asks for. The tipple straddles its siding.
  for (const p of layout.pieces) {
    if (SCENERY[p.kind].group === 'trees' || p.kind === 'tipple') continue
    assert.equal(siteProblem(layout, field, structuredClone(p)), undefined, p.id)
  }
  const tipple = layout.pieces.find((p) => p.kind === 'tipple')
  assert.ok(tipple)
  const siding = graph.nearest({ x: tipple.x, y: 0, z: tipple.z }, true)
  assert.ok(siding && siding.distance < 0.05 && siding.cursor.track.startsWith('tipple-siding'))
  // Plan section 3.5: at most 20 station equivalents, 12 vehicles, 5,000 weighted metres, 4,000 pieces.
  assertRenderBudget(layout)
  const stations = layout.pieces.reduce((n, p) => n + (PIECE_COST[p.kind] ?? 0), 0)
  assert.ok(stations <= 20, `${stations} station equivalents`)
  assert.ok(layout.trains.reduce((n, t) => n + t.vehicles.length, 0) <= 12)
  assert.ok(layout.pieces.length <= 4000)
  let metres = 0
  for (const t of layout.network.tracks) {
    const weight =
      t.structure === 'bridge' ? BRIDGE_COST[t.style ?? 'arch'] : STRUCTURE_COST[t.structure]
    metres += graph.length(t.id) * weight
  }
  assert.ok(metres <= 5000, `${metres} weighted metres`)
})

test('no house stands in a pit or on a perch, and no building is sunk into the ground', () => {
  const layout = laurelgap()
  const field = new Field(layout, new RailGraph(layout.network))
  const kinds = ['camphouse', 'store', 'chapel', 'depot', 'tank']
  const buildings = layout.pieces.filter((p) => kinds.includes(p.kind))
  assert.equal(buildings.length, layout.pieces.filter((p) => p.kind === 'camphouse').length + 4)
  for (const p of buildings) {
    // A ring 6 m out from the walls, every metre or so.
    const [half, d] = SCENERY[p.kind].half
    const w = p.kind === 'camphouse' ? villageFootprints.camphouse.walls / 2 : half
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw)
    const pad = field.at(p.x, p.z)
    let rise = 0,
      fall = 0,
      n = 0
    for (let t = -1; t <= 1; t += 1 / 16) {
      for (const [u, v] of [
        [(w + 6) * t, d + 6],
        [(w + 6) * t, -d - 6],
        [w + 6, (d + 6) * t],
        [-w - 6, (d + 6) * t],
      ]) {
        const y = field.at(p.x + u * c + v * s, p.z - u * s + v * c) - pad
        rise = Math.max(rise, y)
        fall = Math.max(fall, -y)
        n++
      }
    }
    assert.equal(n, 132)
    // Houses stand on their terrace or the yard bench with the ground near them within a step of
    // the terraces. Nothing stands at the foot of a wall: the chapel and the store may stand at the
    // top of a bank, but no ground rises more than 5 m over any pad. The tipple, which straddles
    // its siding in a cut, is left out.
    if (p.kind === 'camphouse')
      assert.ok(rise < 4 && fall < 4, `${p.id} ${rise} m up, ${fall} m down`)
    assert.ok(rise < 5, `${p.kind} ${p.id} sunk ${rise} m`)
  }
})

test('a cart can climb every street and lane, and the street crosses the line on the level', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  assert.ok(layout.lanes)
  const main = layout.lanes.find(({ width }) => width === 4)
  assert.ok(main)
  /** Where the street runs at a given z: it only ever climbs south. */
  const street = (z: number) => {
    const i = main.points.findIndex((p) => p[1] >= z)
    if (i < 1) return Number.NaN
    const [a, b] = [main.points[i - 1], main.points[i]]
    return a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1])
  }
  let crossed = 0
  for (const { width, points } of layout.lanes) {
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1],
        [bx, bz] = points[i]
      const long = Math.hypot(bx - ax, bz - az)
      const dx = (bx - ax) / long,
        dz = (bz - az) / long
      for (let s = 0; s + 4 <= long; s += 1) {
        const x = ax + dx * s,
          z = az + dz * s
        const y = field.at(x, z)
        const grade = Math.abs(field.at(x + dx * 4, z + dz * 4) - y) / 4
        // Footpaths may be steeper. Nothing on wheels goes there.
        const limit = width < 2 ? 0.4 : 0.17
        assert.ok(grade < limit, `${(grade * 100).toFixed(0)} % at ${x}, ${z}`)
        const side = width / 2 - 0.2
        const tilt = field.at(x + dz * side, z - dx * side) - field.at(x - dz * side, z + dx * side)
        // A lane leans with the street where it crosses it.
        const joins = width === 3 && Math.abs(x - street(z)) < 5
        if (width >= 2 && !joins) assert.ok(Math.abs(tilt) < 0.35, `leans ${tilt} m at ${x}, ${z}`)
        if (width === 4 && field.at(x, z, field.rail) < 2) {
          crossed++
          assert.ok(Math.abs(y - 19.2) < 0.15, `crosses the line at ${y}`)
        }
      }
    }
  }
  assert.ok(crossed > 2, 'the street crosses the double track')
})

test('low cover runs out from the woods in drifts, below the knee and never beside the line', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const cover = layout.pieces.filter((p) => p.id.startsWith('cover-'))
  assert.ok(cover.length > 250 && cover.length < 420, `${cover.length} low shrubs`)
  const plants = planting(field, cover)
  for (const { x, z, height } of plants.filter((p) => p.placed)) {
    assert.ok(height < 1, `${height} m tall at ${x}, ${z}`)
    assert.ok(field.at(x, z, field.rail) > 5, `beside the track at ${x}, ${z}`)
    // The ridge behind the falls bridge is left to the grass.
    assert.ok(Math.hypot(x + 258, z - 62) > 50, `on the open ridge at ${x}, ${z}`)
  }
  const woods = layout.pieces.filter((p) => (TREES as readonly string[]).includes(p.kind))
  const reach = (p: { x: number; z: number }) =>
    Math.min(...woods.map((t) => Math.hypot(t.x - p.x, t.z - p.z)))
  const close = cover.filter((p) => reach(p) < 12).length
  assert.ok(close > cover.length * 0.6, `${close} of ${cover.length} by the edge of the woods`)
})

test('some 1,150 trees cover the slopes in ecological drifts, clear of the line and the water', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const trees = layout.pieces.filter((p) => (TREES as readonly string[]).includes(p.kind))
  assert.ok(trees.length >= 1000 && trees.length <= 1300, `${trees.length} trees`)
  // The section 4.1 mix: 30 % maple, 25 % oak, 20 % poplar, 15 % evergreen, 10 % green holdouts.
  const share = (kind: string) => trees.filter((p) => p.kind === kind).length / trees.length
  for (const [kind, target] of [
    ['maple', 0.3],
    ['oak', 0.25],
    ['poplar', 0.2],
    ['pine', 0.15],
    ['birch', 0.1],
  ] as const)
    assert.ok(Math.abs(share(kind) - target) < 0.03, `${kind} ${share(kind)}`)
  assert.ok(layout.pieces.filter((p) => p.kind === 'laurel').length > 300)
  assert.ok(layout.pieces.filter((p) => p.kind === 'outcrop').length > 40)
  // The steep hills climb in cliffs with benches between them, and the benches carry trees.
  const ledge = layout.pieces.filter((p) => p.id.startsWith('bench-') && p.kind !== 'laurel')
  assert.ok(ledge.length > 45, `${ledge.length} trees on the benches`)
  for (const p of ledge) assert.ok(field.slope(p.x, p.z) < 1.05, `${p.id} stands on a cliff`)
  let sheer = 0
  for (let x = 170; x < 298; x += 2)
    for (let z = -208; z < 20; z += 2) if (field.slope(x, z) > 1.7) sheer++
  assert.ok(sheer > 400, `${sheer} cells of cliff on the eastern hill`)
  // Drifts: a tree's nearest neighbours share its species far more often than chance would give.
  let same = 0
  for (const a of trees) {
    let best: (typeof trees)[number] | undefined
    let gap = Number.POSITIVE_INFINITY
    for (const b of trees) {
      const d = (a.x - b.x) ** 2 + (a.z - b.z) ** 2
      if (b !== a && d < gap) {
        gap = d
        best = b
      }
    }
    if (best?.kind === a.kind) same++
  }
  const chance = TREES.reduce((n, k) => n + share(k) ** 2, 0)
  assert.ok(same / trees.length > chance + 0.15, `${same / trees.length} against ${chance}`)
  // Red maples crowd the water; oaks hold the high ground.
  const wet = (p: (typeof trees)[number]) => field.at(p.x, p.z) < 12
  const maples = trees.filter((p) => p.kind === 'maple'),
    oaks = trees.filter((p) => p.kind === 'oak')
  assert.ok(maples.filter(wet).length / maples.length > oaks.filter(wet).length / oaks.length)
  for (const p of layout.pieces) {
    assert.ok(Math.abs(p.x) < 300 && Math.abs(p.z) < 210, p.id)
    assert.ok(field.at(p.x, p.z) > 0, `${p.id} stands in water`)
    if (SCENERY[p.kind].group === 'trees') assert.ok(field.at(p.x, p.z, field.rail) > 4.5, p.id)
  }
})

test('the bank across from the chapel climbs in cliffs and shelves, with laurel on the shelves', () => {
  const layout = laurelgap()
  const field = new Field(layout, new RailGraph(layout.network))
  // Up the middle of the bank, how much of the climb is cliff and how much of the way is shelf.
  for (const x of [150, 160, 170, 180]) {
    let cliff = 0,
      shelf = 0,
      n = 0
    for (let dx = -4; dx <= 4; dx++)
      for (let z = -179; z < -157; z++) {
        const slope = field.slope(x + dx, z)
        if (slope > 1.6) cliff++
        if (slope < 0.8) shelf++
        n++
      }
    assert.ok(cliff > 0.12 * n, `${cliff} of ${n} steep at ${x}`)
    assert.ok(shelf > 0.2 * n, `${shelf} of ${n} level at ${x}`)
  }
  const crags = layout.pieces.filter((p) => p.id.startsWith('crag-'))
  assert.ok(crags.filter((p) => p.kind === 'laurel').length > 60)
  assert.ok(crags.filter((p) => p.kind === 'outcrop').length > 6)
  // A tree on the bank would stand between the train and a Follow camera turned to that side.
  assert.ok(crags.every((p) => p.kind === 'laurel' || p.kind === 'outcrop'))
  for (const p of crags) assert.ok(field.at(p.x, p.z, field.rail) > field.profile.clear + 2, p.id)
})
