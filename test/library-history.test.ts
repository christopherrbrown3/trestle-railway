import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeLayout, History } from '../src/library/index.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'

const named = (name: string): Layout => ({ ...emptyLayout(name) })

test('undo and redo walk back and forth through edits', () => {
  const history = new History()
  assert.equal(history.canUndo, false)
  assert.equal(history.undo(named('now')), undefined)
  assert.equal(history.redo(named('now')), undefined)

  let current = named('a')
  for (const next of ['b', 'c', 'd']) {
    history.push(current)
    current = named(next)
  }
  assert.equal(history.canUndo, true)
  assert.equal(history.canRedo, false)
  const seen: string[] = []
  for (let layout = history.undo(current); layout; layout = history.undo(current)) {
    current = layout
    seen.push(layout.name)
  }
  assert.deepEqual(seen, ['c', 'b', 'a'])
  assert.equal(history.canRedo, true)
  current = history.redo(current) as Layout
  current = history.redo(current) as Layout
  assert.equal(current.name, 'c')
  // A new edit abandons the redo branch.
  history.push(current)
  current = named('e')
  assert.equal(history.canRedo, false)
  assert.equal(history.redo(current), undefined)
  assert.equal(history.undo(current)?.name, 'c')
  history.clear()
  assert.equal(history.canUndo || history.canRedo, false)
})

test('snapshots never alias the working layout or each other', () => {
  const history = new History()
  const working = lichtensee()
  const original = JSON.parse(encodeLayout(working))
  history.push(working)
  // Edits made in place after recording must not leak into history.
  working.trains[0].speed = 0
  working.pieces.pop()
  working.network.nodes[0].x = 1
  const restored = history.undo(working) as Layout
  assert.deepEqual(restored, original)
  assert.notEqual(restored, working)
  // Changing what undo returned must not alter the redo entry or a later undo.
  restored.name = 'scribbled'
  restored.trains.length = 0
  const again = history.redo(restored) as Layout
  assert.equal(again.trains[0].speed, 0)
  again.trains[0].speed = 9
  const back = history.undo(again) as Layout
  assert.equal(back.name, 'scribbled')
  assert.equal(back.trains.length, 0)
  const forward = history.redo(back) as Layout
  assert.equal(forward.trains[0].speed, 9)
  assert.notEqual(history.undo(forward), history.undo(forward))
})

test('history is bounded by steps and by size, keeping the newest', () => {
  const steps = new History({ limit: 3 })
  for (let i = 0; i < 10; i++) steps.push(named(`v${i}`))
  const names: string[] = []
  let current = named('now')
  for (let l = steps.undo(current); l; l = steps.undo(current)) {
    current = l
    names.push(l.name)
  }
  assert.deepEqual(names, ['v9', 'v8', 'v7'])

  const one = encodeLayout(named('x0')).length
  const sized = new History({ maxChars: one * 2.5 })
  for (let i = 0; i < 6; i++) sized.push(named(`x${i}`))
  assert.equal(sized.undo(named('now'))?.name, 'x5')
  // That undo put "now" on the redo stack; only one more step fits.
  assert.equal(sized.undo(named('x5'))?.name, 'x4')
  assert.equal(sized.canUndo, false)
  assert.equal(sized.canRedo, true)

  const tiny = new History({ maxChars: 1 })
  tiny.push(lichtensee())
  assert.equal(tiny.undo(named('now'))?.name, 'Lichtensee')
  assert.equal(tiny.canUndo, false)
  assert.equal(tiny.redo(lichtensee())?.name, 'now')
  assert.throws(() => new History({ limit: 0 }), RangeError)
})

test('history refuses values that are not plain data', () => {
  const history = new History()
  const cyclic = lichtensee() as Layout & { self?: unknown }
  cyclic.self = cyclic
  assert.throws(() => history.push(cyclic), /cannot be recorded for undo/)
  assert.equal(history.canUndo, false)
})
