import assert from 'node:assert/strict'
import test from 'node:test'
import { addRail } from '../src/build/rail-tools.ts'
import { Session } from '../src/editor/session.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'

/** A host like the railway: apply keeps the given object live once drawn, after a delay. */
function host(layout: Layout) {
  const h = {
    layout,
    gate: undefined as Promise<void> | undefined,
    fail: false,
    /** Bumped when another layout opens, as Railway.replace does with its load token. */
    loads: 0,
    async apply(next: Layout) {
      const token = h.loads
      await Promise.resolve()
      if (h.gate) await h.gate
      if (h.fail) throw new Error('Graphics failed')
      if (token !== h.loads) throw new Error('Another layout opened while this edit was drawn.')
      h.layout = next
    },
  }
  return h
}
function hold() {
  let open = () => {}
  const gate = new Promise<void>((resolve) => {
    open = resolve
  })
  return { gate, open }
}
const rail = (from: number, to: number) => (layout: Layout) =>
  addRail(
    layout,
    { kind: 'free', point: { x: from, y: 5.51, z: 0 } },
    { kind: 'free', point: { x: to, y: 5.51, z: 0 } },
  )
/** What the collection does on Save or Save as copy: rename the live layout. */
const rename = (h: { layout: Layout }, name: string) => {
  h.layout.name = name
}

test('undo and redo keep a name given by Save as copy', async () => {
  const h = host(emptyLayout('Valley'))
  const session = new Session(h)
  await session.edit(rail(-60, 0))
  await session.edit(rail(0, 60))
  rename(h, 'Valley copy')
  assert.equal(await session.undo(), true)
  assert.equal(h.layout.network.tracks.length, 1)
  assert.equal(h.layout.name, 'Valley copy')
  await session.undo()
  assert.equal(h.layout.name, 'Valley copy')
  await session.redo()
  await session.redo()
  assert.equal(h.layout.network.tracks.length, 2)
  assert.equal(h.layout.name, 'Valley copy')
})

test('a rename while an edit is being drawn survives the edit', async () => {
  const h = host(emptyLayout('Valley'))
  const session = new Session(h)
  const { gate, open } = hold()
  h.gate = gate
  const pending = session.edit(rail(-60, 60))
  await Promise.resolve()
  rename(h, 'Saved meanwhile')
  open()
  await pending
  h.gate = undefined
  assert.equal(h.layout.network.tracks.length, 1)
  assert.equal(h.layout.name, 'Saved meanwhile')
  await session.undo()
  assert.equal(h.layout.name, 'Saved meanwhile')
  assert.equal(h.layout.network.tracks.length, 0)
})

test('a rename while an edit waits its turn survives the edit', async () => {
  const h = host(emptyLayout('Valley'))
  const session = new Session(h)
  const { gate, open } = hold()
  h.gate = gate
  const first = session.edit(rail(-60, 0))
  const second = session.edit(rail(0, 60))
  rename(h, 'Renamed')
  open()
  await Promise.all([first, second])
  assert.equal(h.layout.name, 'Renamed')
  assert.equal(h.layout.network.tracks.length, 2)
})

test('a rename during an undo that is being drawn survives it', async () => {
  const h = host(emptyLayout('Valley'))
  const session = new Session(h)
  await session.edit(rail(-60, 60))
  const { gate, open } = hold()
  h.gate = gate
  const pending = session.undo()
  await Promise.resolve()
  rename(h, 'Renamed')
  open()
  await pending
  assert.equal(h.layout.name, 'Renamed')
  assert.equal(h.layout.network.tracks.length, 0)
})

test('a failed undo leaves the name, the layout and both stacks as they were', async () => {
  const h = host(emptyLayout('Valley'))
  const session = new Session(h)
  await session.edit(rail(-60, 60))
  rename(h, 'Renamed')
  h.fail = true
  await assert.rejects(session.undo(), /Graphics failed/)
  h.fail = false
  assert.equal(h.layout.name, 'Renamed')
  assert.equal(h.layout.network.tracks.length, 1)
  assert.ok(session.canUndo && !session.canRedo)
  await session.undo()
  assert.equal(h.layout.name, 'Renamed')
})

test('edits queued before another layout opens are dropped, not applied to it', async () => {
  const h = host(emptyLayout('Valley'))
  const session = new Session(h)
  const { gate, open } = hold()
  h.gate = gate
  const first = session.edit(rail(-60, 0))
  const queued = session.edit(rail(0, 60))
  // The collection opens another layout and the editor clears history.
  const other = emptyLayout('Other')
  h.layout = other
  h.loads++
  session.clear()
  open()
  await assert.rejects(first, /opened/)
  await assert.rejects(queued, /opened/)
  assert.equal(h.layout, other)
  assert.equal(other.network.tracks.length, 0)
  assert.ok(!session.canUndo && !session.canRedo)
})
