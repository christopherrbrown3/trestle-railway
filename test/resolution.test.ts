import assert from 'node:assert/strict'
import test from 'node:test'
import { AutoResolution, BRISK, sizes } from '../src/view/camera-film.ts'
import { random } from '../src/world/math.ts'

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

/** Long enough at 60 Hz for a layout to have warmed up. */
const WARM = 700

test('Auto takes one small step when frames keep missing the beat under a healthy mean', () => {
  // One frame in five takes 33 ms: 50 fps on average, which the mean alone never acts on.
  const auto = new AutoResolution()
  frames(auto, WARM, 1 / 60)
  // Within five seconds.
  assert.equal(mixed(auto, 300, 5), 1)
  assert.equal(auto.scale, 0.93)
  // Now the smaller picture holds the beat, so it stays there for a while.
  assert.equal(frames(auto, 200, 1 / 60), 0)
})

test('a stutter never costs more than the first step, so multisampling stays', () => {
  // However many frames miss, for ten minutes, whether the smaller picture helps or not.
  for (const every of [2, 3, 4, 5, 6])
    for (const cured of [false, true]) {
      const auto = new AutoResolution()
      frames(auto, WARM, 1 / 60)
      for (let i = 0; i < 30000; i++) {
        const missed = i % every === 0 && !(cured && auto.scale < 1)
        auto.sample((missed ? 2 : 1) / 60)
        assert.ok(auto.scale >= 0.93, `${auto.scale} at one late frame in ${every}`)
      }
    }
})

test('Auto climbs back after a hot spell though the odd frame is still late', () => {
  // The same late frames would never have lowered a full picture.
  const roll = random(7)
  for (const share of [0, 0.02, 0.03, 0.04, 0.05])
    for (let run = 0; run < 10; run++) {
      const auto = new AutoResolution()
      frames(auto, WARM, 1 / 60)
      frames(auto, 1500, 0.045)
      assert.equal(auto.scale, 0.65)
      // Within two minutes, and for good.
      for (let i = 0; i < 7200; i++) auto.sample((roll() < share ? 2 : 1) / 60)
      assert.equal(auto.scale, 1, `${share} late`)
      for (let i = 0; i < 30000; i++) auto.sample((roll() < share ? 2 : 1) / 60)
      assert.equal(auto.scale, 1, `${share} late, later`)
    }
})

test('a layout that loads and warms up does not pull a cool machine down', () => {
  const auto = new AutoResolution()
  frames(auto, 5000, 1 / 60)
  for (let table = 0; table < 10; table++) {
    auto.renew()
    // A second and a half of long frames, then eight seconds in which one frame in four is late.
    assert.equal(frames(auto, 45, 0.034) + mixed(auto, 400, 4) + frames(auto, 1000, 1 / 60), 0)
    assert.equal(auto.scale, 1)
  }
})

test('a new layout forgets how often the last one failed at a finer size', () => {
  const auto = new AutoResolution()
  frames(auto, WARM, 1 / 60)
  // Every try at full size fails, so the waits grow to a minute.
  for (let i = 0; i < 30000; i++) auto.sample((auto.scale === 1 && i % 4 === 0 ? 2 : 1) / 60)
  while (auto.scale === 1) auto.sample(0.024)
  auto.renew()
  assert.equal(frames(auto, 90 + 18 + 32 * 9, 1 / 60), 1)
  assert.equal(auto.scale, 1)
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
  frames(auto, WARM, 1 / 60)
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
  frames(auto, WARM, 1 / 60)
  // The page is held up by something else: the same misses at every size.
  let full = 0
  let changes = 0
  for (let i = 0; i < 60000; i++) {
    if (auto.sample((i % 5 ? 1 : 2) / 60)) changes++
    if (auto.scale === 1) full++
  }
  // It looks again every five minutes and spends the time between at full size.
  assert.ok(full > 54000, `${full} of 60000 frames at full size`)
  assert.ok(changes <= 15, `${changes} changes`)
})

test('a machine that slows to a steady 30 keeps its usable detail', () => {
  const auto = new AutoResolution()
  frames(auto, WARM, 1 / 60)
  frames(auto, 3000, 1 / 30)
  assert.equal(auto.scale, 0.85)
})

test('a hidden tab or a long load wipes the record of missed frames', () => {
  const auto = new AutoResolution()
  frames(auto, WARM, 1 / 60)
  for (let i = 0; i < 10; i++) {
    assert.equal(mixed(auto, 110, 5), 0)
    auto.sample(0)
  }
  assert.equal(auto.scale, 1)
})

test('a brisk picture keeps to its pixels, loses less on a small screen and never undoes Auto', () => {
  const drawn = (pixels: number, scale: number) => {
    const { page, share } = sizes(pixels, scale, true)
    return { page: pixels * page ** 2, scene: pixels * (page * share) ** 2, scale: page, share }
  }
  // The Retina laptop at Auto's usual size: 0.8 of the page's width, and 0.65 for the scene.
  const laptop = drawn(2200000, 1)
  assert.ok(Math.abs(laptop.scale - 0.8) < 0.005)
  assert.ok(Math.abs(laptop.scale * laptop.share - 0.65) < 0.005)
  // A screen with fewer pixels keeps more of them, up to all.
  const desktop = drawn(1460000, 1)
  assert.ok(desktop.scale > 0.98 && desktop.scale * desktop.share > 0.79)
  assert.deepEqual(sizes(900000, 1, true), { page: 1, share: 1 })
  for (const pixels of [500000, 1460000, 2200000])
    for (const scale of [1, 0.93, 0.85, 0.75, 0.65]) {
      const { page, scene, scale: width, share } = drawn(pixels, scale)
      assert.ok(page <= BRISK.page + 1 && scene <= BRISK.scene + 1 && share <= 1)
      assert.ok(width <= scale, 'the page is no larger than Auto allows')
      assert.deepEqual(sizes(pixels, scale, false), { page: scale, share: 1 })
    }
})
