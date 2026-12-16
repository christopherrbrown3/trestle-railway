import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeLayout, parseLayout } from '../src/library/index.ts'
import { RailGraph, stepTrains, type Train } from '../src/rail/index.ts'
import {
  continuing,
  opening,
  openingHour,
  powerSetting,
  setBrake,
  setPower,
  withSound,
} from '../src/view/operating.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { wintertal } from '../src/world/wintertal.ts'

/** Drive the railway for a while in small steps, as the frame loop does. */
function run(layout: Layout, seconds: number, graph = new RailGraph(layout.network)) {
  for (let t = 0; t < seconds; t += 1 / 30) stepTrains(graph, layout.trains, 1 / 30)
  return graph
}
const shuttle = (layout: Layout) => {
  const train = layout.trains.find((t) => t.id === 'winter-shuttle')
  assert.ok(train)
  return train
}

test('a different layout opens running in its own light on its first train', () => {
  // Whatever the previous layout was doing, the next one starts from its own settings.
  const winter = wintertal()
  assert.deepEqual(opening(winter), { paused: false, time: 1.15, active: 'winter-freight' })
  assert.deepEqual(opening(lichtensee()), { paused: false, time: 0.15, active: 'r1' })
  assert.deepEqual(opening(emptyLayout()), { paused: false, time: 0.15, active: '' })
  assert.equal(openingHour(winter), 1.15)
})

test('opening a layout leaves the trains exactly as the layout records them', () => {
  // A saved railway with a braked train left at an open throttle reopens as saved.
  const saved = wintertal()
  Object.assign(shuttle(saved), { throttle: 0.58, brake: true, lights: true, direction: -1 })
  saved.trains[0].speed = 3.2
  const reopened = parseLayout(encodeLayout(saved))
  const before = structuredClone(reopened.trains)
  opening(reopened)
  assert.deepEqual(reopened.trains, before)
  assert.deepEqual(
    reopened.trains.map(({ speed, throttle, brake }) => ({ speed, throttle, brake })),
    [
      { speed: 3.2, throttle: 5 / 16, brake: false },
      { speed: 0, throttle: 0.58, brake: true },
    ],
  )
})

test('an edit, undo or redo keeps pause, light and the chosen train', () => {
  const layout = wintertal()
  const state = { paused: true, time: 2, active: 'winter-shuttle' }
  assert.deepEqual(continuing(state, layout), state)
  // Only when the chosen train is gone does the controller move to the first one.
  const without = { ...layout, trains: layout.trains.slice(0, 1) }
  assert.deepEqual(continuing(state, without), { paused: true, time: 2, active: 'winter-freight' })
  assert.deepEqual(continuing(state, { ...layout, trains: [] }), { ...state, active: '' })
})

test('the arrival message always says whether the new layout can be heard', () => {
  // Issue #46: sound on or off carries to the next layout, so the message names it.
  assert.equal(withSound('Wintertal is ready', 'on'), 'Wintertal is ready. Sound is on.')
  assert.equal(
    withSound('Wintertal is ready', 'off'),
    'Wintertal is ready. Sound is off. Tap the speaker to turn it on.',
  )
  assert.equal(
    withSound('Opened Loop', 'unavailable'),
    'Opened Loop. Sound is not available on this device.',
  )
  assert.equal(
    withSound('Imported Loop. Save it to keep it in this browser.', 'on'),
    'Imported Loop. Save it to keep it in this browser. Sound is on.',
  )
})

test('braking cuts power, so releasing the brake alone never drives the train away', () => {
  // Issue #47: Firn Shuttle at 58%, brake, release.
  const layout = wintertal()
  const train = shuttle(layout)
  setPower(train, 58)
  assert.deepEqual([train.throttle, train.brake], [0.58, false])
  const graph = run(layout, 6)
  assert.ok(train.speed * train.direction > 1, `shuttle under way at ${train.speed} m/s`)

  setBrake(train, true)
  assert.deepEqual([train.throttle, train.brake, powerSetting(train)], [0, true, 0])
  run(layout, 8, graph)
  assert.equal(train.speed, 0)

  setBrake(train, false)
  assert.deepEqual([train.throttle, train.brake], [0, false])
  run(layout, 4, graph)
  assert.equal(train.speed, 0, 'released brake left the train standing')
})

test('a train loaded braked at an open throttle shows 0% and stays put when released', () => {
  const layout = parseLayout(
    encodeLayout({
      ...wintertal(),
      trains: wintertal().trains.map((t) =>
        t.id === 'winter-shuttle' ? { ...t, throttle: 0.58, brake: true } : t,
      ),
    }),
  )
  const train = shuttle(layout)
  assert.equal(powerSetting(train), 0, 'the controller reads what drives the train')
  const graph = run(layout, 2)
  assert.equal(train.speed, 0)
  setBrake(train, false)
  assert.equal(train.throttle, 0)
  run(layout, 4, graph)
  assert.equal(train.speed, 0)
})

test('opening the throttle releases the brake; closing it never weakens the brake', () => {
  const train: Pick<Train, 'throttle' | 'brake'> = { throttle: 0.4, brake: true }
  // Throttle down at 0% while braked: nothing changes and the brake stays on.
  assert.equal(setPower(train, -5), false)
  assert.equal(setPower(train, 0), false)
  assert.deepEqual(train, { throttle: 0.4, brake: true })
  // Throttle up from the 0% the controller shows: 5%, brake released, as documented.
  assert.equal(setPower(train, powerSetting(train) * 100 + 5), true)
  assert.deepEqual(train, { throttle: 0.05, brake: false })
  assert.equal(setPower(train, 5), false)
  assert.equal(setPower(train, 140), true)
  assert.deepEqual(train, { throttle: 1, brake: false })
  assert.equal(setPower(train, 0), true)
  assert.deepEqual(train, { throttle: 0, brake: false })
  // Applying the brake from full power closes the throttle with it.
  setPower(train, 75)
  setBrake(train, true)
  assert.deepEqual(train, { throttle: 0, brake: true })
})
