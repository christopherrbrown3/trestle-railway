import assert from 'node:assert/strict'
import test from 'node:test'
import { LIMITS, parseLayout } from '../src/library/index.ts'
import { offered } from '../src/preview.ts'
import { STOCK, type Vehicle } from '../src/rail/types.ts'
import {
  append,
  blankDraft,
  consistLength,
  consistSvg,
  copyDraft,
  finish,
  hasTightCurveOverhang,
  KINDS,
  LIVERIES,
  LOCOMOTIVES,
  label,
  lead,
  move,
  problem,
  profile,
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
  assert.deepEqual(
    offered(Object.keys(STOCK) as Vehicle[], (kind) => STOCK[kind].ready, false),
    Object.keys(STOCK).filter((kind) => STOCK[kind as Vehicle].ready),
    'production continues to expose only rows marked ready',
  )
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

test('Northern and tender stay paired when adding, leading, removing and moving', () => {
  assert.deepEqual(append(['electric'], 'northern'), ['electric', 'northern', 'northerntender'])
  assert.deepEqual(lead(['electric', 'coach'], 'northern'), ['northern', 'northerntender', 'coach'])
  assert.deepEqual(removeAt(['electric', 'northern', 'northerntender', 'coach'], 2), [
    'electric',
    'coach',
  ])
  assert.deepEqual(removeAt(['electric', 'northern', 'northerntender', 'coach'], 1), [
    'electric',
    'coach',
  ])
  assert.deepEqual(move(['electric', 'northern', 'northerntender', 'coach'], 3, -1), [
    'electric',
    'northern',
    'northerntender',
    'coach',
  ])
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
  assert.equal(summary(v), '3 vehicles · 31.0 m · up to 58 km/h')
  assert.equal(summary(['electric']), '1 vehicle · 12.0 m · up to 76 km/h')
  // The American lengths have hundredths, whose sums a float cannot always hold.
  assert.equal(summary(['northern', 'northerntender']), '2 vehicles · 33.3 m · up to 79 km/h')
})

test('every roster kind has a side profile and the new liveries are available', () => {
  for (const kind of KINDS) {
    const drawing = profile(kind, '#6f2a20')
    assert.match(drawing, /<path|<rect/)
    assert.doesNotMatch(drawing, /NaN|undefined/)
    // Numbers that run together, such as 25.651, still parse as fewer, wrong points, and the
    // browser drops the rest of the shape. Every command must have all of its numbers.
    const takes: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, C: 6, Z: 0 }
    for (const [, d] of drawing.matchAll(/ d="([^"]*)"/g)) {
      assert.match(d, /^M/, `${kind}: ${d}`)
      for (const [, command, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
        const numbers = rest.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []
        const each = takes[command.toUpperCase()]
        assert.ok(each === 0 ? !numbers.length : numbers.length % each === 0, `${kind}: ${d}`)
        assert.ok(each === 0 || numbers.length > 0, `${kind}: ${d}`)
        // Nothing is drawn beyond the couplers or below the rail.
        for (const n of numbers) assert.ok(Math.abs(Number(n)) <= STOCK[kind].length, `${kind}: ${d}`)
      }
    }
  }
  assert.ok(LIVERIES.some((l) => l.name === 'Tuscan red' && l.color === '#6f2a20'))
  assert.ok(LIVERIES.some((l) => l.name === 'Coal black' && l.color === '#1d1e20'))
})

test('tight-curve overhang is a soft, gauge-specific note condition', () => {
  assert.equal(hasTightCurveOverhang(['northern'], 'metre'), true)
  assert.equal(hasTightCurveOverhang(['northern'], 'standard'), false)
  assert.equal(hasTightCurveOverhang(['electric'], 'metre'), false)
  const longTrain = {
    name: 'Long train',
    vehicles: ['northern', 'northerntender'] as Vehicle[],
    color: '#6f2a20',
  }
  assert.equal(problem(longTrain), undefined, 'an overhang note does not block the consist')
})

test('the consist drawing has one group per vehicle and escapes nothing from users', () => {
  const svg = consistSvg(['electric', 'coach', 'boxcar', 'flatbed', 'diesel'], '#2c5a43')
  assert.equal(svg.match(/<g transform/g)?.length, 5)
  assert.match(svg, /^<svg[^>]+viewBox="0 0 [\d.]+ 6.6"/)
  assert.ok(svg.includes('#2c5a43'))
  assert.doesNotMatch(svg, /NaN|undefined/)
})
