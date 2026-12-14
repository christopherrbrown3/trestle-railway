import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeLayout, PREFIX, Shelf, ShelfError } from '../src/library/index.ts'
import { RailGraph, stepTrains } from '../src/rail/index.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'

/** In-memory Web Storage with a character quota and switchable failures. */
class MemoryStorage implements Storage {
  readonly data = new Map<string, string>()
  quota = Infinity
  broken = false
  writes = 0
  get length() {
    return this.data.size
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null
  }
  getItem(key: string) {
    if (this.broken) throw new DOMException('The operation is insecure.', 'SecurityError')
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    let used = key.length + value.length
    for (const [k, v] of this.data) if (k !== key) used += k.length + v.length
    if (used > this.quota) throw new DOMException('Quota exceeded', 'QuotaExceededError')
    this.writes++
    this.data.set(key, String(value))
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
  clear() {
    this.data.clear()
  }
  [name: string]: unknown
}

const plain = (layout: Layout) => JSON.parse(encodeLayout(layout)) as Layout

function shelfError(pattern: RegExp) {
  return (error: unknown) => {
    assert.ok(error instanceof ShelfError, `Expected ShelfError, got ${error}`)
    assert.match(error.message, pattern)
    return true
  }
}

test('save, list, reopen, update and remove layouts with one write each', () => {
  const storage = new MemoryStorage()
  storage.setItem('unrelated', 'keep me')
  const shelf = new Shelf(storage)
  assert.deepEqual(shelf.list(), [])

  const layout = lichtensee()
  stepTrains(new RailGraph(layout.network), layout.trains, 30)
  const before = Date.now()
  const id = shelf.save(layout)
  const blank = shelf.save(emptyLayout('Blank board'))
  assert.match(id, /^[A-Za-z0-9_-]+$/)
  assert.notEqual(id, blank)
  assert.equal(storage.writes, 3)
  assert.deepEqual(shelf.open(id), plain(layout))
  assert.deepEqual(shelf.open(blank), emptyLayout('Blank board'))

  const listed = shelf.list()
  assert.deepEqual(listed.map((e) => e.name).sort(), ['Blank board', 'Lichtensee'])
  assert.ok(listed.every((e) => e.updated >= before && e.updated <= Date.now()))

  layout.name = 'Lichtensee evening'
  layout.pieces.length = 10
  assert.equal(shelf.save(layout, id), id)
  assert.equal(storage.writes, 4)
  assert.equal(shelf.open(id).pieces.length, 10)
  assert.ok(shelf.list().some((e) => e.id === id && e.name === 'Lichtensee evening'))
  assert.equal(shelf.save(emptyLayout('Named'), 'my-board_2'), 'my-board_2')

  shelf.remove(blank)
  shelf.remove(blank)
  assert.deepEqual(
    shelf
      .list()
      .map((e) => e.id)
      .sort(),
    [id, 'my-board_2'].sort(),
  )
  assert.throws(() => shelf.open(blank), shelfError(/no longer exists/))
  assert.equal(storage.getItem('unrelated'), 'keep me')
})

test('a full quota leaves the previous copy and every other layout untouched', () => {
  const storage = new MemoryStorage()
  const shelf = new Shelf(storage)
  const small = shelf.save(emptyLayout('Small'))
  const snapshot = new Map(storage.data)
  storage.quota = [...storage.data].reduce((n, [k, v]) => n + k.length + v.length, 0) + 2000

  assert.throws(
    () => shelf.save(lichtensee()),
    shelfError(/not enough browser storage .*Nothing was saved/),
  )
  const big = lichtensee()
  big.name = 'Small'
  assert.throws(() => shelf.save(big, small), shelfError(/previously saved copy is unchanged/))
  assert.deepEqual(storage.data, snapshot)
  assert.equal(shelf.open(small).name, 'Small')
})

test('invalid layouts are never written', () => {
  const storage = new MemoryStorage()
  const shelf = new Shelf(storage)
  const layout = lichtensee()
  layout.network.tracks[0].b = 'missing'
  assert.throws(() => shelf.save(layout), /refers to a missing node/)
  assert.throws(() => shelf.save(emptyLayout(), '../escape'), shelfError(/letters, digits/))
  assert.throws(() => shelf.open('not an id'), shelfError(/letters, digits/))
  assert.equal(storage.data.size, 0)
})

test('damaged records are listed for removal and refuse to open with a reason', () => {
  const storage = new MemoryStorage()
  const shelf = new Shelf(storage)
  const good = shelf.save(lichtensee())
  const header = (id: string, name = 'Edited') =>
    JSON.stringify({ format: 'trestle-shelf', version: 1, id, name, updated: 5 })
  shelf.save(lichtensee(), 'truncated')
  storage.setItem(
    `${PREFIX}truncated`,
    (storage.getItem(`${PREFIX}truncated`) as string).slice(0, 5000),
  )
  storage.setItem(`${PREFIX}garbage`, 'not a layout')
  storage.setItem(`${PREFIX}moved`, `${header('other')}\n${encodeLayout(emptyLayout())}`)
  storage.setItem(
    `${PREFIX}edited`,
    `${header('edited')}\n${encodeLayout(emptyLayout()).replace('"plain"', '"moon"')}`,
  )
  // Saved before records carried their size: a cut-short body is found by parsing it once.
  storage.setItem(
    `${PREFIX}older-cut`,
    `${header('older-cut', 'Older cut')}\n${encodeLayout(lichtensee()).slice(0, 4000)}`,
  )
  storage.setItem(
    `${PREFIX}older`,
    `${header('older', 'Older')}\n${encodeLayout(emptyLayout('Older'))}`,
  )

  const list = shelf.list()
  const damaged = () =>
    shelf
      .list()
      .filter((e) => e.damaged)
      .map((e) => e.id)
      .sort()
  // A cut-short record keeps its name so people can tell which one it was.
  assert.ok(list.some((e) => e.id === 'truncated' && e.damaged && e.name === 'Lichtensee'))
  assert.ok(list.some((e) => e.id === 'older-cut' && e.damaged && e.name === 'Older cut'))
  assert.deepEqual(damaged(), ['garbage', 'moved', 'older-cut', 'truncated'])
  assert.ok(list.some((e) => e.id === 'edited' && !e.damaged && e.updated === 5))
  assert.equal(shelf.open('older').name, 'Older')

  const cut =
    /is damaged and cannot be opened\. Its copy in this browser is incomplete.*You can remove it\.$/
  assert.throws(() => shelf.open('truncated'), shelfError(new RegExp(`^"Lichtensee" ${cut.source}`)))
  assert.throws(() => shelf.open('older-cut'), shelfError(new RegExp(`^"Older cut" ${cut.source}`)))
  const unreadable = /^This saved layout is damaged and cannot be opened\. You can remove it\.$/
  assert.throws(() => shelf.open('garbage'), shelfError(unreadable))
  assert.throws(() => shelf.open('moved'), shelfError(unreadable))
  assert.throws(
    () => shelf.open('edited'),
    shelfError(/^"Edited" is damaged and cannot be opened\. Part of the railway .*not valid/),
  )
  // Parser and validator details stay out of the message but remain attached for debugging.
  for (const id of ['truncated', 'older-cut', 'garbage', 'edited']) {
    try {
      shelf.open(id)
    } catch (error) {
      assert.doesNotMatch((error as Error).message, /JSON|position|layout\.|record|header/)
      if (id !== 'truncated') assert.ok((error as Error).cause, `${id} keeps its cause`)
    }
  }
  // Once it has failed to open, the gallery lists it as damaged too.
  assert.deepEqual(damaged(), ['edited', 'garbage', 'moved', 'older-cut', 'truncated'])
  // Nothing is removed until asked, and saving over a damaged record repairs it.
  assert.equal(storage.data.size, 7)
  shelf.save(emptyLayout('Edited again'), 'edited')
  assert.ok(shelf.list().some((e) => e.id === 'edited' && !e.damaged))
  for (const id of ['truncated', 'garbage', 'moved', 'edited', 'older', 'older-cut']) shelf.remove(id)
  assert.deepEqual(
    shelf.list().map((e) => e.id),
    [good],
  )
})

test('listing records that carry their size never parses the layouts', () => {
  const storage = new MemoryStorage()
  const shelf = new Shelf(storage)
  for (let i = 0; i < 4; i++) shelf.save(lichtensee())
  const older = JSON.stringify({
    format: 'trestle-shelf',
    version: 1,
    id: 'older',
    name: 'Older',
    updated: 5,
  })
  storage.setItem(`${PREFIX}older`, `${older}\n${encodeLayout(lichtensee())}`)
  const parse = JSON.parse
  let large = 0
  JSON.parse = ((text: string, ...rest: []) => {
    if (text.length > 1000) large++
    return parse(text, ...rest)
  }) as typeof JSON.parse
  try {
    assert.equal(shelf.list().length, 5)
    assert.equal(large, 1, 'only the older record is parsed, once')
    shelf.list()
    shelf.list()
    assert.equal(large, 1, 'and it is remembered until it changes')
  } finally {
    JSON.parse = parse
  }
})

test('unavailable storage produces readable errors', () => {
  const storage = new MemoryStorage()
  const shelf = new Shelf(storage)
  const id = shelf.save(emptyLayout())
  storage.broken = true
  assert.throws(() => shelf.list(), shelfError(/could not be read \(The operation is insecure/))
  assert.throws(() => shelf.open(id), shelfError(/could not be read/))
  assert.throws(() => shelf.save(emptyLayout()), shelfError(/could not be read/))
  storage.broken = false
  assert.equal(shelf.open(id).name, 'My railway')
  // Node has no window. The default constructor still works until it is used.
  const missing = new Shelf()
  assert.throws(() => missing.list(), shelfError(/not allowing local storage/))
})
