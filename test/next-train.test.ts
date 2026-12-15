import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { placeTrain, trainName } from '../src/editor/trains.ts'
import { LIMITS, parseLayout } from '../src/library/index.ts'
import { blankDraft, copyDraft, placedName, sameDraft } from '../src/ui/consist-model.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import { wintertal } from '../src/world/wintertal.ts'

test('the next train is named as the editor will place it, without touching the layout', () => {
  for (const make of [lichtensee, wintertal]) {
    const layout = make()
    const before = JSON.stringify(layout.trains)
    const draft = blankDraft()
    const named = placedName(draft.name, layout.trains)
    // Showing the template changes nothing on the layout.
    assert.equal(JSON.stringify(layout.trains), before)
    const track = layout.network.tracks[0]
    const placed = placeTrain(layout, { track: track.id, s: 5, dir: 1 }, draft)
    assert.equal(placed.name, named)
  }
})

test('a template whose name is already on the layout is shown with its next free number', () => {
  const trains = [{ name: 'Valley local' }, { name: 'Valley local 2' }]
  assert.equal(placedName('Valley local', trains), 'Valley local 3')
  assert.equal(placedName('Valley local', []), 'Valley local')
  assert.equal(placedName('Alpen Express', lichtensee().trains), 'Alpen Express 2')
  // The same rule holds when the editor really sets both down.
  const layout = parseLayout(JSON.stringify(lichtensee()))
  const track = layout.network.tracks[0].id
  const first = placeTrain(layout, { track, s: 5, dir: 1 }, blankDraft())
  assert.equal(placedName(blankDraft().name, layout.trains), `${first.name} 2`)
})

test('the starter is a valid electric and two coaches that no layout already runs', () => {
  const starter = blankDraft()
  assert.deepEqual(starter.vehicles, ['electric', 'coach', 'coach'])
  for (const layout of [lichtensee(), wintertal()])
    assert.ok(layout.trains.every((t) => t.name !== starter.name))
  // Every call is a fresh copy, so a design left in one layout never leaks into the next.
  starter.vehicles.push('boxcar')
  starter.name = 'Changed'
  assert.deepEqual(blankDraft().vehicles, ['electric', 'coach', 'coach'])
  assert.equal(blankDraft().name, 'Valley local')
})

test('confirming an unchanged train is recognised, so it is not committed as an edit', () => {
  const train = lichtensee().trains[0]
  const draft = copyDraft(train)
  assert.ok(sameDraft(draft, train))
  assert.ok(sameDraft({ ...draft, name: ` ${draft.name} `, color: draft.color.toUpperCase() }, train))
  assert.ok(!sameDraft({ ...draft, name: 'Other' }, train))
  assert.ok(!sameDraft({ ...draft, color: '#19466a' }, train))
  assert.ok(!sameDraft({ ...draft, vehicles: [...draft.vehicles, 'boxcar'] }, train))
  assert.ok(!sameDraft({ ...draft, vehicles: ['diesel', ...draft.vehicles.slice(1)] }, train))
})

test('the assembly dialog has a solid casing and does not fade in over the board', () => {
  const css = readFileSync(new URL('../src/ui/collection.css', import.meta.url), 'utf8')
  const rule = css.match(/#modal:has\(> \.consist\)\s*\{([^}]*)\}/)
  assert.ok(rule, 'collection.css has no rule for the assembly dialog casing')
  const body = rule[1]
  assert.match(body, /--case:\s*#[0-9a-f]{6}\s*;/i, 'the casing colour is opaque')
  assert.match(body, /--entry-opacity:\s*1\s*;/, 'the dialog is opaque from its first frame')
})

/** No lone half of a surrogate pair; a paired emoji is one code point under the u flag. */
const whole = (text: string) => !/\p{Cs}/u.test(text)

/** Place a train named `name` on two free spots of Lichtensee and reload the result. */
function placeTwice(name: string) {
  const layout = parseLayout(JSON.stringify(lichtensee()))
  const draft = { ...blankDraft(), name }
  const tracks = layout.network.tracks.map((t) => t.id)
  const placed: string[] = []
  const predicted: string[] = []
  for (const track of tracks) {
    if (placed.length === 2) break
    const expected = placedName(name, layout.trains)
    try {
      placed.push(placeTrain(layout, { track, s: 5, dir: 1 }, draft).name)
      predicted.push(expected)
    } catch {
      // That spot is occupied or too short; try the next track.
    }
  }
  assert.equal(placed.length, 2, 'two spots were found')
  // The library accepts the layout with both trains, by the names it was promised.
  const reopened = parseLayout(JSON.stringify(layout)).trains.map((t) => t.name)
  assert.deepEqual(reopened.slice(-2), placed)
  return { placed, predicted }
}

test('ordinary train names are kept and numbered as before', () => {
  assert.equal(trainName('Valley local', []), 'Valley local')
  assert.equal(trainName('Valley local', ['Valley local']), 'Valley local 2')
  assert.equal(trainName('Local', ['Local', 'Local 2', 'Local 3']), 'Local 4')
  const { placed, predicted } = placeTwice('Valley local')
  assert.deepEqual(placed, ['Valley local', 'Valley local 2'])
  assert.deepEqual(predicted, placed)
})

test('a full-length name placed twice keeps its number within the limit', () => {
  const name = 'Bergbahn '.repeat(20).slice(0, LIMITS.name)
  assert.equal(name.length, LIMITS.name)
  const { placed, predicted } = placeTwice(name)
  assert.deepEqual(predicted, placed)
  assert.equal(placed[0], name)
  assert.ok(placed[1].endsWith(' 2'))
  assert.ok(placed[1].length <= LIMITS.name)
  assert.equal(placed[1], placed[1].trim(), 'no space is left before the number')
  assert.doesNotMatch(placed[1], /\s{2}/)
})

test('a long emoji name is cut between characters, never inside one', () => {
  // 120 code units: one letter, 59 locomotives as surrogate pairs and a final letter.
  const name = `x${'\u{1F682}'.repeat(59)}z`
  assert.equal(name.length, LIMITS.name)
  const { placed, predicted } = placeTwice(name)
  assert.deepEqual(predicted, placed)
  const second = placed[1]
  assert.equal(second, `x${'\u{1F682}'.repeat(58)} 2`)
  assert.ok(second.length <= LIMITS.name)
  assert.ok(whole(second), 'no half emoji is left at the cut')
})

test('numbers with more digits shorten the stem further and still fit', () => {
  const name = 'a'.repeat(LIMITS.name)
  const taken = [name]
  for (let n = 2; n <= 120; n++) {
    const next = trainName(name, taken)
    assert.equal(next, `${'a'.repeat(LIMITS.name - 1 - String(n).length)} ${n}`)
    assert.ok(next.length <= LIMITS.name)
    taken.push(next)
  }
  assert.equal(new Set(taken).size, taken.length, 'every name is new')
  // A cut that lands on a space drops it rather than leaving it before the number.
  const spaced = `${'b'.repeat(117)} cd`
  assert.equal(trainName(spaced, [spaced]), `${'b'.repeat(117)} 2`)
  const emoji = `${'\u{1F682}'.repeat(60)}`
  const cut = trainName(emoji, [emoji, trainName(emoji, [emoji])])
  assert.ok(whole(cut) && cut.length <= LIMITS.name && cut.endsWith(' 3'))
})
