import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { placeTrain } from '../src/editor/trains.ts'
import { parseLayout } from '../src/library/index.ts'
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
