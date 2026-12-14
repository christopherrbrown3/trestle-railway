import assert from 'node:assert/strict'
import test from 'node:test'
import { RailGraph } from '../src/rail/graph.ts'
import type { Network, Point, Track } from '../src/rail/types.ts'

const point = (x: number, z = 0, y = 0) => ({ x, y, z })
const node = (id: string, x: number, z = 0, y = 0) => ({ id, ...point(x, z, y) })
const track = (id: string, a: string, b: string): Track => ({ id, a, b, structure: 'ground' })
const along = (s: number, track = 'ab') => ({ track, s, dir: 1 as const })
const close = (a: number, b: number, epsilon = 1e-7) =>
  assert.ok(Math.abs(a - b) < epsilon, `Expected ${a} ≈ ${b}`)
function same(a: Point, b: Point) {
  close(a.x, b.x)
  close(a.y, b.y)
  close(a.z, b.z)
}

function span(a: Point, b: Point, controls: Partial<Track> = {}): Network {
  return {
    nodes: [
      { ...a, id: 'a' },
      { ...b, id: 'b' },
    ],
    tracks: [{ ...track('ab', 'a', 'b'), ...controls }],
    switches: {},
  }
}

test('graded line uses 3D length with live direction and plan-view snapping', () => {
  const graph = new RailGraph(span(point(0), point(80, 0, 60)))
  close(graph.length('ab'), 100)
  const p = graph.sample({ ...along(40), dir: -1 })
  same(p.position, point(32, 0, 24))
  same(p.tangent, point(-0.8, 0, -0.6))
  const target = point(40, 3, 0)
  const hit = graph.nearest(target, true)
  assert.ok(hit)
  same(hit.position, point(40, 0, 30))
  close(hit.distance, 3)
  close(graph.nearestOnTrack('ab', target).cursor.s, 32)
  assert.deepEqual(graph.offset(along(15), -40), along(0))
  assert.deepEqual(graph.offset(along(98), 5), along(100))
  assert.equal(new RailGraph({ nodes: [], tracks: [], switches: {} }).nearest(target), undefined)
})

test('a cubic parabola agrees with the closed-form arc length and tangent', () => {
  // P(t) = (300t, 150t², 0).
  const graph = new RailGraph(
    span(point(0), point(300, 0, 150), { c1: point(100), c2: point(200, 0, 50) }),
  )
  const length = (t: number) => 150 * (t * Math.hypot(1, t) + Math.asinh(t))
  close(graph.length('ab'), length(1))
  for (let i = 0; i <= 100; i++) {
    const t = i / 100
    const p = graph.sample(along(length(t)))
    same(p.position, point(300 * t, 0, 150 * t * t))
    const h = Math.hypot(1, t)
    same(p.tangent, point(1 / h, 0, t / h))
    const hit = graph.nearestOnTrack('ab', { ...p.position, z: -2 })
    close(hit.cursor.s, length(t))
    close(hit.distance, 2)
  }
})

test('coincident handles keep a valid end tangent and nearly stationary points invert', () => {
  const graph = new RailGraph(span(point(0), point(100), { c1: point(0), c2: point(0) }))
  for (const s of [0, 0.000001, 0.005, 1, 27, 99, 100]) {
    same(graph.sample(along(s)).position, point(s))
    same(graph.sample(along(s)).tangent, point(1))
  }
})

test('global nearest on an overhanging same-node cubic and precise circuit skipping', () => {
  const graph = new RailGraph({
    nodes: [node('x', 0)],
    tracks: [{ ...track('ab', 'x', 'x'), c1: point(120, 120), c2: point(-120, 120) }],
    switches: {},
  })
  const length = graph.length('ab')
  for (const fraction of [0.01, 0.25, 0.5, 0.8, 0.99]) {
    const s = length * fraction
    const { position } = graph.sample(along(s))
    const hit = graph.nearestOnTrack('ab', position)
    close(hit.cursor.s, s)
    close(hit.distance, 0)
  }
  close(graph.offset(along(50), length * 1000000 + 2).s, 52, 1e-5)
  close(graph.offset(along(50), -length * 1000000 - 2).s, 48, 1e-5)
})

test('arrival from either branch runs onto the stem, independent of edge order and orientation', () => {
  const network: Network = {
    nodes: [node('a', -40), node('b', 0), node('c', 45, 10), node('d', 50)],
    tracks: [track('siding', 'c', 'b'), track('ab', 'b', 'a'), track('main', 'b', 'd')],
    switches: {},
  }
  const g = new RailGraph(network)
  assert.deepEqual(g.branches('b'), ['main', 'siding'])
  assert.equal(g.selected('b'), 'main')
  assert.deepEqual(g.offset(along(5), -5), along(0))
  assert.deepEqual(g.offset(along(5), -8), { track: 'main', s: 3, dir: -1 })
  network.switches.b = 'siding'
  const switched = g.offset(along(0), -8)
  assert.equal(switched.dir, 1)
  assert.equal(switched.track, 'siding')
  close(switched.s, g.length('siding') - 8)
  assert.deepEqual(g.offset(switched, 15), along(7))
  assert.deepEqual(g.offset(along(1, 'main'), -5), { ...along(4), dir: -1 })
})

test('two through routes at a diamond, no connection to the viaduct above', () => {
  const g = new RailGraph({
    nodes: [
      node('a', -30),
      node('b', 0),
      node('c', 30),
      node('d', 0, -30),
      node('e', 0, 30),
      node('f', 0, -30, 12),
      node('h', 0, 30, 12),
    ],
    tracks: [
      track('ab', 'a', 'b'),
      track('db', 'd', 'b'),
      track('be', 'b', 'e'),
      track('cb', 'c', 'b'),
      { ...track('fh', 'f', 'h'), structure: 'bridge' },
    ],
    switches: {},
  })
  assert.deepEqual(g.branches('b'), [])
  assert.deepEqual(g.offset(along(25), 10), { track: 'cb', s: 25, dir: -1 })
  assert.deepEqual(g.offset(along(29, 'db'), 4), along(3, 'be'))
  assert.deepEqual(g.offset(along(25, 'fh'), 10), along(35, 'fh'))
  assert.equal(g.nearest(point(0, 0, 11))?.cursor.track, 'fh')
  assert.equal(g.nearestOnTrack('ab', point(0, 0, 11)).cursor.s, 30)
})

test('invalid graphs, partial controls, non-finite inputs and unknown cursors fail fast', () => {
  const ok = span(point(0), point(1))
  for (const network of [
    span(point(0), point(0)),
    span(point(0), point(1), { c2: point(1) }),
    span(point(0), point(1), { c1: point(1), c2: point(NaN) }),
    span(point(0), point(Infinity)),
    { ...ok, nodes: [...ok.nodes, ok.nodes[0]] },
    { ...ok, tracks: [...ok.tracks, ok.tracks[0]] },
    { ...ok, nodes: [] },
  ])
    assert.throws(() => new RailGraph(network), RangeError)
  const graph = new RailGraph(ok)
  assert.throws(() => graph.sample(along(-1)), RangeError)
  assert.throws(() => graph.sample(along(0, 'unknown')), RangeError)
  assert.throws(() => graph.sample(along(NaN)), RangeError)
  assert.throws(() => graph.offset(along(0), Infinity), RangeError)
  assert.throws(() => graph.nearest(point(NaN)), RangeError)
})
