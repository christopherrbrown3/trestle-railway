import assert from 'node:assert/strict'
import test from 'node:test'
import { lightName, nextFocus, popoverHeight } from '../src/ui/common.ts'

test('the Light setting names its value with the time-of-day words', () => {
  assert.equal(lightName(0), 'Daylight')
  assert.equal(lightName(0.15), 'Daylight')
  assert.equal(lightName(0.5), 'Golden hour')
  assert.equal(lightName(1.15), 'Golden hour')
  assert.equal(lightName(1.5), 'Night')
  assert.equal(lightName(2), 'Night')
  // Out-of-range values never leave the slider unlabelled.
  assert.equal(lightName(-1), 'Daylight')
  assert.equal(lightName(9), 'Night')
})

// Measured on an 844 × 390 landscape phone: the upper strip ends at 60 px, the controller
// starts at 313 px and the corner buttons at 327 px.
const strip = { top: 8, bottom: 60 }
const desk = { top: 313, bottom: 382 }
const corner = { top: 327, bottom: 371 }

test('a popover opening upwards stops below the upper strip when a list still fits', () => {
  const trains = { top: 327, bottom: 371 }
  const height = popoverHeight(true, trains, [strip], 390)
  assert.equal(height, 327 - 14 - 68)
  assert.ok(trains.top - 14 - height >= strip.bottom + 8)
})

test('a popover opening downwards stops above the controller when a list still fits', () => {
  const menu = { top: 8, bottom: 60 }
  const height = popoverHeight(false, menu, [desk, corner], 390)
  assert.equal(height, 313 - 8 - 60 - 14)
  assert.ok(menu.bottom + 14 + height <= desk.top - 8)
})

test('on a screen too short to keep clear the popover keeps its full reach', () => {
  const menu = { top: 8, bottom: 60 }
  const cramped = { top: 200, bottom: 260 }
  assert.equal(popoverHeight(false, menu, [cramped], 300), 300 - 60 - 28)
  const trains = { top: 210, bottom: 250 }
  assert.equal(popoverHeight(true, trains, [{ top: 8, bottom: 60 }], 260), 210 - 28)
  // Never below a usable minimum.
  assert.equal(popoverHeight(true, { top: 90, bottom: 120 }, [strip], 140), 120)
})

test('with nothing to avoid, a tall window behaves exactly as before', () => {
  const trigger = { top: 760, bottom: 810 }
  assert.equal(popoverHeight(true, trigger, [], 850), 760 - 28)
  assert.equal(popoverHeight(false, { top: 28, bottom: 80 }, [], 850), 850 - 80 - 28)
})

test('Tab steps through a modal and wraps at either end', () => {
  const [first, middle, last] = ['first', 'middle', 'last'].map(
    (id) => ({ id }) as unknown as HTMLElement,
  )
  const controls = [first, middle, last]
  assert.equal(nextFocus(controls, first, false), middle)
  assert.equal(nextFocus(controls, middle, true), first)
  assert.equal(nextFocus(controls, last, false), first)
  assert.equal(nextFocus(controls, first, true), last)
  // Focus that has escaped the dialog comes back to its start, or its end going backwards.
  const outside = { id: 'layouts' } as unknown as Element
  assert.equal(nextFocus(controls, outside, false), first)
  assert.equal(nextFocus(controls, outside, true), last)
  assert.equal(nextFocus([], outside, false), undefined)
})
