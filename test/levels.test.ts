import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Object3D, PerspectiveCamera } from 'three'
import type { Vehicle } from '../src/rail/types.ts'
import type { Cost, Level } from '../src/stock/index.ts'
import {
  ALLOWANCES,
  allowance,
  type Candidate,
  choose,
  type Frame,
  FULL_SIZE,
  LevelPicker,
  MIDDLE_SIZE,
  type Pickable,
  sized,
  sizeOnScreen,
} from '../src/stock/levels.ts'
import { RIG } from './fixtures/rig.ts'

// The level picker of plan 2.7.2: thresholds, hysteresis, the rate limit, the caps for each
// setting and device, the whole-scene limits and the cab and shadow cases.

test('size on screen matches the plan: the Northern broadside in the following camera, a coach far off', () => {
  // Auto on the M2 draws 2059 × 1067 pixels; the following camera has a 34° lens at 44 m.
  const northern = sizeOnScreen(19.2, 1067, 34, 44)
  assert.ok(Math.abs(northern - 760) < 3, `${northern} px`)
  assert.equal(sized(northern), 'full')
  const coach = sizeOnScreen(25.9, 1067, 34, 150)
  assert.ok(Math.abs(coach - 300) < 3, `${coach} px`)
  assert.equal(sized(coach), 'middle')
  // Twice as far is half as large.
  assert.ok(Math.abs(sizeOnScreen(25.9, 1067, 34, 300) - coach / 2) < 1e-9)
})

test('a car with no level yet takes full from 520 px, middle from 110 px and far below', () => {
  assert.equal(sized(FULL_SIZE), 'full')
  assert.equal(sized(FULL_SIZE - 0.01), 'middle')
  assert.equal(sized(MIDDLE_SIZE), 'middle')
  assert.equal(sized(MIDDLE_SIZE - 0.01), 'far')
  assert.equal(sized(0), 'far')
})

test('a car moves finer at 1.1 times a threshold and coarser at the threshold over 1.1', () => {
  // Middle to full at 572 px, and back at 472.7 px.
  assert.equal(sized(571.9, 'middle'), 'middle')
  assert.equal(sized(572.1, 'middle'), 'full')
  assert.equal(sized(472.8, 'full'), 'full')
  assert.equal(sized(472.6, 'full'), 'middle')
  // Far to middle at 121 px, and back at 100 px.
  assert.equal(sized(120.9, 'far'), 'far')
  assert.equal(sized(121.1, 'far'), 'middle')
  assert.equal(sized(100.1, 'middle'), 'middle')
  assert.equal(sized(99.9, 'middle'), 'far')
  // A large jump crosses both thresholds at once.
  assert.equal(sized(90, 'full'), 'far')
  assert.equal(sized(600, 'far'), 'full')
  // Inside the band a car keeps whichever level it has.
  for (const size of [480, 520, 560])
    for (const level of ['full', 'middle'] as Level[]) assert.equal(sized(size, level), level)
})

test('the setting and the device cap the level and set the scene limits', () => {
  for (const phone of [false, true]) {
    assert.deepEqual(allowance('studio', phone), ALLOWANCES.studio)
    assert.deepEqual(allowance('fine', phone, 0.65), ALLOWANCES.studio)
    assert.deepEqual(allowance('economy', phone), ALLOWANCES.phone)
  }
  assert.deepEqual(ALLOWANCES.studio, { highest: 'full', triangles: 1_200_000, calls: 500 })
  assert.deepEqual(allowance('auto', false), { highest: 'full', triangles: 750_000, calls: 400 })
  assert.deepEqual(allowance('auto', true), { highest: 'middle', triangles: 150_000, calls: 160 })
  // Auto takes the phone row while its adaptive resolution is at 0.85 or lower, and recovers.
  assert.equal(allowance('auto', false, 0.93), ALLOWANCES.laptop)
  assert.equal(allowance('auto', false, 0.85), ALLOWANCES.phone)
  assert.equal(allowance('auto', false, 0.75), ALLOWANCES.phone)
  assert.equal(allowance('auto', false, 1), ALLOWANCES.laptop)
})

const flat =
  (triangles: number, calls = 10) =>
  () => ({ triangles, calls })
const car = (size: number, options: Partial<Candidate> = {}): Candidate => ({
  size,
  visible: true,
  distance: 50,
  cab: false,
  held: false,
  cost: flat(1000),
  ...options,
})

test('a car takes the level its size asks for, capped at the highest the row allows', () => {
  const cars = [car(900), car(300), car(40)]
  assert.deepEqual(choose(cars, ALLOWANCES.studio), ['full', 'middle', 'far'])
  assert.deepEqual(choose(cars, ALLOWANCES.laptop), ['full', 'middle', 'far'])
  assert.deepEqual(choose(cars, ALLOWANCES.phone), ['middle', 'middle', 'far'])
})

test('in the cab the driven locomotive takes the highest level allowed whatever its size', () => {
  for (const [limit, level] of [
    [ALLOWANCES.studio, 'full'],
    [ALLOWANCES.phone, 'middle'],
  ] as const) {
    const [engine] = choose([car(1, { cab: true, visible: false })], limit)
    assert.equal(engine, level)
  }
  // The engine is counted first, so the scene limit never drops it.
  const tight = { highest: 'full', triangles: 100_000, calls: 400 } as const
  const levels = choose(
    [car(5000, { cost: flat(90_000) }), car(10, { cab: true, cost: flat(90_000) })],
    tight,
  )
  assert.deepEqual(levels, ['far', 'full'])
})

test('a car that only casts a shadow draws far, or middle within 60 m of the camera', () => {
  const levels = choose(
    [
      car(2000, { visible: false, distance: 59.9 }),
      car(2000, { visible: false, distance: 60 }),
      car(10, { visible: false, distance: 20 }),
    ],
    ALLOWANCES.studio,
  )
  assert.deepEqual(levels, ['middle', 'far', 'middle'])
  // Shadow casters are not stock on screen: they take no share of the scene limit.
  const budget = { highest: 'full', triangles: 1000, calls: 400 } as const
  const seen = choose(
    [car(10, { visible: false, distance: 10, cost: flat(5000) }), car(900, { cost: flat(1000) })],
    budget,
  )
  assert.deepEqual(seen, ['middle', 'full'])
})

test('the scene limit is taken from the largest car down, dropping a level at a time to far', () => {
  const costs: Record<Level, Cost> = {
    full: { triangles: 300_000, calls: 96 },
    middle: { triangles: 46_000, calls: 42 },
    far: { triangles: 10_000, calls: 16 },
  }
  const engine = (size: number) => car(size, { cost: (level) => costs[level] })
  // Four full Northerns fill the Studio limit exactly. The smallest one is left with no room
  // even at middle, so it drops two levels to far.
  const five = choose([700, 900, 800, 1000, 600].map(engine), ALLOWANCES.studio)
  assert.deepEqual(five, ['full', 'full', 'full', 'full', 'far'])
  // Two full Northerns fit Auto on a laptop; the next falls to middle.
  const auto = choose([1000, 900, 800].map(engine), ALLOWANCES.laptop)
  assert.deepEqual(auto, ['full', 'full', 'middle'])
  // Draw calls count as well as triangles: four full levels take 384 of Auto's 400 calls,
  // which leaves room for one far level (16 calls). Beyond it far is the floor.
  const many = choose(
    Array.from({ length: 9 }, () => car(900, { cost: (l) => ({ ...costs[l], triangles: 1 }) })),
    ALLOWANCES.laptop,
  )
  assert.deepEqual(many, ['full', 'full', 'full', 'full', 'far', 'far', 'far', 'far', 'far'])
  // Far is the floor even when the scene is full.
  const crowd = choose(
    Array.from({ length: 30 }, () => engine(50)),
    ALLOWANCES.phone,
  )
  assert.ok(crowd.every((level) => level === 'far'))
})

test('the whole Laurel Gap Limited fits the phone limit at the middle budgets', () => {
  const kinds = ['northern', 'northerntender', 'daycoach', 'daycoach', 'observation'] as const
  const costs = kinds.map((kind) => {
    const budgets = RIG[kind].budgets
    assert.ok(budgets)
    return (level: Level): Cost => ({
      triangles: budgets[level].triangles,
      calls: budgets[level].drawCalls,
    })
  })
  // The engine leads in both the outside view and its own cab, where it is counted first.
  for (const cab of [false, true]) {
    const train = costs.map((cost, i) => car(500 - 50 * i, { cost, cab: cab && i === 0 }))
    assert.deepEqual(
      choose(train, ALLOWANCES.phone),
      kinds.map(() => 'middle'),
    )
  }
})

test('a car that changed level under half a second ago keeps it, inside or over the limit', () => {
  const levels = choose(
    [
      car(900, { current: 'full', held: true, cost: flat(200_000) }),
      car(800, { current: 'middle', held: true }),
      car(300, { cost: flat(10_000) }),
    ],
    ALLOWANCES.phone,
  )
  // Held cars stay put, even above the row's cap and limit; a smaller car fits around them,
  // here at far, since even its middle level would pass the limit they already use.
  assert.deepEqual(levels, ['full', 'middle', 'far'])
})

// The stateful picker, frame by frame, with stand-in cars on a camera.

type Fake = Pickable & { levels: Level[]; length: number }
function fake(kind: Vehicle, x: number, z = 0, cost: Record<Level, Cost> | undefined = undefined) {
  const root = new Group()
  const body = new Object3D()
  root.add(body)
  body.position.set(x, 0, z)
  root.updateMatrixWorld(true)
  const levels: Level[] = []
  const result = {
    kind,
    root,
    body,
    levels,
    length: 0,
    setLevel(level: Level) {
      levels.push(level)
    },
    cost(level: Level) {
      return cost?.[level] ?? { triangles: 10_000, calls: 10 }
    },
  }
  return result as unknown as Fake
}

function rig() {
  const camera = new PerspectiveCamera(34, 2, 0.2, 2000)
  const aim = (x: number, z: number) => {
    camera.position.set(x, 2, z)
    camera.lookAt(0, 1, 0)
    camera.updateMatrixWorld()
  }
  aim(0, 44)
  return { camera, aim }
}

function frameOf(camera: PerspectiveCamera, options: Partial<Frame> = {}): Frame {
  return {
    camera,
    height: 1067,
    quality: 'auto',
    adaptive: 1,
    phone: false,
    view: 'follow',
    dt: 1 / 60,
    table: TABLE,
    pictures: 0,
    ...options,
  }
}
const TABLE = {}

/** A coach's distance from the camera for a size on screen. */
const at = (size: number) => (25.9 * 1067) / (2 * Math.tan((34 * Math.PI) / 360) * size)

test('a car on screen changes level at most once every half second', () => {
  // The camera stands still and the coach runs away from it, so nothing here is a cut.
  const camera = new PerspectiveCamera(34, 2, 0.2, 5000)
  camera.lookAt(0, 0, -1)
  camera.updateMatrixWorld()
  const coach = fake('daycoach', 0, -at(800))
  const picker = new LevelPicker({ needs: () => false, fetch: () => false })
  picker.update([coach], frameOf(camera))
  assert.deepEqual(coach.levels, ['full'])
  const run = (size: number, seconds: number) => {
    const frames = Math.round(seconds * 60)
    const start = -coach.body.position.z
    for (let i = 1; i <= frames; i++) {
      coach.body.position.z = -(start + ((at(size) - start) * i) / frames)
      picker.update([coach], frameOf(camera))
    }
  }
  run(400, 0.3)
  assert.deepEqual(coach.levels, ['full'], 'held at full for the first half second')
  run(400, 0.25)
  assert.deepEqual(coach.levels, ['full', 'middle'], 'then it may drop')
  run(90, 0.2)
  assert.deepEqual(coach.levels, ['full', 'middle'], 'and holds middle for another half second')
  run(90, 0.35)
  assert.deepEqual(coach.levels, ['full', 'middle', 'far'])
})

test('a camera cut, a new view or a new layout picks again at once', () => {
  const { camera, aim } = rig()
  const coach = fake('daycoach', 0)
  const picker = new LevelPicker({ needs: () => false, fetch: () => false })
  aim(0, at(800))
  picker.update([coach], frameOf(camera))
  // A cut far away: a jump of more than 10 m in one frame.
  aim(0, at(300))
  picker.update([coach], frameOf(camera))
  assert.deepEqual(coach.levels, ['full', 'middle'])
  // Back close at once on a new view.
  aim(0, at(300) - 5)
  picker.update([coach], frameOf(camera, { view: 'trackside' }))
  aim(0, at(800))
  picker.update([coach], frameOf(camera, { view: 'trackside' }))
  // The last move was a cut (more than 10 m) as well, so no hold applied there either.
  assert.deepEqual(coach.levels, ['full', 'middle', 'full'])
  // A layout change brings new cars, which take their level in their first frame.
  const next = fake('daycoach', 0)
  picker.update([next], frameOf(camera, { table: {}, view: 'trackside' }))
  assert.deepEqual(next.levels, ['full'])
  // A change of setting picks again at once as well.
  picker.update([next], frameOf(camera, { table: {}, view: 'trackside', quality: 'economy' }))
  assert.deepEqual(next.levels, ['full', 'middle'])
})

test('a car switched off screen is not held when it comes back into view', () => {
  const { camera } = rig()
  const coach = fake('daycoach', 0)
  const picker = new LevelPicker({ needs: () => false, fetch: () => false })
  // 70 m away the coach is 645 px across: full detail.
  camera.position.set(0, 2, 70)
  camera.lookAt(0, 1, 0)
  camera.updateMatrixWorld()
  picker.update([coach], frameOf(camera))
  // Turn the camera away without moving it: the coach only casts a shadow, beyond 60 m.
  camera.lookAt(0, 1, 140)
  camera.updateMatrixWorld()
  picker.update([coach], frameOf(camera))
  assert.deepEqual(coach.levels, ['full', 'far'])
  // Turning back within the half second shows it at full at once.
  camera.lookAt(0, 1, 0)
  camera.updateMatrixWorld()
  picker.update([coach], frameOf(camera))
  assert.deepEqual(coach.levels, ['full', 'far', 'full'])
})

test('each car switches in a single call, and only when its level changes', () => {
  const { camera } = rig()
  const cars = [fake('northern', 0), fake('daycoach', 30), fake('hopper', -400)]
  const picker = new LevelPicker({ needs: () => false, fetch: () => false })
  for (let i = 0; i < 10; i++) picker.update(cars, frameOf(camera))
  for (const item of cars) assert.equal(item.levels.length, 1, item.kind)
})

test('detail files load after the first picture, one at a time, largest car first', () => {
  const { camera } = rig()
  const near = fake('northern', 0)
  const mid = fake('daycoach', 0, -120)
  const behind = fake('hopper', 0, 200)
  const cars = [behind, mid, near]
  const fetched: Pickable[] = []
  let busy = false
  const pending = new Set<Pickable>(cars)
  const picker = new LevelPicker({
    needs: (item) => pending.has(item),
    fetch: (item) => {
      if (busy) return false
      busy = true
      fetched.push(item)
      pending.delete(item)
      return true
    },
  })
  // The first frame of a layout comes before its first picture.
  picker.update(cars, frameOf(camera, { pictures: 4 }))
  assert.deepEqual(fetched, [])
  picker.update(cars, frameOf(camera, { pictures: 6 }))
  assert.deepEqual(fetched, [near])
  // While one loads, nothing else starts.
  picker.update(cars, frameOf(camera, { pictures: 8 }))
  assert.deepEqual(fetched, [near])
  busy = false
  picker.update(cars, frameOf(camera, { pictures: 10 }))
  busy = false
  // The car behind the camera, which only casts a shadow, comes last.
  picker.update(cars, frameOf(camera, { pictures: 12 }))
  assert.deepEqual(fetched, [near, mid, behind])
})

test('Economy and a phone never fetch a detail file, nor Auto on a struggling device', () => {
  const { camera } = rig()
  const cars = [fake('northern', 0), fake('daycoach', 30)]
  for (const options of [
    { quality: 'economy' },
    { quality: 'auto', phone: true },
    { quality: 'auto', adaptive: 0.85 },
  ] as Partial<Frame>[]) {
    const fetched: Pickable[] = []
    const picker = new LevelPicker({
      needs: () => true,
      fetch: (item) => fetched.push(item) > 0,
    })
    for (let pictures = 0; pictures < 20; pictures += 2)
      picker.update(cars, frameOf(camera, { ...options, pictures }))
    assert.deepEqual(fetched, [], JSON.stringify(options))
    for (const item of cars as Fake[]) assert.ok(!item.levels.includes('full'), item.kind)
  }
  // Studio and Fine fetch on any device.
  for (const quality of ['studio', 'fine'] as const) {
    const fetched: Pickable[] = []
    const picker = new LevelPicker({ needs: () => true, fetch: (item) => fetched.push(item) > 0 })
    picker.update(cars, frameOf(camera, { quality, phone: true, pictures: 0 }))
    picker.update(cars, frameOf(camera, { quality, phone: true, pictures: 2 }))
    assert.equal(fetched.length, 1, quality)
  }
})
