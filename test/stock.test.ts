import assert from 'node:assert/strict'
import test from 'node:test'
import { STOCK } from '../src/rail/types.ts'

test('every model has room for bogies between the headstocks', () => {
  for (const vehicle of Object.values(STOCK)) {
    assert.ok(vehicle.length > vehicle.wheelbase + 2)
    assert.ok(vehicle.wheelbase > 0)
    assert.ok(vehicle.maxSpeed > 0)
  }
})

// The running gear in section 2.1 of docs/expansions/appalachian.md: axles in each truck, their
// spacing and the wheel radius. Positions are along x from the model origin.
const GEAR = {
  northerntender: { axles: 3, spacing: 1.6, radius: 0.457 },
  daycoach: { axles: 2, spacing: 2.74, radius: 0.457 },
  observation: { axles: 2, spacing: 2.74, radius: 0.457 },
  widecab: { axles: 3, spacing: 2.07, radius: 0.508 },
  hopper: { axles: 2, spacing: 1.78, radius: 0.457 },
  emptyhopper: { axles: 2, spacing: 1.78, radius: 0.457 },
} as const

test('every American truck stays under its body and its wheels and trucks clear each other', () => {
  for (const [kind, { axles, spacing, radius }] of Object.entries(GEAR)) {
    const { length, wheelbase, offset = 0 } = STOCK[kind as keyof typeof GEAR]
    assert.equal(offset, 0, kind)
    const outer = wheelbase / 2 + ((axles - 1) * spacing) / 2
    // The outer axle stays inside the body ends, so the truck is under the body.
    assert.ok(length / 2 - outer > 0, `${kind} outer axle ${outer} m`)
    assert.ok(spacing > 2 * radius, `${kind} wheels clear each other`)
    // The trucks keep clear of each other under the body.
    assert.ok(wheelbase / 2 - ((axles - 1) * spacing) / 2 > radius, kind)
  }
  // The Northern rides on its four drivers, with a pilot and a trailing truck.
  const { length, wheelbase, offset = 0, trucks = [] } = STOCK.northern
  const drivers = { pitch: 1.97, radius: 0.889 }
  assert.ok(Math.abs(wheelbase - 3 * drivers.pitch) < 1e-9)
  const nose = length / 2 - offset
  const drawbar = -length / 2 - offset
  assert.deepEqual([Math.round(drawbar * 1000), Math.round(nose * 1000)], [-9340, 9860])
  const [pilot, trailing] = trucks
  const front = pilot + 1.8 / 2
  const back = trailing - 1.6 / 2
  // The pilot and trailing trucks stay inside the length.
  assert.ok(nose - front > 0 && back - drawbar > 0)
  assert.ok(pilot - 1.8 / 2 - 0.457 > wheelbase / 2 + drivers.radius, 'pilot clears the drivers')
  assert.ok(trailing + 1.6 / 2 + 0.533 < -wheelbase / 2 - drivers.radius, 'trailing truck clears')
})
