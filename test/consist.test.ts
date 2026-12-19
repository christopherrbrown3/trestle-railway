import assert from 'node:assert/strict'
import test from 'node:test'
import { LIMITS, parseLayout } from '../src/library/index.ts'
import { STOCK, type Vehicle } from '../src/rail/types.ts'
import {
  append,
  blankDraft,
  consistLength,
  consistSvg,
  copyDraft,
  finish,
  KINDS,
  LOCOMOTIVES,
  label,
  lead,
  move,
  problem,
  removeAt,
  summary,
  topSpeed,
} from '../src/ui/consist-model.ts'
import { lichtensee } from '../src/world/lichtensee.ts'

test('the roster offers every STOCK kind, with every locomotive as a lead', () => {
  assert.deepEqual([...KINDS].sort(), Object.keys(STOCK).sort())
  assert.deepEqual(LOCOMOTIVES, ['electric', 'diesel', 'northern', 'widecab'])
  assert.equal(label('diesel'), 'Diesel No. 241')
  assert.equal(label('flatbed'), 'Timber flatbed R 126')
  for (const kind of KINDS) assert.ok(label(kind))
})

test('a new train is valid and accepted by the layout library', () => {
  const draft = blankDraft()
  assert.equal(problem(draft), undefined)
  const layout = lichtensee()
  layout.trains[0] = { ...layout.trains[0], ...finish(draft) }
  assert.deepEqual(parseLayout(JSON.stringify(layout)).trains[0].vehicles, draft.vehicles)
})

test('editing a copy never changes the original train', () => {
  const train = lichtensee().trains[0]
  const draft = copyDraft(train)
  draft.vehicles = append(draft.vehicles, 'boxcar')
  draft.name = 'Changed'
  assert.deepEqual(train.vehicles, ['electric', 'coach', 'coach', 'coach'])
  assert.equal(train.name, 'Alpen Express')
})

test('ordering keeps the locomotive first and stays within the consist', () => {
  const v: Vehicle[] = ['diesel', 'boxcar', 'flatbed', 'coach']
  assert.deepEqual(move(v, 1, 1), ['diesel', 'flatbed', 'boxcar', 'coach'])
  assert.deepEqual(move(v, 3, -2), ['diesel', 'coach', 'boxcar', 'flatbed'])
  assert.deepEqual(move(v, 1, -1), v, 'cannot pass the locomotive')
  assert.deepEqual(move(v, 3, 1), v, 'cannot leave the end')
  assert.deepEqual(move(v, 0, 1), v, 'the lead does not move')
  assert.deepEqual(v, ['diesel', 'boxcar', 'flatbed', 'coach'], 'input untouched')
  assert.deepEqual(lead(v, 'electric'), ['electric', 'boxcar', 'flatbed', 'coach'])
  assert.deepEqual(removeAt(v, 2), ['diesel', 'boxcar', 'coach'])
  assert.deepEqual(removeAt(v, 0), v, 'the locomotive cannot be removed')
})

test('adding stops at the per-train vehicle limit', () => {
  let v: Vehicle[] = ['electric']
  for (let i = 0; i < LIMITS.vehicles + 5; i++) v = append(v, 'coach')
  assert.equal(v.length, LIMITS.vehicles)
})

test('problems are explained in plain sentences', () => {
  const ok = blankDraft()
  assert.equal(problem({ ...ok, name: '   ' }), 'Give the train a name.')
  assert.match(problem({ ...ok, name: 'x'.repeat(LIMITS.name + 1) }) ?? '', /120 characters/)
  assert.match(problem({ ...ok, name: 'Bad\u0007' }) ?? '', /character/)
  assert.equal(
    problem({ ...ok, vehicles: ['coach', 'electric'] }),
    'A train starts with a locomotive.',
  )
  assert.equal(problem({ ...ok, vehicles: [] }), 'A train starts with a locomotive.')
  assert.equal(problem({ ...ok, color: 'red' }), 'Choose a colour.')
  assert.equal(problem({ ...ok, vehicles: ['electric', 'tender' as Vehicle] }) !== undefined, true)
  assert.deepEqual(finish({ name: '  Firn  ', vehicles: ['diesel'], color: '#19466A' }), {
    name: 'Firn',
    vehicles: ['diesel'],
    color: '#19466a',
  })
})

test('length and speed follow STOCK', () => {
  const v: Vehicle[] = ['diesel', 'boxcar', 'flatbed']
  assert.equal(consistLength(v), 31)
  assert.equal(topSpeed(v), Math.round(16 * 3.6))
  assert.equal(summary(v), '3 vehicles · 31 m · up to 58 km/h')
  assert.equal(summary(['electric']), '1 vehicle · 12 m · up to 76 km/h')
})

test('the consist drawing has one group per vehicle and escapes nothing from users', () => {
  const svg = consistSvg(['electric', 'coach', 'boxcar', 'flatbed', 'diesel'], '#2c5a43')
  assert.equal(svg.match(/<g transform/g)?.length, 5)
  assert.match(svg, /^<svg[^>]+viewBox="0 0 [\d.]+ 6.6"/)
  assert.ok(svg.includes('#2c5a43'))
  assert.doesNotMatch(svg, /NaN|undefined/)
})
