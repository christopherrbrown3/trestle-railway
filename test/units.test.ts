import assert from 'node:assert/strict'
import test from 'node:test'
import { STOCK } from '../src/rail/types.ts'
import { summary } from '../src/ui/consist-model.ts'
import { metres } from '../src/world/units.ts'

test('a measured length has one decimal wherever it is written', () => {
  assert.equal(metres(110.97), '111.0 m')
  assert.equal(metres(105.3), '105.3 m')
  assert.equal(metres(57), '57.0 m')
  assert.equal(metres(0.04), '0.0 m')
  assert.equal(metres(-0.04), '0.0 m')
  assert.equal(metres(-2.25), '-2.3 m')
})

test('the train editor writes a train by the same rule', () => {
  for (const vehicles of [['electric'], ['northern', 'northerntender', 'daycoach']] as const) {
    const length = vehicles.reduce((sum, v) => sum + STOCK[v].length, 0)
    assert.ok(summary(vehicles).includes(` · ${metres(length)} · `), summary(vehicles))
  }
})
