import assert from 'node:assert/strict'
import test from 'node:test'
import {
  type BufferGeometry,
  Color,
  Group,
  type Object3D,
  Points,
  type ShaderMaterial,
  Vector3,
} from 'three'
import type { Vehicle } from '../src/rail/types.ts'
import { BEATS_PER_TURN, beatPhase, DRIVER_RADIUS } from '../src/stock/beat.ts'
import {
  beatRate,
  DIESEL_CAP,
  FALLBACK_OUTLET,
  type Lighting,
  POINT_CAP,
  pointCap,
  SCENE_CAP,
  STEAM_CAPS,
  smokes,
  Weather,
  WHISTLE_SECONDS,
} from '../src/view/weather.ts'
import { stockFile } from './fixtures/glb.ts'
import { standin } from './fixtures/rig.ts'

/** The sky's light at a time of day, as `Sky` exposes it. */
function light(night = 0): Lighting {
  return {
    night,
    direction: new Vector3(0.6, 0.3, 0.4).normalize(),
    sun: { color: new Color(1, 0.8, 0.6), intensity: 3 * (1 - night) + 0.2 },
    bounce: { color: new Color(0.6, 0.7, 0.9), groundColor: new Color(0.4, 0.3, 0.2), intensity: 1 },
  }
}

type Cloud = Points<BufferGeometry, ShaderMaterial>
function layer(weather: Weather, name: string, index = 0): Cloud {
  const found = weather.root.children.filter(
    (item): item is Cloud => item instanceof Points && item.name === name,
  )[index]
  assert.ok(found, `no ${name} emitter`)
  return found
}
/** Particles an emitter has sent out so far, counted as each takes its slot. */
const sent = new WeakMap<Cloud, { slots: number[]; total: number }>()
function emitted(cloud: Cloud) {
  // A slot's seed and the angle it left at change only when a new particle takes it.
  const form = cloud.geometry.getAttribute('form')
  const slots = Array.from({ length: form.count }, (_, i) => form.getX(i))
  const seen = sent.get(cloud) ?? { slots: slots.map(() => 0), total: 0 }
  const total = seen.total + slots.filter((seed, i) => seed !== seen.slots[i]).length
  sent.set(cloud, { slots, total })
  return total
}
/** Particles an emitter draws now: their slots, positions and opacities. */
function live(cloud: Cloud) {
  const look = cloud.geometry.getAttribute('look')
  const pos = cloud.geometry.getAttribute('position')
  const out: { slot: number; at: Vector3; size: number; alpha: number; soot: number }[] = []
  for (let i = 0; i < cloud.geometry.drawRange.count && i < look.count; i++)
    if (look.getX(i) > 0)
      out.push({
        slot: i,
        at: new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)),
        size: look.getX(i),
        alpha: look.getY(i),
        soot: look.getZ(i),
      })
  return out
}

/** A posed engine: its root turned and moved, so markers sit somewhere other than at rest. */
async function engine(kind: Vehicle, file?: string) {
  const root = file ? (await stockFile(file)).clone() : standin(kind)
  const holder = new Group()
  holder.add(root)
  holder.position.set(120, 31, -44)
  holder.rotation.y = 0.7
  holder.updateMatrixWorld(true)
  const body = root.getObjectByName('Body') as Object3D
  return { car: { body, kind }, body, holder }
}
const marker = (body: Object3D, name: string) =>
  (body.getObjectByName(name) as Object3D).getWorldPosition(new Vector3())
const upOf = (body: Object3D) => new Vector3().setFromMatrixColumn(body.matrixWorld, 1).normalize()
const sideOf = (body: Object3D) => new Vector3().setFromMatrixColumn(body.matrixWorld, 2).normalize()

test('flakes are seasonal and can disappear in a tunnel, in Build or with reduced motion', () => {
  const summer = new Weather(false)
  assert.equal(summer.root.children.length, 0)
  const winter = new Weather(true)
  const flakes = winter.root.children[0]
  assert.ok(flakes instanceof Points)
  winter.frame(12, light(0.7), 850, 0)
  assert.equal(flakes.visible, false)
  winter.frame(15, light(0.9), 1170, 0.8)
  assert.equal(flakes.visible, true)
  assert.equal(flakes.material.uniforms.pixels.value, 1170)
  assert.equal(flakes.material.uniforms.density.value, 0.8)
  assert.equal(flakes.material.uniforms.seconds.value, 15)
  assert.equal(flakes.material.uniforms.night.value, 0.9)
  winter.dispose()
  summer.dispose()
})

test('No. 241 keeps its fixed outlet and releases bounded buffers on replacement', () => {
  const weather = new Weather(false)
  const body = new Group()
  body.position.set(40, 5, -6)
  const diesel = { body, kind: 'diesel' as const }
  weather.engine(diesel, 0.14, { speed: 0, throttle: 0, travel: 0 })
  const cloud = layer(weather, 'pulses')
  const pos = cloud.geometry.getAttribute('position')
  // The diesel has no Exhaust marker, so the plume leaves No. 241's own outlet.
  assert.ok(Math.abs(pos.getX(0) - (40 + FALLBACK_OUTLET[0])) < 0.01)
  assert.ok(Math.abs(pos.getY(0) - (5 + FALLBACK_OUTLET[1])) < 0.05)
  assert.ok(Math.abs(pos.getZ(0) - (-6 + FALLBACK_OUTLET[2])) < 0.01)
  const initial = pos.getY(0)
  body.position.x += 12
  weather.engine(diesel, 0.14, { speed: 12, throttle: 0.9, travel: 12 })
  assert.ok(pos.getY(0) > initial)
  assert.ok(pos.getX(1) - pos.getX(0) > 11)
  for (let i = 0; i < 160; i++)
    weather.engine(diesel, 0.1, { speed: 15, throttle: 1, travel: 12 + i })
  assert.equal(weather.root.children.length, 1)
  assert.equal(pos.count, DIESEL_CAP)
  assert.equal(cloud.geometry.drawRange.count, DIESEL_CAP)
  const owner = new Group()
  owner.add(weather.root)
  let disposed = 0
  cloud.geometry.addEventListener('dispose', () => disposed++)
  cloud.material.addEventListener('dispose', () => disposed++)
  weather.dispose()
  assert.equal(disposed, 2)
  assert.equal(owner.children.length, 0)
})

/** A GLSL expression from a shader as a function of the names it reads. */
function glsl(source: string, pattern: RegExp, ...names: string[]) {
  const [, expression] = pattern.exec(source) ?? assert.fail(`no ${pattern} in the shader`)
  const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
  const smoothstep = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
  }
  const js = expression
    .replaceAll('projectionMatrix[1][1]', 'lens')
    .replaceAll('float(gl_VertexID)', 'slot')
    .replaceAll('length(gl_PointCoord-.5)', 'radius')
    .replaceAll('max(', 'Math.max(')
  const body = new Function('clamp', 'smoothstep', 'fract', ...names, `return ${js}`)
  return (...values: number[]): number =>
    body(clamp, smoothstep, (x: number) => x - Math.floor(x), ...values)
}

// The Swiss trains keep the look they had before the American stock came. Every number in
// the next two tests was recorded from the plume at 467e69b, before T8 changed this file.
test('No. 241 keeps its old plume: size, 130 px cap, fade and colour', () => {
  const weather = new Weather(false)
  weather.engine({ body: new Group(), kind: 'diesel' }, 0.14, { speed: 0, throttle: 0, travel: 0 })
  const { vertexShader, fragmentShader, uniforms } = layer(weather, 'pulses').material
  const close = (value: number, want: number, tolerance: number, what: string) =>
    assert.ok(Math.abs(value - want) < tolerance, `${what} is ${value}, and was ${want}`)
  const seed = glsl(vertexShader, /float seed=([^;]+);/, 'slot')
  const size = glsl(vertexShader, /gl_PointSize=([^;]+);/, 'pixels', 'lens', 'age', 'seed', 'z')
  // Slot, age and distance, on a screen 900 px high through a lens of 1.8.
  for (const [slot, age, z, want] of [
    [0, 0, 20, 13.77],
    [1, 0.4, 20, 46.167],
    [7, 1, 20, 81.764],
    [12, 1.5, 60, 40.595],
    [30, 1.8, 20, 130],
    [5, 1.9, 8, 130],
    [3, 0, 400, 1],
  ])
    close(size(900, 1.8, age, seed(slot), z), want, 0.001, `slot ${slot} at ${age} s and ${z} m`)
  const opacity = glsl(vertexShader, /opacity=([^;]+);/, 'age', 'load', 'z')
  for (const [age, load, z, want] of [
    [0, 0, 20, 0.066],
    [0.12, 1, 20, 0.196],
    [0.6, 0.5, 20, 0.10802],
    [1.2, 1, 20, 0.06899],
    [1.92, 1, 20, 0],
    [0.12, 1, 2.7, 0.098],
    [0.12, 1, 1.4, 0],
  ])
    close(opacity(age, load, z), want, 1e-5, `opacity at ${age} s, load ${load} and ${z} m`)
  const falloff = glsl(fragmentShader, /float f=([^;]+);/, 'radius')
  const alpha = glsl(fragmentShader, /float a=([^;]+);/, 'opacity', 'f')
  for (const [radius, want] of [
    [0, 1],
    [0.125, 0.8438],
    [0.25, 0.5],
    [0.4, 0.104],
    [0.5, 0],
  ])
    close(alpha(1, falloff(radius)), want, 1e-4, `the disc at ${radius}`)
  assert.match(fragmentShader, /mix\(vec3\(\.51,\.48,\.44\),vec3\(\.095,\.109,\.14\),night\)/)
  // A phone, Economy and a slow laptop never changed it.
  for (const [quality, cap] of [
    ['economy', 96],
    ['studio', 256],
  ] as const) {
    weather.frame(0, light(0.3), 900, 0, quality, cap)
    assert.equal(layer(weather, 'pulses').geometry.drawRange.count, 54)
  }
  assert.deepEqual(Object.keys(uniforms).sort(), ['load', 'night', 'pixels'])
  assert.deepEqual([uniforms.night.value, uniforms.pixels.value], [0.3, 900])
  weather.dispose()
})

test('No. 241 keeps its old motion: rate, rise, drift and load', () => {
  const weather = new Weather(false)
  const body = new Group()
  body.position.set(40, 5, -6)
  body.rotation.y = 0.4
  for (let i = 0; i < 150; i++) {
    body.position.x += 0.1
    body.updateMatrixWorld(true)
    weather.engine({ body, kind: 'diesel' }, 1 / 60, { speed: 6, throttle: 0.8, travel: i / 10 })
  }
  const { geometry, material } = layer(weather, 'pulses')
  const at = geometry.getAttribute('position')
  const age = geometry.getAttribute('age')
  assert.ok(Math.abs(material.uniforms.load.value - 0.577143) < 1e-6)
  let sent = 0
  for (let i = 0; i < age.count; i++) if (age.getX(i) < 4) sent++
  assert.equal(sent, 37)
  for (const [slot, x, y, z, seconds] of [
    [0, 41.4845, 11.6673, -5.7243, 2.4],
    [9, 44.625, 11.1681, -5.7614, 1.8333],
    [20, 48.6039, 10.3179, -6.1262, 1.1],
    [33, 53.4093, 9.015, -5.8808, 0.2333],
  ]) {
    const off = Math.hypot(at.getX(slot) - x, at.getY(slot) - y, at.getZ(slot) - z)
    assert.ok(off < 5e-4, `pulse ${slot} is ${off} m from where it was`)
    assert.ok(Math.abs(age.getX(slot) - seconds) < 1e-4)
  }
  weather.dispose()
})

test('the wide cab exhausts from its own Exhaust marker', async () => {
  const weather = new Weather(false)
  const { car, body } = await engine('widecab', 'widecab.glb')
  weather.engine(car, 0.14, { speed: 0, throttle: 0, travel: 0 })
  const [first] = live(layer(weather, 'exhaust'))
  const outlet = marker(body, 'Exhaust')
  assert.ok(first.at.distanceTo(outlet) < 0.06, `${first.at.toArray()} vs ${outlet.toArray()}`)
  weather.dispose()
  // It idles on a thin haze and works on a dark one.
  const haze = (throttle: number) => {
    const board = new Weather(false)
    for (let i = 0; i < 90; i++)
      board.engine(car, 1 / 60, { speed: 6, throttle, travel: (i * 6) / 60 })
    const found = live(layer(board, 'exhaust'))
    board.dispose()
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
    return { alpha: mean(found.map((p) => p.alpha)), soot: mean(found.map((p) => p.soot)) }
  }
  const idle = haze(0)
  const working = haze(1)
  assert.ok(working.alpha > 3 * idle.alpha, `${working.alpha} against ${idle.alpha}`)
  assert.ok(working.soot > 1.5 * idle.soot)
})

test('every American engine smokes, and a Swiss diesel only at the head of its train', () => {
  assert.ok(smokes('diesel', 0))
  assert.ok(!smokes('diesel', 1), 'a second Swiss diesel never smoked')
  for (const kind of ['northern', 'widecab'] as const)
    assert.ok(smokes(kind, 0) && smokes(kind, 1), `a second ${kind} smokes`)
  for (const kind of ['coach', 'daycoach', 'northerntender'] as const)
    assert.ok(!smokes(kind, 0) && !smokes(kind, 1))
})

test('electric engines and cars make no smoke', async () => {
  const weather = new Weather(false)
  for (const kind of ['electric', 'coach', 'daycoach', 'northerntender'] as const)
    weather.engine({ body: standin(kind), kind }, 0.1, { speed: 5, throttle: 1, travel: 3 })
  assert.equal(weather.root.children.length, 0)
  assert.deepEqual(weather.particles, { live: 0, allowed: 0 })
})

test('a steam engine steams from its Stack, cylinder cock and Whistle markers', async () => {
  const weather = new Weather(false)
  const { car, body } = await engine('northern', 'northern.glb')
  // Standing with the throttle shut, the blower keeps a wisp at the stack mouth.
  const until = (name: string, run: { speed: number; throttle: number; travel: number }) => {
    for (let i = 0; i < 40; i++) {
      weather.engine(car, 0.1, run)
      const cloud = weather.root.children.find((item) => item.name === name)
      if (cloud instanceof Points && live(cloud).length) return live(cloud)
    }
    assert.fail(`${name} never emitted`)
  }
  const [wisp] = until('stack', { speed: 0, throttle: 0, travel: 0 })
  const stack = marker(body, 'Stack')
  assert.ok(wisp.at.distanceTo(stack.clone().addScaledVector(upOf(body), 0.2)) < 1e-4)
  assert.ok(wisp.soot < 0.2, 'a standing engine shows clean steam')
  // Starting off, the cylinder cocks blow out to the sides of the cylinders.
  const cocks = layer(weather, 'cocks')
  assert.equal(live(cocks).length, 0)
  const blown = until('cocks', { speed: 0.4, throttle: 0.5, travel: 0.12 })
  const outlets = ['CockR', 'CockL'].map((name, i) =>
    marker(body, name).addScaledVector(sideOf(body), i === 0 ? 0.1 : -0.1),
  )
  for (const puff of blown) assert.ok(Math.min(...outlets.map((at) => at.distanceTo(puff.at))) < 1e-4)
  // Each press of the whistle blows steam from its mouth for as long as the sound lasts.
  const whistle = layer(weather, 'whistle')
  assert.equal(live(whistle).length, 0)
  weather.whistle(car)
  const mouth = marker(body, 'Whistle').addScaledVector(upOf(body), 0.08)
  let first = 0
  let last = 0
  for (let t = 0; t < 3; t += 0.05) {
    const seeded = emitted(whistle)
    weather.engine(car, 0.05, { speed: 0.4, throttle: 0.5, travel: 0.16 })
    if (emitted(whistle) === seeded) continue
    if (!first) {
      // The first puff leaves the whistle's mouth.
      first = t + 0.05
      const [puff] = live(whistle)
      assert.ok(puff.at.distanceTo(mouth) < 1e-4)
    }
    last = t + 0.05
  }
  assert.ok(first <= 0.05 + 1e-9)
  assert.ok(Math.abs(last - WHISTLE_SECONDS) < 0.15, `blew for ${last} s`)
  weather.dispose()
})

test('the stack puffs four times for each turn of the drivers, on the beat the sound uses', async () => {
  assert.equal(BEATS_PER_TURN, 4)
  assert.equal(DRIVER_RADIUS, 0.889)
  // Beats fall where the wheels have turned a quarter, from the same travel and radius.
  assert.equal(Math.floor(beatPhase((2 * Math.PI * DRIVER_RADIUS) / 4 + 1e-9)), 1)
  assert.ok(Math.abs(beatRate(20) - 20 / ((2 * Math.PI * DRIVER_RADIUS) / 4)) < 1e-9)
  for (const speed of [2, 8, 20, -6]) {
    const weather = new Weather(false)
    const { car } = await engine('northern')
    const dt = 1 / 60
    const turn = 2 * Math.PI * DRIVER_RADIUS
    let travel = 0.01 * Math.sign(speed)
    weather.engine(car, 0, { speed, throttle: 0.6, travel })
    const stack = layer(weather, 'stack')
    let puffs = 0
    while (Math.abs(travel) < 3 * turn + 0.01) {
      const seeded = emitted(stack)
      travel += speed * dt
      weather.engine(car, dt, { speed, throttle: 0.6, travel })
      if (emitted(stack) > seeded) puffs++
    }
    assert.equal(puffs, 12, `${puffs} puffs in three turns at ${speed} m/s`)
    // A closed throttle admits no steam, so the beats bring no puffs: in a second of
    // drifting only the blower's wisp leaves the stack, twice or so.
    const drifting = emitted(stack)
    for (let i = 0; i < 60; i++) {
      travel += speed * dt
      weather.engine(car, dt, { speed, throttle: 0, travel })
    }
    assert.ok(emitted(stack) - drifting <= 3, `${emitted(stack) - drifting} left drifting`)
    weather.dispose()
  }
})

test('the stack works harder and darker with the throttle open, and glows from the fire at night', async () => {
  const puffs = async (throttle: number, night: number) => {
    const weather = new Weather(false)
    weather.frame(0, light(night), 1000, 0)
    const { car } = await engine('northern')
    let travel = 0.01
    weather.engine(car, 0, { speed: 6, throttle, travel })
    for (let i = 0; i < 40; i++) {
      travel += 6 / 60
      weather.engine(car, 1 / 60, { speed: 6, throttle, travel })
    }
    const cloud = layer(weather, 'stack')
    const look = cloud.geometry.getAttribute('look')
    const found = live(cloud)
    const heat = Math.max(...found.map((p) => look.getW(p.slot)))
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
    const soot = mean(found.map((p) => p.soot))
    const alpha = Math.max(...found.map((p) => p.alpha))
    weather.dispose()
    return { heat, soot, alpha }
  }
  const light0 = await puffs(0.2, 0)
  const hard = await puffs(1, 0)
  const night = await puffs(1, 1)
  // Light work leaves clean steam. Hard work leaves dark, dense coal smoke.
  assert.ok(light0.soot < 0.25, `light work is ${light0.soot} soot`)
  assert.ok(hard.soot > 0.6, `hard work is ${hard.soot} soot`)
  assert.ok(hard.alpha > 1.5 * light0.alpha)
  assert.equal(hard.heat, 0)
  assert.ok(night.heat > 0.1)
})

test('particle caps: 96, 32 and 16 for steam, halved in Economy, 54 for a diesel, 400 in all', async () => {
  const weather = new Weather(false)
  const { car } = await engine('northern')
  weather.engine(car, 0, { speed: 0, throttle: 0, travel: 0 })
  const caps = () =>
    ['stack', 'cocks', 'whistle'].map((name) => layer(weather, name).geometry.drawRange.count)
  for (const quality of ['auto', 'fine', 'studio'] as const) {
    weather.frame(0, light(), 1000, 0, quality)
    assert.deepEqual(caps(), [STEAM_CAPS.stack, STEAM_CAPS.cocks, STEAM_CAPS.whistle])
  }
  weather.frame(0, light(), 1000, 0, 'economy')
  assert.deepEqual(caps(), [48, 16, 8])
  const diesel = { body: standin('widecab'), kind: 'widecab' as const }
  weather.engine(diesel, 0, { speed: 0, throttle: 0, travel: 0 })
  assert.equal(layer(weather, 'exhaust').geometry.drawRange.count, DIESEL_CAP)
  assert.equal(weather.particles.allowed, 72 + DIESEL_CAP)
  // Working flat out in Economy, no emitter ever holds more than it is allowed.
  let travel = 0
  for (let i = 0; i < 600; i++) {
    travel += 20 / 60
    weather.engine(car, 1 / 60, { speed: 20, throttle: 1, travel })
    weather.engine(diesel, 1 / 60, { speed: 18, throttle: 1, travel })
    if (i === 30) weather.whistle(car)
    for (const name of ['stack', 'cocks', 'whistle', 'exhaust']) {
      const cloud = layer(weather, name)
      assert.ok(live(cloud).length <= cloud.geometry.drawRange.count)
    }
  }
  assert.ok(live(layer(weather, 'stack')).length > 30, 'the plume fills its budget at speed')
  weather.frame(0, light(), 1000, 0, 'studio')
  // Double heading and more: the scene never holds more than 400.
  for (let i = 0; i < 3; i++) {
    const more = { body: standin('northern'), kind: 'northern' as const }
    weather.engine(more, 0, { speed: 0, throttle: 0, travel: 0 })
  }
  assert.equal(weather.particles.allowed, SCENE_CAP)
  let held = 0
  for (const item of weather.root.children)
    if (item instanceof Points) held += item.geometry.drawRange.count
  assert.equal(held, SCENE_CAP)
  weather.dispose()
})

test('each emitter is one Points draw call with a procedural disc no larger than its cap', async () => {
  const weather = new Weather(false)
  const { car } = await engine('northern')
  for (let i = 0; i < 5; i++) weather.engine(car, 0.15, { speed: 0, throttle: 0, travel: 0 })
  const clouds = weather.root.children.filter((item) => item instanceof Points) as Cloud[]
  assert.equal(clouds.length, 3)
  for (const cloud of clouds) {
    const { uniforms, vertexShader, fragmentShader, depthWrite, transparent } = cloud.material
    // The upper bound is the cap times a share of at most one, different for each puff.
    assert.match(vertexShader, /float size=clamp\(px,1\.,cap\*\(\.82\+\.18\*fract\(/)
    assert.match(vertexShader, /gl_PointSize=size;/)
    // An emitter starts at the small cap and takes the screen's with each frame.
    assert.equal(uniforms.cap.value, POINT_CAP.small)
    assert.doesNotMatch(fragmentShader, /texture|sampler/)
    assert.ok(!Object.values(uniforms).some((u) => u.value?.isTexture))
    assert.equal(depthWrite, false)
    assert.equal(transparent, true)
  }
  // An emitter with nothing alive draws nothing.
  assert.equal(layer(weather, 'stack').visible, true)
  assert.equal(layer(weather, 'whistle').visible, false)
  // The smoke takes the sky's light.
  weather.frame(0, light(0), 1234, 0)
  const u = layer(weather, 'stack').material.uniforms
  assert.equal(u.pixels.value, 1234)
  assert.ok(u.sunlight.value.r > 2)
  weather.frame(0, light(1), 1234, 0)
  assert.ok(u.sunlight.value.r < 0.3)
  weather.frame(0, light(1), 1234, 0, 'studio', pointCap('studio', false))
  for (const cloud of clouds) assert.equal(cloud.material.uniforms.cap.value, 256)
  weather.dispose()
})

test('puffs are capped at 96 px on phones and in Economy, and at 256 px on a desktop', () => {
  assert.deepEqual(POINT_CAP, { small: 96, large: 256 })
  for (const quality of ['auto', 'fine', 'studio'] as const) {
    assert.equal(pointCap(quality, false), 256)
    assert.equal(pointCap(quality, true), 96)
  }
  assert.equal(pointCap('economy', false), 96)
  assert.equal(pointCap('economy', true), 96)
  // As a slow laptop makes Auto lower its resolution, the cap steps down with it.
  const steps = [1, 0.93, 0.85, 0.75, 0.65].map((scale) => pointCap('auto', false, scale))
  assert.deepEqual(steps, [256, 224, 187, 142, 96])
})

test('puffs roll, tear and vary as they age, more freely where the cap lets them open out', async () => {
  const plume = async (cap: number) => {
    const weather = new Weather(false)
    const { car } = await engine('northern')
    let travel = 0.01
    weather.engine(car, 0, { speed: 8, throttle: 0.8, travel })
    weather.frame(0, light(), 1000, 0, 'studio', cap)
    const cloud = layer(weather, 'stack')
    const form = cloud.geometry.getAttribute('form')
    const step = () => {
      travel += 8 / 60
      weather.engine(car, 1 / 60, { speed: 8, throttle: 0.8, travel })
    }
    for (let i = 0; i < 90; i++) step()
    const puffs = live(cloud)
    const before = puffs.map(({ slot }) => [form.getX(slot), form.getY(slot), form.getW(slot)])
    for (let i = 0; i < 6; i++) step()
    let rolled = 0
    for (const [i, { slot }] of puffs.entries()) {
      const [seed, angle, share] = before[i]
      if (form.getX(slot) !== seed || cloud.geometry.getAttribute('look').getX(slot) === 0) continue
      if (Math.abs(form.getY(slot) - angle) > 1e-3) rolled++
      assert.ok(form.getW(slot) > share, 'its share of life grows, which tears it')
    }
    assert.ok(rolled > puffs.length / 2, `${rolled} of ${puffs.length} roll`)
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values)
    assert.ok(spread(puffs.map((p) => p.size)) > 1)
    assert.ok(spread(puffs.map((p) => p.alpha)) > 0.2)
    assert.ok(spread(puffs.map((p) => p.soot)) > 0.2)
    const { wear } = cloud.material.uniforms
    weather.dispose()
    return wear.value as number
  }
  assert.ok((await plume(256)) > (await plume(96)))
})
