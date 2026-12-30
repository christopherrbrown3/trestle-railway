import assert from 'node:assert/strict'
import test from 'node:test'
import {
  type Color,
  InstancedMesh,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  ShaderLib,
  Sprite,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import type { Train, Vehicle } from '../src/rail/types.ts'
import {
  AIR,
  AmericanCab,
  ashpanGlow,
  ashpanSpill,
  BOILER,
  dial,
  engineLight,
  FIRELIT,
  Flicker,
  fireGlow,
  liningGlow,
  MPH,
  NOTCHES,
  panelGlow,
  SCALES,
  THROWS,
} from '../src/stock/cab.ts'
import { VehicleModel } from '../src/stock/index.ts'
import { bundledFile, stockFile } from './fixtures/glb.ts'
import { standin } from './fixtures/rig.ts'

type Controls = Pick<Train, 'direction' | 'speed' | 'throttle' | 'brake' | 'lights'>
const run = (over: Partial<Controls> = {}): Controls => ({
  direction: 1,
  speed: 0,
  throttle: 0,
  brake: false,
  lights: true,
  ...over,
})

/** Drive a car's controls for `seconds` at 60 frames a second. */
function hold(car: VehicleModel, controls: Controls, seconds = 6) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    car.setSpeed(controls.speed)
    car.setControls(controls, 1 / 60)
  }
}

/** A fitting's turn about its own z from the rest pose the file gives it. */
function turned(rest: Object3D, now: Object3D) {
  const q = rest.quaternion.clone().invert().multiply(now.quaternion)
  // A turn about z alone leaves x and y of the quaternion at zero.
  assert.ok(Math.hypot(q.x, q.y) < 1e-6, `${now.name} turned off its own z`)
  return 2 * Math.atan2(q.z, q.w)
}
const near = (a: number, b: number, tolerance = 1e-3) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} is not ${b}`)

function fires(car: VehicleModel) {
  const found = new Set<MeshStandardMaterial>()
  car.root.traverse((item) => {
    if (item instanceof Mesh && item.material.name === 'Firebox') found.add(item.material)
  })
  return [...found]
}

/** The shader the renderer would compile for a finish, with the uniforms it would read. */
function compile(material: MeshStandardMaterial) {
  const { vertexShader, fragmentShader } = ShaderLib.standard
  const shader = { vertexShader, fragmentShader, uniforms: {} }
  material.onBeforeCompile(
    shader as unknown as WebGLProgramParametersWithUniforms,
    undefined as never,
  )
  return shader as typeof shader & {
    uniforms: {
      firelight: { value: Color }
      fireAt: { value: Vector3 }
      gaugeWarp: { value: Vector3 }
      through: { value: number }
    }
  }
}
/** The finishes of a car that go by one of these names. */
function finishes(car: VehicleModel, ...names: string[]) {
  const found = new Set<MeshStandardMaterial>()
  car.root.traverse((item) => {
    if (item instanceof Mesh && names.includes(item.material.name)) found.add(item.material)
  })
  return [...found]
}

test('the needles read miles an hour and psi on the American cabs, and km/h on the Swiss', async () => {
  // The needle sits at half past seven at zero and at half past four at full scale.
  near(dial(0), 0.75 * Math.PI)
  near(dial(1), -0.75 * Math.PI)
  near(dial(0.5), 0)
  near(MPH, 2.2369363)
  const source = await stockFile('northern.glb')
  const rest = source.getObjectByName('Body') as Object3D
  const engine = new VehicleModel('northern', source)
  // 22 m/s is 49.2 mph on the 0–100 dial.
  hold(engine, run({ speed: 22, throttle: 0.6 }))
  const at = (name: string) => [
    rest.getObjectByName(name) as Object3D,
    engine.body.getObjectByName(name) as Object3D,
  ]
  const [speedRest, speedNow] = at('Speedometer')
  near(turned(speedRest, speedNow), dial((22 * MPH) / SCALES.Speedometer))
  // The boiler holds just under its red line at 300 and sags a little under hard work.
  const [boilerRest, boilerNow] = at('BoilerGauge')
  const working = (0.75 - turned(boilerRest, boilerNow) / Math.PI) / 1.5
  assert.ok(working * SCALES.BoilerGauge < BOILER.rest && working * SCALES.BoilerGauge > 270)
  hold(engine, run(), 30)
  const resting = (0.75 - turned(boilerRest, boilerNow) / Math.PI) / 1.5
  near(resting * SCALES.BoilerGauge, BOILER.rest, 0.5)
  assert.ok(resting * SCALES.BoilerGauge < 300)
  near(turned(speedRest, speedNow), dial(0))
  // A full service application fills the brake cylinder to 50 psi and draws the reservoir.
  hold(engine, run({ brake: true }))
  const [brakeRest, brakeNow] = at('BrakeGauge')
  near(turned(brakeRest, brakeNow), dial(AIR.service / SCALES.BrakeGauge))
  const [airRest, airNow] = at('AirGauge')
  near(turned(airRest, airNow), dial((AIR.reservoir - AIR.drop) / SCALES.AirGauge))
  hold(engine, run())
  near(turned(brakeRest, brakeNow), dial(0))
  near(turned(airRest, airNow), dial(AIR.reservoir / SCALES.AirGauge))
  // The wide cab reads miles an hour as well.
  const widecab = new VehicleModel('widecab', await stockFile('widecab.glb'))
  hold(widecab, run({ speed: 13.4, throttle: 0.5 }))
  const wideRest = (await stockFile('widecab.glb')).getObjectByName('Speedometer') as Object3D
  near(
    turned(wideRest, widecab.body.getObjectByName('Speedometer') as Object3D),
    dial((13.4 * MPH) / 100),
  )
  // The Swiss cabs keep their 0–90 km/h dial: 12.5 m/s is 45 km/h, straight up.
  for (const kind of ['electric', 'diesel'] as const) {
    const swiss = new VehicleModel(kind, await stockFile(`${kind}.glb`))
    hold(swiss, run({ speed: 12.5, throttle: 0.5 }), 0.1)
    near((swiss.body.getObjectByName('Speedometer_Instruments') as Object3D).rotation.z, 0)
    assert.equal(AmericanCab.fits(swiss.body), false)
    swiss.dispose()
  }
  engine.dispose()
  widecab.dispose()
})

test('every gauge the cab reads turns a needle of its own at the full and middle levels', async () => {
  // Phones and Economy see the middle level in the cab, so a needle painted on its dial there
  // would read one pressure for ever (plan 2.7.1).
  for (const kind of ['northern', 'widecab'] as const) {
    const base = await stockFile(`${kind}.glb`)
    const detail = await stockFile(`${kind}-detail.glb`)
    const engine = new VehicleModel(kind, base)
    hold(engine, run({ speed: 10, throttle: 1, brake: true }))
    const gauges = Object.keys(SCALES).filter((name) => engine.body.getObjectByName(name))
    if (kind === 'northern') assert.deepEqual(gauges, Object.keys(SCALES))
    else assert.ok(gauges.includes('Speedometer'))
    for (const name of gauges) {
      assert.ok(detail.getObjectByName(`${name}_Instruments`) instanceof Mesh, `${kind} ${name}`)
      const needle = engine.body.getObjectByName(`${name}_Instruments_Mid`)
      assert.ok(needle instanceof Mesh, `${kind} ${name} has no needle at the middle level`)
      // It hangs on the pivot the cab turns, so it swings with the reading.
      assert.equal(needle.parent, engine.body.getObjectByName(name))
      const rest = base.getObjectByName(name) as Object3D
      assert.ok(Math.abs(turned(rest, needle.parent as Object3D)) > 0.05, `${kind} ${name}`)
    }
    engine.dispose()
  }
})

test('the Northern leaves space between the engraved figures on its full-size dials', async () => {
  const stock = await stockFile('northern-detail.glb')
  stock.updateMatrixWorld(true)
  const face = stock.getObjectByName('Body_Instruments')
  assert.ok(face instanceof Mesh)
  const { position } = face.geometry.attributes
  for (const name of Object.keys(SCALES) as (keyof typeof SCALES)[]) {
    const pivot = stock.getObjectByName(name)
    const needle = pivot?.getObjectByName(`${name}_Instruments`)
    assert.ok(pivot && needle instanceof Mesh)
    needle.geometry.computeBoundingBox()
    const radius = needle.geometry.boundingBox.max.y / 0.826
    const divisions = name === 'Speedometer' ? 5 : 4
    const figures = Array.from({ length: divisions + 1 }, (_, i) => dial(i / divisions))
    const seen = new Set<number>()
    for (let i = 0; i < position.count; i++) {
      const p = pivot.worldToLocal(face.localToWorld(new Vector3().fromBufferAttribute(position, i)))
      // Only the engraved band. Exclude the ticks, units, odometer and neighbouring faces.
      const r = Math.hypot(p.x, p.y) / radius
      if (Math.abs(p.z) > 0.005 || r < 0.41 || r > 0.75 || p.y < -0.5 * radius) continue
      const angle = Math.atan2(-p.x, p.y)
      // Even the widest number has room for a clear gap before the next inscription.
      const slot = figures.findIndex((a) => Math.abs(a - angle) < 0.38)
      assert.ok(slot >= 0, `${name} engraving encroaches on the next figure`)
      seen.add(slot)
    }
    assert.equal(seen.size, figures.length, name)
  }
})

test('the middle level prints every gauge in mph or psi, with a tick at each figure', async () => {
  // Phones and Economy never draw the full level, so its engraved faces are no help there.
  const figures: Record<keyof typeof SCALES, number[]> = {
    Speedometer: [0, 20, 40, 60, 80, 100],
    BoilerGauge: [0, 100, 200, 300, 400],
    BrakeGauge: [0, 40, 80, 120, 160],
    AirGauge: [0, 40, 80, 120, 160],
  }
  const luminance = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
  for (const kind of ['northern', 'widecab'] as const) {
    const base = await stockFile(`${kind}.glb`)
    base.updateMatrixWorld(true)
    const face = base.getObjectByName('Body_Instruments_Mid')
    assert.ok(face instanceof Mesh, `${kind} has no dial faces at the middle level`)
    const { position, color } = face.geometry.attributes
    for (const name of Object.keys(SCALES) as (keyof typeof SCALES)[]) {
      const pivot = base.getObjectByName(name)
      if (!pivot) continue
      const needle = pivot.getObjectByName(`${name}_Instruments_Mid`) as Mesh
      needle.geometry.computeBoundingBox()
      // The needle is 0.826 of the dial's radius long.
      const radius = (needle.geometry.boundingBox?.max.y ?? 0) / 0.826
      const paint: { angle: number; out: number; y: number; light: number }[] = []
      for (let i = 0; i < position.count; i++) {
        const p = pivot.worldToLocal(
          face.localToWorld(new Vector3().fromBufferAttribute(position, i)),
        )
        const out = Math.hypot(p.x, p.y) / radius
        if (out > 0.97 || Math.abs(p.z) > 0.03) continue
        const light = luminance([color.getX(i), color.getY(i), color.getZ(i)])
        paint.push({ angle: Math.atan2(-p.x, p.y), out, y: p.y / radius, light })
      }
      const ground = Math.min(...paint.map((v) => v.light))
      const ink = paint.filter((v) => (v.light + 0.05) / (ground + 0.05) > 4.5)
      const about = (v: { angle: number }, angle: number, within: number) =>
        Math.abs(Math.atan2(Math.sin(v.angle - angle), Math.cos(v.angle - angle))) < within
      for (const value of figures[name]) {
        const at = `${kind} ${name} at ${value}`
        const angle = dial(value / SCALES[name])
        // The needle points along the tick when it reads the figure beside it.
        const tick = ink.filter((v) => v.out > 0.68 && about(v, angle, 0.05))
        assert.ok(tick.length >= 4, `${at} has no tick`)
        // A nought alone takes eight strokes of four corners.
        const figure = ink.filter((v) => v.out > 0.25 && v.out < 0.72 && about(v, angle, 0.6))
        assert.ok(figure.length >= 32, `${at} has no figure`)
      }
      // A phone 390 px wide needs figures this tall against the dial.
      const nought = ink.filter((v) => v.out > 0.3 && v.out < 0.75 && about(v, dial(0), 0.3))
      const heights = nought.map((v) => v.y)
      const height = Math.max(...heights) - Math.min(...heights)
      assert.ok(height >= 0.19 && height < 0.28, `${kind} ${name} has figures ${height} tall`)
      // Auto may draw a phone at one pixel to a CSS pixel with no multisampling, where strokes
      // much thinner than this fall between the pixels.
      const at = (i: number) =>
        pivot.worldToLocal(face.localToWorld(new Vector3().fromBufferAttribute(position, i)))
      const { index } = face.geometry
      assert.ok(index)
      const strokes: number[] = []
      for (let i = 0; i < index.count; i += 3) {
        const corners = [0, 1, 2].map((j) => at(index.getX(i + j)))
        const far = corners.map((p) => Math.hypot(p.x, p.y) / radius)
        if (Math.min(...far) < 0.3 || Math.max(...far) > 0.75) continue
        if (corners.some((p) => Math.abs(p.z) > 0.03)) continue
        const sides = corners.map((p, j) => p.distanceTo(corners[(j + 1) % 3]))
        const [a, b, c] = corners
        const area = b.clone().sub(a).cross(c.clone().sub(a)).length()
        strokes.push(area / Math.max(...sides) / radius)
      }
      assert.ok(strokes.length > 100 && Math.min(...strokes) > 0.03, `${kind} ${name} is too fine`)
      // The unit sits under the hub, in the gap below the scale.
      const unit = ink.filter((v) => v.y < -0.53 && about(v, Math.PI, 0.5))
      assert.ok(unit.length >= 40, `${kind} ${name} does not name its unit`)
    }
  }
})

test('the levers and the water glass follow the controls', async () => {
  const source = await stockFile('northern.glb')
  const rest = source.getObjectByName('Body') as Object3D
  const engine = new VehicleModel('northern', source)
  const lever = (name: string) =>
    turned(rest.getObjectByName(name) as Object3D, engine.body.getObjectByName(name) as Object3D)
  hold(engine, run({ throttle: 1, speed: 4 }))
  near(lever('Throttle'), THROWS.throttle)
  near(lever('Reverser'), -THROWS.reverser)
  near(lever('BrakeValve'), 0)
  hold(engine, run({ direction: -1, brake: true }))
  near(lever('Throttle'), 0)
  near(lever('Reverser'), THROWS.reverser)
  near(lever('BrakeValve'), THROWS.brake)
  const glass = engine.body.getObjectByName('WaterGlass') as Object3D
  assert.ok(glass.scale.y > 0.2 && glass.scale.y < 0.9)
  // The diesel throttle moves in eight notches.
  const widecab = new VehicleModel('widecab', await stockFile('widecab.glb'))
  const wideRest = (await stockFile('widecab.glb')).getObjectByName('Throttle') as Object3D
  hold(widecab, run({ throttle: 0.3, speed: 4 }))
  near(
    turned(wideRest, widecab.body.getObjectByName('Throttle') as Object3D),
    (THROWS.throttle * Math.round(0.3 * NOTCHES)) / NOTCHES,
  )
  engine.dispose()
  widecab.dispose()
})

test('the fire flickers between 6 and 9 Hz', () => {
  const flicker = new Flicker(0.4)
  const dt = 1 / 2000
  let crossings = 0
  let previous = flicker.step(dt) - 1
  let low = Number.POSITIVE_INFINITY
  let high = 0
  for (let t = 0; t < 40; t += dt) {
    const now = flicker.step(dt) - 1
    if (previous < 0 && now >= 0) crossings++
    previous = now
    low = Math.min(low, flicker.hertz)
    high = Math.max(high, flicker.hertz)
  }
  assert.ok(low >= 6 && high <= 9, `${low}–${high} Hz`)
  const mean = crossings / 40
  assert.ok(mean > 6.5 && mean < 8.5, `${mean} Hz on average`)
})

test('the firebox glows with the throttle and against the night, and each engine has its own', async () => {
  assert.ok(fireGlow(1, 0) > fireGlow(0, 0))
  assert.ok(fireGlow(0, 1) > fireGlow(1, 0))
  assert.ok(fireGlow(1, 1) > fireGlow(0, 1))
  assert.ok(fireGlow(0, 0) > 0, 'a banked fire still glows')
  assert.ok(ashpanGlow(1, 1) > 0.6 && ashpanGlow(1, 0) < 0.1)
  assert.ok(ashpanSpill(1, 1) > 100 * ashpanSpill(1, 0.175))
  const source = await stockFile('northern.glb')
  const a = new VehicleModel('northern', source)
  const b = new VehicleModel('northern', source)
  const [fireA] = fires(a)
  const [fireB] = fires(b)
  assert.ok(fireA && fireB && fireA !== fireB, 'each engine clones its Firebox finish')
  /** The mean glow over a second, which averages the flicker out. */
  const mean = (car: VehicleModel, throttle: number, night: number) => {
    const [fire] = fires(car)
    car.setInterior(night)
    let sum = 0
    for (let i = 0; i < 120; i++) {
      car.setControls(run({ throttle, speed: 5 }), 1 / 120)
      sum += fire.emissiveIntensity
    }
    return sum / 120
  }
  const day = mean(a, 0, 0)
  const working = mean(a, 1, 0)
  const night = mean(a, 0, 1)
  const hard = mean(a, 1, 1)
  assert.ok(working > day * 1.8, `${working} against ${day}`)
  assert.ok(night > day * 3, `${night} against ${day}`)
  assert.ok(hard > night && hard > working)
  near(mean(b, 0.5, 0.5), fireGlow(0.5, 0.5), 0.08)
  // An applied brake shuts off steam, and the fire settles back.
  a.setInterior(1)
  hold(a, run({ throttle: 1, brake: true }), 1)
  assert.ok(fires(a)[0].emissiveIntensity < hard * 0.75)
  // The ashpan glow hangs at its marker and lights up at night.
  const halo = a.body.getObjectByName('AshpanGlow')
  assert.ok(halo instanceof Sprite)
  assert.equal(halo.parent?.name, 'FireboxGlow')
  a.setInterior(0)
  hold(a, run({ throttle: 1, speed: 5 }), 0.2)
  const dayHalo = halo.material.opacity
  a.setInterior(1)
  hold(a, run({ throttle: 1, speed: 5 }), 0.2)
  assert.ok(halo.material.opacity > 4 * dayHalo)
  // Its pool of light lies on the ties, not on a gauge of its own, and by day neither draws.
  const pool = a.body.getObjectByName('AshpanPool')
  assert.ok(pool instanceof Mesh)
  a.root.updateMatrixWorld(true)
  near(pool.getWorldPosition(new Vector3()).y, 0.03, 1e-6)
  assert.ok(halo.visible)
  a.setInterior(0)
  hold(a, run({ throttle: 1, speed: 5 }), 0.2)
  assert.ok(!halo.visible)
  // At golden hour, 17 % of the way to night, the sunlit ties show no firelight.
  a.setInterior(0.175)
  hold(a, run({ throttle: 1, speed: 5 }), 0.2)
  assert.equal(a.body.getObjectByName('AshpanPool'), undefined)
  // The diesel has no fire, and the stand-ins without one carry no cab glow.
  const widecab = new VehicleModel('widecab', await stockFile('widecab.glb'))
  assert.equal(widecab.body.getObjectByName('AshpanGlow'), undefined)
  const blank = new VehicleModel('northern', standin('northern'))
  hold(blank, run({ throttle: 1 }), 0.1)
  for (const car of [a, b, widecab, blank]) car.dispose()
  assert.equal(halo.parent, null)
  assert.equal(pool.parent, null)
})

test('the American dials and lining glow through their own colours, and the Swiss panel does not', async () => {
  for (const kind of ['northern', 'widecab'] as const) {
    const car = new VehicleModel(kind, await stockFile(`${kind}.glb`))
    car.setInterior(0)
    const dials = finishes(car, 'Instruments')
    assert.ok(dials.length > 0)
    for (const dial of dials) near(dial.emissiveIntensity, panelGlow(0))
    car.setInterior(1)
    for (const dial of dials) {
      near(dial.emissiveIntensity, panelGlow(1))
      // A black dial under cream figures stays black only if the paint colours its glow.
      const { fragmentShader, uniforms } = compile(dial)
      assert.match(fragmentShader, /if\(through==1\.\)totalEmissiveRadiance\*=vColor\.rgb/)
      assert.equal(uniforms.through.value, 1)
      assert.equal(uniforms.firelight.value.r, 0, 'the fire lights the paint, not the dials')
    }
    for (const lining of finishes(car, 'Interior')) {
      near(lining.emissiveIntensity, liningGlow(1))
      assert.equal(compile(lining).uniforms.through.value, 1)
    }
    // Nothing else on the engine glows through its paint.
    for (const other of finishes(car, 'Alloy', 'CeilingLights', 'Chassis', 'Firebox'))
      assert.ok(!compile(other).uniforms.through?.value, `${other.name} glows through its paint`)
    car.dispose()
  }
  // A coach has no cab: its lit saloon keeps the even glow its own map gives it.
  const coach = new VehicleModel('daycoach', await stockFile('daycoach.glb'))
  coach.setInterior(1)
  for (const lining of finishes(coach, 'Interior', 'Instruments'))
    assert.equal(compile(lining).fragmentShader, ShaderLib.standard.fragmentShader)
  coach.dispose()
  const swiss = new VehicleModel('electric', await stockFile('electric.glb'))
  swiss.setInterior(1)
  for (const dial of finishes(swiss, 'Instruments')) near(dial.emissiveIntensity, 0.43)
  swiss.dispose()
})

test('at night the fire lights its own engine, through the finishes and with no scene light', async () => {
  const source = await stockFile('northern.glb')
  const a = new VehicleModel('northern', source)
  const b = new VehicleModel('northern', source)
  a.root.traverse((item) => assert.ok(!('isLight' in item), `${item.name} is a scene light`))
  const mine = finishes(a, ...FIRELIT)
  assert.deepEqual(new Set(mine.map((item) => item.name)), new Set(FIRELIT))
  for (const item of finishes(b, ...FIRELIT))
    assert.ok(!mine.includes(item), `${item.name} is shared`)
  const lit = mine.map((item) => ({ item, shader: compile(item) }))
  for (const { item, shader } of lit) {
    assert.match(shader.fragmentShader, /totalEmissiveRadiance\+=.*firelight/)
    // The running gear still follows the rails, and nothing else moves with it.
    a.setGauge('metre')
    const { x, y } = shader.uniforms.gaugeWarp.value
    if (item.name === 'Chassis') assert.deepEqual([x, y], [a.warp.scale, a.warp.shift])
    else assert.deepEqual([x, y], [1, 0])
    a.setGauge('standard')
  }
  // The light sits at the ashpan, wherever the engine has gone.
  a.root.position.set(40, 6, -12)
  a.root.updateMatrixWorld(true)
  const { firelight, fireAt } = lit[0].shader.uniforms
  const at = (night: number, over: Partial<Controls> = {}) => {
    a.setInterior(night)
    hold(a, run({ throttle: 1, speed: 5, ...over }), 0.2)
    return firelight.value.r
  }
  assert.equal(at(0), 0)
  const dusk = at(0.175)
  const night = at(1)
  assert.ok(night > 10 && dusk < 0.02 * night, `${dusk} at golden hour against ${night}`)
  assert.ok(at(1, { throttle: 0 }) < 0.8 * night)
  near(engineLight(0.5, 1), engineLight(1, 1) / 2)
  const ashpan = a.body.getObjectByName('FireboxGlow')?.getWorldPosition(new Vector3())
  assert.ok(ashpan && fireAt.value.distanceTo(ashpan) < 1e-6)
  // A diesel has no fire to light it.
  const widecab = new VehicleModel('widecab', await stockFile('widecab.glb'))
  widecab.setInterior(1)
  hold(widecab, run({ throttle: 1 }), 0.1)
  for (const item of finishes(widecab, ...FIRELIT))
    assert.ok(!compile(item).uniforms.firelight?.value.r, `${item.name} is lit by a fire`)
  for (const car of [a, b, widecab]) car.dispose()
})

test('the American stock adds one patched program for each set of maps, and the Swiss none', async () => {
  // three.js compiles a program for each patch and each set of maps, and a layout may have
  // eight more than Wintertal (plan 5.2). One patch serves the dials, the fire and the gauge.
  const programs = new Map<string, Set<string>>()
  const kinds = ['northern', 'northerntender', 'widecab', 'daycoach', 'observation', 'hopper']
  for (const kind of kinds as Vehicle[]) {
    const car = new VehicleModel(kind, await bundledFile(`${kind}.glb`))
    car.graft(await bundledFile(`${kind}-detail.glb`))
    car.root.traverse((item) => {
      if (!(item instanceof Mesh)) return
      const { map, normalMap, emissiveMap, transparent } = item.material as MeshStandardMaterial
      const maps = `${transparent} ${!!map} ${!!normalMap} ${emissiveMap?.channel}`
      const patches = programs.get(maps) ?? new Set()
      programs.set(maps, patches.add(item.material.customProgramCacheKey()))
      // The shadow never tells two finishes apart either.
      programs.set('shadow', new Set([item.customDepthMaterial?.customProgramCacheKey() ?? '']))
    })
    car.dispose()
  }
  // Glass, paint, paint with relief, the coaches' lit lining, and one shadow for them all.
  assert.deepEqual([...programs.keys()].sort(), [
    'false true false 1',
    'false true false undefined',
    'false true true undefined',
    'shadow',
    'true false false undefined',
  ])
  for (const [maps, patches] of programs) assert.equal(patches.size, 1, maps)
  const swiss = new VehicleModel('electric', await stockFile('electric.glb'))
  swiss.root.traverse((item) => {
    if (!(item instanceof Mesh) || item.material.name === 'Chassis') return
    assert.doesNotMatch(item.material.customProgramCacheKey(), /firelight|gaugeWarp|dressed/)
  })
  swiss.dispose()
})

test('the ashpan pool is one draw call, laid in layers where it draws straight to the screen', async () => {
  const car = new VehicleModel('northern', await stockFile('northern.glb'))
  car.setInterior(1)
  hold(car, run({ throttle: 1, speed: 5 }), 0.2)
  const pool = car.body.getObjectByName('AshpanPool')
  assert.ok(pool instanceof InstancedMesh)
  const draw = (target: object | null) => {
    const renderer = { getRenderTarget: () => target }
    pool.onBeforeRender(renderer as never, ...([] as unknown as [never, never, never, never, never]))
    return { count: pool.count, red: pool.material.color.r as number }
  }
  const film = draw({})
  assert.equal(film.count, 1)
  assert.ok(film.red > 10, 'a floating-point target takes the light in one layer')
  // The screen clamps each layer at one, so Economy needs several to reach the same light.
  const screen = draw(null)
  assert.ok(screen.count > 1 && screen.red <= 1 && screen.red > 0.5)
  car.dispose()
})
