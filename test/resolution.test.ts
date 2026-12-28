import assert from 'node:assert/strict'
import test from 'node:test'
import { AutoResolution } from '../src/view/camera-film.ts'

function frames(budget: AutoResolution, n: number, dt: number) {
  let changes = 0
  for (let i = 0; i < n; i++) if (budget.sample(dt)) changes++
  return changes
}

test('Auto ignores shader warm-up, tab switches and isolated long saves', () => {
  const auto = new AutoResolution()
  frames(auto, 18, 0.2)
  for (const dt of [0, -1, Number.NaN, 0.37, 8]) assert.equal(auto.sample(dt), false)
  frames(auto, 31, 0.02)
  auto.sample(0.35)
  assert.equal(auto.scale, 1)
})

test('Auto relieves a sustained GPU stall early, with a floor for very slow devices', () => {
  const auto = new AutoResolution()
  assert.equal(frames(auto, 49, 0.038), 0)
  assert.equal(auto.sample(0.038), true)
  assert.equal(auto.scale, 0.85)
  assert.equal(frames(auto, 400, 0.09), 2)
  assert.equal(auto.scale, 0.65)
})

test('a 30 Hz cap keeps detail and brief bursts cannot reallocate multisample targets', () => {
  const auto = new AutoResolution()
  frames(auto, 1000, 1 / 30)
  assert.equal(auto.scale, 0.85)
  assert.equal(frames(auto, 600, 1 / 60), 0)
  frames(auto, 100, 1 / 30)
  assert.equal(frames(auto, 600, 1 / 60), 0)
  assert.equal(frames(auto, 1200, 1 / 60), 2)
  assert.equal(auto.scale, 1)
})

test('small overruns keep multisampling and a steady 40 Hz picture is left alone', () => {
  const auto = new AutoResolution()
  frames(auto, 50, 0.03)
  assert.equal(auto.scale, 0.93)
  assert.equal(frames(auto, 900, 1 / 40), 0)
})

/** A 60 Hz screen on which every nth frame takes two beats. */
function mixed(auto: AutoResolution, n: number, every: number, jitter = 0) {
  let changes = 0
  for (let i = 0; i < n; i++) {
    const dt = (i % every ? 1 : 2) / 60 + jitter * Math.sin(i * 2.4)
    if (auto.sample(dt)) changes++
  }
  return changes
}

test('Auto lowers the picture when frames keep missing the beat under a healthy mean', () => {
  // One frame in five takes 33 ms: 50 fps on average, which the mean alone never acts on.
  const auto = new AutoResolution()
  frames(auto, 200, 1 / 60)
  // Within three seconds.
  assert.equal(mixed(auto, 190, 5), 1)
  assert.equal(auto.scale, 0.93)
  // Now the smaller picture holds the beat, so it stays there and does not go on falling.
  assert.equal(frames(auto, 200, 1 / 60), 0)
  assert.equal(auto.scale, 0.93)
})

test('Auto answers heavy misses with one larger step instead of two waits', () => {
  // A hot GPU that misses one frame in three until the picture is two sizes smaller.
  const auto = new AutoResolution()
  frames(auto, 200, 1 / 60)
  assert.equal(mixed(auto, 190, 3), 1)
  assert.equal(auto.scale, 0.85)
  // A finer picture that fails at once goes back to the size that held, and no further.
  assert.equal(frames(auto, 1300, 1 / 60), 1)
  assert.equal(auto.scale, 0.93)
  assert.equal(mixed(auto, 190, 3), 1)
  assert.equal(auto.scale, 0.85)
})

test('Auto leaves a machine that holds 60 alone', () => {
  // Safari's clock wanders by a millisecond or so, and now and then a frame is dropped.
  for (const [every, jitter] of [
    [1e9, 0.0015],
    [32, 0],
    [25, 0.001],
  ]) {
    const auto = new AutoResolution()
    assert.equal(mixed(auto, 20000, every, jitter), 0)
    assert.equal(auto.scale, 1)
  }
  // A rough second while something loads, over and over, is not the picture's fault either.
  const auto = new AutoResolution()
  for (let i = 0; i < 20; i++) {
    assert.equal(mixed(auto, 60, 3) + frames(auto, 400, 1 / 60), 0)
  }
  // A fast screen that settles at 60 has nothing to answer for.
  const fast = new AutoResolution()
  frames(fast, 600, 1 / 120)
  assert.equal(mixed(fast, 0, 1) + frames(fast, 4000, 1 / 60), 0)
  assert.equal(fast.scale, 1)
})

test('Auto waits longer each time a finer picture does not last', () => {
  const auto = new AutoResolution()
  frames(auto, 200, 1 / 60)
  // A machine that holds the beat at 0.93 and never at full size.
  const changes: number[] = []
  for (let i = 0; i < 40000; i++) {
    const missed = auto.scale === 1 && i % 5 === 0
    if (auto.sample((missed ? 2 : 1) / 60)) changes.push(i)
  }
  // Eleven minutes: falls and climbs alternate, and the tries grow at least a minute apart.
  assert.ok(changes.length <= 26, `${changes.length} changes`)
  const waits = changes.flatMap((at, i) => (i % 2 ? [at - changes[i - 1]] : []))
  assert.ok(waits[1] > waits[0] * 1.8 && (waits.at(-1) ?? 0) > 3600, waits.join())
})

test('Auto gives the detail back when a smaller picture cures nothing', () => {
  const auto = new AutoResolution()
  frames(auto, 200, 1 / 60)
  // The page is held up by something else: the same misses at every size.
  let full = 0
  let changes = 0
  for (let i = 0; i < 60000; i++) {
    if (auto.sample((i % 5 ? 1 : 2) / 60)) changes++
    if (auto.scale === 1) full++
  }
  // It looks again after one minute, four and sixteen, and spends the time between at full size.
  assert.ok(full > 54000, `${full} of 60000 frames at full size`)
  assert.ok(changes <= 15, `${changes} changes`)
})

test('a machine that slows to a steady 30 tries a smaller picture and keeps it only if it helps', () => {
  const hot = new AutoResolution()
  frames(hot, 200, 1 / 60)
  // The heat halves the pace until the picture is at its smallest but one.
  let held = 0
  for (let i = 0; i < 20000; i++) {
    hot.sample(hot.scale > 0.8 ? 1 / 30 : 1 / 60)
    if (hot.scale === 0.75) held++
  }
  assert.ok(held > 16000, `${held} of 20000 frames at 0.75`)
  // A browser saving power caps every size alike, and the usable detail comes back.
  const capped = new AutoResolution()
  frames(capped, 200, 1 / 60)
  frames(capped, 3000, 1 / 30)
  assert.equal(capped.scale, 0.85)
})

test('a new layout or a hidden tab wipes the record of missed frames', () => {
  const auto = new AutoResolution()
  frames(auto, 200, 1 / 60)
  for (let i = 0; i < 10; i++) {
    assert.equal(mixed(auto, 110, 5), 0)
    auto.sample(0)
  }
  assert.equal(auto.scale, 1)
})
