import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'

test('stock packing keeps the rig, colors and atlas bindings across two distinct repeatable files', () => {
  // The CLI fixture decodes both files, checks their levels and attributes, and
  // tries invalid inputs. Capture the native encoder's per-mip progress here.
  const log = execFileSync(process.execPath, ['tools/stock/pack.mjs', '--fixture'], {
    cwd: join(import.meta.dirname, '..'),
    encoding: 'utf8',
  })
  const hashes = /fixture reproducible: ([0-9a-f]{64}) ([0-9a-f]{64})/.exec(log)
  assert.ok(hashes, 'the fixture did not finish both builds')
  assert.notEqual(hashes[1], hashes[2], 'base and detail have identical bytes')
})
