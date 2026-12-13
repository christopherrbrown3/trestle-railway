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
