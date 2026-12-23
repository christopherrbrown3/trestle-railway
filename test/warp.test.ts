import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import {
  type Material,
  Mesh,
  type MeshDepthMaterial,
  type MeshStandardMaterial,
  type Object3D,
  ShaderLib,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { GAUGES, type Gauge, STOCK, type Vehicle } from '../src/rail/types.ts'
import { VehicleModel, type Warp, warpZ } from '../src/stock/index.ts'
import { stockFile } from './fixtures/glb.ts'

// Every vehicle's running gear follows the rails of the layout it is on (plan 2.5). The
// warp is checked on the built geometry of every file, so every level of every model, on
// both gauges: the five Swiss models built for metre gauge and the American stock built
// for standard gauge.

const GAUGE_IDS = Object.keys(GAUGES) as Gauge[]
const files = (Object.keys(STOCK) as Vehicle[]).flatMap((kind) => {
  const model = STOCK[kind].model ?? kind
  return [`${model}.glb`, `${model}-detail.glb`]
    .filter((file) => existsSync(new URL(`../public/stock/${file}`, import.meta.url)))
    .map((file) => ({ kind, file }))
})

/** The `Chassis` meshes of a posed-at-rest model, with each vertex in its part's frame. */
function chassis(model: VehicleModel) {
  const meshes: { mesh: Mesh; part: Object3D }[] = []
  model.root.updateMatrixWorld(true)
  model.root.traverse((item) => {
    if (item instanceof Mesh && item.material.name === 'Chassis')
      meshes.push({ mesh: item, part: item.parent as Object3D })
  })
  return meshes
}

/** The shader the renderer would compile for a material, through its onBeforeCompile. */
function compiled(material: Material, lib: 'standard' | 'depth') {
  const shader = {
    vertexShader: ShaderLib[lib].vertexShader,
    fragmentShader: ShaderLib[lib].fragmentShader,
    uniforms: {},
  } as unknown as WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, undefined as never)
  return shader
}

/** The z statement the vertex shader runs, read back as a function of z and the warp. */
function shaderWarp(source: string) {
  const match = /transformed\.z = ([^;]+);/.exec(source)
  assert.ok(match, 'the vertex shader warps z')
  const expression = match[1]
    .replaceAll('transformed.z', 'z')
    .replaceAll('gaugeWarp.x', 'w.scale')
    .replaceAll('gaugeWarp.y', 'w.shift')
    .replaceAll('gaugeWarp.z', 'w.half')
    .replaceAll('abs(', 'Math.abs(')
    .replaceAll('sign(', 'Math.sign(')
  return new Function('z', 'w', `return ${expression}`) as (z: number, w: Warp) => number
}

for (const { kind, file } of files) {
  test(`${kind} (${file}) treads land on the rails of both gauges within 1 mm`, async () => {
    const source = await stockFile(file)
    const built = GAUGES[STOCK[kind].gauge].gauge / 2
    // The reviewer measured the outer tread edge 5.7 cm beyond the rail centre on the
    // American stock and 6.1 cm on the Swiss, on both gauges.
    const want = STOCK[kind].gauge === 'standard' ? 0.057 : 0.061
    for (const gauge of GAUGE_IDS) {
      const rails = GAUGES[gauge].gauge / 2
      const model = new VehicleModel(kind, source)
      model.setGauge(gauge)
      const warp = model.warp
      let wheels = 0
      for (const { mesh } of chassis(model)) {
        const points = mesh.geometry.getAttribute('position')
        const low = { tread: Infinity, rim: 0 }
        // The low vertices beyond the built gauge: the tread and the rim above it.
        const rim: { y: number; moved: number }[] = []
        for (let i = 0; i < points.count; i++) {
          // Nothing hangs below 6 cm but the wheel rims (plan 2.3).
          const y = mesh.localToWorld(new Vector3(points.getX(i), points.getY(i), 0)).y
          if (y >= 0.06) continue
          low.rim++
          const z = points.getZ(i)
          const moved = Math.abs(warpZ(z, warp))
          if (Math.abs(z) < built) {
            // Flanges and the inner tread stay inside the gauge faces.
            assert.ok(moved <= rails + 1e-9, `${mesh.name} cuts the rail at ${moved}`)
            continue
          }
          rim.push({ y, moved })
          if (moved - rails <= 0.07) low.tread = Math.min(low.tread, y)
        }
        if (!low.rim) continue
        wheels++
        // The tread rests on the rail head: on its top, as built (plan 2.3).
        assert.ok(Math.abs(low.tread) <= 0.011, `${mesh.name} rides ${low.tread} m above the rail`)
        // The tread meets the rail head at its own height, and the outermost vertex at
        // that height is the outer tread edge: it keeps the measured place on the rail.
        const edge = Math.max(...rim.filter((v) => v.y <= low.tread + 0.001).map((v) => v.moved))
        assert.ok(
          Math.abs(edge - rails - want) <= 0.001,
          `${mesh.name} tread edge is ${edge - rails} m beyond the rail`,
        )
      }
      assert.ok(wheels > 0, `${file} has wheels`)
      model.dispose()
    }
  })

  test(`${kind} (${file}) axles stay continuous across the warp`, async () => {
    const source = await stockFile(file)
    for (const gauge of GAUGE_IDS) {
      const model = new VehicleModel(kind, source)
      model.setGauge(gauge)
      const warp = model.warp
      const rails = GAUGES[gauge].gauge / 2
      for (const { mesh, part } of chassis(model)) {
        if (!/Axle[A-C]$|^Driver\d$/.test(part.name)) continue
        const points = mesh.geometry.getAttribute('position')
        const index = mesh.geometry.index
        assert.ok(index)
        let low = Infinity
        let high = -Infinity
        for (let i = 0; i < points.count; i++) {
          const moved = warpZ(points.getZ(i), warp)
          low = Math.min(low, moved)
          high = Math.max(high, moved)
        }
        // One piece from wheel to wheel: the axle reaches both rails.
        assert.ok(low < -rails && high > rails, `${mesh.name} spans ${low}..${high}`)
        // No triangle folds over: the warp keeps every triangle's order along z.
        for (let t = 0; t < index.count; t += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => points.getZ(index.getX(t + k)))
          const [wa, wb, wc] = [a, b, c].map((z) => warpZ(z, warp))
          assert.ok((a - b) * (wa - wb) >= 0 && (b - c) * (wb - wc) >= 0, mesh.name)
        }
      }
      model.dispose()
    }
  })
}

test('the warp is continuous and keeps order on every pair of gauges', () => {
  for (const from of GAUGE_IDS)
    for (const to of GAUGE_IDS) {
      const g = GAUGES[from].gauge
      const G = GAUGES[to].gauge
      const warp = { scale: G / g, shift: (G - g) / 2, half: g / 2 }
      for (const side of [-1, 1]) {
        const edge = (side * g) / 2
        assert.ok(Math.abs(warpZ(edge, warp) - (side * G) / 2) < 1e-12, 'the tread line lands on G/2')
        assert.ok(Math.abs(warpZ(edge + side * 1e-9, warp) - warpZ(edge, warp)) < 1e-8)
      }
      let previous = -Infinity
      for (let z = -2; z <= 2; z += 0.001) {
        const moved = warpZ(z, warp)
        assert.ok(moved > previous)
        previous = moved
      }
      if (from === to) for (const z of [-1.3, -0.2, 0, 0.6, 1.7]) assert.equal(warpZ(z, warp), z)
    }
})

test('the vertex shader runs the same warp as the CPU, in light and in shadow', async () => {
  const model = new VehicleModel('electric', await stockFile('electric.glb'))
  model.setGauge('standard')
  const [{ mesh }] = chassis(model)
  const lit = compiled(mesh.material as MeshStandardMaterial, 'standard')
  const shade = compiled(mesh.customDepthMaterial as MeshDepthMaterial, 'depth')
  for (const shader of [lit, shade]) {
    assert.match(shader.vertexShader, /uniform vec3 gaugeWarp;/)
    assert.ok(shader.vertexShader.indexOf('gaugeWarp;') < shader.vertexShader.indexOf('main()'))
    const run = shaderWarp(shader.vertexShader)
    for (let z = -1.5; z <= 1.5; z += 0.01) assert.equal(run(z, model.warp), warpZ(z, model.warp))
  }
  // The shadow pass reads the very uniform the car's lit material reads.
  assert.equal(lit.uniforms.gaugeWarp, shade.uniforms.gaugeWarp)
  const { value } = lit.uniforms.gaugeWarp as { value: Vector3 }
  assert.ok(value.distanceTo(new Vector3(1.435, 0.2175, 0.5)) < 1e-12)
  model.dispose()
})

test('each car warps its own running gear with one program, in light and in shadow', async () => {
  for (const kind of Object.keys(STOCK) as Vehicle[]) {
    const source = await stockFile(`${STOCK[kind].model ?? kind}.glb`)
    const swiss = new VehicleModel(kind, source)
    const other = new VehicleModel(kind, source)
    swiss.setGauge('metre')
    other.setGauge('standard')
    const own = chassis(swiss)
    const theirs = chassis(other)
    assert.ok(own.length > 0)
    for (const [i, { mesh }] of own.entries()) {
      const material = mesh.material as MeshStandardMaterial
      const shadow = mesh.customDepthMaterial as MeshDepthMaterial
      assert.ok(shadow, `${kind} ${mesh.name} casts an unwarped shadow`)
      assert.equal(material.userData.gaugeWarp, shadow.userData.gaugeWarp)
      // Cars clone their Chassis, so two layouts can overlap during a switch.
      const twin = theirs[i].mesh.material as MeshStandardMaterial
      assert.notEqual(material, twin)
      assert.notEqual(material.userData.gaugeWarp, twin.userData.gaugeWarp)
      // One shader program serves every car: the cache key does not depend on the car.
      assert.equal(material.customProgramCacheKey(), twin.customProgramCacheKey())
      const twinShadow = theirs[i].mesh.customDepthMaterial as MeshDepthMaterial
      assert.equal(shadow.customProgramCacheKey(), twinShadow.customProgramCacheKey())
    }
    // Culling keeps every warped vertex: the bounds grow by the farthest the warp can move one.
    for (const { mesh } of own) {
      const sphere = mesh.geometry.boundingSphere
      assert.ok(sphere)
      const points = mesh.geometry.getAttribute('position')
      for (let i = 0; i < points.count; i += 7) {
        const moved = new Vector3(points.getX(i), points.getY(i), warpZ(points.getZ(i), other.warp))
        assert.ok(moved.distanceTo(sphere.center) <= sphere.radius + 1e-6, mesh.name)
      }
    }
    // Nothing but the running gear is warped.
    swiss.root.traverse((item) => {
      if (item instanceof Mesh && item.material.name !== 'Chassis') {
        assert.equal(item.customDepthMaterial, undefined, item.name)
        assert.equal(item.material.userData.gaugeWarp, undefined, item.name)
      }
    })
    swiss.dispose()
    other.dispose()
  }
})

test('the rods, crossheads, valve gear and their markers move by the gauge shift', async () => {
  const source = await stockFile('northern.glb')
  const model = new VehicleModel('northern', source)
  const moved = [
    'SideRod',
    'MainRod',
    'Crosshead',
    'EccentricRod',
    'ExpansionLink',
    'RadiusRod',
    'CombinationLever',
    'SwingLink',
    'BellCrank',
    'ValveStem',
    'UnionLink',
    'Crank',
    'Eccentric',
    'Cock',
  ]
  for (const travel of [0, 0.7, -2.2]) {
    model.setGauge('metre')
    model.pose(
      { position: new Vector3(2.955, 0, 0), tangent: new Vector3(1, 0, 0) },
      { position: new Vector3(-2.955, 0, 0), tangent: new Vector3(1, 0, 0) },
      travel,
    )
    const shift = model.warp.shift
    assert.ok(Math.abs(shift + 0.2175) < 1e-12)
    for (const part of moved)
      for (const side of ['R', 'L']) {
        const built = source.getObjectByName(`${part}${side}`)
        const posed = model.root.getObjectByName(`${part}${side}`)
        assert.ok(built && posed)
        const out = Math.sign(built.position.z)
        assert.ok(Math.abs(posed.position.z - (built.position.z + out * shift)) < 1e-12, posed.name)
      }
    // Back on its own gauge the gear returns to where it was built.
    model.setGauge('standard')
    for (const part of moved) {
      const built = source.getObjectByName(`${part}R`)
      const posed = model.root.getObjectByName(`${part}R`)
      assert.ok(built && posed && Math.abs(posed.position.z - built.position.z) < 1e-12)
    }
  }
  model.dispose()
})

test('a detail level grafted onto the pivots of a car follows the same rails and level switch', async () => {
  const base = await stockFile('northern.glb')
  const detail = await stockFile('northern-detail.glb')
  const model = new VehicleModel('northern', base)
  model.setGauge('metre')
  // Graft each full mesh onto the matching pivot of this car, as the level picker will.
  const grafts: Mesh[] = []
  detail.traverse((item) => {
    if (item instanceof Mesh && item.parent) grafts.push(item)
  })
  for (const item of grafts) {
    const copy = item.clone()
    const pivot = model.root.getObjectByName(item.parent?.name ?? '')
    assert.ok(pivot, item.name)
    pivot.add(copy)
    model.adopt(copy)
    model.adopt(copy)
  }
  model.setLevel('full')
  assert.deepEqual(model.levels(), ['full', 'middle', 'far'])
  const lit = new Set<Material>()
  model.root.traverse((item) => {
    if (!(item instanceof Mesh)) return
    assert.equal(item.visible, !/_(Mid|Far)$/.test(item.name), item.name)
    if (item.material.name !== 'Chassis') return
    // Every level's running gear reads this car's warp, in light and in shadow.
    assert.equal(
      item.material.userData.gaugeWarp,
      (item.customDepthMaterial as Material).userData.gaugeWarp,
    )
    lit.add(item.material)
  })
  const uniforms = new Set([...lit].map((material) => material.userData.gaugeWarp))
  assert.equal(uniforms.size, 1)
  // Adopting a mesh twice keeps its material: one warped Chassis per source material.
  assert.ok(lit.size <= 2, `${lit.size} warped materials`)
  model.dispose()
})
