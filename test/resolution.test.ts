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
