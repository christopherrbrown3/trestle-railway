import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { type TestContext, test } from 'node:test'
import { Box3, type Group, LOD, Mesh, type Object3D, Texture, Triangle, Vector3 } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  changePiece,
  duplicatePiece,
  faceTrack,
  placePiece,
  RAIL_TOP,
  restingLift,
  SCENERY,
  siteProblem,
} from '../src/editor/scenery.ts'
import { PIECE_COST } from '../src/library/layout.ts'
import { GAUGES, type Gauge, RailGraph } from '../src/rail/index.ts'
import { createVillage, villageFootprints } from '../src/village/index.ts'
import { clearings, Field, surfaceY } from '../src/world/field.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'

function near(a: number, b: number, epsilon = 0.0001) {
  assert.ok(Math.abs(a - b) < epsilon, `${a} should be within ${epsilon} of ${b}`)
}

function line(layout: Layout, z: number, skew = 0) {
  const id = `road${layout.network.tracks.length}`
  for (const sign of [-1, 1])
    layout.network.nodes.push({ id: id + sign, x: sign * 95, y: 5.51, z: z + sign * skew })
  layout.network.tracks.push({ id, a: `${id}-1`, b: `${id}1`, structure: 'ground' })
}
/** A flat 5 m standard-gauge board, as T1's Laurel Gap stub was before L1 shaped the valley. */
function flat(): Layout {
  return { ...emptyLayout('Site'), version: 2, gauge: 'standard', width: 600, depth: 420 }
}
function site(gauge: Gauge, skew = 0, adjacent?: number) {
  const layout = flat()
  layout.gauge = gauge
  line(layout, 0, skew)
  if (adjacent !== undefined) line(layout, adjacent, skew)
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  return { layout, graph, field }
}
function vertices(root: Object3D) {
  let n = 0
  root.traverse((m) => {
    if (m instanceof Mesh) n += m.geometry.getAttribute('position').count
  })
  return n
}

for (const gauge of ['standard', 'metre'] as const) {
  const profile = GAUGES[gauge]
  test(`${gauge}: integrated platform sits at paving height beside the rails on either side of a cut`, () => {
    for (const sign of [-1, 1]) {
      const { layout, graph, field } = site(gauge)
      layout.strokes.push({ x: 0, z: sign * 14, radius: 20, delta: 11 })
      const preview = {
        id: 'preview',
        kind: 'depot' as const,
        x: 0,
        z: sign * 7,
        yaw: faceTrack(graph, 0, sign * 7, 26) ?? 0,
        scale: 1,
        lift: 0.91,
        seed: 1,
      }
      assert.equal(siteProblem(layout, field, preview), undefined)
      const depot = placePiece(layout, field, graph, { kind: 'depot', x: 0, z: sign * 7 })
      near(preview.z, depot.z)
      const graded = new Field(layout, graph, field)
      const y = surfaceY(graded, depot)
      near(Math.cos(depot.yaw), -sign)
      near(y, 5.91)
      near(Math.abs(depot.z), villageFootprints.depot.depth / 2 + profile.platform)
      assert.equal(siteProblem(layout, graded, depot), undefined)
      const v = createVillage([{ ...depot, kind: 'depot', y }])
      const coping = v.root.getObjectByName('village/lime')
      assert.ok(coping)
      const box = new Box3().setFromObject(coping)
      near(sign === 1 ? box.min.z : -box.max.z, profile.platform)
      const prop = placePiece(layout, graded, graph, { kind: 'mailcart', x: 0, z: sign * 4 })
      near(surfaceY(graded, prop), y)
      assert.equal(restingLift(layout, 'bench', 0, sign * 15, graded), 0)
      assert.equal(restingLift(layout, 'bench', 0, sign * 4, graded, depot.id), 0)
      v.dispose()
    }
  })
  test(`${gauge}: tipple preview, placement, moving and copying share a centred loading road`, () => {
    const { layout, graph, field } = site(gauge, 31, 32)
    assert.equal(SCENERY.tipple.straddle, true)
    const preview = {
      id: 'preview',
      kind: 'tipple' as const,
      x: 5,
      z: 28,
      scale: 1,
      yaw: 0.1,
      lift: 0,
      seed: 1,
    }
    assert.equal(siteProblem(layout, field, preview), undefined)
    const p = placePiece(layout, field, graph, { kind: 'tipple', x: 5, z: 28, yaw: 0.1 })
    near(p.x, preview.x)
    near(p.z, preview.z)
    near(p.yaw, preview.yaw)
    near(p.lift, RAIL_TOP)
    const check = (piece: typeof p, id: string) => {
      const hit = graph.nearest({ x: piece.x, y: 0, z: piece.z }, true)
      assert.ok(hit)
      assert.equal(hit.cursor.track, id)
      near(hit.distance, 0)
      near(hit.tangent.x * Math.sin(piece.yaw) + hit.tangent.z * Math.cos(piece.yaw), 0)
      near(surfaceY(new Field(layout, graph), piece), hit.position.y)
      assert.equal(siteProblem(layout, field, piece), undefined)
    }
    check(p, 'road1')
    changePiece(layout, field, p.id, { x: 4, z: 2 })
    check(p, 'road0')
    check(duplicatePiece(layout, field, p.id), 'road0')
    assert.throws(() => changePiece(layout, field, p.id, { scale: 0.8 }), /clearance/)
    const blocked = site(gauge, 0, 5)
    assert.throws(
      () => placePiece(blocked.layout, blocked.field, blocked.graph, { kind: 'tipple', x: 0, z: 1 }),
      /track/,
    )
    assert.equal(blocked.layout.pieces.length, 0)
  })
}

test('a hand-rotated depot lands where its preview showed', () => {
  const { layout, graph, field } = site('standard')
  // The player turns the depot by hand until it faces the line, then drops it
  // beyond the docked site. The editor previews the piece with the same rule
  // the commit uses: automatic facing only while the player has set no yaw,
  // so a hand-rotated depot stays where it was dropped in both.
  const yaw = faceTrack(graph, 0, 20, 26) ?? 0
  const preview = {
    id: 'preview',
    kind: 'depot' as const,
    x: 0,
    z: 20,
    yaw,
    scale: 1,
    lift: restingLift(layout, 'depot', 0, 20, field),
    seed: 1,
  }
  assert.equal(siteProblem(layout, field, preview, false), undefined)
  const depot = placePiece(layout, field, graph, { kind: 'depot', x: 0, z: 20, yaw })
  near(preview.x, depot.x)
  near(preview.z, depot.z)
  near(preview.yaw, depot.yaw, 0.001)
  near(preview.lift, depot.lift)
})

test('a depot rests on its paving only within the reach that can dock it', () => {
  const { layout, graph, field } = site('standard')
  // Beside the line the depot docks to its platform and rests on the paving.
  const docked = placePiece(layout, field, graph, { kind: 'depot', x: 0, z: 7 })
  assert.equal(docked.lift, 0.91)
  assert.equal(restingLift(layout, 'depot', 0, 7, field), 0.91)
  // Far beyond the docking reach it can never dock, so it rests on the ground.
  const far = placePiece(layout, field, graph, { kind: 'depot', x: 0, z: 40 })
  assert.equal(far.lift, 0)
  assert.equal(restingLift(layout, 'depot', 0, 40, field), 0)
})

test('a tipple requires room for the complete loading road on level track', () => {
  const { layout, field, graph } = site('standard')
  assert.throws(() => placePiece(layout, field, graph, { kind: 'tipple', x: 90, z: 2 }), /room/)
  layout.network.nodes[1].y += 3.8
  const grade = new RailGraph(layout.network)
  assert.throws(
    () => placePiece(layout, new Field(layout, grade), grade, { kind: 'tipple', x: 0, z: 0 }),
    /level/,
  )
  assert.equal(layout.pieces.length, 0)
})

test('the outline of the depot fills its site and stays behind the running clearance', () => {
  // The model itself is held to the same lines in test/town.test.ts.
  assert.equal(SCENERY.depot.ready, true)
  assert.equal(SCENERY.tipple.ready, true)
  const { width, depth, height } = villageFootprints.depot
  assert.deepEqual(clearings.depot, [width / 2, depth / 2])
  const maxZ = depth / 2 + GAUGES.standard.platform - GAUGES.standard.clear
  const v = createVillage([{ kind: 'depot', x: 0, y: 0, z: 0, seed: 3 }])
  const box = new Box3()
  for (const m of v.root.children) {
    assert.ok(m instanceof Mesh)
    if (m.material.transparent) continue
    box.expandByObject(m)
    const p = m.geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) > 0.02 && p.getY(i) < 5.2) assert.ok(p.getZ(i) <= maxZ, m.name)
  }
  near(box.min.x, -width / 2)
  near(box.max.x, width / 2)
  near(box.max.z, depth / 2)
  assert.ok(box.min.z >= -depth / 2 && box.min.y < -0.91 && box.max.y <= height)
  assert.ok(vertices(v.root) < 4000)
  v.dispose()
})

// The shade lies on the ground from the start, whether or not the models ever arrive.
const silent = { loadAsync: () => new Promise(() => {}) } as unknown as GLTFLoader

test('a ground-level Appalachian contact shadow ends on the graded pad even on a steep slope', () => {
  for (const kind of ['camphouse', 'store', 'chapel'] as const) {
    const l = flat()
    l.strokes.push({ x: -6, z: 0, radius: 16, delta: 15 })
    const graph = new RailGraph(l.network)
    for (const yaw of [0, 0.51]) {
      l.pieces = []
      const piece = placePiece(l, new Field(l, graph), graph, { kind, x: 0, z: 0, yaw, seed: 2 })
      const field = new Field(l, graph)
      const y = surfaceY(field, piece)
      assert.ok(y - field.at(8, 0) > 1)
      const v = createVillage([{ ...piece, kind, y }], false, silent)
      const pad = clearings[kind]
      assert.ok(pad)
      const [w, d] = pad
      let count = 0
      const decals: Mesh[] = []
      v.root.traverse((m) => {
        if (m instanceof Mesh && m.material.transparent) decals.push(m)
      })
      for (const mesh of decals) {
        const { normal, position } = mesh.geometry.attributes
        for (let i = 0; i < position.count; i++) {
          if (normal.getY(i) < 0.999 || position.getY(i) > y + 0.01) continue
          const x = position.getX(i),
            z = position.getZ(i)
          assert.ok(Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) <= w + 1e-4)
          assert.ok(Math.abs(x * Math.sin(yaw) + z * Math.cos(yaw)) <= d + 1e-4)
          count++
        }
      }
      assert.ok(count >= 4)
      v.dispose()
    }
  }
})

// Use the actual meshopt payload and one observable map in place of the
// embedded Basis texture to verify shared-resource teardown in Node.
async function readPlant() {
  const bytes = await readFile(new URL('../public/village/tipple.glb', import.meta.url))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const map = new Texture()
  loader.register(() => ({ name: 'KHR_texture_basisu', loadTexture: async () => map }))
  return (
    await loader.parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      '',
    )
  ).scene
}

function checkRoad(root: Object3D) {
  const { width, depth, height } = villageFootprints.tipple
  assert.deepEqual(clearings.tipple, [width / 2, depth / 2])
  const box = new Box3().setFromObject(root)
  assert.ok(box.min.x >= -width / 2 && box.max.x <= width / 2)
  assert.ok(box.min.z >= -depth / 2 && box.max.z <= depth / 2)
  assert.ok(box.min.y < -RAIL_TOP && box.max.y <= height)
  for (const gauge of ['metre', 'standard'] as const) {
    const { clearHeight } = GAUGES[gauge]
    const clear = Math.max(SCENERY.tipple.clear, GAUGES[gauge].clear)
    const road = new Box3(
      new Vector3(-width, -height, -clear),
      new Vector3(width, clearHeight, clear),
    )
    const tri = new Triangle()
    root.traverse((m) => {
      if (!(m instanceof Mesh)) return
      const pos = m.geometry.getAttribute('position')
      const idx = m.geometry.getIndex()
      for (let i = 0; i < idx.count; i += 3) {
        tri.a.fromBufferAttribute(pos, idx.getX(i))
        tri.b.fromBufferAttribute(pos, idx.getX(i + 1))
        tri.c.fromBufferAttribute(pos, idx.getX(i + 2))
        assert.ok(!road.intersectsTriangle(tri), `${gauge} ${m.name} blocks the loading road`)
      }
    })
  }
}

const origin = { kind: 'tipple' as const, x: 0, y: 0, z: 0 }
function loaderFor(t: TestContext, load: () => Promise<Group>) {
  const loader = new GLTFLoader()
  t.mock.method(loader, 'loadAsync', async (url: string) => {
    assert.equal(url, './village/tipple.glb')
    return { scene: await load() }
  })
  return loader
}

function deferredPlant() {
  let resolve!: (scene: Group) => void
  const promise = new Promise<Group>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
test('stand-in, Mid and Far clear both roads and the in-memory base file sets the budget', async (t) => {
  const simple = createVillage([origin])
  await simple.ready
  checkRoad(simple.root)
  assert.ok(simple.root.getObjectByName('village/matt'))
  const plant = createVillage([origin], false, loaderFor(t, readPlant))
  const { root } = plant
  const cost = PIECE_COST.tipple
  assert.ok(cost && cost <= 0.85)
  checkRoad(root)
  assert.ok(vertices(root) < cost * 54000)
  assert.equal(vertices(root), vertices(simple.root))
  simple.dispose()
  await plant.ready
  const model = root.getObjectByName('Tipple')
  assert.ok(model instanceof LOD)
  assert.equal(model.levels.length, 2)
  checkRoad(root)
  assert.equal(vertices(root) / 54000, cost)
  plant.dispose()
  assert.equal(root.children.length, 0)
})

test('one pending request serves every site and overlapping village, and only the last releases it', async (t) => {
  const scene = await readPlant()
  const request = deferredPlant()
  let calls = 0
  const loader = loaderFor(t, () => {
    calls++
    return request.promise
  })
  const empty = createVillage([], false, loader)
  await empty.ready
  empty.dispose()
  assert.equal(calls, 0)
  const a = createVillage(
    [origin, { ...origin, x: 42, y: 2, z: -7, yaw: 1.2, scale: 1.3 }],
    false,
    loader,
  )
  const b = createVillage([origin], false, loader)
  const c = createVillage([origin], false, loader)
  const first = a.root,
    second = b.root,
    cancelled = c.root
  const dispose = { geometry: 0, material: 0, map: 0, lamp: 0, temporary: 0 }
  const source = scene.getObjectByName('Tipple_Satin_Mid')
  assert.ok(source instanceof Mesh)
  source.geometry.addEventListener('dispose', () => dispose.geometry++)
  source.material.addEventListener('dispose', () => dispose.material++)
  source.material.map.addEventListener('dispose', () => dispose.map++)
  const placeholder = first.getObjectByName('village/matt')
  assert.ok(placeholder instanceof Mesh)
  placeholder.geometry.addEventListener('dispose', () => dispose.temporary++)
  c.dispose()
  a.setNight(1)
  request.resolve(scene)
  await Promise.all([a.ready, b.ready, c.ready])
  assert.equal(calls, 1)
  assert.equal(cancelled.children.length, 0)
  assert.equal(first.getObjectByName('village/matt'), undefined)
  assert.equal(dispose.temporary, 1)
  // Its paint shares the lamps' program: the same map again, under a glow of black.
  assert.equal(source.material.emissiveMap, source.material.map)
  assert.equal(source.material.emissive.getHex(), 0)
  const plants = first.getObjectsByProperty('name', 'Tipple')
  assert.equal(plants.length, 2)
  assert.deepEqual(plants[1].position.toArray(), [42, 2, -7])
  near(plants[1].rotation.y, 1.2)
  near(plants[1].scale.x, 1.3)
  for (const p of [...plants, second]) {
    const m = p.getObjectByName('Tipple_Satin_Mid')
    assert.ok(m instanceof Mesh)
    assert.equal(m.geometry, source.geometry)
    assert.equal(m.material, source.material)
  }
  const hot = first.getObjectByName('Tipple_Glow_Mid'),
    cold = second.getObjectByName('Tipple_Glow_Mid')
  assert.ok(hot instanceof Mesh && cold instanceof Mesh)
  hot.material.addEventListener('dispose', () => dispose.lamp++)
  assert.ok(hot.material.emissiveIntensity > 0)
  assert.equal(cold.material.emissiveIntensity, 0)
  a.dispose()
  a.dispose()
  await Promise.resolve()
  assert.deepEqual(dispose, { geometry: 0, material: 0, map: 0, lamp: 1, temporary: 1 })
  b.dispose()
  b.dispose()
  await Promise.resolve()
  assert.deepEqual(dispose, { geometry: 1, material: 1, map: 1, lamp: 1, temporary: 1 })
})

test('failure keeps a clear stand-in, and a late load after disposal only releases resources', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const broken = createVillage(
    [origin],
    false,
    loaderFor(t, async () => {
      throw new Error('unavailable')
    }),
  )
  await broken.ready
  assert.ok(broken.root.getObjectByName('village/matt'))
  checkRoad(broken.root)
  broken.dispose()
  const pending = deferredPlant()
  const late = createVillage(
    [origin],
    false,
    loaderFor(t, () => pending.promise),
  )
  late.dispose()
  const scene = await readPlant()
  const mesh = scene.getObjectByName('Tipple_Satin_Far')
  assert.ok(mesh instanceof Mesh)
  let count = 0
  mesh.geometry.addEventListener('dispose', () => count++)
  pending.resolve(scene)
  await late.ready
  assert.equal(count, 1)
  assert.equal(late.root.children.length, 0)
})

test('a stalled tipple file is given up on after its grace, and the stand-in stays', async (t) => {
  const stalled = createVillage(
    [origin],
    false,
    loaderFor(t, () => new Promise<Group>(() => {})),
    25,
  )
  await stalled.ready
  assert.ok(stalled.root.getObjectByName('village/matt'))
  stalled.dispose()
})
