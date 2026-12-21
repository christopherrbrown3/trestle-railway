import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeLayout, LIMITS, PREFIX, parseLayout, Shelf } from '../src/library/index.ts'
import { GAUGES } from '../src/rail/types.ts'
import {
  blankGauges,
  blankText,
  boardSummary,
  copyName,
  fileName,
  nameProblem,
  PREVIEW,
  Previews,
  planSvg,
  sameName,
  saveMakingRoom,
  saveTarget,
  when,
} from '../src/ui/collection-model.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import { wintertal } from '../src/world/wintertal.ts'

class MemoryStorage implements Storage {
  readonly data = new Map<string, string>()
  quota = Infinity
  get length() {
    return this.data.size
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null
  }
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    let used = key.length + value.length
    for (const [k, v] of this.data) if (k !== key) used += k.length + v.length
    if (used > this.quota) throw new DOMException('Quota exceeded', 'QuotaExceededError')
    this.data.set(key, String(value))
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
  clear() {
    this.data.clear()
  }
}

const JPEG = 'data:image/jpeg;base64,/9j/AAAA'

test('names are checked with the library limits', () => {
  assert.equal(nameProblem('Lichtensee'), undefined)
  assert.equal(nameProblem('  '), 'Give the layout a name.')
  assert.match(nameProblem('x'.repeat(LIMITS.name + 1)) ?? '', /120/)
  assert.match(nameProblem('Line\nbreak') ?? '', /character/)
})

test('copies get a fresh name', () => {
  assert.equal(copyName('Valley', []), 'Valley copy')
  assert.equal(copyName('Valley', ['Valley copy']), 'Valley copy 2')
  assert.equal(copyName('Valley copy', ['Valley copy', 'Valley copy 2']), 'Valley copy 3')
  assert.ok(copyName('x'.repeat(200), []).length <= LIMITS.name)
})

test('a maximum-length name copies without looping on taken candidates', () => {
  // Truncating the finished name used to erase the suffix, so a taken title
  // at the limit came back for every n and the search never ended.
  const full = 'A'.repeat(LIMITS.name)
  const first = copyName(full, [full])
  assert.ok(first.length <= LIMITS.name)
  assert.notEqual(first, full, 'the taken name is never offered back')
  assert.equal(nameProblem(first), undefined, 'the copy can be saved')
  const second = copyName(full, [full, first])
  assert.ok(second.length <= LIMITS.name)
  assert.notEqual(second, first)
  assert.equal(nameProblem(second), undefined)
  // A stem of 115 letters whose first ' copy' candidate is taken steps past it too.
  const stem = 'B'.repeat(LIMITS.name - ' copy'.length)
  const third = copyName(stem, [`${stem} copy`])
  assert.ok(third.length <= LIMITS.name)
  assert.notEqual(third, `${stem} copy`)
  assert.equal(nameProblem(third), undefined)
})

test('a shortened stem stays whole and trimmed', () => {
  // The cut for ' copy' falls between the halves of the train emoji.
  const split = `${'C'.repeat(114)}🚂s`
  assert.equal(copyName(split, []), `${'C'.repeat(114)} copy`)
  // Spaces exposed by the cut are trimmed off the end of the shortened stem.
  const padded = `${'D'.repeat(110)}🚂   tail`
  assert.equal(copyName(padded, []), `${'D'.repeat(110)}🚂 copy`)
})

test('copying the latest saved title continues the count as each extra digit shortens it', () => {
  const original = 'T'.repeat(LIMITS.name)
  const titles = [original]
  for (let n = 1; n <= 101; n++) {
    const suffix = n === 1 ? ' copy' : ` copy ${n}`
    const next = copyName(titles[titles.length - 1], titles)
    assert.equal(next, original.slice(0, -suffix.length) + suffix)
    titles.push(next)
  }
  const enormous = 'Valley copy 9007199254740992'
  assert.equal(copyName(enormous, [enormous, 'Valley copy']), 'Valley copy 2')
})

test('file names are safe on every system', () => {
  assert.equal(fileName('Lichtensee'), 'Lichtensee.json')
  assert.equal(fileName('A/B: "C"?'), 'A-B- -C-.json')
  assert.equal(fileName('..hidden'), 'hidden.json')
  assert.equal(fileName('   '), 'Trestle layout.json')
  assert.ok(fileName('y'.repeat(300)).length <= 85)
})

test('dates read naturally', () => {
  const now = new Date(2026, 11, 14, 15, 0).getTime()
  assert.equal(when(now - 5_000, now), 'Saved just now')
  assert.equal(when(now - 60_000, now), 'Saved 1 minute ago')
  assert.equal(when(now - 25 * 60_000, now), 'Saved 25 minutes ago')
  assert.match(when(now - 4 * 3_600_000, now, 'en-GB'), /^Saved today, 11:00/)
  assert.equal(when(new Date(2026, 2, 3).getTime(), now, 'en-GB'), 'Saved 3 Mar')
  assert.equal(when(new Date(2025, 2, 3).getTime(), now, 'en-GB'), 'Saved 3 Mar 2025')
  assert.equal(when(0, now), 'Date unknown')
})

test('the board summary names land, size, track and trains', () => {
  assert.equal(boardSummary(emptyLayout()), 'Meadow board 320 × 224 m · no track yet')
  assert.match(boardSummary(wintertal()), /^Winter board 492 × 340 m · \d+ tracks · 2 trains$/)
})

test('a blank board starts in either gauge, and metre stays a format 1 board', () => {
  const metre = emptyLayout()
  assert.equal(metre.gauge, undefined)
  assert.equal(metre.version, 1)
  assert.deepEqual(emptyLayout('My railway', 'metre'), metre)
  assert.match(encodeLayout(metre), /^\{"version":1,/)
  assert.ok(!encodeLayout(metre).includes('gauge'))

  const standard = emptyLayout('My railway', 'standard')
  assert.equal(standard.gauge, 'standard')
  assert.equal(standard.version, 2)
  assert.match(encodeLayout(standard), /^\{"version":2,/)
  assert.deepEqual(parseLayout(encodeLayout(standard)), standard)
  // Only the gauge and the format differ. The board is the same meadow.
  const { gauge, version, ...rest } = standard
  const { version: _, ...plain } = metre
  assert.deepEqual(rest, plain)
  assert.equal(boardSummary(standard), 'Meadow board 320 × 224 m · no track yet · standard gauge')
  assert.equal(boardSummary(metre), 'Meadow board 320 × 224 m · no track yet')
})

test('production offers the gauge choice only when standard gauge is ready', () => {
  // Production gets the gauges that are ready. While standard is not, that is metre and no choice.
  const ready = (['metre', 'standard'] as const).filter((g) => GAUGES[g].ready)
  assert.deepEqual(blankGauges(false), ready)
  assert.deepEqual(blankGauges(true), ['metre', 'standard'])
  assert.equal(blankText(['metre']), 'An empty meadow, 320 × 224 m, ready for track. Opens in Build.')
  assert.match(
    blankText(['metre', 'standard'], 'metre'),
    /Metre gauge: 1\.000 m .*with overhead wire\.$/,
  )
  assert.match(
    blankText(['metre', 'standard'], 'standard'),
    /Standard gauge: 1\.435 m .*no overhead wire\.$/,
  )
})

test('plans draw every track of each built-in world as finite SVG', () => {
  for (const layout of [lichtensee(), wintertal(), emptyLayout()]) {
    const svg = planSvg(layout)
    assert.match(svg, /^<svg class="plan" viewBox="-?[\d.]+ -?[\d.]+ \d+ \d+"/)
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
    const drawn = (svg.match(/M-?[\d.]+ -?[\d.]+[CL]/g) ?? []).length
    const tracks = layout.network.tracks.filter((t) => t.structure !== 'bridge').length
    const bridges = layout.network.tracks.length - tracks
    // Ground and bridges are drawn as bed and rail, bridges once more for the deck.
    assert.ok(drawn >= tracks + bridges, `${layout.name} draws ${drawn} for ${tracks}`)
  }
})

test('plans sample dense forests to a bounded size', () => {
  const layout = lichtensee()
  for (let i = 0; i < 20_000; i++)
    layout.pieces.push({
      id: `t${i}`,
      kind: 'pine',
      x: (i % 300) - 150,
      z: 0,
      yaw: 0,
      scale: 1,
      lift: 0,
      seed: i,
    })
  assert.ok(planSvg(layout, 1000).length < 60_000)
})

test('previews live beside the shelf without disturbing it', () => {
  const storage = new MemoryStorage()
  const shelf = new Shelf(storage)
  const previews = new Previews(storage)
  const id = shelf.save(emptyLayout('Board'))
  assert.equal(previews.set(id, JPEG), true)
  assert.equal(previews.set(id, 'javascript:alert(1)'), false, 'only JPEG data URLs')
  assert.equal(previews.get(id), JPEG)
  assert.ok(storage.data.has(PREVIEW + id))
  assert.ok(!PREVIEW.startsWith(PREFIX), 'shelf never lists previews')
  assert.deepEqual(
    shelf.list().map((e) => e.name),
    ['Board'],
  )
  storage.setItem(`${PREVIEW}gone`, JPEG)
  previews.prune([id])
  assert.equal(storage.getItem(`${PREVIEW}gone`), null)
  assert.equal(previews.get(id), JPEG)
  previews.remove(id)
  assert.equal(previews.get(id), undefined)
})

test('a full quota skips the preview but never fails', () => {
  const storage = new MemoryStorage()
  const previews = new Previews(storage)
  storage.setItem(`${PREVIEW}b`, 'data:text/html,<b>')
  storage.quota = 10
  assert.equal(previews.set('a', JPEG), false)
  assert.equal(previews.get('b'), undefined, 'tampered previews are ignored')
})

test('a full browser drops photographs to keep a layout, and only then', () => {
  const storage = new MemoryStorage()
  const shelf = new Shelf(storage)
  const previews = new Previews(storage)
  const first = shelf.save(lichtensee())
  previews.set(first, `${JPEG}${'A'.repeat(200_000)}`)
  storage.quota = [...storage.data].reduce((n, [k, v]) => n + k.length + v.length, 0) + 1000
  const layout = lichtensee()
  layout.name = 'Second'
  const saved = saveMakingRoom(shelf, previews, layout)
  assert.equal(saved.freed, true)
  assert.equal(previews.get(first), undefined)
  assert.deepEqual(
    shelf
      .list()
      .map((e) => e.name)
      .sort(),
    ['Lichtensee', 'Second'],
  )
  // With no photographs left to drop, the storage message reaches the user unchanged.
  storage.quota = [...storage.data].reduce((n, [k, v]) => n + k.length + v.length, 0) + 1000
  const third = lichtensee()
  third.name = 'Third'
  assert.throws(() => saveMakingRoom(shelf, previews, third), /not enough browser storage/)
  assert.equal(shelf.list().length, 2, 'nothing partial was written')
  // A save that fits never touches photographs.
  storage.quota = Infinity
  previews.set(first, JPEG)
  assert.equal(saveMakingRoom(shelf, previews, third).freed, false)
  assert.equal(previews.get(first), JPEG)
})

test('Save updates the open layout in place and flags a different layout with the name', () => {
  const shelf = new Shelf(new MemoryStorage())
  const valley = shelf.save({ ...lichtensee(), name: 'Valley' })
  const winter = shelf.save({ ...wintertal(), name: 'Winter' })
  assert.ok(sameName(' valley', 'Valley '))
  assert.ok(!sameName('Valley', 'Valley 2'))

  // The open layout under its own name: one write over its record, no question.
  const own = saveTarget(shelf.list(), 'Valley', valley)
  assert.deepEqual(own, { id: valley, clash: undefined })
  shelf.save({ ...lichtensee(), name: 'Valley' }, own.id)
  assert.equal(shelf.list().length, 2)

  // A layout opened from a template, or after a reload, matches a saved one: ask first.
  const fresh = saveTarget(shelf.list(), 'valley', undefined)
  assert.equal(fresh.id, undefined)
  assert.equal(fresh.clash?.id, valley)

  // The open layout renamed to another saved layout's name: ask before replacing that one.
  assert.equal(saveTarget(shelf.list(), 'Winter', valley).clash?.id, winter)

  // A new name is a new record, or a rename of the open one.
  assert.deepEqual(saveTarget(shelf.list(), 'Harbour', undefined), {
    id: undefined,
    clash: undefined,
  })
  assert.deepEqual(saveTarget(shelf.list(), 'Harbour', valley), { id: valley, clash: undefined })
})
